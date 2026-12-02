"use strict"

import type { ChatStreamEvent } from "./ChatStreamParser";

export interface ChatMessageEntry {
	id: number;
	kind: "message";
	role: "user" | "bot";
	content: string;
}

export interface ChatToolEntry {
	id: number;
	kind: "tool";
	name: string;
	status: "running" | "done";
	callId: string | null;
}

export type ChatEntry = ChatMessageEntry | ChatToolEntry;

export interface ChatState {
	entries: ChatEntry[];
	isStreaming: boolean;
	nextEntryId: number;
	conversationId: string | null;
}

/** One message as stored by the backend and replayed into the UI. */
export interface TranscriptMessage {
	role: "user" | "assistant" | "tool";
	content: string;
	toolName?: string | null;
	toolCallId?: string | null;
	toolStatus?: "running" | "done" | null;
}

/**
 * @description
 * Create an empty chat state. Entry ids make Svelte's keyed ``#each`` stable
 * while text streams in.
 * @param {string | null} conversationId Saved conversation to continue, if any.
 * @returns {ChatState}
 */
export function createChatState(conversationId: string | null = null): ChatState {
	return { entries: [], isStreaming: false, nextEntryId: 1, conversationId };
}

/**
 * @description
 * Rebuild the UI state from a saved transcript, including tool activity.
 * @param {string} conversationId
 * @param {TranscriptMessage[]} messages Ordered transcript rows.
 * @returns {ChatState}
 */
export function hydrateChatState(
	conversationId: string,
	messages: TranscriptMessage[]
): ChatState {
	let nextEntryId: number = 1;
	const entries: ChatEntry[] = messages.map((message): ChatEntry => {
		const id: number = nextEntryId++;
		if (message.role === "tool") {
			return {
				id,
				kind: "tool",
				name: message.toolName ?? "tool",
				status: message.toolStatus === "running" ? "running" : "done",
				callId: message.toolCallId ?? null
			};
		}

		return {
			id,
			kind: "message",
			role: message.role === "assistant" ? "bot" : "user",
			content: message.content
		};
	});

	return { entries, isStreaming: false, nextEntryId, conversationId };
}

/**
 * @description
 * Record the server-assigned id after a new conversation starts.
 * @param {ChatState} state
 * @param {string} conversationId
 * @returns {ChatState}
 */
export function setConversationId(
	state: ChatState,
	conversationId: string | null
): ChatState {
	return { ...state, conversationId };
}

/**
 * @description
 * Append the prompt that the user just sent.
 * @param {ChatState} state
 * @param {string} content
 * @returns {ChatState}
 */
export function addUserMessage(state: ChatState, content: string): ChatState {
	return {
		...state,
		entries: [
			...state.entries,
			{ id: state.nextEntryId, kind: "message", role: "user", content }
		],
		nextEntryId: state.nextEntryId + 1
	};
}

/**
 * @description
 * Append streamed assistant text. Consecutive chunks share one message entry;
 * text after a tool activity starts a new entry so ordering stays correct.
 * @param {ChatState} state
 * @param {string} content
 * @returns {ChatState}
 */
export function appendBotContent(state: ChatState, content: string): ChatState {
	if (content.length === 0) return state;

	const last: ChatEntry | undefined = state.entries[state.entries.length - 1];
	if (last !== undefined && last.kind === "message" && last.role === "bot") {
		const entries: ChatEntry[] = state.entries.slice(0, -1);
		entries.push({ ...last, content: last.content + content });
		return { ...state, entries };
	}

	return {
		...state,
		entries: [
			...state.entries,
			{ id: state.nextEntryId, kind: "message", role: "bot", content }
		],
		nextEntryId: state.nextEntryId + 1
	};
}

/**
 * @description
 * Append an error as its own message entry so it never gets merged into a
 * partially streamed answer.
 * @param {ChatState} state
 * @param {string} content
 * @returns {ChatState}
 */
export function appendErrorMessage(state: ChatState, content: string): ChatState {
	return {
		...state,
		entries: [
			...state.entries,
			{ id: state.nextEntryId, kind: "message", role: "bot", content }
		],
		nextEntryId: state.nextEntryId + 1
	};
}

/**
 * @description
 * Mark a tool call as running. Tool names come from the backend, so new tools
 * need no frontend changes to appear here.
 * @param {ChatState} state
 * @param {string} name
 * @param {string | null} callId
 * @returns {ChatState}
 */
export function startTool(state: ChatState, name: string, callId: string | null): ChatState {
	const existingIndex: number = findToolIndex(state.entries, callId);
	if (existingIndex >= 0) return updateTool(state, existingIndex, { name, status: "running" });

	return {
		...state,
		entries: [
			...state.entries,
			{
				id: state.nextEntryId,
				kind: "tool",
				name,
				status: "running",
				callId
			}
		],
		nextEntryId: state.nextEntryId + 1
	};
}

/**
 * @description
 * Mark a tool call as finished.
 * @param {ChatState} state
 * @param {string | null} name
 * @param {string | null} callId
 * @returns {ChatState}
 */
export function finishTool(
	state: ChatState,
	name: string | null,
	callId: string | null
): ChatState {
	const index: number = findToolIndex(state.entries, callId);
	if (index < 0) return state;

	const current: ChatEntry = state.entries[index];
	const resolvedName: string = name ?? (current.kind === "tool" ? current.name : "tool");
	return updateTool(state, index, { name: resolvedName, status: "done" });
}

/**
 * @description
 * Apply one parsed stream event to the chat state.
 * @param {ChatState} state
 * @param {ChatStreamEvent} event
 * @returns {ChatState}
 */
export function reduceChatEvent(state: ChatState, event: ChatStreamEvent): ChatState {
	switch (event.type) {
		case "message":
			return appendBotContent(state, event.content);
		case "tool_start":
			return startTool(state, event.toolName, event.toolCallId);
		case "tool_end":
			return finishTool(state, event.toolName, event.toolCallId);
		case "error":
			return appendErrorMessage(state, event.content);
	}
}

/**
 * @description
 * Track whether a request is in flight.
 * @param {ChatState} state
 * @param {boolean} isStreaming
 * @returns {ChatState}
 */
export function setStreaming(state: ChatState, isStreaming: boolean): ChatState {
	return { ...state, isStreaming };
}

function findToolIndex(entries: ChatEntry[], callId: string | null): number {
	if (callId !== null) {
		return entries.findIndex(
			(entry) => entry.kind === "tool" && entry.callId === callId
		);
	}

	for (let i = entries.length - 1; i >= 0; i--) {
		const entry: ChatEntry | undefined = entries[i];
		if (entry !== undefined && entry.kind === "tool" && entry.status === "running") {
			return i;
		}
	}
	return -1;
}

function updateTool(
	state: ChatState,
	index: number,
	updates: Partial<Pick<ChatToolEntry, "name" | "status">>
): ChatState {
	const current: ChatEntry | undefined = state.entries[index];
	if (current === undefined || current.kind !== "tool") return state;

	const entries: ChatEntry[] = state.entries.slice();
	entries[index] = { ...current, ...updates };
	return { ...state, entries };
}
