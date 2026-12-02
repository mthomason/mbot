# -*- coding: utf-8 -*-
# File: backend/app/api/v1/endpoints/setup.py

"""Read-only first-run configuration status for the setup page."""

from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Request
from pydantic import BaseModel

from app.storage.conversations import ConversationStore
from mserv.settings import (
	DEFAULT_MODEL,
	FIREBASE_PROJECT_ID_EXAMPLES,
	OPENAI_KEY_EXAMPLES,
	chat_model_env,
	google_project_id,
	provider_settings,
	value_state,
)

router: APIRouter = APIRouter()

CheckState = Literal[
	"missing", "placeholder", "set", "default", "invalid", "ok", "error"
]


class SetupCheck(BaseModel):
	id: str
	label: str
	required: bool
	state: CheckState


class SetupStatusResponse(BaseModel):
	complete: bool
	firebase_project_id: str
	checks: list[SetupCheck]


def _base_url_state(value: str) -> CheckState:
	normalized = value.strip()
	if not normalized:
		return "default"
	parsed = urlsplit(normalized)
	if parsed.scheme not in ("http", "https") or not parsed.netloc:
		return "invalid"
	return "set"


@router.get("/setup/status", response_model=SetupStatusResponse)
def setup_status(request: Request) -> SetupStatusResponse:
	"""Report which configuration values are ready without revealing them."""
	settings = provider_settings()
	project_id = google_project_id()
	store = getattr(request.app.state, "conversation_store", None)

	checks: list[SetupCheck] = [
		SetupCheck(
			id="openai_api_key",
			label="Provider API key",
			required=True,
			state=value_state(settings.api_key, examples=OPENAI_KEY_EXAMPLES),
		),
		SetupCheck(
			id="google_project_id",
			label="Firebase project ID",
			required=True,
			state=value_state(project_id, examples=FIREBASE_PROJECT_ID_EXAMPLES),
		),
		SetupCheck(
			id="ai_model_chat_fast",
			label="Chat model",
			required=False,
			state=value_state(chat_model_env(), default=DEFAULT_MODEL),
		),
		SetupCheck(
			id="openai_base_url",
			label="Provider base URL",
			required=False,
			state=_base_url_state(settings.base_url),
		),
		SetupCheck(
			id="database",
			label="SQLite store",
			required=True,
			state="ok" if isinstance(store, ConversationStore) else "error",
		),
	]

	states = {check.id: check.state for check in checks}
	complete = (
		states["openai_api_key"] == "set"
		and states["google_project_id"] == "set"
		and states["database"] == "ok"
	)
	return SetupStatusResponse(
		complete=complete,
		firebase_project_id=project_id,
		checks=checks,
	)
