import json
from types import SimpleNamespace

from app.api.v1.endpoints import chat


def _create_chat(client, monkeypatch, message="Hello", reply="Hi"):
	async def fake_response(messages):
		async def generate():
			yield SimpleNamespace(
				choices=[
					SimpleNamespace(
						delta=SimpleNamespace(content=reply),
						finish_reason="stop",
					)
				]
			)

		return generate()

	monkeypatch.setattr(chat, "get_chat_response_async", fake_response)

	response = client.post("/chat", json={"message": message})
	events = [json.loads(line) for line in response.text.strip().splitlines()]
	return events[0]["conversation_id"]


def test_conversation_endpoints_require_authentication(client):
	assert client.get("/chat/conversations").status_code == 401
	assert client.get("/chat/conversations/missing").status_code == 401
	assert client.delete("/chat/conversations/missing").status_code == 401


def test_list_conversations_returns_only_the_current_users_chats(
	authed_client, switch_user, monkeypatch
):
	first = _create_chat(authed_client, monkeypatch, message="First chat")
	second = _create_chat(authed_client, monkeypatch, message="Second chat")

	switch_user("other-user")
	other = _create_chat(authed_client, monkeypatch, message="Other chat")

	other_list = authed_client.get("/chat/conversations").json()
	assert [summary["id"] for summary in other_list] == [other]
	assert other_list[0]["title"] == "Other chat"

	switch_user("test-user")
	own_list = authed_client.get("/chat/conversations").json()
	assert {summary["id"] for summary in own_list} == {first, second}
	assert all(summary["message_count"] == 2 for summary in own_list)


def test_get_conversation_returns_the_transcript(authed_client, monkeypatch):
	conversation_id = _create_chat(
		authed_client, monkeypatch, message="What time is it?", reply="It is noon."
	)

	response = authed_client.get(f"/chat/conversations/{conversation_id}")

	assert response.status_code == 200
	detail = response.json()
	assert detail["id"] == conversation_id
	assert detail["title"] == "What time is it?"
	assert [message["role"] for message in detail["messages"]] == [
		"user",
		"assistant",
	]
	assert [message["content"] for message in detail["messages"]] == [
		"What time is it?",
		"It is noon.",
	]


def test_get_conversation_returns_404_for_another_user(
	authed_client, switch_user, monkeypatch
):
	conversation_id = _create_chat(authed_client, monkeypatch, message="Private")

	switch_user("other-user")
	response = authed_client.get(f"/chat/conversations/{conversation_id}")

	assert response.status_code == 404


def test_delete_conversation_removes_it(authed_client, monkeypatch):
	conversation_id = _create_chat(authed_client, monkeypatch)

	assert authed_client.delete(
		f"/chat/conversations/{conversation_id}"
	).status_code == 204
	assert authed_client.get(f"/chat/conversations/{conversation_id}").status_code == 404
	assert authed_client.get("/chat/conversations").json() == []


def test_delete_conversation_is_scoped_to_the_owner(
	authed_client, switch_user, monkeypatch
):
	conversation_id = _create_chat(authed_client, monkeypatch, message="Private")

	switch_user("other-user")
	response = authed_client.delete(f"/chat/conversations/{conversation_id}")

	assert response.status_code == 404

	switch_user("test-user")
	assert authed_client.get(f"/chat/conversations/{conversation_id}").status_code == 200


def test_unknown_conversation_returns_404(authed_client):
	assert authed_client.get("/chat/conversations/missing").status_code == 404
	assert authed_client.delete("/chat/conversations/missing").status_code == 404


def test_conversation_list_limit_is_validated(authed_client):
	assert authed_client.get("/chat/conversations?limit=0").status_code == 422
	assert authed_client.get("/chat/conversations?limit=201").status_code == 422
