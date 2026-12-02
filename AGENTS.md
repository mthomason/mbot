# AGENTS.md

Guidance for AI coding agents working in this repository. `README.md` is the
human-facing overview; this file focuses on how to navigate, change, and verify
the code.

## Project at a glance

**mbot** is a starter chatbot with a SvelteKit frontend and a FastAPI backend.
Chat requests are authenticated with Firebase ID tokens. Signed-in chats are
saved per user in SQLite so they can be resumed, replayed, or deleted. The
default chat path uses provider-compatible Chat Completions; an opt-in agent
example (`"agent": true`) uses the OpenAI Agents SDK with tool calling.

| Area | Stack |
| --- | --- |
| `frontend/` | SvelteKit, Svelte 5 (legacy component syntax), TypeScript, Tailwind CSS, Skeleton, Firebase Auth, Vite, Vitest, Playwright |
| `backend/` | Python 3.13, FastAPI, Pydantic, OpenAI Python SDK, OpenAI Agents SDK, pytest |
| `docs/` | Jekyll site. `docs/index.md` is generated from `README.md` |
| `scripts/` | `build_docs_site.sh` regenerates the docs home page |

## Setup and environment

The backend reads these variables at call time, so it starts without them and
reports missing values through `GET /setup/status`:

- Root `.env` (copy from `.env.example`): `OPENAI_API_KEY_MBOT`,
  `GOOGLE_PROJECT_ID_MBOT`, optional `OPENAI_BASE_URL_MBOT`, and
  `AI_MODEL_CHAT_FAST`.
- `frontend/.env` (copy from `frontend/.env.example`): the `VITE_FIREBASE_*`
  values from the Firebase project.

`OPENAI_API_KEY_MBOT` is the key for the model provider, not necessarily
OpenAI. Any OpenAI-compatible Chat Completions service works (OpenAI, DeepSeek,
Google Gemini, and many others). Leave `OPENAI_BASE_URL_MBOT` empty for OpenAI;
for another provider, set its OpenAI-compatible base URL and
`AI_MODEL_CHAT_FAST` to one of its model IDs.

The root `.env` is loaded by the VS Code launch configuration, or by
`uvicorn --env-file ../.env` from a shell. The app itself reads only process
environment variables and does not call `load_dotenv`. Values copied straight
from the examples are treated as placeholders.

```bash
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt

cd frontend && npm install
```

CI uses Node.js 26 and Python 3.13.

## Commands

Backend — run from `backend/` (the config path is relative):

```bash
python -m uvicorn main:fastapi_app --reload --env-file ../.env   # http://localhost:8000
python -m pytest -q
```

Frontend — run from `frontend/`:

```bash
npm run dev        # http://localhost:5173
npm run lint       # ESLint
npm run check      # svelte-check and TypeScript
npm run test:unit  # Vitest
npm run build      # production build
npm test           # Playwright; builds and serves on http://127.0.0.1:4173
```

Docs:

```bash
bash scripts/build_docs_site.sh
cd docs && bundle exec jekyll build
```

`.github/workflows/ci.yml` runs all of these checks (plus dependency audits and
a backend startup smoke test). Run the same commands before opening a PR.

## Where to make changes

| Change | Start here |
| --- | --- |
| Add a page or route | `frontend/src/routes/<name>/+page.svelte`; add it to `frontend/src/components/LeftNavBar.svelte` |
| Change chat rendering | `frontend/src/components/ChatWindow.svelte` |
| Change chat state transitions | `frontend/src/lib/ChatState.ts` |
| Change the NDJSON protocol | `backend/app/api/v1/endpoints/chat.py`, `frontend/src/lib/ChatStreamParser.ts` |
| Change how chat requests are sent | `frontend/src/lib/ChatClient.ts` |
| Change chat history storage | `backend/app/storage/conversations.py` |
| Change saved-conversation endpoints | `backend/app/api/v1/endpoints/conversations.py` |
| Change the history sidebar or replay | `frontend/src/routes/chat/+page.svelte`, `frontend/src/components/ConversationList.svelte` |
| Understand or extend the store | `backend/app/storage/README.md` |
| Change conversation URL/selection behavior | `frontend/src/routes/chat/+page.svelte` |
| Change how a saved transcript loads | `frontend/src/components/ChatWindow.svelte`, `frontend/src/lib/ChatClient.ts` |
| Change the model context window | `MAX_HISTORY_MESSAGES` in `backend/app/api/v1/endpoints/chat.py` |
| Add or change an API endpoint | `backend/app/api/v1/endpoints/`; routers are included in `backend/main.py` |
| Add an agent tool | `backend/app/agents/tools/`; register it in `CHAT_AGENT_TOOLS` in `backend/app/agents/chat_agent.py` |
| Change auth behavior | `frontend/src/stores/auth.store.ts`, `frontend/src/components/Login.svelte`, `backend/mserv/utilities/firebase_token_verifier.py` |
| Change setup detection or the setup page | `backend/app/api/v1/endpoints/setup.py`, `backend/mserv/settings.py`, `frontend/src/lib/setupStatus.ts`, `frontend/src/components/SetupPanel.svelte`, `frontend/src/components/SetupBanner.svelte` |
| Change server config/CORS | `backend/config.json`, `backend/mserv/mbot_config.py` |

## Architecture notes

### Backend

- `backend/main.py` builds the FastAPI app through the `MbotDelegate`
  singleton, loads `config.json`, adds CORS, and includes the chat and
  conversation routers.
- `POST /chat` requires `Authorization: Bearer <firebase-id-token>`. Missing or
  invalid tokens return **401**; never weaken this to make a frontend flow
  easier.
- The backend starts without credentials. `GET /setup/status` is public and
  reports each value as `missing`, `placeholder`, `set`, `default`, `invalid`,
  `ok`, or `error`, plus the public Firebase project id. It must never return,
  log, or mask a secret.
- `POST /chat` returns **503** with "Backend setup is incomplete. Open /setup
  for instructions." when the provider key or Firebase project id is missing.
  Auth is checked first, so a request without a bearer token is still 401.
- Both chat paths use Chat Completions (the agent uses
  `OpenAIChatCompletionsModel`), so provider selection is only the base URL,
  key, and model. Do not introduce OpenAI-only endpoints or assume token-sized
  streaming; some providers send larger text chunks.
- The frontend guards Firebase initialization behind the public config check:
  when any required `VITE_FIREBASE_*` value is missing or a placeholder, the
  layout renders `SetupPanel` instead of the app shell.
- `SetupPanel` can prepare copy/downloadable `.env` files, but only when
  `import.meta.env.DEV` or `VITE_E2E_AUTH_BYPASS=1`. The values never leave the
  browser, and production builds render templates only.
- `SetupBanner` checks the status once when the app shell mounts. It stays
  hidden when the fetch fails or the backend is complete, and it skips
  `/setup`.
- `BackendUnreachableError` from `ChatClient` is the only error that maps to
  the "Cannot reach the backend" chat message; parser and state errors keep
  their own messages.
- `parseBackendStatus` validates `/setup/status`; a malformed 200 is treated as
  unreachable instead of crashing the panel.
- The chat endpoint streams newline-delimited JSON (NDJSON) records. Agent
  events are translated into `tool_start` / `tool_end` records; see
  `backend/app/agents/README.md` for the full record table and the steps to add
  a tool.
- `backend/app/agents/` owns everything SDK-specific. Keep FastAPI concerns in
  the endpoint and provider-neutral events in the agent module.
- `backend/mserv/` contains configuration and the Firebase token verifier.
- `config.json` has a relative path, so run uvicorn and pytest from `backend/`.

### Chat history invariants

- `backend/app/storage/conversations.py` owns the schema, ownership scoping,
  row ordering, and model-context reads. Read
  [`backend/app/storage/README.md`](backend/app/storage/README.md) before
  changing the schema or adding a store method.
- Every data method on the store takes `user_id` and scopes the SQL. Foreign or
  missing conversations return 404 at the API layer; never add an unscoped read.
- `POST /chat` accepts an optional `conversation_id`. Ownership is checked
  before the response starts streaming, the user prompt is saved before the
  model call, and the assistant/tool transcript is saved after streaming. Every
  NDJSON record includes `conversation_id`.
- Model context is the last `MAX_HISTORY_MESSAGES` user/assistant rows. Tool
  rows exist for replay only and are excluded from model input.
- The store is synchronous: the streaming endpoint calls it through
  `asyncio.to_thread`, and the conversation CRUD endpoints are synchronous
  handlers so FastAPI runs them in its thread pool.
- Each turn holds an in-process `asyncio.Lock` keyed by conversation id, so two
  tabs cannot interleave history and replies. A multi-worker deployment needs a
  shared lock or database-level turn sequencing.
- Transcript writes are shielded from client cancellation: navigating away
  mid-stream still persists the accumulated tool/assistant rows. Provider
  failures after streaming starts are reported in-band instead of being raised
  as `HTTPException` (unexpected failures use an `error` record).
- The store is initialized in `MbotDelegate.lifespan`. Its path comes from
  `appconfig.database_settings.sqlite.path` in `config.json` (relative to the
  config file) and can be overridden with `MBOT_SQLITE_PATH`. The database and
  its WAL files are gitignored.
- Saved-conversation endpoints live in `conversations.py`. Every query is
  scoped by the verified Firebase uid; a conversation owned by someone else
  returns 404 rather than revealing that it exists.
- Schema changes use `SCHEMA_VERSION` and additive `if version < N:` branches
  in `ConversationStore.initialize`. Keep old branches so existing local
  databases upgrade in order.

### Frontend

- Routes live in `frontend/src/routes/` (SvelteKit file-based routing).
  Components live in `frontend/src/components/`, reusable logic and types in
  `frontend/src/lib/`, and Svelte stores in `frontend/src/stores/`.
- Keep the chat layers separate: `ChatStreamParser` parses NDJSON, `ChatState`
  applies pure state transitions, `chat.store.ts` wraps them for Svelte, and
  `ChatWindow` only renders.
- The live chat store is still created per component, so navigating away clears
  the in-memory transcript. Saved conversations are reloaded from the server:
  the `/chat` page owns the selection and `?conversation=<id>`, and
  `ChatWindow` loads when that prop changes.
- `ChatState.hydrateChatState` is the only transcript-to-UI mapping and
  `ChatClient` is the only snake_case-to-camelCase mapping. Keep replay and live
  streaming going through the same state types.
- Mirrored auth state in `ChatWindow` (`authResolved`, `isAuthenticated`) must
  stay reactive values. Calling helper functions from the template does not
  create the store dependencies Svelte needs.
- Conversation URL updates use `goto(..., { shallow: true })` so selecting or
  creating a chat does not remount the page and drop an in-flight stream.
- Conversation loads use a request token: a New chat click, a different
  selection, or a sign-out invalidates an in-flight detail fetch. Do not apply a
  transcript without checking that its id is still selected.
- Sign-out or an account change resets the transcript, resume id, selected id,
  and URL selection. Never carry a `conversation_id` into a new auth session.
- Follow Back/Forward with `afterNavigate`. `$app/state` is rune-based and a
  legacy `$:` block will not observe URL changes.
- Components use Svelte 5 in **legacy mode** (`let`, `$:` reactive statements,
  `$store` auto-subscriptions, `onMount`/`afterUpdate`). Match the surrounding
  file rather than migrating to runes.
- Use Tailwind utility classes with `dark:` variants. Use `resolve()` from
  `$app/paths` for internal links.
- `ChatClient` targets `http://localhost:8000`. There is no API base-URL
  environment variable; Playwright mocks these requests.
- Frontend auth gating is UX only. The backend must remain the security
  boundary.

## Testing conventions

- Unit-test pure logic with Vitest (`frontend/src/**/*.test.ts`). Playwright
  specs live in `frontend/tests/` and cover user-visible flows.
- Playwright has no live backend. Mock `http://localhost:8000` with
  `page.route` and add the CORS headers the browser expects. Specs that open
  `/chat` must also mock the conversation list, detail, and delete endpoints,
  not just `POST /chat`. Specs that open `/setup` must mock
  `GET /setup/status`, which the page polls every five seconds.
- Unit-test the pure public-config checks in
  `frontend/src/lib/setupStatus.test.ts` and the Firebase guard in
  `frontend/src/stores/auth.store.test.ts`.
- Cover the history state machine in Playwright: Back/Forward, New chat
  discarding the resume id, sign-out clearing the transcript, and a failed
  resume starting a new chat.
- Playwright cannot complete the Google sign-in popup. A spec that needs an
  authenticated session must use whatever test-only auth seam the app provides;
  never commit real Firebase credentials.
- Backend tests must not call a real model or provider. `backend/tests/conftest.py`
  sets dummy environment variables before importing the app and provides
  `client` and `authed_client` fixtures; use `monkeypatch` and scripted/fake
  responses (see `test_api.py` and `test_chat_agent.py`).
- Setup status is covered by `backend/tests/test_setup_api.py`; chat's 503 and
  the 401-first ordering are covered in `backend/tests/test_api.py`. CI also
  starts the backend with no credentials and asserts `/health` is 200, `/chat`
  is 401 without a token, and `/chat` is 503 with a dummy bearer.
- The setup forms, banner, and mismatch states are covered by
  `frontend/tests/setup.spec.ts` and `frontend/tests/setup-banner.spec.ts`.
  Unit tests cover the env builders, response parser, mismatch helper, and
  transport error in `frontend/src/lib/setupStatus.test.ts` and
  `frontend/src/lib/ChatClient.test.ts`.
- History tests get a fresh SQLite file per test: the client fixtures set
  `MBOT_SQLITE_PATH` before `TestClient` enters the lifespan, and the `store`
  fixture builds a `ConversationStore` on `tmp_path` for direct store tests.
  Never let a test write to `backend/data/mbot.sqlite3`.
- Add or update tests with behavior changes. Bug fixes should include a test
  that fails without the fix.

## Style and workflow

- `.editorconfig` sets tabs for all files; match the existing indentation and
  quoting in each file.
- Use type hints/annotations in Python and TypeScript types on public
  interfaces. Keep docstrings and comments consistent with nearby code.
- Commit messages follow Conventional Commits (`feat:`, `fix:`, `docs:`,
  `chore:`, `ci:`), often with a scope-free summary line.
- `README.md` is canonical. Update it for user-facing changes, then regenerate
  `docs/index.md` with `scripts/build_docs_site.sh`. `docs/index.md` is
  gitignored and must not be edited by hand.
- `frontend/README.md` documents the frontend architecture and development
  workflow. Update it when frontend behavior or extension points change.

## Do not

- Commit `.env` files, API keys, Firebase credentials, or ID tokens.
- Commit the local SQLite database (`backend/data/`) or its WAL/SHM files.
- Add real network calls or credentials to tests.
- Bypass backend authentication or validation in an endpoint or test.
- Return secret values, lengths, or prefixes from `/setup/status`.
- Hard-code OpenAI-only endpoints or assume OpenAI-specific streaming behavior
  in the chat path; use the configured provider's key, base URL, and model.
- Read or delete conversations without the `user_id` scope in SQL.
- Edit generated files (`docs/index.md`, `.svelte-kit/`, build output) by hand.
