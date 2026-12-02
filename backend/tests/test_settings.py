from mserv import settings


def test_value_state_classifies_missing_placeholder_default_and_set():
	assert settings.value_state("") == "missing"
	assert settings.value_state("", default="gpt-4o-mini") == "default"
	assert settings.value_state(
		"sk-xxxxxxxxxxxxxxxxxxxxxxxx", examples=settings.OPENAI_KEY_EXAMPLES
	) == "placeholder"
	assert settings.value_state(
		"sk-live-looking-key", examples=settings.OPENAI_KEY_EXAMPLES
	) == "set"


def test_provider_settings_reads_env_at_call_time(monkeypatch):
	monkeypatch.setenv("OPENAI_API_KEY_MBOT", "sk-live")
	monkeypatch.setenv("OPENAI_BASE_URL_MBOT", "https://example.test/v1")
	monkeypatch.setenv("AI_MODEL_CHAT_FAST", "custom-model")

	assert settings.provider_settings() == settings.ProviderSettings(
		"sk-live", "https://example.test/v1", "custom-model"
	)


def test_provider_settings_defaults_the_model(monkeypatch):
	monkeypatch.delenv("AI_MODEL_CHAT_FAST", raising=False)

	assert settings.provider_settings().model == "gpt-4o-mini"


def test_is_chat_configured_requires_key_and_project(monkeypatch):
	monkeypatch.setenv("OPENAI_API_KEY_MBOT", "sk-live")
	monkeypatch.setenv("GOOGLE_PROJECT_ID_MBOT", "my-project")
	assert settings.is_chat_configured() is True

	monkeypatch.setenv("OPENAI_API_KEY_MBOT", "sk-xxxxxxxxxxxxxxxxxxxxxxxx")
	assert settings.is_chat_configured() is False

	monkeypatch.setenv("OPENAI_API_KEY_MBOT", "sk-live")
	monkeypatch.setenv("GOOGLE_PROJECT_ID_MBOT", "my-firebase-project-id")
	assert settings.is_chat_configured() is False


def test_missing_required_settings_names_unset_values(monkeypatch):
	monkeypatch.setenv("OPENAI_API_KEY_MBOT", "sk-live")
	monkeypatch.delenv("GOOGLE_PROJECT_ID_MBOT", raising=False)
	assert settings.missing_required_settings() == ["GOOGLE_PROJECT_ID_MBOT"]

	monkeypatch.delenv("OPENAI_API_KEY_MBOT", raising=False)
	assert settings.missing_required_settings() == [
		"OPENAI_API_KEY_MBOT",
		"GOOGLE_PROJECT_ID_MBOT",
	]

	monkeypatch.setenv("OPENAI_API_KEY_MBOT", "sk-live")
	monkeypatch.setenv("GOOGLE_PROJECT_ID_MBOT", "my-project")
	assert settings.missing_required_settings() == []
