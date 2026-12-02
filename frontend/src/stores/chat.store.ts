"use strict"

import { writable, type Writable } from "svelte/store";
import {
	addUserMessage,
	createChatState,
	reduceChatEvent,
	setStreaming,
	type ChatState
} from "../lib/ChatState";
import type { ChatStreamEvent } from "../lib/ChatStreamParser";

export interface ChatStore {
	/** Read-only chat state consumed by the chat component. */
	chat: Pick<Writable<ChatState>, "subscribe">;
	beginUserTurn(content: string): void;
	applyChatEvent(event: ChatStreamEvent): void;
	endTurn(): void;
	appendError(content: string): void;
}

/**
 * @description
 * Create a chat store for one chat window. Keeping the store per component
 * preserves the previous behavior where navigating away cleared the chat.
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
				reduceChatEvent(state, { type: "error", content: `Error: ${content}` })
			);
		}
	};
}
