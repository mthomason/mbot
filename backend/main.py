#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# File: backend/main.py

import logging
from typing import List
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, validator
import json

from app.api.v1.endpoints import chat, conversations, setup
from mserv.mbot_config import MBotConfig, FastApiConnSettings
from mserv.mbot_delegate import MbotDelegate
from mserv.settings import missing_required_settings

appdelegate: MbotDelegate = MbotDelegate()
loaded: bool = appdelegate.load()

mbotconfig: MBotConfig = appdelegate.mbotconfig
fastapi_app: FastAPI = appdelegate.fastapi_app

conn_settings: FastApiConnSettings = mbotconfig.appconfig.connection_settings

fastapi_app.add_middleware(
	CORSMiddleware,
	allow_origins=conn_settings.allow_origins,
	allow_credentials=True,
	allow_methods=["*"],
	allow_headers=["*"],
)

fastapi_app.include_router(chat.router)
fastapi_app.include_router(conversations.router)
fastapi_app.include_router(setup.router)

missing_settings = missing_required_settings()
if missing_settings:
	logging.getLogger(__name__).warning(
		"Backend setup is incomplete; missing: %s. Open /setup for instructions.",
		", ".join(missing_settings),
	)

@fastapi_app.get("/")
def read_root() -> dict[str, str]:
	return {"app": mbotconfig.emojid}

@fastapi_app.get("/name")
def name() -> dict[str, str]:
	return {"name": mbotconfig.name}

@fastapi_app.get("/version")
def version() -> dict[str, str]:
	return {"version": mbotconfig.version}

@fastapi_app.get("/health")
def health() -> dict[str, str]:
	return {"status": "ok"}

@fastapi_app.get("/ping")
def ping() -> dict[str, str]:
	return {"ping": "pong"}
