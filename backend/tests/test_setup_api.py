def test_setup_status_reports_missing_values_without_leaking_secrets(
	client, monkeypatch
):
	monkeypatch.delenv("OPENAI_API_KEY_MBOT", raising=False)
	monkeypatch.delenv("GOOGLE_PROJECT_ID_MBOT", raising=False)

	response = client.get("/setup/status")

	assert response.status_code == 200
	body = response.json()
	states = {check["id"]: check["state"] for check in body["checks"]}
	assert body["complete"] is False
	assert states["openai_api_key"] == "missing"
	assert states["google_project_id"] == "missing"
	assert "test-key" not in response.text
	assert "OPENAI_API_KEY_MBOT" not in response.text


def test_setup_status_recognizes_example_placeholders(client, monkeypatch):
	monkeypatch.setenv("OPENAI_API_KEY_MBOT", "sk-xxxxxxxxxxxxxxxxxxxxxxxx")
	monkeypatch.setenv("GOOGLE_PROJECT_ID_MBOT", "my-firebase-project-id")

	body = client.get("/setup/status").json()
	states = {check["id"]: check["state"] for check in body["checks"]}

	assert body["complete"] is False
	assert states["openai_api_key"] == "placeholder"
	assert states["google_project_id"] == "placeholder"


def test_setup_status_is_complete_with_valid_values(client, monkeypatch):
	monkeypatch.setenv("OPENAI_API_KEY_MBOT", "sk-live-test")
	monkeypatch.setenv("GOOGLE_PROJECT_ID_MBOT", "my-project")
	monkeypatch.delenv("AI_MODEL_CHAT_FAST", raising=False)

	body = client.get("/setup/status").json()
	states = {check["id"]: check["state"] for check in body["checks"]}

	assert body["complete"] is True
	assert body["firebase_project_id"] == "my-project"
	assert states["ai_model_chat_fast"] == "default"
	assert states["database"] == "ok"


def test_setup_status_rejects_degenerate_base_urls(client, monkeypatch):
	monkeypatch.setenv("OPENAI_API_KEY_MBOT", "sk-live")
	monkeypatch.setenv("GOOGLE_PROJECT_ID_MBOT", "my-project")

	for value, expected in [
		("", "default"),
		("not-a-url", "invalid"),
		("http://", "invalid"),
		("https://example.test/v1", "set"),
	]:
		monkeypatch.setenv("OPENAI_BASE_URL_MBOT", value)
		body = client.get("/setup/status").json()
		states = {check["id"]: check["state"] for check in body["checks"]}
		assert states["openai_base_url"] == expected
