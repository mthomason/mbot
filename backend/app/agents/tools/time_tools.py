# -*- coding: utf-8 -*-
# File: backend/app/agents/tools/time_tools.py

"""Time-related tools available to the example chat agent."""

from datetime import UTC, datetime
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from agents import function_tool


def format_local_time(timezone: str, moment: datetime) -> str:
	"""Format ``moment`` in ``timezone`` using a stable, human-readable form.

	This helper is deliberately independent of the clock so tests can pass a
	fixed ``moment`` and assert the exact output.
	"""
	if moment.tzinfo is None:
		moment = moment.replace(tzinfo=UTC)

	localized: datetime = moment.astimezone(ZoneInfo(timezone))
	return localized.strftime("%Y-%m-%d %H:%M:%S %Z (%z)")


def utc_now() -> datetime:
	"""Return the current time in UTC.

	Tests monkeypatch this function to make tool output deterministic.
	"""
	return datetime.now(UTC)


@function_tool
def get_local_time(timezone: str = "UTC") -> str:
	"""Return the current local time for an IANA time zone.

	Use this tool whenever the user asks for the current time or date. Pass the
	user's IANA time zone when they mention one; otherwise use "UTC".

	Args:
		timezone: IANA time zone name, for example "America/New_York" or
			"Europe/London".
	"""
	try:
		return format_local_time(timezone, utc_now())
	except (ZoneInfoNotFoundError, ValueError):
		return (
			f"Unknown time zone {timezone!r}. "
			"Use an IANA name such as 'UTC' or 'Europe/London'."
		)
