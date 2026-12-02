# -*- coding: utf-8 -*-
# File: backend/app/agents/tools/random_tools.py

"""Random-number tools available to the example chat agent."""

import secrets

from agents import function_tool


def pick_random_integer(minimum: int, maximum: int) -> int:
	"""Return a uniformly random integer between two inclusive bounds.

	``secrets`` is used instead of ``random`` so the helper also stays suitable
	if a developer copies it for something more sensitive than dice.

	This helper is deliberately free of agent and model concerns so it is easy
	to test.
	"""
	if minimum > maximum:
		raise ValueError(
			f"minimum ({minimum}) must not exceed maximum ({maximum})"
		)

	return minimum + secrets.randbelow(maximum - minimum + 1)


@function_tool
def random_number(minimum: int, maximum: int) -> str:
	"""Return a random whole number between two inclusive bounds.

	Use this tool whenever the user asks for a random number, a die roll, or a
	coin flip. For dice, pass 1 as the minimum and the number of sides as the
	maximum (for example 1 to 6 for a six-sided die), calling the tool once per
	die when the user asks for several. For a coin flip, use 1 and 2.

	Args:
		minimum: Smallest possible result, inclusive.
		maximum: Largest possible result, inclusive.
	"""
	try:
		return str(pick_random_integer(minimum, maximum))
	except ValueError as error:
		return f"Invalid range: {error}."
