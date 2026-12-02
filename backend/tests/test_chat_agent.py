import asyncio
import json
from datetime import UTC, datetime

import pytest
from agents import RunConfig
from agents.testing import ScriptedModel, assistant_message, function_call
from agents.tool_context import ToolContext

from app.agents import chat_agent
from app.agents.tools import random_tools, time_tools
from app.agents.chat_agent import (
	AgentTextDelta,
	AgentToolFinished,
	AgentToolStarted,
	build_chat_agent,
	stream_agent_events,
)
from app.api.v1.endpoints import chat


async def _collect_events(events):
	return [event async for event in events]


def test_format_local_time_converts_to_the_requested_zone():
	moment = datetime(2026, 1, 15, 17, 30, tzinfo=UTC)

	result = time_tools.format_local_time("America/New_York", moment)

	assert result == "2026-01-15 12:30:00 EST (-0500)"


def test_format_local_time_treats_naive_datetimes_as_utc():
	moment = datetime(2026, 1, 15, 17, 30)

	result = time_tools.format_local_time("UTC", moment)

	assert result == "2026-01-15 17:30:00 UTC (+0000)"


def test_get_local_time_returns_a_readable_error_for_unknown_zones():
	arguments = json.dumps({"timezone": "Mars/Olympus"})
	context = ToolContext(
		None,
		tool_name="get_local_time",
		tool_call_id="call-1",
		tool_arguments=arguments,
		run_config=RunConfig(tracing_disabled=True),
	)

	result = asyncio.run(
		time_tools.get_local_time.on_invoke_tool(context, arguments)
	)

	assert "Unknown time zone 'Mars/Olympus'" in result


def test_get_local_time_rejects_non_iana_time_zone_keys():
	arguments = json.dumps({"timezone": "/etc/passwd"})
	context = ToolContext(
		None,
		tool_name="get_local_time",
		tool_call_id="call-1",
		tool_arguments=arguments,
		run_config=RunConfig(tracing_disabled=True),
	)

	result = asyncio.run(
		time_tools.get_local_time.on_invoke_tool(context, arguments)
	)

	assert "Unknown time zone '/etc/passwd'" in result


def test_pick_random_integer_stays_inside_the_inclusive_range(monkeypatch):
	monkeypatch.setattr(random_tools.secrets, "randbelow", lambda upper: 0)

	assert random_tools.pick_random_integer(3, 7) == 3

	monkeypatch.setattr(random_tools.secrets, "randbelow", lambda upper: upper - 1)

	assert random_tools.pick_random_integer(3, 7) == 7


def test_pick_random_integer_asks_for_every_value_in_the_range(monkeypatch):
	upper_bounds: list[int] = []

	def fake_randbelow(upper: int) -> int:
		upper_bounds.append(upper)
		return 0

	monkeypatch.setattr(random_tools.secrets, "randbelow", fake_randbelow)

	random_tools.pick_random_integer(3, 7)

	assert upper_bounds == [5]


def test_pick_random_integer_rejects_an_inverted_range():
	with pytest.raises(ValueError, match="must not exceed"):
		random_tools.pick_random_integer(6, 1)


def _random_number_context(arguments: str) -> ToolContext:
	return ToolContext(
		None,
		tool_name="random_number",
		tool_call_id="call-1",
		tool_arguments=arguments,
		run_config=RunConfig(tracing_disabled=True),
	)


def test_random_number_rolls_a_die(monkeypatch):
	monkeypatch.setattr(random_tools.secrets, "randbelow", lambda upper: 2)
	arguments = json.dumps({"minimum": 1, "maximum": 6})

	result = asyncio.run(
		random_tools.random_number.on_invoke_tool(
			_random_number_context(arguments), arguments
		)
	)

	assert result == "3"


def test_random_number_returns_a_readable_error_for_an_inverted_range():
	arguments = json.dumps({"minimum": 6, "maximum": 1})

	result = asyncio.run(
		random_tools.random_number.on_invoke_tool(
			_random_number_context(arguments), arguments
		)
	)

	assert "Invalid range" in result
	assert "minimum (6) must not exceed maximum (1)" in result


def test_build_chat_agent_registers_the_available_tools():
	agent = build_chat_agent(model=ScriptedModel([]))

	assert agent.tools == [time_tools.get_local_time, random_tools.random_number]
	assert agent.instructions == chat_agent.INSTRUCTIONS


def test_agent_tools_endpoint_lists_registered_tools(client):
	response = client.get("/chat/agent/tools")

	assert response.status_code == 200
	assert response.json() == [
		{
			"name": "get_local_time",
			"description": time_tools.get_local_time.description,
		},
		{
			"name": "random_number",
			"description": random_tools.random_number.description,
		},
	]


def test_stream_agent_events_runs_a_tool_and_reports_its_result(monkeypatch):
	monkeypatch.setattr(
		time_tools,
		"utc_now",
		lambda: datetime(2026, 1, 15, 17, 30, tzinfo=UTC),
	)

	model = ScriptedModel(
		[
			[
				function_call(
					"get_local_time",
					{"timezone": "America/New_York"},
					call_id="call-1",
				)
			],
			[assistant_message("It is 12:30 PM in New York.")],
		]
	)
	agent = build_chat_agent(model=model)

	events = asyncio.run(
		_collect_events(
			stream_agent_events(
				agent=agent,
				messages=[{"role": "user", "content": "What time is it in New York?"}],
			)
		)
	)

	assert events == [
		AgentToolStarted(tool_name="get_local_time", call_id="call-1"),
		AgentToolFinished(tool_name="get_local_time", call_id="call-1"),
		AgentTextDelta(text="It is 12:30 PM in New York."),
	]

	# The real tool ran and its output was sent back to the model.
	tool_output = model.last_call.input[-1]
	assert tool_output["type"] == "function_call_output"
	assert tool_output["output"] == "2026-01-15 12:30:00 EST (-0500)"
	model.assert_complete()


def test_stream_agent_events_rolls_a_die(monkeypatch):
	monkeypatch.setattr(random_tools.secrets, "randbelow", lambda upper: 2)

	model = ScriptedModel(
		[
			[
				function_call(
					"random_number",
					{"minimum": 1, "maximum": 6},
					call_id="call-1",
				)
			],
			[assistant_message("You rolled a 3.")],
		]
	)
	agent = build_chat_agent(model=model)

	events = asyncio.run(
		_collect_events(
			stream_agent_events(
				agent=agent, messages=[{"role": "user", "content": "Roll a d6."}]
			)
		)
	)

	assert events == [
		AgentToolStarted(tool_name="random_number", call_id="call-1"),
		AgentToolFinished(tool_name="random_number", call_id="call-1"),
		AgentTextDelta(text="You rolled a 3."),
	]

	tool_output = model.last_call.input[-1]
	assert tool_output["type"] == "function_call_output"
	assert tool_output["output"] == "3"
	model.assert_complete()


def test_agent_chat_streams_tool_progress_then_the_answer(authed_client, monkeypatch):
	async def fake_stream_agent_events(*, agent, messages):
		assert agent is not None
		assert messages == [{"role": "user", "content": "What time is it?"}]
		yield AgentToolStarted(tool_name="get_local_time", call_id="call-1")
		yield AgentToolFinished(tool_name="get_local_time", call_id="call-1")
		yield AgentTextDelta(text="It is noon.")
		yield AgentTextDelta(text=" Enjoy your day.")

	monkeypatch.setattr(chat, "build_chat_agent", lambda **kwargs: object())
	monkeypatch.setattr(chat, "stream_agent_events", fake_stream_agent_events)

	response = authed_client.post(
		"/chat",
		json={"message": "What time is it?", "agent": True},
	)

	assert response.status_code == 200
	assert response.headers["content-type"].startswith("application/x-ndjson")

	events = [json.loads(line) for line in response.text.strip().splitlines()]
	assert events[0]["event"] == "tool_start"
	assert events[0]["tool_name"] == "get_local_time"
	assert events[0]["tool_call_id"] == "call-1"
	assert events[0]["content"] == ""
	assert events[0]["is_end"] is False

	assert events[1]["event"] == "tool_end"
	assert events[1]["tool_name"] == "get_local_time"

	assert [event["content"] for event in events[2:4]] == ["It is noon.", " Enjoy your day."]
	assert all(event["event"] == "message" for event in events[2:4])
	assert all(event["user_id"] == "test-user" for event in events)

	assert events[-1]["event"] == "done"
	assert events[-1]["is_end"] is True
	conversation_id = events[0]["conversation_id"]
	assert conversation_id

	# Replaying the saved conversation shows the tool activity in order.
	detail = authed_client.get(f"/chat/conversations/{conversation_id}")
	assert detail.status_code == 200
	messages = detail.json()["messages"]
	assert [message["role"] for message in messages] == [
		"user",
		"tool",
		"assistant",
	]
	assert messages[0]["content"] == "What time is it?"
	assert messages[1]["tool_name"] == "get_local_time"
	assert messages[1]["tool_call_id"] == "call-1"
	assert messages[1]["tool_status"] == "done"
	assert messages[2]["content"] == "It is noon. Enjoy your day."


def test_agent_chat_endpoint_runs_the_tool_without_a_live_model(
	authed_client, monkeypatch
):
	monkeypatch.setattr(
		time_tools,
		"utc_now",
		lambda: datetime(2026, 1, 15, 17, 30, tzinfo=UTC),
	)

	model = ScriptedModel(
		[
			[
				function_call(
					"get_local_time",
					{"timezone": "America/New_York"},
					call_id="call-1",
				)
			],
			[assistant_message("It is 12:30 PM in New York.")],
		]
	)
	monkeypatch.setattr(
		chat,
		"build_chat_agent",
		lambda **kwargs: build_chat_agent(model=model),
	)

	response = authed_client.post(
		"/chat",
		json={"message": "What time is it in New York?", "agent": True},
	)

	events = [json.loads(line) for line in response.text.strip().splitlines()]
	assert [event["event"] for event in events] == [
		"tool_start",
		"tool_end",
		"message",
		"done",
	]
	assert events[0]["tool_name"] == "get_local_time"
	assert events[0]["tool_call_id"] == "call-1"
	assert events[2]["content"] == "It is 12:30 PM in New York."
	assert events[-1]["is_end"] is True

	# The endpoint streamed the real tool's result back through the SDK.
	assert "2026-01-15 12:30:00 EST (-0500)" in model.last_call.input[-1]["output"]
	model.assert_complete()


def test_agent_transcript_is_saved_when_the_stream_closes_early(store, monkeypatch):
	conversation = store.create_conversation("user-a", "Interrupted")

	async def fake_stream_agent_events(*, agent, messages):
		yield AgentToolStarted(tool_name="get_local_time", call_id="call-1")
		yield AgentToolFinished(tool_name="get_local_time", call_id="call-1")
		yield AgentTextDelta(text="Never delivered")

	monkeypatch.setattr(chat, "build_chat_agent", lambda **kwargs: object())
	monkeypatch.setattr(chat, "stream_agent_events", fake_stream_agent_events)

	async def consume_one_event_and_close():
		stream = chat.stream_agent_ndjson(
			messages=[{"role": "user", "content": "What time is it?"}],
			user_id="user-a",
			conversation_id=conversation.id,
			store=store,
		)
		await stream.__anext__()  # tool_start
		await stream.aclose()

	asyncio.run(consume_one_event_and_close())

	# The client walked away after tool_start, but the tool activity still made
	# it into the saved transcript.
	messages = store.list_messages("user-a", conversation.id)
	assert [message.role for message in messages] == ["tool"]
	assert messages[0].tool_name == "get_local_time"
	assert messages[0].tool_status == "done"


def test_agent_chat_reports_failures_in_band(authed_client, monkeypatch):
	async def failing_stream_agent_events(*, agent, messages):
		raise RuntimeError("provider unavailable")
		yield  # pragma: no cover - makes this function an async generator

	monkeypatch.setattr(chat, "build_chat_agent", lambda **kwargs: object())
	monkeypatch.setattr(chat, "stream_agent_events", failing_stream_agent_events)

	response = authed_client.post(
		"/chat",
		json={"message": "Hello", "agent": True},
	)

	events = [json.loads(line) for line in response.text.strip().splitlines()]
	assert len(events) == 1
	assert events[0]["event"] == "error"
	assert events[0]["is_end"] is True
	assert "provider unavailable" not in events[0]["content"]
