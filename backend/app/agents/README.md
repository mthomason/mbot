# Agent example

The chat endpoint has an opt-in [OpenAI Agents SDK](https://github.com/openai/openai-agents-python)
path that demonstrates a tool call without changing the default
provider-compatible chat flow.

Send `"agent": true` in the `POST /chat` body to opt in:

```json
{ "message": "What time is it in New York?", "agent": true }
```

The Svelte chat window enables this with the **Use agent example (tool use)**
checkbox. The default request (no `agent` field) still uses the original
Chat Completions path.

## How the pieces fit

| File | Responsibility |
| --- | --- |
| `backend/app/agents/chat_agent.py` | Agent definition, instructions, explicit tool registration, SDK runner invocation, and normalization of SDK events into a small event vocabulary. |
| `backend/app/agents/tools/` | Tool implementations grouped by purpose. Each tool is a typed function with a description the model can read. |
| `backend/app/storage/conversations.py` | SQLite conversation store. Agent text and tool activity are saved as transcript rows for replay. |
| `backend/app/api/v1/endpoints/chat.py` | Firebase authentication, request validation, conversation history, and translation of agent events into the NDJSON stream. |
| `backend/app/api/v1/endpoints/conversations.py` | Saved-conversation list, detail, and delete endpoints. |
| `frontend/src/lib/ChatStreamParser.ts` | Parses NDJSON records, including records split across network chunks. |
| `frontend/src/lib/ChatState.ts` | Pure chat-state transitions (messages and tool activity). |
| `frontend/src/stores/chat.store.ts` | Svelte store wrapper around the state transitions. |
| `frontend/src/components/ChatWindow.svelte` | Renders messages and tool activity; contains no stream parsing. |

The endpoint and UI are generic: they display whatever tool name the SDK
reports, so a new tool does not require HTTP or Svelte changes.

Prior turns are loaded from the conversation store and passed to
`stream_agent_events(agent, messages)`; the Agent's `instructions` supply the
system prompt. Tool start/end events are saved as transcript rows, so reopening
a saved chat replays the tool activity. Tool rows are replay-only and are not
sent back to the model.

The checkbox is all-or-nothing: enabling it lets the agent use every registered
tool. The UI fetches `GET /chat/agent/tools` (public capability metadata) to
show that list, so registering a tool also updates what the checkbox explains.

## History and replay

Conversation history is owned by the chat endpoint and the storage layer, not
by this module. For a resumed chat, the endpoint loads the last user/assistant
rows and passes them as `messages` to `stream_agent_events`. The Agent's
`instructions` supply the system prompt, so callers do not add one.

Tool activity is saved for replay:

- The endpoint turns `tool_start` / `tool_end` events into one `role='tool'`
  row, with `tool_status` moving from `running` to `done`.
- Assistant text between tools is buffered and flushed, so the saved order
  (`assistant`, `tool`, `assistant`) matches the live stream.
- Tool rows are replay-only; they are not sent back to the model on later
  turns.

If the client disconnects mid-run, the endpoint still saves the accumulated
transcript. The schema, ownership rules, and extension recipes are in the
[storage guide](../storage/README.md).

## Registered tools

| Tool | Purpose |
| --- | --- |
| `get_local_time` | Current local time for an IANA time zone. |
| `random_number` | Random integer between two inclusive bounds. Used for dice rolls, coin flips, and "random number between x and y" requests. |

## Adding another tool

`get_local_time` is the reference implementation. Add another tool by
implementing it, testing it, and registering it with the agent.

### 1. Implement the tool

Create a module under `backend/app/agents/tools/`, grouped with related tools.
Keep the logic in a plain function so it is easy to test, then wrap it with
`@function_tool` for the model:

```python
# backend/app/agents/tools/math_tools.py

from agents import function_tool


def add_numbers_impl(left: float, right: float) -> float:
	return left + right


@function_tool
def add_numbers(left: float, right: float) -> float:
	"""Add two numbers.

	Args:
		left: The first number.
		right: The second number.
	"""
	return add_numbers_impl(left, right)
```

The function name becomes the tool name, the type hints become the JSON schema,
and the docstring becomes the description shown to the model. Give the tool a
clear description so the model knows when to call it.

Tool errors should be returned as readable strings (as `get_local_time` does
for an unknown time zone) rather than raised, so the model can recover.

### 2. Test it

Test the plain function without FastAPI or a model:

```python
# backend/tests/test_math_tools.py

from app.agents.tools.math_tools import add_numbers_impl


def test_add_numbers():
	assert add_numbers_impl(2, 3) == 5
```

The existing `backend/tests/test_chat_agent.py` shows how to exercise the full
SDK loop with `ScriptedModel` and the real tool. Use that pattern when a tool
needs an end-to-end assertion.

### 3. Register it

Add the tool to `CHAT_AGENT_TOOLS` in `backend/app/agents/chat_agent.py`:

```python
from app.agents.tools.math_tools import add_numbers

CHAT_AGENT_TOOLS = [
	get_local_time,
	add_numbers,
]
```

That is the whole change. The endpoint already translates the SDK's
`tool_called` and `tool_output` events into `tool_start` / `tool_end` NDJSON
records, and the Svelte UI already renders any tool name with a running and
completed state. The tool also appears automatically in the checkbox's
registered-tool list.

## NDJSON records

Each line is one JSON object. The fields used by the UI are:

| `event` | Meaning | Fields |
| --- | --- | --- |
| `message` | Assistant text chunk | `content`, `is_end` |
| `tool_start` | A tool call is about to run | `tool_name`, `tool_call_id` |
| `tool_end` | A tool call finished | `tool_name`, `tool_call_id` |
| `done` | The run is complete | `is_end` |
| `error` | The run failed after streaming started | `content`, `is_end` |

Every record also includes `user_id` and `conversation_id`. The client adopts
the server-created id from the first record so a new chat can be resumed.
