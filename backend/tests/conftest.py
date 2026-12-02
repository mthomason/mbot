import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
os.chdir(BACKEND_DIR)
sys.path.insert(0, str(BACKEND_DIR))

# Set these before importing the app: chat.py validates them at import time.
# Use assignment rather than setdefault so a developer's real environment can
# never cause the test suite to call a real provider.
os.environ["OPENAI_API_KEY_MBOT"] = "test-key"
os.environ["GOOGLE_PROJECT_ID_MBOT"] = "test-project"
os.environ["AI_MODEL_CHAT_FAST"] = "test-model"
os.environ["OPENAI_BASE_URL_MBOT"] = "http://127.0.0.1:9/v1"

import pytest
from fastapi.testclient import TestClient

import main
from app.api.v1 import dependencies
from app.api.v1.endpoints import chat


def _client(tmp_path: Path, monkeypatch, user_id: str | None):
	"""Create a TestClient backed by a fresh SQLite database."""
	monkeypatch.setenv("MBOT_SQLITE_PATH", str(tmp_path / "test.sqlite3"))
	if user_id is not None:
		main.fastapi_app.dependency_overrides[
			dependencies.get_current_user_id
		] = lambda: user_id

	try:
		with TestClient(main.fastapi_app) as test_client:
			yield test_client
	finally:
		main.fastapi_app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def reset_openai_client(monkeypatch):
	monkeypatch.setattr(chat, "_openai_client", None, raising=False)


@pytest.fixture()
def client(tmp_path, monkeypatch):
	"""Unauthenticated client with an isolated database."""
	yield from _client(tmp_path, monkeypatch, None)


@pytest.fixture()
def authed_client(tmp_path, monkeypatch):
	"""Client authenticated as ``test-user`` with an isolated database."""
	yield from _client(tmp_path, monkeypatch, "test-user")


@pytest.fixture()
def switch_user():
	"""Change the authenticated user for a request made with ``authed_client``."""

	def _switch(user_id: str) -> None:
		main.fastapi_app.dependency_overrides[
			dependencies.get_current_user_id
		] = lambda: user_id

	return _switch


@pytest.fixture()
def store(tmp_path):
	"""A ConversationStore with its own temporary database."""
	from app.storage.conversations import ConversationStore

	conversation_store = ConversationStore(tmp_path / "store.sqlite3")
	conversation_store.initialize()
	return conversation_store
