#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# File: backend/app/api/v1/endpoints/chat.py

import asyncio
import logging
from dataclasses import replace
from fastapi import APIRouter, HTTPException, status
from fastapi.params import Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import AsyncGenerator, Literal, Generator, Annotated
from openai.types.chat import ChatCompletionChunk
from app.agents.chat_agent import (
	AgentTextDelta,
	AgentToolFinished,
	AgentToolStarted,
	build_chat_agent,
	describe_chat_tools,
	stream_agent_events,
)
from app.api.v1.dependencies import get_conversation_store, get_current_user_id
from app.storage.conversations import (
	ConversationStore,
	TranscriptEntry,
	make_title,
	mark_open_tools_done,
)
import os
import openai

logger = logging.getLogger(__name__)

OPENAI_PREVIEW: bool = True

# Load the AI_MODEL_CHAT_FAST key
AI_MODEL_CHAT_FAST: str = os.getenv("AI_MODEL_CHAT_FAST", default="")
if not AI_MODEL_CHAT_FAST:
	AI_MODEL_CHAT_FAST = "gpt-4o-mini"

# Load the OpenAI API base URL from the environment variables
OPENAI_BASE_URL: str = os.getenv("OPENAI_BASE_URL_MBOT", default="")

# Load the OpenAI API key from the environment variables
OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY_MBOT", default="")
if OPENAI_API_KEY == "":
	raise Exception("OpenAI API key not found in environment variables")

SYSTEM_MESSAGE: dict[str, str] = {
	"role": "system",
	"content": "You are a helpful assistant.",
}

# Keep prompts bounded even when a saved conversation grows without limit.
MAX_HISTORY_MESSAGES: int = 20

router: APIRouter = APIRouter()
if router is None:
	raise Exception("Failed to initialize API router")

async_openai_client: openai.AsyncOpenAI

if not OPENAI_BASE_URL:
	async_openai_client = openai.AsyncClient(
		api_key=OPENAI_API_KEY
	)
else:
	async_openai_client = openai.AsyncClient(
		base_url=OPENAI_BASE_URL,
		api_key=OPENAI_API_KEY
	)

if async_openai_client is None:
	raise Exception("Failed to initialize OpenAI client")


class ChatMessage(BaseModel):
	message: str
	# Opt in to the Agents SDK example. The default path below is unchanged.
	agent: bool = False
	# Continue an existing conversation. Omit this to start a new one.
	conversation_id: str | None = None

class ChatResponse(BaseModel):
	user_id: str
	conversation_id: str | None = None
	content: str = ""
	is_end: bool = False
	event: Literal["message", "tool_start", "tool_end", "done", "error"] = "message"
	tool_name: str | None = None
	tool_call_id: str | None = None

class AgentToolInfoResponse(BaseModel):
	name: str
	description: str


async def get_chat_response_async(
	messages: list[dict[str, str]]
) -> openai.AsyncStream[ChatCompletionChunk] | None:
	return await async_openai_client.chat.completions.create(
		model=AI_MODEL_CHAT_FAST,
		messages=messages,
		stream=True,
	)


def handle_openai_status_error(
	e: openai.APIStatusError, user_id: str, conversation_id: str
) -> Generator[str, None, None]:
	error_array: list[str] = e.message.split(" ")
	max_index: int = len(error_array) - 1

	for i, chunk in enumerate(error_array):
		is_end: bool = (i == max_index)
		content: str = chunk + " " if chunk else ""
		yield ChatResponse(
			user_id=user_id,
			conversation_id=conversation_id,
			content=content,
			is_end=is_end,
		).model_dump_json() + "\n"


def _find_open_tool_index(
	transcript: list[TranscriptEntry],
	open_tools: dict[str, int],
	call_id: str | None,
) -> int | None:
	"""Return the transcript row for a finishing tool call."""
	if call_id is not None and call_id in open_tools:
		return open_tools.pop(call_id)

	for index in range(len(transcript) - 1, -1, -1):
		entry = transcript[index]
		if entry.role == "tool" and entry.tool_status == "running":
			if entry.tool_call_id is not None:
				open_tools.pop(entry.tool_call_id, None)
			return index
	return None


async def stream_agent_ndjson(
	messages: list[dict[str, str]],
	user_id: str,
	conversation_id: str,
	store: ConversationStore,
) -> AsyncGenerator[str, None]:
	"""Translate the agent's semantic events into NDJSON and save the transcript.

	Assistant text is buffered between tool calls so replaying the conversation
	shows the same ordering the live stream produced.
	"""
	transcript: list[TranscriptEntry] = []
	open_tools: dict[str, int] = {}
	assistant_buffer: str = ""

	def flush_assistant() -> None:
		nonlocal assistant_buffer
		if assistant_buffer:
			transcript.append(
				TranscriptEntry(role="assistant", content=assistant_buffer)
			)
			assistant_buffer = ""

	async def save_transcript() -> None:
		nonlocal transcript
		flush_assistant()
		entries = mark_open_tools_done(transcript)
		transcript = []
		if not entries:
			return

		try:
			await asyncio.to_thread(
				store.add_transcript_entries, conversation_id, entries
			)
		except Exception:
			logger.exception(
				"Failed to save agent transcript for conversation %s",
				conversation_id,
			)

	try:
		agent = build_chat_agent(
			model=AI_MODEL_CHAT_FAST,
			openai_client=async_openai_client,
		)
		async for agent_event in stream_agent_events(agent=agent, messages=messages):
			if isinstance(agent_event, AgentTextDelta):
				assistant_buffer += agent_event.text
				response = ChatResponse(
					user_id=user_id,
					conversation_id=conversation_id,
					content=agent_event.text,
					event="message",
				)
			elif isinstance(agent_event, AgentToolStarted):
				flush_assistant()
				transcript.append(
					TranscriptEntry(
						role="tool",
						tool_name=agent_event.tool_name,
						tool_call_id=agent_event.call_id,
						tool_status="running",
					)
				)
				if agent_event.call_id is not None:
					open_tools[agent_event.call_id] = len(transcript) - 1
				response = ChatResponse(
					user_id=user_id,
					conversation_id=conversation_id,
					event="tool_start",
					tool_name=agent_event.tool_name,
					tool_call_id=agent_event.call_id,
				)
			elif isinstance(agent_event, AgentToolFinished):
				index = _find_open_tool_index(
					transcript, open_tools, agent_event.call_id
				)
				if index is not None:
					transcript[index] = replace(
						transcript[index],
						tool_name=agent_event.tool_name or transcript[index].tool_name,
						tool_status="done",
					)
				response = ChatResponse(
					user_id=user_id,
					conversation_id=conversation_id,
					event="tool_end",
					tool_name=agent_event.tool_name,
					tool_call_id=agent_event.call_id,
				)
			else:
				continue

			yield response.model_dump_json() + "\n"

		await save_transcript()

		# The stream has already started, so signal completion in-band.
		yield ChatResponse(
			user_id=user_id,
			conversation_id=conversation_id,
			event="done",
			is_end=True,
		).model_dump_json() + "\n"
	except Exception:
		logger.exception("Agent chat request failed for user %s", user_id)
		await save_transcript()
		yield ChatResponse(
			user_id=user_id,
			conversation_id=conversation_id,
			content="The agent request failed. Please try again.",
			event="error",
			is_end=True,
		).model_dump_json() + "\n"


@router.get("/chat/agent/tools", response_model=list[AgentToolInfoResponse])
async def agent_tools_endpoint() -> list[AgentToolInfoResponse]:
	"""List the tools registered with the opt-in agent.

	This is public capability metadata; it contains no user data.
	"""
	return [
		AgentToolInfoResponse(name=tool.name, description=tool.description)
		for tool in describe_chat_tools()
	]


@router.post("/chat", status_code=status.HTTP_200_OK)
async def chat_endpoint_async(
	chat_message: ChatMessage,
	user_id: Annotated[str, Depends(get_current_user_id)],
	store: Annotated[ConversationStore, Depends(get_conversation_store)],
) -> StreamingResponse:
	if chat_message.message is None:
		raise HTTPException(status_code=400, detail="No message provided")
	if len(chat_message.message) == 0:
		raise HTTPException(status_code=400, detail="Empty message provided")
	if len(chat_message.message) > 1024:
		raise HTTPException(status_code=400, detail="Message too long")

	# Resolve ownership before the response starts streaming: once the body is
	# in flight, FastAPI can no longer return a proper 404.
	if chat_message.conversation_id is not None:
		conversation = await asyncio.to_thread(
			store.get_conversation, user_id, chat_message.conversation_id
		)
		if conversation is None:
			raise HTTPException(status_code=404, detail="Conversation not found")
	else:
		conversation = await asyncio.to_thread(
			store.create_conversation, user_id, make_title(chat_message.message)
		)

	conversation_id: str = conversation.id

	# Read history before inserting the new prompt so it appears exactly once.
	history: list[dict[str, str]] = await asyncio.to_thread(
		store.history_for_model, conversation_id, MAX_HISTORY_MESSAGES
	)
	await asyncio.to_thread(
		store.add_message, conversation_id, "user", chat_message.message
	)

	prompt_messages: list[dict[str, str]] = (
		[SYSTEM_MESSAGE]
		+ history
		+ [{"role": "user", "content": chat_message.message}]
	)
	# The Agent's instructions already provide the system prompt.
	agent_messages: list[dict[str, str]] = history + [
		{"role": "user", "content": chat_message.message}
	]

	async def event_stream_json_async() -> AsyncGenerator[str, None]:
		if chat_message.agent:
			async for line in stream_agent_ndjson(
				messages=agent_messages,
				user_id=user_id,
				conversation_id=conversation_id,
				store=store,
			):
				yield line
			return

		assistant_text: str = ""
		try:
			response: openai.AsyncStream[ChatCompletionChunk] | None = (
				await get_chat_response_async(prompt_messages)
			)
			is_end: bool = False
			if response is None:
				raise HTTPException(
					status_code=500, detail="Failed to get OpenAI response"
				)
			async for chunk in response:
				is_end = chunk.choices[0].finish_reason == "stop"
				content: str | None = chunk.choices[0].delta.content
				if not content:
					content = ""
				assistant_text += content
				yield ChatResponse(
					user_id=user_id,
					conversation_id=conversation_id,
					content=content,
					is_end=is_end,
				).model_dump_json() + "\n"

		except openai.RateLimitError as e:
			for error_msg in handle_openai_status_error(e, user_id, conversation_id):
				yield str(error_msg)

		except openai.AuthenticationError as e:
			for error_msg in handle_openai_status_error(e, user_id, conversation_id):
				yield str(error_msg)

		except openai.APIStatusError as e:
			for error_msg in handle_openai_status_error(e, user_id, conversation_id):
				yield str(error_msg)

		except openai.APIError as e:
			raise HTTPException(status_code=500, detail=str(e.message))

		except Exception as e:
			raise HTTPException(status_code=400, detail=str(e))

		finally:
			if assistant_text:
				try:
					await asyncio.to_thread(
						store.add_transcript_entries,
						conversation_id,
						[TranscriptEntry(role="assistant", content=assistant_text)],
					)
				except Exception:
					logger.exception(
						"Failed to save assistant message for conversation %s",
						conversation_id,
					)

	return StreamingResponse(
		event_stream_json_async(), media_type="application/x-ndjson"
	)
