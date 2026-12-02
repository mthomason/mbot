# -*- coding: utf-8 -*-
# File: backend/app/api/v1/endpoints/conversations.py

"""Read and delete the authenticated user's saved chat history."""

from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel

from app.api.v1.dependencies import get_conversation_store, get_current_user_id
from app.storage.conversations import ConversationStore, Message

router: APIRouter = APIRouter()


class ConversationSummaryResponse(BaseModel):
	id: str
	title: str
	created_at: str
	updated_at: str
	message_count: int


class MessageResponse(BaseModel):
	id: int
	role: Literal["user", "assistant", "tool"]
	content: str
	tool_name: str | None = None
	tool_call_id: str | None = None
	tool_status: str | None = None
	created_at: str


class ConversationDetailResponse(BaseModel):
	id: str
	title: str
	created_at: str
	updated_at: str
	messages: list[MessageResponse]


def _message_response(message: Message) -> MessageResponse:
	return MessageResponse(
		id=message.id,
		role=message.role,
		content=message.content,
		tool_name=message.tool_name,
		tool_call_id=message.tool_call_id,
		tool_status=message.tool_status,
		created_at=message.created_at,
	)


@router.get(
	"/chat/conversations",
	response_model=list[ConversationSummaryResponse],
)
def list_conversations(
	user_id: Annotated[str, Depends(get_current_user_id)],
	store: Annotated[ConversationStore, Depends(get_conversation_store)],
	limit: int = Query(50, ge=1, le=200),
) -> list[ConversationSummaryResponse]:
	"""List the current user's conversations, newest first."""
	return [
		ConversationSummaryResponse(
			id=conversation.id,
			title=conversation.title,
			created_at=conversation.created_at,
			updated_at=conversation.updated_at,
			message_count=conversation.message_count,
		)
		for conversation in store.list_conversations(user_id, limit)
	]


@router.get(
	"/chat/conversations/{conversation_id}",
	response_model=ConversationDetailResponse,
)
def get_conversation(
	conversation_id: str,
	user_id: Annotated[str, Depends(get_current_user_id)],
	store: Annotated[ConversationStore, Depends(get_conversation_store)],
) -> ConversationDetailResponse:
	"""Return one conversation and its transcript in display order."""
	conversation = store.get_conversation(user_id, conversation_id)
	if conversation is None:
		# Do not reveal whether the conversation belongs to someone else.
		raise HTTPException(status_code=404, detail="Conversation not found")

	messages = store.list_messages(user_id, conversation_id) or []
	return ConversationDetailResponse(
		id=conversation.id,
		title=conversation.title,
		created_at=conversation.created_at,
		updated_at=conversation.updated_at,
		messages=[_message_response(message) for message in messages],
	)


@router.delete(
	"/chat/conversations/{conversation_id}",
	status_code=status.HTTP_204_NO_CONTENT,
)
def delete_conversation(
	conversation_id: str,
	user_id: Annotated[str, Depends(get_current_user_id)],
	store: Annotated[ConversationStore, Depends(get_conversation_store)],
) -> None:
	"""Delete a conversation and its messages."""
	if not store.delete_conversation(user_id, conversation_id):
		raise HTTPException(status_code=404, detail="Conversation not found")
