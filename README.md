# mbot: For Svelte and FastAPI Chat with OpenAI

[![CI](https://github.com/mthomason/mbot/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/mthomason/mbot/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

## Overview

**mbot** is an open-source starter project for building AI-powered chatbot applications. Combining a modern tech stack of **Svelte** for the frontend and **FastAPI** for the backend, it provides Firebase authentication and works with any provider that exposes an OpenAI-compatible Chat Completions API. That includes OpenAI, DeepSeek, Google Gemini, and 100+ other services — switching providers means changing the base URL, API key, and model name, not the application code.

This project currently uses the following tools and packages on the frontend:

- [Typescript](https://www.typescriptlang.org/docs/) for programming the frontend
- [SvelteKit](https://svelte.dev/docs/kit/introduction) v3 for routing
- [Skeleton](https://www.skeleton.dev/) v4 for theming and components
- [Tailwind CSS](https://tailwindcss.com/) v4 for style
- [Firebase](https://firebase.google.com/docs/auth) for authentication
- [Vite](https://vite.dev/) v8 for building

The backend is build using the following:

- [Python3](https://docs.python.org/3.13/) for the backend
- [FastAPI](https://fastapi.tiangolo.com/) for backend server
- [OpenAI-Python](https://github.com/openai/openai-python) for chat completions against any OpenAI-compatible provider (OpenAI, DeepSeek, Google Gemini, and others)
- [OpenAI Agents SDK](https://github.com/openai/openai-agents-python) for the opt-in tool-using agent example

This project is designed for:

- **AI startup enthusiasts** building chat applications.
- **Developers** exploring Svelte and FastAPI.
- **Hobbyists** experimenting with OpenAI-compatible chat models.

## Quick Start

The fastest path is to paste the prompt below into an AI coding agent that can
run commands in your terminal. It performs the mechanical setup, stops for the
credentials only you can provide, and finishes on the app's setup page.

```text
Set up the mbot starter project and get it running locally.

Goal: a fresh clone with the backend on http://localhost:8000, the frontend on
http://localhost:5173, the backend tests and frontend unit checks green, and
http://localhost:5173/setup open so I can finish the credential steps.

Rules:
- Never use sudo, install system packages, or run curl | bash.
- Never delete or overwrite a non-empty directory.
- Never print, log, or commit API keys. Do not weaken authentication or CORS.
- If a prerequisite is missing or the wrong version, stop and tell me.

Steps:
1. Check `node --version` and `python3 --version`. This project targets Node 22+
   and Python 3.13. Report mismatches; do not install them yourself.
2. Ask me where to clone if it is not obvious, then clone
   https://github.com/mthomason/mbot.git into a new directory and cd into it.
3. From the repository root:
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements-dev.txt
4. Install the frontend:
   cd frontend && npm install && cd ..
5. Copy the environment templates and leave the placeholders in place:
   cp .env.example .env
   cp frontend/.env.example frontend/.env
6. Run the checks and fix only setup problems:
   cd backend && python -m pytest -q && cd ..
   cd frontend && npm run check && npm run test:unit && cd ..
7. Start both servers in the background:
   cd backend && python -m uvicorn main:fastapi_app --reload --env-file ../.env
   cd frontend && npm run dev
   Wait for http://127.0.0.1:8000/health to report {"status":"ok"} and for
   http://localhost:5173 to respond.
8. Open http://localhost:5173/setup. It lists every missing value and the
   console steps.

Credentials (ask me; never invent them):
- OPENAI_API_KEY_MBOT: a key for my model provider. Any OpenAI-compatible
  service works, including OpenAI, DeepSeek, and Google Gemini. Usage may incur
  costs. For a non-OpenAI provider, also set OPENAI_BASE_URL_MBOT and
  AI_MODEL_CHAT_FAST. Examples: DeepSeek uses
  https://api.deepseek.com/v1 with deepseek-chat; Google Gemini uses
  https://generativelanguage.googleapis.com/v1beta/openai/ with a Gemini model.
- Firebase: create a project at https://console.firebase.google.com, enable
  Google sign-in, add a Web app, and copy its config. VITE_FIREBASE_PROJECT_ID
  must equal GOOGLE_PROJECT_ID_MBOT.
If I provide values, write them into .env and frontend/.env. Never echo the
provider API key. If I do not have them, stop and tell me which steps remain.

After editing an .env file, restart the affected server and recheck /setup.

Report back with both URLs, which checks are complete, and exactly what I still
need to do.
```

## Features

- Modern Frontend: Built with SvelteKit for reactive UI.
- FastAPI Backend: Async API integration with OpenAI-compatible services.
- Provider-Flexible: Any OpenAI-compatible Chat Completions API works; change
  the base URL, key, and model to switch providers.
- Secure Authentication: Firebase for user authentication.
- Saved Chat History: Per-user conversations persisted in SQLite, with resume,
  delete, deep links, and tool-activity replay.
- Opt-in Agent Example: Toggle a tool-using agent built with the OpenAI Agents SDK.
- Boilerplate for AI Apps: A great foundation for interactive AI chat solutions.

## Demo

<img src="docs/assets/images/mbot_preview.gif" alt="mbot Demo" width="220">

## Table of Contents

1. [Quick Start](#quick-start)
2. [Features](#features)
3. [Getting Started](#getting-started)
4. [Project Structure](#project-structure)
5. [Environment Variables](#environment-variables)
6. [Running the Project](#running-the-project)
7. [Testing](#testing)
8. [Authentication](#authentication)
9. [Chat History](#chat-history)
10. [Agent Example](#agent-example)
11. [Contributing](#contributing)
12. [License](#license)

## Getting Started

### Prerequisites

1. Node.js
    Install from [Node.js official site](https://nodejs.org).
2. Python
    Install from [Python's official site](https://www.python.org).
3. Firebase Project
    Create a Firebase project for authentication (free tier is sufficient).
4. Model Provider API Key
    Obtain a key from [OpenAI's platform](https://platform.openai.com) or
    another OpenAI-compatible provider, such as DeepSeek or Google Gemini.

### Installation

#### 1. Clone the Repository

```bash
git clone https://github.com/mthomason/mbot.git
cd mbot
```

#### 2. Set Up the Backend

From the repository root:

```bash
python3 -m venv .venv
source .venv/bin/activate          # On Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
```

`requirements-dev.txt` installs the runtime dependencies plus the test tools
used by CI.

#### 3. Set Up the Frontend

```bash
cd frontend
npm install
```

#### 4. Add your Environment Variables

See [Environment Variables](#environment-variables)

#### 5. Run the project (see Running the Project)

## Project Structure

```bash
frontend/              # SvelteKit app for the UI
backend/               # FastAPI app for APIs
backend/app/           # FastAPI endpoints and logic
backend/app/agents/    # Opt-in Agents SDK example, tools, and tests guide
backend/app/storage/   # SQLite conversation store
backend/data/          # Local SQLite database (gitignored)
backend/mserv/         # Backend utilities and config
electron/              # Optional Electron app (if applicable)
docs/                  # Documentation files
```

## Environment Variables

Copy `.env.example` to `.env` in the repo root and `frontend/.env.example` to
`frontend/.env`, then fill in the values below.

The backend reads only process environment variables. The VS Code launch
configuration loads the root `.env`; when starting uvicorn from a shell, pass
`--env-file ../.env` from the `backend/` directory. Values copied straight from
the examples are treated as placeholders, and the running app's `/setup` page
lists exactly what is still missing.

In development, `/setup` can also prepare copy/downloadable `.env` files; those
values stay in your browser and are never sent to a server. A dismissible banner
appears in the app when only the backend configuration is incomplete.

### Step 1: Backend Environment Variables

To configure your *backend* environment variables, create a `.env` file in the *__root__ directory* of the project with the following structure:

```bash
# Used for Firebase authentication
GOOGLE_PROJECT_ID_MBOT=my-firebase-project-id

# Key for your model provider (OpenAI or any OpenAI-compatible service)
OPENAI_API_KEY_MBOT=sk-xxxxxxxxxxxxxxxxxxxx

# Optional: non-OpenAI provider base URL and model
# OPENAI_BASE_URL_MBOT=https://api.deepseek.com/v1
# AI_MODEL_CHAT_FAST=deepseek-chat
```

- **GOOGLE_PROJECT_ID_MBOT**: Your Firebase project ID, used for authentication.
- **OPENAI_API_KEY_MBOT**: Your API key for the model provider. Any
  OpenAI-compatible service works; remember that usage may incur costs.
- **OPENAI_BASE_URL_MBOT**: Optional. Leave it empty for OpenAI. For another
  provider, use its OpenAI-compatible base URL — for example DeepSeek's
  `https://api.deepseek.com/v1` or Gemini's
  `https://generativelanguage.googleapis.com/v1beta/openai/`.
- **AI_MODEL_CHAT_FAST**: The provider's model ID, such as `gpt-4o-mini`,
  `deepseek-chat`, or a Gemini model. Check the provider's current model list.

Chat history is stored in SQLite. The default location is
`backend/data/mbot.sqlite3`, configured by
`appconfig.database_settings.sqlite.path` in `backend/config.json`. Set
`MBOT_SQLITE_PATH` to override it; a relative value is resolved from the
backend directory. The database file and its WAL files are gitignored.

### Step 2: Frontend Environment Variables

To configure the *frontend* environment variables, create a `.env` file in the *__`frontend`__ directory* of the project with the following structure:

```bash
# These values are given to you by Google when
#   You create a new Firebase project.
#   They will be in the form of a .JSON file.
#   It's your Firebase Project config information for auth.
VITE_FIREBASE_API_KEY=ABCDEFGHIJKLMNOPQRSTUVWXYZA-12345678901
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=my-firebase-project-id
VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=777777777777
VITE_FIREBASE_APP_ID=1:777777777777:web:3333333333333333333333
VITE_FIREBASE_MEASUREMENT_ID=G-ABCDEF7890
```

Note that `VITE_FIREBASE_PROJECT_ID` is the same value as `GOOGLE_PROJECT_ID_MBOT` in the backend.

### Provider compatibility

The default chat path and the opt-in agent both use the Chat Completions API
(the agent uses `OpenAIChatCompletionsModel`), so they work with any provider
that implements it. The agent example additionally needs tool-calling support.

Streaming granularity depends on the provider. OpenAI typically sends
token-sized deltas, while DeepSeek and some Gemini endpoints may send larger
chunks. The NDJSON stream and UI handle either; the difference is how smoothly
the text appears, not whether responses work.

Base URLs and model IDs change over time, so use the provider's documentation.

## Running the Project

This project was developed using Visual Studio Code as the IDE and includes a pre-configured launch profile for a seamless startup experience.

The recommended way to run the application is by using the provided "Launch mbot (client and server)" debug configuration. The configuration file, `launch.json`, is included in the `.vscode` folder.

To run the project:

1. Open the project root in VSCode.
2. After you've created the `.venv` virtual environment, VS Code should automatically detect it and ask if you want to use it for the workspace. Click "Yes" to accept.
3. If you are not prompted, you can manually select the interpreter by opening the Command Palette (`Ctrl+Shift+P` or `Cmd+Shift+P`) and typing "Python: Select Interpreter". Choose the interpreter located in the `.venv/bin` (or `.venv\Scripts` on Windows) directory.
4. Navigate to the "Run and Debug" view (usually in the left-hand sidebar).
5. Select the `Launch mbot (client and server)` configuration from the dropdown menu.
6. Press F5 or click the green play button to start both the frontend and backend servers.

Alternatively, you can run the components manually:

### Backend

```bash
source .venv/bin/activate
cd backend
python -m uvicorn main:fastapi_app --reload --env-file ../.env
```

### Frontend

```bash
cd frontend
npm run dev
```

## Testing

The `CI` workflow (`.github/workflows/ci.yml`) runs the checks below on every
push and pull request. You can run the same checks locally.

### Frontend

```bash
cd frontend
npm ci
npm run lint
npm run check          # svelte-check type checking
npm run test:unit      # Vitest unit tests
npm run build
npm test               # Playwright end-to-end tests
```

Playwright builds the app and starts a preview server on port 4173
automatically. If you do not have a `frontend/.env`, copy
`frontend/.env.example` first.

### Backend

```bash
pip install -r requirements-dev.txt
cd backend
python -m pytest
```

### Docs

The docs home page is generated from this README, so build it first:

```bash
bash scripts/build_docs_site.sh
cd docs && bundle exec jekyll build
```

### Security audits

```bash
cd frontend && npm audit --omit=dev --audit-level=high
pip-audit -r requirements.txt
cd docs && bundler-audit check --update
```

## Authentication

To use the chat functionality, you must be authenticated. This is a deliberate feature of this starter project to demonstrate how to protect routes and integrate authentication in a modern web application.

When you are signed out, the chat input and controls are disabled and the chat window shows a login prompt. Sign in with the **Login** button in the header or in that prompt to start chatting.

## Chat History

Chats are saved server-side for the signed-in user. The **Chat** page has a
history sidebar:

- **New chat** starts an empty conversation. A conversation is created on the
  first message, not when you click the button.
- **Selecting a chat** reloads its transcript and continues it, so follow-up
  messages include the saved turns as model context.
- **Delete** removes the conversation and its messages.
- **Deep links** use `?conversation=<id>`, so a reload or a shared link reopens
  the same chat.

The title comes from the first user message (whitespace collapsed and
truncated). Rename is not implemented yet; see
[Extending chat history](#extending-chat-history).

### How a turn works

```text
Browser -> POST /chat {message, conversation_id?} -> FastAPI
                                                     | verify Firebase token
                                                     | lock conversation
                                                     | read last 20 turns -> SQLite
                                                     | save user message -> SQLite
                                                     | call model
Browser <- NDJSON message/tool_start/tool_end ------+
                                                     | save assistant/tool rows -> SQLite
                                                     | release lock
```

1. The browser sends `POST /chat` with the prompt and, when resuming, a
   `conversation_id`.
2. The backend verifies the Firebase ID token and resolves the authenticated
   user id. It never accepts a user id from the request body.
3. For an existing conversation it checks ownership (a foreign id is a 404) and
   takes a per-conversation lock so two tabs cannot interleave turns.
4. It reads the most recent `MAX_HISTORY_MESSAGES` user/assistant rows, then
   saves the new user message.
5. It calls the model. The default path uses Chat Completions; `"agent": true`
   uses the Agents SDK. Records stream back as NDJSON.
6. It saves the assistant text and any tool activity, releases the lock, and
   finishes the response.

Every NDJSON record includes the `conversation_id`, so a new chat learns its id
from the first record and can resume it immediately.

### Data model

SQLite lives in `backend/data/mbot.sqlite3` by default.

| Table | Purpose | Key columns |
| --- | --- | --- |
| `conversations` | One row per chat | `id` (UUID), `user_id`, `title`, `created_at`, `updated_at` |
| `messages` | Ordered transcript rows | `id`, `conversation_id`, `role`, `content`, `tool_name`, `tool_call_id`, `tool_status`, `created_at` |

`role` is `user`, `assistant`, or `tool`. Tool rows have an empty `content` and
store the tool name, call id, and status; they render as the tool chips in the
UI. The full schema and method reference are in the
[storage guide](https://github.com/mthomason/mbot/blob/master/backend/app/storage/README.md).

### API

| Endpoint | Purpose |
| --- | --- |
| `POST /chat` | Stream a reply. Omit `conversation_id` to create a chat; send it to resume. |
| `GET /chat/conversations` | List the current user's chats, newest first. |
| `GET /chat/conversations/{id}` | Load one chat and its ordered transcript. |
| `DELETE /chat/conversations/{id}` | Delete a chat and its messages. |

All four require `Authorization: Bearer <firebase-id-token>`. A missing or
invalid token is a 401. A conversation owned by someone else is a 404, so its
existence is not revealed.

Example request and stream:

```http
POST /chat HTTP/1.1
Authorization: Bearer <token>
Content-Type: application/json

{"message": "What time is it?", "agent": true}
```

```json
{"user_id":"...","conversation_id":"7f...","event":"tool_start","tool_name":"get_local_time","tool_call_id":"call-1","content":"","is_end":false}
{"user_id":"...","conversation_id":"7f...","event":"tool_end","tool_name":"get_local_time","tool_call_id":"call-1","content":"","is_end":false}
{"user_id":"...","conversation_id":"7f...","event":"message","content":"It is noon.","is_end":true}
```

### Design choices

- **Model context:** only the last 20 user/assistant messages are sent to the
  model. Change `MAX_HISTORY_MESSAGES` in
  `backend/app/api/v1/endpoints/chat.py`. Tool rows are for replay and are not
  sent back to the model.
- **Persistence timing:** the user message is saved before the model call, so a
  provider failure still leaves a visible chat. Assistant/tool rows are written
  when the stream ends.
- **Disconnects:** transcript writes are shielded from client cancellation, so
  navigating away mid-answer still saves what was produced.
- **Failures:** once a stream has started, provider errors are reported in-band
  instead of being raised as HTTP exceptions; unexpected errors use an `error`
  record.
- **Concurrency:** a per-conversation `asyncio.Lock` serializes turns in one
  process. A multi-worker deployment should replace it with a shared lock or
  database-level turn sequencing.
- **Ownership:** every store method takes the authenticated `user_id` and scopes
  the SQL. Frontend gating is only a UX convenience; the backend is the security
  boundary.
- **Storage:** SQLite keeps the template dependency-free and easy to run. The
  store sits behind a small class so it can be replaced (for example with
  Postgres) without changing the endpoint contract.

### Code map

| Layer | File |
| --- | --- |
| Auth, validation, streaming, conversation orchestration | `backend/app/api/v1/endpoints/chat.py` |
| Conversation list/detail/delete API | `backend/app/api/v1/endpoints/conversations.py` |
| SQLite store and schema | `backend/app/storage/conversations.py` |
| Store guide and extension recipes | `backend/app/storage/README.md` |
| HTTP client and response mapping | `frontend/src/lib/ChatClient.ts` |
| Transcript hydration and pure state transitions | `frontend/src/lib/ChatState.ts` |
| Sidebar and URL selection | `frontend/src/routes/chat/+page.svelte`, `frontend/src/components/ConversationList.svelte` |
| Chat rendering and stream consumption | `frontend/src/components/ChatWindow.svelte` |

### Extending chat history

| Goal | Where to start |
| --- | --- |
| Change the context window | `MAX_HISTORY_MESSAGES` in `backend/app/api/v1/endpoints/chat.py` |
| Add a conversation field (rename, archive, pin) | Add a column in `backend/app/storage/conversations.py`, update the dataclass and API response, then the sidebar |
| Add an endpoint | `backend/app/api/v1/endpoints/conversations.py`; include the router in `backend/main.py` |
| Change the sidebar or replay UI | `frontend/src/routes/chat/+page.svelte`, `frontend/src/components/ConversationList.svelte`, `frontend/src/components/ChatWindow.svelte` |
| Change transcript hydration | `frontend/src/lib/ChatState.ts` (`hydrateChatState`) |
| Swap SQLite for another store | Keep the `ConversationStore` method contract and replace its implementation |
| Add pagination or search | Extend `list_conversations`; SQLite FTS5 is a good fit for search |

The [storage guide](https://github.com/mthomason/mbot/blob/master/backend/app/storage/README.md)
walks through the schema, ownership rules, migrations, and these extension
recipes in more detail.

### Production notes

SQLite and the in-process lock are appropriate for a starter/demo and a
single-process deployment. Before production:

- Move to a database with concurrent writers if you expect many simultaneous
  users.
- Replace the in-process turn lock with a shared lock or turn sequencing.
- Treat message content as sensitive: add encryption at rest, retention, and
  user export/deletion controls.
- Cache Firebase certificates instead of fetching them per request.

## Agent Example

The chat window includes an opt-in **Use agent example (tool use)** checkbox.
It sends `"agent": true` with the request and runs a small
[OpenAI Agents SDK](https://github.com/openai/openai-agents-python) agent with
`get_local_time` and `random_number` tools. The **Tools** page lists every
registered tool, because the option enables all of them. While a tool runs, the
UI shows a progress row, then the assistant's answer streams in as usual. Tool
activity is saved with the conversation, so it reappears when you reopen the
chat.

The default chat path is unchanged when the checkbox is off. The agent uses the
same `OPENAI_BASE_URL_MBOT` and model configuration as the regular chat path.
It uses `OpenAIChatCompletionsModel`, so it follows the provider selection
above; the provider must support tool calling for the agent example.

See [`backend/app/agents/README.md`](https://github.com/mthomason/mbot/blob/master/backend/app/agents/README.md)
for the module layout and a step-by-step guide to adding another tool. A new tool that
reuses the existing progress display only needs to be implemented, tested, and
added to `CHAT_AGENT_TOOLS`; the FastAPI endpoint and Svelte component already
handle it.

## Contributing

Contributions are welcome! Please fork the repo and submit a pull request. Before contributing, make sure to:

1. Write clear documentation for new features.
2. Follow the existing code style.

## License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.

## Webfront

- Website: [mbot.everydayapps.com](https://mbot.everydayapps.com)
- Documentation: [mbot-docs.everydayapps.com](https://mbot-docs.everydayapps.com)

## Hosting

The project publishes two GitHub Pages sites:

- **Marketing site** — <https://mbot.everydayapps.com>, from the
  [`mthomason/mbot-site`](https://github.com/mthomason/mbot-site) repository
  (Jekyll, built from `main`).
- **Documentation** — <https://mbot-docs.everydayapps.com>, built from this
  repository. The `Deploy docs` workflow renders this README as the home page
  and deploys `docs/` with GitHub Actions whenever it changes.

Both hostnames are CNAME records pointing at `mthomason.github.io`:
`mbot` and `mbot-docs` under `everydayapps.com`.
