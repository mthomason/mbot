# -*- coding: utf-8 -*-
# File: backend/app/api/v1/dependencies.py

"""Shared FastAPI dependencies for authenticated chat endpoints."""

from typing import Optional

from fastapi import HTTPException, Request

from app.storage.conversations import ConversationStore
from mserv.settings import SETUP_INCOMPLETE_DETAIL, google_project_id
from mserv.utilities.firebase_token_verifier import FirebaseTokenVerifier


def get_current_user_id(request: Request) -> str:
	"""Return the Firebase uid from a verified bearer token.

	This is intentionally synchronous: Firebase certificate verification uses
	blocking HTTP, so FastAPI should run it in its thread pool rather than on the
	event loop. A missing, malformed, or expired token is always a 401. The
	endpoint remains the security boundary; frontend gating is only a UX
	convenience.
	"""
	auth_token: str | None = request.headers.get('Authorization')
	if not auth_token:
		raise HTTPException(status_code=401, detail="Token is missing")

	auth_token = auth_token.replace("Bearer ", "")

	project_id: str = google_project_id()
	if not project_id:
		raise HTTPException(status_code=503, detail=SETUP_INCOMPLETE_DETAIL)

	verifier: FirebaseTokenVerifier = FirebaseTokenVerifier(project_id)
	user_id: Optional[str] = None
	try:
		user_id = verifier.get_user_id(auth_token)
	except Exception:
		# An invalid or expired token must be a 401, not an unhandled 500.
		user_id = None

	if user_id is None:
		raise HTTPException(status_code=401, detail="User not authenticated")

	return user_id


def get_conversation_store(request: Request) -> ConversationStore:
	"""Return the store initialized during application startup."""
	store: ConversationStore | None = getattr(
		request.app.state, "conversation_store", None
	)
	if store is None:
		raise RuntimeError("Conversation store is not initialized")
	return store
