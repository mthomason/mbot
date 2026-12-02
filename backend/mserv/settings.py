#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# File: backend/mserv/settings.py

"""Call-time environment settings shared by the API and setup status."""

import os
import re
from dataclasses import dataclass
from typing import Literal, Sequence

DEFAULT_MODEL: str = "gpt-4o-mini"
OPENAI_KEY_EXAMPLES: tuple[str, ...] = ("sk-xxxxxxxxxxxxxxxxxxxxxxxx",)
FIREBASE_PROJECT_ID_EXAMPLES: tuple[str, ...] = ("my-firebase-project-id",)

SETUP_INCOMPLETE_DETAIL: str = (
	"Backend setup is incomplete. Open /setup for instructions."
)

ValueState = Literal["missing", "placeholder", "set", "default"]

_PLACEHOLDER_SECRET = re.compile(r"sk-x+", re.IGNORECASE)


@dataclass(frozen=True)
class ProviderSettings:
	api_key: str
	base_url: str
	model: str


def chat_model_env() -> str:
	"""Return the raw ``AI_MODEL_CHAT_FAST`` value, before defaults."""
	return os.getenv("AI_MODEL_CHAT_FAST", "")


def provider_settings() -> ProviderSettings:
	"""Read the provider values on every call so tests can change the env."""
	return ProviderSettings(
		api_key=os.getenv("OPENAI_API_KEY_MBOT", ""),
		base_url=os.getenv("OPENAI_BASE_URL_MBOT", ""),
		model=chat_model_env() or DEFAULT_MODEL,
	)


def google_project_id() -> str:
	"""Return the Firebase project id used to verify bearer tokens."""
	return os.getenv("GOOGLE_PROJECT_ID_MBOT", "")


def value_state(
	value: str,
	*,
	examples: Sequence[str] = (),
	default: str | None = None,
) -> ValueState:
	"""Classify a configured value without ever returning it."""
	normalized = value.strip()
	if not normalized:
		return "default" if default is not None else "missing"
	if normalized in examples or _PLACEHOLDER_SECRET.fullmatch(normalized):
		return "placeholder"
	return "set"


def missing_required_settings() -> list[str]:
	"""Return the environment variables chat still needs, in stable order."""
	missing: list[str] = []
	if value_state(provider_settings().api_key, examples=OPENAI_KEY_EXAMPLES) != "set":
		missing.append("OPENAI_API_KEY_MBOT")
	if value_state(google_project_id(), examples=FIREBASE_PROJECT_ID_EXAMPLES) != "set":
		missing.append("GOOGLE_PROJECT_ID_MBOT")
	return missing


def is_chat_configured() -> bool:
	"""True when chat has both a real API key and a real project id."""
	return not missing_required_settings()
