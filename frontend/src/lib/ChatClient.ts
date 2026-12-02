"use strict"

export interface AgentToolInfo {
	name: string;
	description: string;
}

export interface ConversationSummary {
	id: string;
	title: string;
	createdAt: string;
	updatedAt: string;
	messageCount: number;
}

export interface ConversationMessage {
	id: number;
	role: "user" | "assistant" | "tool";
	content: string;
	toolName: string | null;
	toolCallId: string | null;
	toolStatus: "running" | "done" | null;
	createdAt: string;
}

export interface ConversationDetail {
	id: string;
	title: string;
	createdAt: string;
	updatedAt: string;
	messages: ConversationMessage[];
}

interface RawConversationSummary {
	id: string;
	title: string;
	created_at: string;
	updated_at: string;
	message_count: number;
}

interface RawConversationMessage {
	id: number;
	role: "user" | "assistant" | "tool";
	content: string;
	tool_name: string | null;
	tool_call_id: string | null;
	tool_status: "running" | "done" | null;
	created_at: string;
}

interface RawConversationDetail {
	id: string;
	title: string;
	created_at: string;
	updated_at: string;
	messages: RawConversationMessage[];
}

/**
 * BackendUnreachableError
 * @description
 * Thrown only when the chat request cannot reach the backend. Stream parsing
 * and state errors keep their original types.
 * */
export class BackendUnreachableError extends Error {
	constructor(cause?: unknown) {
		super("The backend could not be reached.", { cause });
		this.name = "BackendUnreachableError";
	}
}

/**
 * ChatClient
 * @description
 * Manages chat responses from the server.
 *
 * @class
 * @property {string} userChatPrompt
 * @property {boolean} useAgent
 * @property {string | null} conversationId
 * */
export default class ChatClient {
	userChatPrompt: string;
	authIdToken: string;
	useAgent: boolean;
	conversationId: string | null;
	constructor() {
		this.userChatPrompt = "";
		this.authIdToken = "";
		this.useAgent = false;
		this.conversationId = null;
	}

	/**
	 * @description
	 * Post a message to the chat server. When ``useAgent`` is true, the server
	 * runs the opt-in Agents SDK example; the default request is unchanged.
	 * When ``conversationId`` is set, the server resumes that conversation.
	 * @param {string} message Defaults to ``userChatPrompt``.
	 * @returns {Promise<Response>}
	 * @throws {Error}
	 * @throws {TypeError}
	 * @throws {SyntaxError}
	 * @throws {ReferenceError}
	 * @throws {RangeError}
	 *
	 * @example
	 * const chatClient = new ChatClient();
	 * chatClient.userChatPrompt = "Hello World";
	 * chatClient.postChatMessage();
	 */
	async postChatMessage(message: string = this.userChatPrompt): Promise<Response> {
		if (!message) throw new Error("Message is empty");
		if (message.length === 0) throw new Error("Message is empty");

		const payload: { message: string; agent?: boolean; conversation_id?: string } = { message };
		if (this.useAgent) payload.agent = true;
		if (this.conversationId !== null) payload.conversation_id = this.conversationId;

		const body: string = JSON.stringify(payload);
		let response: Response;
		try {
			response = await fetch("http://localhost:8000/chat", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Authorization": `Bearer ${this.authIdToken}`
				},
				body: body,
			});
		} catch (error) {
			console.error(error);
			throw new BackendUnreachableError(error);
		}
		return response;
	}

	/**
	 * @description
	 * Fetch the tools registered with the opt-in agent so the UI can tell the
	 * user what the all-or-nothing tool toggle enables.
	 * @returns {Promise<AgentToolInfo[]>}
	 * @throws {Error}
	 */
	async fetchAgentTools(): Promise<AgentToolInfo[]> {
		try {
			const response = await fetch("http://localhost:8000/chat/agent/tools");
			if (!response.ok) {
				throw new Error(`Unable to load agent tools (${response.status})`);
			}
			return await response.json() as AgentToolInfo[];
		} catch (error) {
			console.error(error);
			throw error;
		}
	}

	/**
	 * @description
	 * List the signed-in user's saved conversations, newest first.
	 * @returns {Promise<ConversationSummary[]>}
	 * @throws {Error}
	 */
	async listConversations(): Promise<ConversationSummary[]> {
		try {
			const response = await fetch("http://localhost:8000/chat/conversations", {
				headers: this.authHeaders()
			});
			if (!response.ok) {
				throw new Error(`Unable to load conversations (${response.status})`);
			}

			const body = await response.json() as RawConversationSummary[];
			return body.map((item) => ({
				id: item.id,
				title: item.title,
				createdAt: item.created_at,
				updatedAt: item.updated_at,
				messageCount: item.message_count
			}));
		} catch (error) {
			console.error(error);
			throw error;
		}
	}

	/**
	 * @description
	 * Load one saved conversation and its replayable transcript.
	 * @param {string} conversationId
	 * @returns {Promise<ConversationDetail>}
	 * @throws {Error}
	 */
	async fetchConversation(conversationId: string): Promise<ConversationDetail> {
		try {
			const response = await fetch(
				`http://localhost:8000/chat/conversations/${encodeURIComponent(conversationId)}`,
				{ headers: this.authHeaders() }
			);
			if (!response.ok) {
				throw new Error(`Unable to load conversation (${response.status})`);
			}

			const body = await response.json() as RawConversationDetail;
			return {
				id: body.id,
				title: body.title,
				createdAt: body.created_at,
				updatedAt: body.updated_at,
				messages: body.messages.map((message) => ({
					id: message.id,
					role: message.role,
					content: message.content,
					toolName: message.tool_name,
					toolCallId: message.tool_call_id,
					toolStatus: message.tool_status,
					createdAt: message.created_at
				}))
			};
		} catch (error) {
			console.error(error);
			throw error;
		}
	}

	/**
	 * @description
	 * Delete a saved conversation and its messages.
	 * @param {string} conversationId
	 * @returns {Promise<void>}
	 * @throws {Error}
	 */
	async deleteConversation(conversationId: string): Promise<void> {
		try {
			const response = await fetch(
				`http://localhost:8000/chat/conversations/${encodeURIComponent(conversationId)}`,
				{ method: "DELETE", headers: this.authHeaders() }
			);
			if (!response.ok) {
				throw new Error(`Unable to delete conversation (${response.status})`);
			}
		} catch (error) {
			console.error(error);
			throw error;
		}
	}

	private authHeaders(): { Authorization: string } {
		return { "Authorization": `Bearer ${this.authIdToken}` };
	}
}
