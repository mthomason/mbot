import time

import pytest

from app.storage.conversations import (
	TranscriptEntry,
	make_title,
	mark_open_tools_done,
)


def test_create_and_get_conversation(store):
	conversation = store.create_conversation("user-a", "First chat")

	found = store.get_conversation("user-a", conversation.id)

	assert found == conversation
	assert store.get_conversation("user-b", conversation.id) is None


def test_list_conversations_is_scoped_and_newest_first(store):
	first = store.create_conversation("user-a", "First")
	store.create_conversation("user-b", "Someone else's")
	time.sleep(0.01)
	second = store.create_conversation("user-a", "Second")
	time.sleep(0.01)
	store.add_message(first.id, "user", "bump")

	summaries = store.list_conversations("user-a")

	assert [summary.id for summary in summaries] == [first.id, second.id]
	assert [summary.title for summary in summaries] == ["First", "Second"]


def test_list_conversations_counts_conversational_messages(store):
	conversation = store.create_conversation("user-a", "Chat")
	store.add_message(conversation.id, "user", "Hello")
	store.add_transcript_entries(
		conversation.id,
		[
			TranscriptEntry(role="tool", tool_name="get_local_time"),
			TranscriptEntry(role="assistant", content="Hi"),
		],
	)

	summary = store.list_conversations("user-a")[0]

	assert summary.message_count == 2


def test_delete_conversation_is_scoped_and_cascades(store):
	conversation = store.create_conversation("user-a", "Delete me")
	store.add_message(conversation.id, "user", "Hello")

	assert store.delete_conversation("user-b", conversation.id) is False
	assert store.get_conversation("user-a", conversation.id) is not None

	assert store.delete_conversation("user-a", conversation.id) is True
	assert store.get_conversation("user-a", conversation.id) is None
	assert store.list_messages("user-a", conversation.id) is None


def test_history_excludes_tool_rows_and_is_capped(store):
	conversation = store.create_conversation("user-a", "Long chat")
	entries = [
		TranscriptEntry(role="user" if index % 2 == 0 else "assistant", content=str(index))
		for index in range(30)
	]
	entries.insert(25, TranscriptEntry(role="tool", tool_name="get_local_time"))
	store.add_transcript_entries(conversation.id, entries)

	history = store.history_for_model(conversation.id, 20)

	assert len(history) == 20
	assert all(turn["role"] in ("user", "assistant") for turn in history)
	assert history[-1] == {"role": "assistant", "content": "29"}


def test_list_messages_rejects_another_user(store):
	conversation = store.create_conversation("user-a", "Private")
	store.add_message(conversation.id, "user", "Secret")

	assert store.list_messages("user-b", conversation.id) is None
	assert store.list_messages("user-a", conversation.id)[0].content == "Secret"


def test_transcript_entries_keep_order_and_tool_metadata(store):
	conversation = store.create_conversation("user-a", "Tools")
	store.add_transcript_entries(
		conversation.id,
		[
			TranscriptEntry(role="user", content="What time is it?"),
			TranscriptEntry(
				role="tool",
				tool_name="get_local_time",
				tool_call_id="call-1",
				tool_status="running",
			),
			TranscriptEntry(role="assistant", content="It is noon."),
		],
	)

	messages = store.list_messages("user-a", conversation.id)

	assert [message.role for message in messages] == ["user", "tool", "assistant"]
	assert messages[1].content == ""
	assert messages[1].tool_name == "get_local_time"
	assert messages[1].tool_call_id == "call-1"
	assert messages[1].tool_status == "running"


def test_add_transcript_entries_rejects_an_unknown_conversation(store):
	with pytest.raises(ValueError, match="Unknown conversation"):
		store.add_message("missing", "user", "Hello")


def test_mark_open_tools_done_closes_running_tools():
	entries = [
		TranscriptEntry(role="tool", tool_name="a", tool_status="running"),
		TranscriptEntry(role="tool", tool_name="b", tool_status="done"),
		TranscriptEntry(role="assistant", content="Answer"),
	]

	closed = mark_open_tools_done(entries)

	assert closed[0].tool_status == "done"
	assert closed[1].tool_status == "done"
	assert closed[2] == entries[2]


def test_make_title_normalizes_and_truncates():
	assert make_title("  Hello\n\n world  ") == "Hello world"
	assert make_title("") == "New chat"

	long_title = make_title("x" * 200)
	assert len(long_title) == 60
	assert long_title.endswith("…")
