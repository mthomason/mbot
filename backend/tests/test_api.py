import asyncio
import json
from types import SimpleNamespace

import main
from app.api.v1 import dependencies
from app.api.v1.endpoints import chat


def _chunk(content, finish_reason=None):
	return SimpleNamespace(
		choices=[
			SimpleNamespace(
				delta=SimpleNamespace(content=content),
				finish_reason=finish_reason,
			)
		]
	)


def _events(response):
	return [json.loads(line) for line in response.text.strip().splitlines()]


def test_health(client):
	response = client.get("/health")

	assert response.status_code == 200
	assert response.json() == {"status": "ok"}


def test_ping(client):
	response = client.get("/ping")

	assert response.status_code == 200
	assert response.json() == {"ping": "pong"}


def test_root_returns_config_metadata(client):
	response = client.get("/")

	assert response.status_code == 200
	assert response.json() == {"app": main.mbotconfig.emojid}


def test_name_and_version(client):
	assert client.get("/name").json() == {"name": main.mbotconfig.name}
	assert client.get("/version").json() == {"version": main.mbotconfig.version}


def test_chat_requires_authentication(client):
	response = client.post("/chat", json={"message": "hello"})

	assert response.status_code == 401


def test_chat_returns_401_when_token_verification_fails(client, monkeypatch):
	def raise_verification_error(self, token):
		raise ValueError("bad token")

	monkeypatch.setattr(
		dependencies.FirebaseTokenVerifier, "get_user_id", raise_verification_error
	)

	response = client.post(
		"/chat",
		json={"message": "hello"},
		headers={"Authorization": "Bearer invalid"}
	)

	assert response.status_code == 401


def test_chat_rejects_empty_message(authed_client):
	response = authed_client.post("/chat", json={"message": ""})

	assert response.status_code == 400
	assert response.json()["detail"] == "Empty message provided"


def test_chat_rejects_oversized_message(authed_client):
	response = authed_client.post("/chat", json={"message": "x" * 1025})

	assert response.status_code == 400
	assert response.json()["detail"] == "Message too long"


def test_chat_streams_ndjson(authed_client, monkeypatch):
	async def fake_response(messages):
		async def generate():
			yield _chunk("Hello")
			yield _chunk(" world", "stop")

		return generate()

	monkeypatch.setattr(chat, "get_chat_response_async", fake_response)

	response = authed_client.post("/chat", json={"message": "hi"})

	assert response.status_code == 200
	assert response.headers["content-type"].startswith("application/x-ndjson")

	events = _events(response)
	assert [event["content"] for event in events] == ["Hello", " world"]
	assert events[-1]["is_end"] is True
	assert all(event["user_id"] == "test-user" for event in events)
	assert events[0]["conversation_id"]
	assert all(event["conversation_id"] == events[0]["conversation_id"] for event in events)


def test_chat_reuses_history_when_a_conversation_is_resumed(
	authed_client, monkeypatch
):
	captured_messages: list[list[dict[str, str]]] = []

	async def fake_response(messages):
		captured_messages.append(messages)

		async def generate():
			yield _chunk("Answer", "stop")

		return generate()

	monkeypatch.setattr(chat, "get_chat_response_async", fake_response)

	first = authed_client.post("/chat", json={"message": "First prompt"})
	conversation_id = _events(first)[0]["conversation_id"]

	second = authed_client.post(
		"/chat",
		json={"message": "Follow up", "conversation_id": conversation_id},
	)
	second_events = _events(second)

	assert second.status_code == 200
	assert second_events[0]["conversation_id"] == conversation_id
	assert captured_messages[1] == [
		{"role": "system", "content": "You are a helpful assistant."},
		{"role": "user", "content": "First prompt"},
		{"role": "assistant", "content": "Answer"},
		{"role": "user", "content": "Follow up"},
	]


def test_chat_rejects_another_users_conversation(
	authed_client, switch_user, monkeypatch
):
	async def fake_response(messages):
		async def generate():
			yield _chunk("Answer", "stop")

		return generate()

	monkeypatch.setattr(chat, "get_chat_response_async", fake_response)

	first = authed_client.post("/chat", json={"message": "Private"})
	conversation_id = _events(first)[0]["conversation_id"]

	switch_user("other-user")
	response = authed_client.post(
		"/chat",
		json={"message": "Intruder", "conversation_id": conversation_id},
	)

	assert response.status_code == 404


def test_chat_reports_provider_failure_in_band(authed_client, monkeypatch):
	async def failing_response(messages):
		raise RuntimeError("provider unavailable")

	monkeypatch.setattr(chat, "get_chat_response_async", failing_response)

	response = authed_client.post("/chat", json={"message": "Hello"})

	assert response.status_code == 200
	events = _events(response)
	assert events[-1]["event"] == "error"
	assert events[-1]["is_end"] is True
	assert events[-1]["conversation_id"]
	assert "provider unavailable" in events[-1]["content"]


def test_chat_persists_partial_answer_when_the_provider_fails(
	authed_client, monkeypatch
):
	async def partial_response(messages):
		async def generate():
			yield _chunk("Partial")
			raise RuntimeError("provider unavailable")

		return generate()

	monkeypatch.setattr(chat, "get_chat_response_async", partial_response)

	response = authed_client.post("/chat", json={"message": "Hello"})
	events = _events(response)
	conversation_id = events[0]["conversation_id"]
	assert events[-1]["event"] == "error"

	detail = authed_client.get(f"/chat/conversations/{conversation_id}")

	assert detail.status_code == 200
	messages = detail.json()["messages"]
	assert [message["role"] for message in messages] == ["user", "assistant"]
	assert messages[1]["content"] == "Partial"


def test_chat_serializes_turns_on_one_conversation(store, monkeypatch):
	conversation = store.create_conversation("user-a", "Serialized")
	captured: list[list[dict[str, str]]] = []

	async def fake_response(messages):
		captured.append(messages)

		async def generate():
			yield _chunk("Reply", "stop")

		return generate()

	monkeypatch.setattr(chat, "get_chat_response_async", fake_response)

	async def consume(response):
		async for _ in response.body_iterator:
			pass

	async def run():
		first = await chat.chat_endpoint_async(
			chat.ChatMessage(message="one", conversation_id=conversation.id),
			"user-a",
			store,
		)
		second_task = asyncio.create_task(
			chat.chat_endpoint_async(
				chat.ChatMessage(message="two", conversation_id=conversation.id),
				"user-a",
				store,
			)
		)

		# The second request blocks on the turn lock until the first stream is
		# fully consumed.
		await consume(first)
		second = await second_task
		await consume(second)

	asyncio.run(run())

	assert captured[1] == [
		{"role": "system", "content": "You are a helpful assistant."},
		{"role": "user", "content": "one"},
		{"role": "assistant", "content": "Reply"},
		{"role": "user", "content": "two"},
	]
	assert [
		message.content
		for message in store.list_messages("user-a", conversation.id)
	] == ["one", "Reply", "two", "Reply"]


def test_openai_request_uses_configured_model(monkeypatch):
	captured = {}
	messages = [{"role": "user", "content": "hi"}]

	class FakeCompletions:
		async def create(self, **kwargs):
			captured.update(kwargs)
			return "fake-stream"

	fake_client = SimpleNamespace(
		chat=SimpleNamespace(completions=FakeCompletions())
	)
	monkeypatch.setattr(chat, "get_openai_client", lambda: fake_client)

	result = asyncio.run(chat.get_chat_response_async(messages))

	assert result == "fake-stream"
	assert captured["model"] == "test-model"
	assert captured["stream"] is True
	assert captured["messages"] == messages


def test_chat_reports_setup_incomplete_when_key_is_missing(authed_client, monkeypatch):
	monkeypatch.delenv("OPENAI_API_KEY_MBOT", raising=False)

	response = authed_client.post("/chat", json={"message": "hello"})

	assert response.status_code == 503
	assert response.json()["detail"] == (
		"Backend setup is incomplete. Open /setup for instructions."
	)


def test_missing_token_is_still_401_when_project_id_is_missing(client, monkeypatch):
	monkeypatch.delenv("GOOGLE_PROJECT_ID_MBOT", raising=False)

	response = client.post("/chat", json={"message": "hello"})

	assert response.status_code == 401


def test_dummy_token_reports_setup_incomplete_when_project_id_is_missing(
	client, monkeypatch
):
	monkeypatch.delenv("GOOGLE_PROJECT_ID_MBOT", raising=False)

	def fail_verifier(project_id):
		raise AssertionError("token verification must not run")

	monkeypatch.setattr(dependencies, "FirebaseTokenVerifier", fail_verifier)

	response = client.post(
		"/chat",
		json={"message": "hello"},
		headers={"Authorization": "Bearer dummy"},
	)

	assert response.status_code == 503
	assert response.json()["detail"] == (
		"Backend setup is incomplete. Open /setup for instructions."
	)
