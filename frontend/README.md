# mbot frontend

The SvelteKit app for **mbot**. It provides the chat UI, saved-conversation
sidebar, authentication screens, and the small demo pages (home, tools, about,
browser information, account).

The backend lives in [`../backend/`](../backend/). Start it first; the frontend
expects it at `http://localhost:8000`.

## Stack

- [SvelteKit](https://svelte.dev/docs/kit) with Svelte 5 in legacy mode
  (`let`, `$:`, `$store`, `onMount`)
- TypeScript
- Tailwind CSS with `dark:` variants
- [Skeleton](https://www.skeleton.dev/) for theming and shell components
- Firebase Authentication (Google sign-in)
- Vitest for unit tests and Playwright for end-to-end tests

## Quick start

```bash
npm install
cp .env.example .env     # fill in the VITE_FIREBASE_* values
npm run dev              # http://localhost:5173
```

The backend also needs its own `.env`; see the
[root README](../README.md#environment-variables). Without the backend, the UI
loads but chat requests fail.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Vite dev server on port 5173. |
| `npm run build` | Production build. |
| `npm run preview` | Preview the production build. |
| `npm run lint` | ESLint. |
| `npm run check` | `svelte-kit sync` and `svelte-check` type checking. |
| `npm run test:unit` | Vitest unit tests (`src/**/*.test.ts`). |
| `npm test` | Playwright; builds the app, serves it on port 4173, runs `tests/`. |

`npm test` builds with `VITE_E2E_AUTH_BYPASS=1` so specs can sign in without the
Google popup. Production builds never define that flag.

## Project layout

```text
src/routes/                 File-based routes
src/routes/+layout.svelte   App shell: sidebar, header, login, theme
src/routes/chat/            Chat page with saved-conversation sidebar
src/components/             Svelte components
src/lib/                    Pure TypeScript: client, parser, state, types
src/stores/                 Svelte stores (auth, chat wrapper)
tests/                      Playwright specs and auth helper
static/                     Static assets
```

Routes: `/`, `/home`, `/chat`, `/setup`, `/account`, `/browser`, `/tools`,
`/about`, and `/dev`.

## Chat architecture

The chat is split into small layers so streaming, replay, and rendering stay
independent:

```text
POST /chat (NDJSON) ──▶ ChatStreamParser ──▶ ChatState (pure) ──▶ chat.store
                                                                     │
ChatWindow ──▶ ChatClient ───────────────────────────────────────────┘
     │
     └── renders entries and sends prompts
```

| File | Responsibility |
| --- | --- |
| `src/lib/ChatClient.ts` | Sends prompts with the Firebase bearer token and optional `conversation_id`; lists/fetches/deletes saved chats; maps snake_case API JSON to camelCase types. |
| `src/lib/ChatStreamParser.ts` | Buffers NDJSON chunks (records can split across network reads) and emits typed `ChatStreamEvent` objects. |
| `src/lib/ChatState.ts` | Pure state transitions: add user text, merge bot chunks, track tool rows, hydrate a saved transcript. |
| `src/stores/chat.store.ts` | Thin Svelte store wrapper around `ChatState`; created per chat component. |
| `src/components/ChatWindow.svelte` | Renders messages/tools, owns the live store, sends messages, and loads a selected transcript. |
| `src/routes/chat/+page.svelte` | Owns the conversation list, selected id, URL sync, and busy state. |
| `src/components/ConversationList.svelte` | Sidebar: New chat, select, delete, loading/error states. |
| `src/stores/auth.store.ts` | Firebase auth state and the test-only sign-in stub. |

Keep the layers separate. `ChatWindow` should not parse NDJSON, and
`ChatState` should not call the network.

### NDJSON events

Each line from `POST /chat` is one JSON object. The UI uses:

| `event` | Meaning | Fields |
| --- | --- | --- |
| `message` | Assistant text chunk | `content`, `is_end` |
| `tool_start` | A tool call is running | `tool_name`, `tool_call_id` |
| `tool_end` | A tool call finished | `tool_name`, `tool_call_id` |
| `done` | The run completed | `is_end` |
| `error` | The run failed after streaming started | `content`, `is_end` |

Every record also includes `user_id` and `conversation_id`. The first record of a
new chat carries the server-created id; `ChatWindow` adopts it so the URL and
subsequent sends stay on the same conversation.

## Saved conversations

The `/chat` page loads `GET /chat/conversations` after sign-in. Selecting a chat:

1. Sets the selected id and shallow-navigates to `?conversation=<id>` with
   `goto(..., { shallow: true })` so the page does not remount and drop an
   in-flight stream.
2. `ChatWindow` fetches the detail, hydrates `ChatState` through
   `hydrateChatState` (including tool rows), and keeps the id on the client for
   the next send.

New chats are created lazily on the first message. The server returns the id in
the NDJSON stream; `ChatWindow` adopts it once and tells the page so the URL and
sidebar update. Deleting the selected chat clears the selection. Signing out or
switching accounts clears the transcript, resume id, and URL selection.

Selection is protected against races:

- A request token prevents a late detail fetch from replacing a newer selection.
- The sidebar is disabled while a transcript loads or a response streams.
- Back/Forward is handled with `afterNavigate`; `$app/state` is rune-based and
  a legacy `$:` block will not observe URL changes.
- A 404/410 while resuming drops the dead `conversation_id`, so the next send
  starts a fresh chat.

For the storage schema, ownership rules, and extension recipes, see the
[storage guide](../backend/app/storage/README.md).

## Authentication

`src/stores/auth.store.ts` initializes Firebase from the `VITE_FIREBASE_*`
variables and exposes:

```ts
{
  user_active: boolean,
  firebase_controlled: boolean,
  id_token: string | null,
  unique_user_id: string | null,
  user: User | null
}
```

Sign-in uses the Google popup; sign-out is in the header. The chat controls are
disabled while signed out. This gating is **UX only**: the FastAPI backend
verifies the ID token and remains the security boundary. Never rely on the
frontend to authorize data access.

Firebase initialization is skipped when the public config is incomplete.
`src/lib/setupStatus.ts` classifies the `VITE_FIREBASE_*` values, and
`+layout.svelte` renders `SetupPanel` instead of the app shell until they are
complete. This keeps a keyless first run from throwing `auth/invalid-api-key`.

## Setup status

`/setup` is the first-run checklist. It reports:

- Public config checks from `src/lib/setupStatus.ts` (compile-time; edit
  `frontend/.env` and restart Vite).
- Backend checks polled from `GET http://localhost:8000/setup/status` every
  five seconds, plus a **Recheck** button. When the backend is unreachable the
  page shows the uvicorn command.
- Firebase and model-provider console steps (any OpenAI-compatible provider),
  environment templates, and run commands.
- A project-ID mismatch warning when `VITE_FIREBASE_PROJECT_ID` differs from
  the backend's `firebase_project_id` (see `projectIdMismatch`).
- In dev builds only, copy/download forms built by `buildRootEnv` and
  `buildFrontendEnv`. `showEnvForms` gates them on `import.meta.env.DEV` or the
  E2E bypass; values stay in the browser.

The page never sends or stores credentials. `fetchBackendStatus` returns `null`
for an unreachable, non-OK, or malformed backend response (`parseBackendStatus`
validates the shape) so the page can show a "not running" state.

`SetupBanner` is rendered by the layout when public config is ready. It checks
the backend status once, shows a dismissible "Some setup is still required"
banner when the backend reports incomplete, and stays hidden when the fetch
fails. It skips `/setup` itself.

### End-to-end auth seam

Playwright cannot complete the Google popup. When the app is built with
`VITE_E2E_AUTH_BYPASS=1`, `auth.store.ts` installs
`window.mbotE2EAuth.signIn()` / `signOut()` and skips Firebase callbacks. The
Playwright config sets this flag for `npm test`. Production builds compile the
branch out.

## Styling

- Use Tailwind utility classes and the existing Skeleton tokens.
- Add `dark:` variants for every new color.
- Dark mode is controlled by a `data-mode` attribute (see
  `src/components/LightSwitch.svelte` and the `@custom-variant dark` rule in
  `src/styles/app.css`).
- Tailwind v4 uses CSS-first configuration. Register plugins with `@plugin` in
  `src/styles/app.css`; for example, the Markdown renderer relies on
  `@plugin "@tailwindcss/typography"`. `tailwind.config.js` is not loaded
  automatically.
- Use `resolve()` from `$app/paths` for internal links.
- Markdown is rendered with `markdown-it`. Its raw-HTML option stays off, so
  model output is escaped before `{@html}` renders it.

Components use Svelte 5 in **legacy mode**. Match the surrounding file
(`let`, `$:`, `$store`, `onMount`) rather than migrating to runes.

## Testing

### Unit tests

```bash
npm run test:unit
```

Vitest covers the pure layers:

- `src/lib/ChatState.test.ts` — transitions and saved-transcript hydration.
- `src/lib/ChatStreamParser.test.ts` — NDJSON parsing, split records,
  conversation ids.
- `src/lib/ChatClient.test.ts` — request payloads, auth headers, response
  mapping.
- `src/lib/MessageBuilder.test.ts` — Markdown block building.
- `src/lib/setupStatus.test.ts` — public-config states, env builders, response
  parsing, project-id mismatch, and fetch failure.
- `src/stores/auth.store.test.ts` — Firebase is skipped when public config is
  incomplete.

### End-to-end tests

```bash
npm test
```

Playwright specs live in `tests/`. There is no live backend, so every spec
mocks `http://localhost:8000` with `page.route` and supplies the CORS headers
the browser expects. Specs that open `/chat` must mock the conversation list,
detail, and delete endpoints as well as `POST /chat`. Use the helper in
`tests/support/auth.ts` to sign in through the E2E stub.

Covered flows include streaming, the agent tool display, the history sidebar,
transcript replay, resume, delete, Back/Forward, sign-out reset, a stale resume
target after the server returns 404, the setup page's incomplete, complete,
unreachable, recheck, download, and mismatch states, and the setup banner's
visible, hidden, failed-fetch, dismissed, and `/setup` states. Setup coverage
lives in `tests/setup.spec.ts` and `tests/setup-banner.spec.ts`.

## Extending the frontend

| Goal | Start here |
| --- | --- |
| Add a page | `src/routes/<name>/+page.svelte`; add it to `src/components/LeftNavBar.svelte` |
| Change chat rendering | `src/components/ChatWindow.svelte` |
| Change stream parsing | `src/lib/ChatStreamParser.ts` and its test |
| Change state transitions | `src/lib/ChatState.ts` and its test |
| Change request payloads or endpoints | `src/lib/ChatClient.ts` |
| Add a conversation action (rename, pin) | `ChatClient` method, `ConversationList.svelte`, and `src/routes/chat/+page.svelte` |
| Change the history sidebar | `src/components/ConversationList.svelte`, `src/routes/chat/+page.svelte` |
| Change authentication | `src/stores/auth.store.ts`, `src/components/Login.svelte` |
| Change setup detection or the setup page | `src/lib/setupStatus.ts`, `src/components/SetupPanel.svelte`, `src/routes/setup/+page.svelte` |
| Add an end-to-end flow | `tests/*.spec.ts`; mock the backend with `page.route` |

### Adding a new stream event

1. Add the variant to `ChatStreamEvent` in `ChatStreamParser.ts` and parse it.
2. Add a transition in `ChatState.ts` (keep it pure).
3. Render the new entry kind in `ChatWindow.svelte`.
4. Add unit tests for the parser and the transition, plus a Playwright flow if
   the event is user-visible.

### Changing the API base URL

`ChatClient` currently targets `http://localhost:8000` directly. If you need
multiple environments, introduce a base-URL constant (for example from a
`VITE_API_BASE_URL` variable) and update `ChatClient` and the Playwright routes
together.

## Related documentation

- [Root README](../README.md) — setup, backend, architecture overview.
- [AGENTS.md](../AGENTS.md) — repository conventions for coding agents.
- [Storage guide](../backend/app/storage/README.md) — SQLite schema and
  extension recipes.
- [Agent example guide](../backend/app/agents/README.md) — adding tools and the
  full NDJSON record table.
