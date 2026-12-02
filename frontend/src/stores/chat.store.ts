"use strict"

import { writable, type Writable } from "svelte/store";
import {
	addUserMessage,
	createChatState,
	hydrateChatState,
	reduceChatEvent,
	setConversationId,
	setStreaming,
	type ChatState,
	type TranscriptMessage
} from "../lib/ChatState";
import type { ChatStreamEvent } from "../lib/ChatStreamParser";

export interface ChatStore {
	/** Read-only chat state consumed by the chat component. */
	chat: Pick<Writable<ChatState>, "subscribe">;
	beginUserTurn(content: string): void;
	applyChatEvent(event: ChatStreamEvent): void;
	endTurn(): void;
	appendError(content: string): void;
	setConversationId(conversationId: string | null): void;
	hydrate(conversationId: string, messages: TranscriptMessage[]): void;
	reset(): void;
}

/**
 * @description
 * Create a chat store for one chat window. The store owns the live transcript,
 * while the page owns which saved conversation is selected.
 * @returns {ChatStore}
 */
export function createChatStore(): ChatStore {
	const store: Writable<ChatState> = writable(createChatState());

	return {
		chat: { subscribe: store.subscribe },

		beginUserTurn(content: string): void {
			store.update((state) => setStreaming(addUserMessage(state, content), true));
		},

		applyChatEvent(event: ChatStreamEvent): void {
			store.update((state) => reduceChatEvent(state, event));
		},

		endTurn(): void {
			store.update((state) => setStreaming(state, false));
		},

		appendError(content: string): void {
			store.update((state) =>
				reduceChatEvent(state, {
					type: "error",
					content: `Error: ${content}`,
					conversationId: state.conversationId
				})
			);
		},

		setConversationId(conversationId: string | null): void {
			store.update((state) => setConversationId(state, conversationId));
		},

		hydrate(conversationId: string, messages: TranscriptMessage[]): void {
			store.set(hydrateChatState(conversationId, messages));
		},

		reset(): void {
			store.set(createChatState());
		}
	};
}
