"use strict"

/**
 * ChatStreamEvent
 * @description
 * Semantic events emitted by the chat backend.
 * @typedef {Object} ChatStreamEvent
 */
export type ChatStreamEvent =
	| { type: "message"; content: string; isEnd: boolean; conversationId: string | null }
	| { type: "tool_start"; toolName: string; toolCallId: string | null; conversationId: string | null }
	| { type: "tool_end"; toolName: string | null; toolCallId: string | null; conversationId: string | null }
	| { type: "error"; content: string; conversationId: string | null };

interface RawChatChunk {
	content?: string;
	is_end?: boolean;
	event?: string;
	conversation_id?: string | null;
	tool_name?: string | null;
	tool_call_id?: string | null;
}

/**
 * ChatStreamParser
 * @description
 * Parses the NDJSON stream returned by ``POST /chat``. NDJSON records can be
 * split across network chunks, so the parser buffers incomplete lines and
 * emits complete events as they arrive.
 *
 * @class
 * @property {string} buffer
 *
 * @example
 * const parser = new ChatStreamParser();
 * for await (const event of parser.read(response)) {
 *   console.log(event.type);
 * }
 */
export default class ChatStreamParser {
	private buffer: string;

	constructor() {
		this.buffer = "";
	}

	/**
	 * @description
	 * Add a decoded chunk and return every complete event it contains.
	 * @param {string} chunk
	 * @returns {ChatStreamEvent[]}
	 */
	push(chunk: string): ChatStreamEvent[] {
		this.buffer += chunk;
		const lines: string[] = this.buffer.split("\n");
		this.buffer = lines.pop() ?? "";

		const events: ChatStreamEvent[] = [];
		for (const line of lines) {
			const event = this.parseLine(line);
			if (event !== null) events.push(event);
		}
		return events;
	}

	/**
	 * @description
	 * Parse any trailing record left after the stream closes.
	 * @returns {ChatStreamEvent[]}
	 */
	flush(): ChatStreamEvent[] {
		const remaining: string = this.buffer;
		this.buffer = "";
		const event = this.parseLine(remaining);
		return event === null ? [] : [event];
	}

	/**
	 * @description
	 * Read and parse a streaming HTTP response.
	 * @param {Response} response
	 * @returns {AsyncGenerator<ChatStreamEvent>}
	 * @throws {Error}
	 */
	async *read(response: Response): AsyncGenerator<ChatStreamEvent> {
		const reader = response.body?.getReader();
		if (reader === undefined) throw new Error("Response body is not readable.");

		const decoder = new TextDecoder("utf-8");
		try {
			while (true) {
				const { done, value } = await reader.read();
				if (done) break;

				const events = this.push(decoder.decode(value, { stream: true }));
				for (const event of events) yield event;
			}

			for (const event of this.flush()) yield event;
		} finally {
			// The consumer may stop at the terminal event before the server
			// closes the connection, so release it explicitly.
			try {
				await reader.cancel();
			} catch {
				// The stream was already closed.
			}
			reader.releaseLock();
		}
	}

	private parseLine(line: string): ChatStreamEvent | null {
		const trimmed: string = line.trim();
		if (trimmed.length === 0) return null;

		try {
			const chunk = JSON.parse(trimmed) as RawChatChunk;
			const conversationId: string | null = chunk.conversation_id ?? null;
			switch (chunk.event) {
				case "tool_start":
					return {
						type: "tool_start",
						toolName: chunk.tool_name || "tool",
						toolCallId: chunk.tool_call_id ?? null,
						conversationId
					};
				case "tool_end":
					return {
						type: "tool_end",
						toolName: chunk.tool_name ?? null,
						toolCallId: chunk.tool_call_id ?? null,
						conversationId
					};
				case "error":
					return {
						type: "error",
						content: chunk.content || "The agent request failed.",
						conversationId
					};
				case "done":
					return { type: "message", content: "", isEnd: true, conversationId };
				default:
					// Older servers omit `event`; treat those records as text.
					return {
						type: "message",
						content: chunk.content ?? "",
						isEnd: chunk.is_end === true,
						conversationId
					};
			}
		} catch (error) {
			console.error("Skipping malformed chat stream line:", error, "Line:", trimmed);
			return null;
		}
	}
}
