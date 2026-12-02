#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# File: backend/mserv/mbot_config.py

import json
import os
from pathlib import Path
from pydantic import BaseModel, field_validator, Field, PrivateAttr
from typing import List

class MBotConfig(BaseModel):

	class ApplicationConfig(BaseModel):

		class ConnectionSettings(BaseModel):
			allow_origins: List[str] = Field(default_factory=list)

		class SqliteSettings(BaseModel):
			path: str = "data/mbot.sqlite3"

		class DatabaseSettings(BaseModel):
			sqlite: "MBotConfig.ApplicationConfig.SqliteSettings" = Field(
				default_factory=lambda: MBotConfig.ApplicationConfig.SqliteSettings()
			)

		@field_validator('log_level', mode='before')
		@classmethod
		def validate_log_level(cls, v):
			allowed_values = ["debug", "info", "warning", "error", "critical"]
			if v not in allowed_values:
				raise ValueError(f"log_level must be one of {allowed_values}")
			return v

		debug: bool
		log_level: str
		connection_settings: ConnectionSettings = Field(default_factory=ConnectionSettings)
		database_settings: DatabaseSettings = Field(default_factory=DatabaseSettings)

	name: str
	version: str
	description: str
	emojid: str
	appconfig: ApplicationConfig
	_config_dir: Path = PrivateAttr(default_factory=Path.cwd)

	@classmethod
	def load(cls, file_path: str) -> 'MBotConfig':
		try:
			with open(file_path, 'r') as file:
				config_dict = json.load(file)
				config = cls(**config_dict)
				config._config_dir = Path(file_path).resolve().parent
				return config
		except FileNotFoundError:
			raise FileNotFoundError(f"The configuration file {file_path} does not exist.")
		except json.JSONDecodeError as e:
			raise ValueError(f"Failed to decode JSON from {file_path}: {e}")

	@property
	def config_dir(self) -> Path:
		"""Directory containing the loaded config file."""
		return self._config_dir

	def sqlite_path(self) -> Path:
		"""Resolve the SQLite path, allowing tests/deploys to override it."""
		configured: str = (
			os.getenv("MBOT_SQLITE_PATH")
			or self.appconfig.database_settings.sqlite.path
		)
		path = Path(configured)
		if not path.is_absolute():
			path = self.config_dir / path
		return path

	def unload(self) -> dict:
		return self.model_dump()

type FastApiConnSettings = MBotConfig.ApplicationConfig.ConnectionSettings
