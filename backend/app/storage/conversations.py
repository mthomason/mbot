# -*- coding: utf-8 -*-
# File: backend/app/storage/conversations.py

"""SQLite-backed conversation history.

The store is intentionally synchronous: FastAPI runs synchronous endpoints in
its thread pool, and the streaming chat endpoint calls these methods through
``asyncio.to_thread`` so the event loop is never blocked.

Every read takes the authenticated ``user_id`` and scopes the query in SQL. That
keeps ownership enforcement in one layer instead of relying on callers to check
it after the fact.
"""

from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from pathlib import Path
from typing import Iterator, Literal
from uuid import uuid4

Role = Literal["user", "assistant", "tool"]
ToolStatus = Literal["running", "done"]

SCHEMA_VERSION = 1
TITLE_LIMIT = 60

SCHEMA = """
CREATE TABLE IF NOT EXISTS conversations (
	id          TEXT PRIMARY KEY,
	user_id     TEXT NOT NULL,
	title       TEXT NOT NULL,
	created_at  TEXT NOT NULL,
	updated_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_conversations_user_updated
	ON conversations (user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
	id               INTEGER PRIMARY KEY AUTOINCREMENT,
	conversation_id  TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
	role             TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'tool')),
	content          TEXT NOT NULL DEFAULT '',
	tool_name        TEXT,
	tool_call_id     TEXT,
	tool_status      TEXT CHECK (tool_status IS NULL OR tool_status IN ('running', 'done')),
	created_at       TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation
	ON messages (conversation_id, id);
"""


@dataclass(frozen=True)
class Conversation:
	"""A conversation owned by one user."""

	id: str
	user_id: str
	title: str
	created_at: str
	updated_at: str


@dataclass(frozen=True)
class ConversationSummary:
	"""The sidebar view of a conversation."""

	id: str
	title: str
	created_at: str
	updated_at: str
	message_count: int


@dataclass(frozen=True)
class Message:
	"""One stored transcript entry."""

	id: int
	conversation_id: str
	role: Role
	content: str
	tool_name: str | None
	tool_call_id: str | None
	tool_status: ToolStatus | None
	created_at: str


@dataclass(frozen=True)
class TranscriptEntry:
	"""A transcript row ready to insert.

	Tool rows use ``tool_name``, ``tool_call_id`` and ``tool_status``; message
	rows leave those fields unset.
	"""

	role: Role
	content: str = ""
	tool_name: str | None = None
	tool_call_id: str | None = None
	tool_status: ToolStatus | None = None


def make_title(message: str) -> str:
	"""Build a short, single-line conversation title from the first prompt."""
	normalized: str = " ".join(message.split())
	if not normalized:
		return "New chat"
	if len(normalized) <= TITLE_LIMIT:
		return normalized
	return normalized[: TITLE_LIMIT - 1] + "…"


def _utc_now() -> str:
	return datetime.now(UTC).isoformat(timespec="milliseconds")


class ConversationStore:
	"""Read and write conversations in a single SQLite database."""

	def __init__(self, db_path: Path | str) -> None:
		self.db_path = Path(db_path)

	@contextmanager
	def _connect(self) -> Iterator[sqlite3.Connection]:
		connection = sqlite3.connect(self.db_path, timeout=5)
		connection.row_factory = sqlite3.Row
		connection.execute("PRAGMA foreign_keys = ON")
		connection.execute("PRAGMA busy_timeout = 5000")
		try:
			yield connection
			connection.commit()
		except Exception:
			connection.rollback()
			raise
		finally:
			connection.close()

	def initialize(self) -> None:
		"""Create the schema and enable WAL mode if this is a new database."""
		self.db_path.parent.mkdir(parents=True, exist_ok=True)
		with self._connect() as connection:
			connection.execute("PRAGMA journal_mode = WAL")
			version: int = connection.execute("PRAGMA user_version").fetchone()[0]
			if version < SCHEMA_VERSION:
				connection.executescript(SCHEMA)
				connection.execute(f"PRAGMA user_version = {SCHEMA_VERSION}")

	def create_conversation(self, user_id: str, title: str) -> Conversation:
		conversation_id: str = str(uuid4())
		now: str = _utc_now()
		with self._connect() as connection:
			connection.execute(
				"""
				INSERT INTO conversations (id, user_id, title, created_at, updated_at)
				VALUES (?, ?, ?, ?, ?)
				""",
				(conversation_id, user_id, title, now, now),
			)
		return Conversation(
			id=conversation_id,
			user_id=user_id,
			title=title,
			created_at=now,
			updated_at=now,
		)

	def get_conversation(self, user_id: str, conversation_id: str) -> Conversation | None:
		with self._connect() as connection:
			row = connection.execute(
				"""
				SELECT id, user_id, title, created_at, updated_at
				FROM conversations
				WHERE id = ? AND user_id = ?
				""",
				(conversation_id, user_id),
			).fetchone()
		return _conversation_from_row(row) if row is not None else None

	def list_conversations(
		self, user_id: str, limit: int = 50
	) -> list[ConversationSummary]:
		with self._connect() as connection:
			rows = connection.execute(
				"""
				SELECT c.id, c.title, c.created_at, c.updated_at,
					(
						SELECT COUNT(*)
						FROM messages m
						WHERE m.conversation_id = c.id AND m.role <> 'tool'
					) AS message_count
				FROM conversations c
				WHERE c.user_id = ?
				ORDER BY c.updated_at DESC, c.id DESC
				LIMIT ?
				""",
				(user_id, limit),
			).fetchall()

		return [
			ConversationSummary(
				id=row["id"],
				title=row["title"],
				created_at=row["created_at"],
				updated_at=row["updated_at"],
				message_count=row["message_count"],
			)
			for row in rows
		]

	def delete_conversation(self, user_id: str, conversation_id: str) -> bool:
		with self._connect() as connection:
			cursor = connection.execute(
				"DELETE FROM conversations WHERE id = ? AND user_id = ?",
				(conversation_id, user_id),
			)
			return cursor.rowcount > 0

	def add_message(
		self, user_id: str, conversation_id: str, role: Role, content: str
	) -> Message:
		return self.add_transcript_entries(
			user_id,
			conversation_id,
			[TranscriptEntry(role=role, content=content)],
		)[0]

	def add_transcript_entries(
		self,
		user_id: str,
		conversation_id: str,
		entries: list[TranscriptEntry],
	) -> list[Message]:
		"""Insert transcript rows in order and bump the conversation timestamp."""
		if not entries:
			return []

		now: str = _utc_now()
		created: list[Message] = []
		with self._connect() as connection:
			exists = connection.execute(
				"SELECT 1 FROM conversations WHERE id = ? AND user_id = ?",
				(conversation_id, user_id),
			).fetchone()
			if exists is None:
				raise ValueError(f"Unknown conversation: {conversation_id}")

			for entry in entries:
				if entry.role == "tool":
					content = ""
					tool_name = entry.tool_name
					tool_call_id = entry.tool_call_id
					tool_status: ToolStatus | None = entry.tool_status or "done"
				else:
					content = entry.content
					tool_name = None
					tool_call_id = None
					tool_status = None

				cursor = connection.execute(
					"""
					INSERT INTO messages
						(conversation_id, role, content, tool_name, tool_call_id,
						 tool_status, created_at)
					VALUES (?, ?, ?, ?, ?, ?, ?)
					""",
					(
						conversation_id,
						entry.role,
						content,
						tool_name,
						tool_call_id,
						tool_status,
						now,
					),
				)
				created.append(
					Message(
						id=int(cursor.lastrowid),
						conversation_id=conversation_id,
						role=entry.role,
						content=content,
						tool_name=tool_name,
						tool_call_id=tool_call_id,
						tool_status=tool_status,
						created_at=now,
					)
				)

			connection.execute(
				"UPDATE conversations SET updated_at = ? WHERE id = ?",
				(now, conversation_id),
			)

		return created

	def list_messages(self, user_id: str, conversation_id: str) -> list[Message] | None:
		"""Return the transcript in display order, or ``None`` if not owned."""
		with self._connect() as connection:
			owned = connection.execute(
				"SELECT 1 FROM conversations WHERE id = ? AND user_id = ?",
				(conversation_id, user_id),
			).fetchone()
			if owned is None:
				return None

			rows = connection.execute(
				"""
				SELECT id, conversation_id, role, content, tool_name, tool_call_id,
					tool_status, created_at
				FROM messages
				WHERE conversation_id = ?
				ORDER BY id
				""",
				(conversation_id,),
			).fetchall()

		return [_message_from_row(row) for row in rows]

	def history_for_model(
		self, user_id: str, conversation_id: str, limit: int
	) -> list[dict[str, str]]:
		"""Return the most recent conversational turns in chronological order.

		The join scopes the read to the owner as well as the conversation.
		Tool rows are UI activity, not model input, so they are excluded.
		"""
		with self._connect() as connection:
			rows = connection.execute(
				"""
				SELECT role, content
				FROM (
					SELECT m.id, m.role, m.content
					FROM messages m
					JOIN conversations c ON c.id = m.conversation_id
					WHERE m.conversation_id = ? AND c.user_id = ?
						AND m.role IN ('user', 'assistant')
					ORDER BY m.id DESC
					LIMIT ?
				)
				ORDER BY id
				""",
				(conversation_id, user_id, limit),
			).fetchall()

		return [{"role": row["role"], "content": row["content"]} for row in rows]


def mark_open_tools_done(entries: list[TranscriptEntry]) -> list[TranscriptEntry]:
	"""Close tool rows that never reported completion before a transcript save."""
	return [
		replace(entry, tool_status="done")
		if entry.role == "tool" and entry.tool_status == "running"
		else entry
		for entry in entries
	]


def _conversation_from_row(row: sqlite3.Row) -> Conversation:
	return Conversation(
		id=row["id"],
		user_id=row["user_id"],
		title=row["title"],
		created_at=row["created_at"],
		updated_at=row["updated_at"],
	)


def _message_from_row(row: sqlite3.Row) -> Message:
	return Message(
		id=row["id"],
		conversation_id=row["conversation_id"],
		role=row["role"],
		content=row["content"],
		tool_name=row["tool_name"],
		tool_call_id=row["tool_call_id"],
		tool_status=row["tool_status"],
		created_at=row["created_at"],
	)
