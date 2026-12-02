# -*- coding: utf-8 -*-
# File: backend/app/agents/chat_agent.py

"""Agent definition, tool registration, and SDK runner for the chat example.

This module owns everything that is specific to the OpenAI Agents SDK. FastAPI
concerns stay in ``backend/app/api/v1/endpoints/chat.py``, which translates the
provider-neutral events yielded here into the NDJSON stream consumed by Svelte.

The agent uses ``OpenAIChatCompletionsModel`` rather than the SDK's default
Responses API model so that the same provider-compatible base URL used by the
regular chat endpoint keeps working.
"""

from collections.abc import AsyncIterator
from dataclasses import dataclass

from agents import (
	Agent,
	FunctionTool,
	Model,
	OpenAIChatCompletionsModel,
	RunConfig,
	Runner,
)
from agents.items import ToolCallItem, ToolCallOutputItem
from openai import AsyncOpenAI
from openai.types.responses import ResponseRefusalDeltaEvent, ResponseTextDeltaEvent

from app.agents.tools.random_tools import random_number
from app.agents.tools.time_tools import get_local_time

INSTRUCTIONS: str = """\
You are mbot, a helpful assistant.

Use the tools available to you whenever they can answer the user's question
more accurately. When the user asks for the time, call get_local_time with their
IANA time zone when they mention one; otherwise use UTC.

When the user asks for a random number or rolls dice, call random_number with
inclusive bounds. Use 1 to 6 for a d6, 1 to 20 for a d20, and call it once per
die for rolls such as 2d6. Use 1 and 2 for a coin flip.

Answer in concise Markdown. Do not mention tool names or internal details
unless the user asks about them.
"""

# Register every tool the agent may call in this one list. Adding an entry here
# is the only registration step for a tool that reuses the existing progress
# events. The UI also reads this list through GET /chat/agent/tools.
CHAT_AGENT_TOOLS: list[FunctionTool] = [
	get_local_time,
	random_number,
]


@dataclass(frozen=True)
class AgentToolInfo:
	"""Public, model-facing metadata for one registered tool."""

	name: str
	description: str


def describe_chat_tools() -> list[AgentToolInfo]:
	"""Describe the tools registered with the agent."""
	return [
		AgentToolInfo(name=tool.name, description=tool.description)
		for tool in CHAT_AGENT_TOOLS
	]

@dataclass(frozen=True)
class AgentTextDelta:
	"""A chunk of assistant text produced by the model."""

	text: str


@dataclass(frozen=True)
class AgentToolStarted:
	"""The SDK is about to execute a tool call."""

	tool_name: str
	call_id: str | None


@dataclass(frozen=True)
class AgentToolFinished:
	"""The SDK has finished executing a tool call."""

	tool_name: str | None
	call_id: str | None


AgentEvent = AgentTextDelta | AgentToolStarted | AgentToolFinished


def build_chat_agent(
	*,
	model: str | Model,
	openai_client: AsyncOpenAI | None = None,
) -> Agent:
	"""Build the example agent.

	Pass a model name plus an ``AsyncOpenAI`` client in production. Tests can
	pass an SDK ``Model`` implementation (for example ``ScriptedModel``) instead.
	"""
	if isinstance(model, str):
		if openai_client is None:
			raise ValueError("openai_client is required when model is a model name")
		resolved_model: Model = OpenAIChatCompletionsModel(
			model=model,
			openai_client=openai_client,
		)
	else:
		resolved_model = model

	return Agent(
		name="mbot",
		instructions=INSTRUCTIONS,
		model=resolved_model,
		tools=CHAT_AGENT_TOOLS,
	)


async def stream_agent_events(
	agent: Agent, messages: list[dict[str, str]]
) -> AsyncIterator[AgentEvent]:
	"""Run the agent and yield semantic events while it works.

	``messages`` is the prior user/assistant history plus the new prompt. The
	Agent's ``instructions`` supply the system prompt, so callers should not
	include one here.

	The endpoint consumes this iterator; keeping the SDK event types here means
	the HTTP layer only has to map a small, stable event vocabulary to NDJSON.
	"""
	# Tracing sends run data to OpenAI, which is not appropriate for this
	# provider-compatible starter. Build the config per run so concurrent
	# requests never share mutable SDK state.
	result = Runner.run_streamed(
		agent,
		input=messages,
		run_config=RunConfig(tracing_disabled=True),
	)
	tool_names_by_call_id: dict[str, str] = {}

	async for event in result.stream_events():
		if event.type == "raw_response_event" and isinstance(
			event.data, (ResponseTextDeltaEvent, ResponseRefusalDeltaEvent)
		):
			yield AgentTextDelta(event.data.delta)
			continue

		if event.type != "run_item_stream_event":
			continue

		if event.name == "tool_called" and isinstance(event.item, ToolCallItem):
			tool_name: str = event.item.tool_name or "tool"
			call_id: str | None = event.item.call_id
			if call_id is not None:
				tool_names_by_call_id[call_id] = tool_name
			yield AgentToolStarted(tool_name=tool_name, call_id=call_id)
		elif event.name == "tool_output" and isinstance(
			event.item, ToolCallOutputItem
		):
			call_id = event.item.call_id
			yield AgentToolFinished(
				tool_name=tool_names_by_call_id.get(call_id or ""),
				call_id=call_id,
			)
