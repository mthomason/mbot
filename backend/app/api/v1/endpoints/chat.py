#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# File: backend/app/api/v1/endpoints/chat.py

import asyncio
import logging
from fastapi import APIRouter, HTTPException, Request, status
from fastapi.params import Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from typing import AsyncGenerator, Literal, Optional, Generator, Annotated
from uuid import UUID
from openai.types.chat import ChatCompletionChunk
from mserv.utilities.firebase_token_verifier import FirebaseTokenVerifier
from app.agents.chat_agent import (
	AgentTextDelta,
	AgentToolFinished,
	AgentToolStarted,
	build_chat_agent,
	describe_chat_tools,
	stream_agent_events,
)
import os
import openai

logger = logging.getLogger(__name__)

OPENAI_PREVIEW: bool = True

# Load the AI_MODEL_CHAT_FAST key
AI_MODEL_CHAT_FAST: str = os.getenv("AI_MODEL_CHAT_FAST", default="")
if not AI_MODEL_CHAT_FAST:
	AI_MODEL_CHAT_FAST = "gpt-4o-mini"

# Load the OpenAI API base URL from the environment variables
OPENAI_BASE_URL: str = os.getenv("OPENAI_BASE_URL_MBOT", default="")

# Load the OpenAI API key from the environment variables
OPENAI_API_KEY: str = os.getenv("OPENAI_API_KEY_MBOT", default="")
if OPENAI_API_KEY == "":
	raise Exception("OpenAI API key not found in environment variables")

# Load the Google Project ID from the environment variables
GOOGLE_PROJECT_ID: str = os.getenv("GOOGLE_PROJECT_ID_MBOT", default="")
if GOOGLE_PROJECT_ID == "":
	raise Exception("Google Project ID not found in environment variables")

router: APIRouter = APIRouter()
if router is None:
	raise Exception("Failed to initialize API router")

async_openai_client: openai.AsyncOpenAI

if not OPENAI_BASE_URL:
	async_openai_client = openai.AsyncClient(
		api_key=OPENAI_API_KEY
	)
else:
	async_openai_client = openai.AsyncClient(
		base_url=OPENAI_BASE_URL,
		api_key=OPENAI_API_KEY
	)

if async_openai_client is None:
	raise Exception("Failed to initialize OpenAI client")

chats: dict[UUID, list[dict[str, str]]] = {}

class ChatMessage(BaseModel):
	message: str
	# Opt in to the Agents SDK example. The default path below is unchanged.
	agent: bool = False

class ChatResponse(BaseModel):
	user_id: str
	content: str = ""
	is_end: bool = False
	event: Literal["message", "tool_start", "tool_end", "done", "error"] = "message"
	tool_name: str | None = None
	tool_call_id: str | None = None

class AgentToolInfoResponse(BaseModel):
	name: str
	description: str

async def get_chat_response_async(message: str) -> openai.AsyncStream[ChatCompletionChunk] | None:
	return await async_openai_client.chat.completions.create(
					model = AI_MODEL_CHAT_FAST,
					messages = [
						{"role": "system", "content": "You are a helpful assistant."},
						{"role": "user", "content": message},
						],
					stream = True
				)

def handle_openai_status_error(e: openai.APIStatusError, user_id: str) -> Generator[str, None, None]:
	error_array: list[str] = e.message.split(" ")
	max_index: int = len(error_array) - 1

	for i, chunk in enumerate(error_array):
		is_end: bool = (i == max_index)
		content: str = chunk + " " if chunk else ""
		yield ChatResponse(user_id=user_id, content=content, is_end=is_end).model_dump_json() + "\n"

# Get the current user ID from the request
async def get_current_user_id(request: Request) -> str:
	auth_token: str | None = request.headers.get('Authorization')
	if not auth_token:
		raise HTTPException(status_code=401, detail="Token is missing")

	auth_token = auth_token.replace("Bearer ", "")

	verifier: FirebaseTokenVerifier = FirebaseTokenVerifier(GOOGLE_PROJECT_ID)
	user_id: Optional[str] = None
	try:
		user_id = verifier.get_user_id(auth_token)
	except Exception:
		# An invalid or expired token must be a 401, not an unhandled 500.
		user_id = None

	if user_id is None:
		raise HTTPException(status_code=401, detail="User not authenticated")

	return user_id


async def stream_agent_ndjson(message: str, user_id: str) -> AsyncGenerator[str, None]:
	"""Translate the agent's semantic events into NDJSON for the browser."""
	try:
		agent = build_chat_agent(
			model=AI_MODEL_CHAT_FAST,
			openai_client=async_openai_client,
		)
		async for agent_event in stream_agent_events(agent=agent, message=message):
			if isinstance(agent_event, AgentTextDelta):
				response = ChatResponse(
					user_id=user_id,
					content=agent_event.text,
					event="message",
				)
			elif isinstance(agent_event, AgentToolStarted):
				response = ChatResponse(
					user_id=user_id,
					event="tool_start",
					tool_name=agent_event.tool_name,
					tool_call_id=agent_event.call_id,
				)
			elif isinstance(agent_event, AgentToolFinished):
				response = ChatResponse(
					user_id=user_id,
					event="tool_end",
					tool_name=agent_event.tool_name,
					tool_call_id=agent_event.call_id,
				)
			else:
				continue

			yield response.model_dump_json() + "\n"

		# The stream has already started, so signal completion in-band.
		yield ChatResponse(user_id=user_id, event="done", is_end=True).model_dump_json() + "\n"
	except Exception:
		logger.exception("Agent chat request failed for user %s", user_id)
		yield ChatResponse(
			user_id=user_id,
			content="The agent request failed. Please try again.",
			event="error",
			is_end=True,
		).model_dump_json() + "\n"


@router.get("/chat/agent/tools", response_model=list[AgentToolInfoResponse])
async def agent_tools_endpoint() -> list[AgentToolInfoResponse]:
	"""List the tools registered with the opt-in agent.

	This is public capability metadata; it contains no user data.
	"""
	return [
		AgentToolInfoResponse(name=tool.name, description=tool.description)
		for tool in describe_chat_tools()
	]


@router.post("/chat", status_code=status.HTTP_200_OK)
async def chat_endpoint_async(chat_message: ChatMessage,
							  user_id: Annotated[str, Depends(get_current_user_id)]) -> StreamingResponse:
	if chat_message.message is None:
		raise HTTPException(status_code=400, detail="No message provided")
	if len(chat_message.message) == 0:
		raise HTTPException(status_code=400, detail="Empty message provided")
	if len(chat_message.message) > 1024:
		raise HTTPException(status_code=400, detail="Message too long")

	async def event_stream_json_async() -> AsyncGenerator[str, None]:
		if chat_message.agent:
			async for line in stream_agent_ndjson(chat_message.message, user_id):
				yield line
			return

		try:
			response: openai.AsyncStream[ChatCompletionChunk] | None = await get_chat_response_async(chat_message.message)
			is_end: bool = False
			if response is None:
				raise HTTPException(status_code=500, detail="Failed to get OpenAI response")
			async for chunk in response:
				is_end = chunk.choices[0].finish_reason == "stop"
				content: str | None = chunk.choices[0].delta.content
				if not content: content = ""
				yield ChatResponse(user_id=user_id,
								   content=content,
								   is_end=is_end).model_dump_json() + "\n"

		except openai.RateLimitError as e:
			for error_msg in handle_openai_status_error(e, user_id):
				yield str(error_msg)

		except openai.AuthenticationError as e:
			for error_msg in handle_openai_status_error(e, user_id):
				yield str(error_msg)

		except openai.APIStatusError as e:
			for error_msg in handle_openai_status_error(e, user_id):
				yield str(error_msg)

		except openai.APIError as e:
			raise HTTPException(status_code=500, detail=str(e.message))
		
		except Exception as e:
			raise HTTPException(status_code=400, detail=str(e))

	return StreamingResponse(event_stream_json_async(), media_type="application/x-ndjson")
