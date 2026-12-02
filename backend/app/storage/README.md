# Conversation storage

`backend/app/storage/` owns the saved-chat data. It is deliberately small and
dependency-free: Python's `sqlite3` module, a handful of dataclasses, and a
schema the app creates on startup.

The HTTP endpoint owns authentication and streaming. This layer owns:

- the SQLite schema and migrations,
- ownership scoping by Firebase uid,
- the order of transcript rows,
- the context window read used by the model.

It does **not** import FastAPI. That keeps it easy to test and replace.

## Files

| File | Responsibility |
| --- | --- |
| `conversations.py` | Schema, dataclasses, and the `ConversationStore` class. |
| `__init__.py` | Package marker. |
| `backend/data/mbot.sqlite3` | Default local database (gitignored). |

The store is initialized in `MbotDelegate.lifespan`. The path comes from
`appconfig.database_settings.sqlite.path` in `backend/config.json`, resolved
relative to the config file. `MBOT_SQLITE_PATH` overrides it for tests and
deployments.

## Schema

```sql
CREATE TABLE conversations (
    id          TEXT PRIMARY KEY,          -- uuid4
    user_id     TEXT NOT NULL,             -- verified Firebase uid
    title       TEXT NOT NULL,
    created_at  TEXT NOT NULL,             -- ISO-8601 UTC
    updated_at  TEXT NOT NULL
);

CREATE TABLE messages (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    conversation_id  TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
    role             TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
    content          TEXT NOT NULL DEFAULT '',
    tool_name        TEXT,
    tool_call_id     TEXT,
    tool_status      TEXT CHECK (tool_status IS NULL OR tool_status IN ('running', 'done')),
    created_at       TEXT NOT NULL
);
```

Indexes:

- `(user_id, updated_at DESC)` for the sidebar list.
- `(conversation_id, id)` for ordered transcript reads.

`role` has three values:

- `user` and `assistant` are conversational turns. They are the only rows sent
  to the model.
- `tool` rows are replay-only UI activity. `content` is empty; `tool_name`,
  `tool_call_id`, and `tool_status` describe the call. The frontend renders
  these as the tool chips.

Rows are ordered by the autoincrement `id`, not by `created_at`. A batch of
assistant/tool rows can share a timestamp; `id` preserves the order the stream
emitted.

## Ownership invariant

Every data read and write takes the authenticated `user_id` and scopes the SQL:

- `get_conversation`, `list_conversations`, `delete_conversation`, and
  `list_messages` return no data for another user.
- `add_transcript_entries` raises `ValueError("Unknown conversation: ...")` if
  the conversation is missing **or owned by another user**.
- `history_for_model` joins `conversations` so a caller cannot read another
  user's transcript even if it skips a pre-check.

The API maps "missing or foreign" to **404**, not 403, so a conversation's
existence is not revealed. Do not add a store method that accepts only a
conversation id.

## Method reference

| Method | Behavior |
| --- | --- |
| `initialize()` | Creates the database parent directory, enables WAL, applies the schema for `PRAGMA user_version < SCHEMA_VERSION`. |
| `create_conversation(user_id, title)` | Inserts a UUID4 conversation and returns it. |
| `get_conversation(user_id, conversation_id)` | Returns the conversation or `None`. |
| `list_conversations(user_id, limit=50)` | Returns summaries, newest `updated_at` first, with a count of user/assistant rows. |
| `delete_conversation(user_id, conversation_id)` | Deletes the conversation; messages cascade. Returns whether a row was removed. |
| `add_message(user_id, conversation_id, role, content)` | Convenience wrapper around `add_transcript_entries`. |
| `add_transcript_entries(user_id, conversation_id, entries)` | Inserts rows in order and bumps `updated_at`. Tool entries are normalized (empty content, status defaults to `done`). |
| `list_messages(user_id, conversation_id)` | Returns all rows in display order, or `None` if not owned. |
| `history_for_model(user_id, conversation_id, limit)` | Returns the last `limit` user/assistant turns in chronological order. Tool rows are excluded. |

Helpers exported from the module:

- `make_title(message)` normalizes whitespace and truncates to
  `TITLE_LIMIT` (60 characters).
- `mark_open_tools_done(entries)` closes any `running` tool rows before a
  transcript batch is written.

## Transactions, WAL, and concurrency

Each operation opens a short-lived connection:

- `PRAGMA foreign_keys = ON` on every connection.
- `PRAGMA busy_timeout = 5000`.
- WAL mode is enabled once in `initialize`.
- A write is one implicit transaction; an exception rolls back.

The store is synchronous. FastAPI runs the conversation CRUD endpoints in its
thread pool, and the streaming chat endpoint calls the store through
`asyncio.to_thread`. Do not call these methods directly from an async handler
without a thread hop.

SQLite has a single writer per database (even with WAL). The chat endpoint
serializes turns on one conversation with an in-process `asyncio.Lock`; that
lock is not shared across workers. A multi-worker or multi-host deployment
needs a shared lock or database-level turn sequencing.

## Schema migrations

`SCHEMA_VERSION` and `PRAGMA user_version` provide a deliberately tiny migration
path:

1. Bump `SCHEMA_VERSION`.
2. Add an `if version < N:` branch in `initialize` with the `ALTER TABLE` or
   `CREATE TABLE` you need.
3. Keep old branches intact so existing databases upgrade in order.
4. Update the dataclasses and any API response models.
5. Add a store test that opens a database created by the previous version.

The schema uses `IF NOT EXISTS` so a fresh database is created in one pass.
There is no Alembic dependency in this template.

## Testing

`backend/tests/test_conversation_store.py` exercises the store directly with
the `store` fixture from `conftest.py`, which points at a `tmp_path` database.
The `client` and `authed_client` fixtures set `MBOT_SQLITE_PATH` before the
lifespan starts, so API tests also get an isolated database.

Never let a test write to `backend/data/mbot.sqlite3`. The delete test uses a
raw `sqlite3` connection to prove the cascade removed the message rows, because
`list_messages` returns `None` once the conversation row is gone.

## Extension recipes

### Rename a conversation

1. Add a store method:

   ```python
   def rename_conversation(self, user_id: str, conversation_id: str, title: str) -> bool:
       with self._connect() as connection:
           cursor = connection.execute(
               "UPDATE conversations SET title = ?, updated_at = ? "
               "WHERE id = ? AND user_id = ?",
               (title, _utc_now(), conversation_id, user_id),
           )
           return cursor.rowcount > 0
   ```

2. Add `PATCH /chat/conversations/{id}` in
   `backend/app/api/v1/endpoints/conversations.py` with a Pydantic body
   (`{"title": "..."}`). Return 404 when the store returns `False`.
3. Add `ChatClient.renameConversation()` and an inline edit control in
   `ConversationList.svelte`.
4. Test the owner scoping and the 404 path.

### Add a conversation field (archive, pin, model)

1. Add the column in a new schema version.
2. Add it to `Conversation`/`ConversationSummary` and the API response.
3. Update `list_conversations` ordering or filtering.
4. Update the sidebar and `ChatClient` mapping.
5. Add tests for defaults and scoping.

### Add pagination

`list_conversations` currently takes `limit`. For a cursor, order by
`(updated_at, id)` and pass the last pair as `updated_before`; fetch
`limit + 1` rows to know whether another page exists. Return the cursor in the
API response and let the sidebar append pages.

### Add search

SQLite FTS5 is the lightest option:

1. Create `messages_fts` as an FTS5 virtual table over `content`.
2. Add triggers to keep it in sync with `messages`.
3. Search with a join to `conversations` and a `user_id` filter.
4. Expose a `GET /chat/conversations/search?q=...` endpoint.

Always apply the `user_id` scope in the search query.

### Swap SQLite for another store

Keep the `ConversationStore` method contract and the dataclass shapes. Replace
the implementation, then update the lifespan/dependency wiring. For Postgres:

- Use a connection pool instead of a connection per call.
- Use an async driver or keep the sync methods and call them through
  `asyncio.to_thread`.
- Add real migrations (Alembic) instead of `PRAGMA user_version`.
- Replace the in-process turn lock with row locking or a dedicated turns table.

The endpoint should not need to change.

## Production notes

- **One database, not one per user.** SQLite's single-writer constraint does not
  disappear when you shard files; it multiplies backups, migrations, and
  connection management. Scope by `user_id` and move to Postgres when you need
  concurrent writers.
- **Plaintext content.** This template stores messages as text. Add encryption
  at rest, retention, and export/deletion controls before handling sensitive
  data.
- **Backups.** Copy the database and its `-wal`/`-shm` files together, or use
  SQLite's backup API. Do not commit them.
- **Multi-process.** The per-conversation lock is in-process only.
