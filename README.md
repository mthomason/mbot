# mbot: For Svelte and FastAPI Chat with OpenAI

[![CI](https://github.com/mthomason/mbot/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/mthomason/mbot/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

## Overview

**mbot** is an open-source starter project for building AI-powered chatbot applications. Combining a modern tech stack of **Svelte** for the frontend and **FastAPI** for the backend, it provides Firebase authentication and integrates seamlessly with OpenAI APIs.  It should work with any of the major AI providers.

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
- [OpenAI-Python](https://github.com/openai/openai-python) for chat completions (_works with other services like Google Gemini_)
- [OpenAI Agents SDK](https://github.com/openai/openai-agents-python) for the opt-in tool-using agent example

This project is designed for:

- **AI startup enthusiasts** building chat applications.
- **Developers** exploring Svelte and FastAPI.
- **Hobbyists** experimenting with OpenAI's GPT models.

## Features

- Modern Frontend: Built with SvelteKit for reactive UI.
- FastAPI Backend: Async API integration with OpenAI.
- Secure Authentication: Firebase for user authentication.
- Saved Chat History: Per-user conversations persisted in SQLite, with resume,
  delete, and tool-activity replay.
- Opt-in Agent Example: Toggle a tool-using agent built with the OpenAI Agents SDK.
- Boilerplate for AI Apps: A great foundation for interactive AI chat solutions.

## Demo

<img src="docs/assets/images/mbot_preview.gif" alt="mbot Demo" width="220">

## Table of Contents

1. [Features](#features)
2. [Getting Started](#getting-started)
3. [Project Structure](#project-structure)
4. [Environment Variables](#environment-variables)
5. [Running the Project](#running-the-project)
6. [Testing](#testing)
7. [Authentication](#authentication)
8. [Chat History](#chat-history)
9. [Agent Example](#agent-example)
10. [Contributing](#contributing)
11. [License](#license)

## Getting Started

### Prerequisites

1. Node.js
    Install from [Node.js official site](https://nodejs.org).
2. Python
    Install from [Python's official site](https://www.python.org).
3. Firebase Project
    Create a Firebase project for authentication (free tier is sufficient).
4. OpenAI API Key
    Obtain an API key from [OpenAI's platform](https://platform.openai.com).

### Installation

#### 1. Clone the Repository

```bash
git clone https://github.com/mthomason/mbot.git
cd mbot
```

#### 2. Set Up the Backend

```bash
cd backend
python -m venv venv
source venv/bin/activate (On Windows: venv\Scripts\activate)
pip install -r ../requirements.txt
```

Alternatively, you can install the `.venv` in the projects root directory

```bash
python -m venv .venv
source .venv/bin/activate (On Windows: .venv\Scripts\activate)
pip install requirements.txt
```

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

### Step 1: Backend Environment Variables

To configure your *backend* environment variables, create a `.env` file in the *__root__ directory* of the project with the following structure:

```bash
# Used for Firebase authentication
GOOGLE_PROJECT_ID_MBOT=my-firebase-project-id 

# Used for OpenAI services
OPENAI_API_KEY_MBOT=sk-xxxxxxxxxxxxxxxxxxxx
```

- **GOOGLE_PROJECT_ID_MBOT**: Your Firebase project ID, used for authentication.
- **OPENAI_API_KEY_MBOT**: Your API key for OpenAI services. Remember that usage may incur costs.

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

## Running the Project

This project was developed using Visual Studio Code as the IDE and includes a pre-configured launch profile for a seamless startup experience.

The recommended way to run the application is by using the provided "Launch mbot (client and server)" debug configuration. The configuration file, `launch.json`, is included in the `.vscode` folder.

To run the project:

1. Open the project root in VSCode.
2. After you've created the `venv` virtual environment, VS Code should automatically detect it and ask if you want to use it for the workspace. Click "Yes" to accept.
3. If you are not prompted, you can manually select the interpreter by opening the Command Palette (`Ctrl+Shift+P` or `Cmd+Shift+P`) and typing "Python: Select Interpreter". Choose the interpreter located in the `venv/bin` (or `venv\Scripts` on Windows) directory.
4. Navigate to the "Run and Debug" view (usually in the left-hand sidebar).
5. Select the `Launch mbot (client and server)` configuration from the dropdown menu.
6. Press F5 or click the green play button to start both the frontend and backend servers.

Alternatively, you can run the components manually:

### Backend

```bash
cd backend
source venv/bin/activate
uvicorn main:fastapi_app --reload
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

Chats are saved per authenticated user. The conversation list on the **Chat**
page shows saved chats newest first. Selecting one reloads its transcript and
continues it, so follow-up questions include prior turns as context. The delete
button removes the conversation and its messages.

- **Storage**: SQLite (`backend/data/mbot.sqlite3` by default). The store uses
  WAL mode and creates its schema on startup.
- **Ownership**: every request is scoped to the Firebase uid from the verified
  ID token. A conversation that belongs to another user returns **404**, not
  **403**, so its existence is not revealed.
- **Context**: the last 20 conversational messages are sent to the model. Tool
  activity is stored for replay but is not sent to the model.
- **Replay**: tool calls appear in saved transcripts with their finished state.
- **Resilience**: turns on the same conversation are serialized, client
  disconnects still persist partial answers and tool activity, and provider
  failures are reported in-band as an `error` stream record.
- **Links**: the selected chat is reflected as `?conversation=<id>` on `/chat`,
  so refresh and pasted links reopen the same conversation.

| Endpoint | Purpose |
| --- | --- |
| `POST /chat` | Stream a reply. Send `conversation_id` to resume; omit it to create a new chat. |
| `GET /chat/conversations` | List the current user's conversations (newest first). |
| `GET /chat/conversations/{id}` | Load one conversation and its transcript. |
| `DELETE /chat/conversations/{id}` | Delete a conversation and its messages. |

All endpoints require `Authorization: Bearer <firebase-id-token>`. The
`POST /chat` response records include `conversation_id` so the client can adopt
a server-created chat.

The history UI reuses the same chat layers as the live stream: `ChatClient`
fetches the conversation, `ChatState.hydrateChatState` rebuilds the entries
(including tool rows), and `ChatWindow` renders them. See
[`AGENTS.md`](https://github.com/mthomason/mbot/blob/master/AGENTS.md) for the
maintenance notes.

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
