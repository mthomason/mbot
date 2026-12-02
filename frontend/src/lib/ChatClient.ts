"use strict"

export interface AgentToolInfo {
	name: string;
	description: string;
}

/**
 * ChatClient
 * @description
 * Manages chat responses from the server.
 * 
 * @class
 * @property {string} userChatPrompt
 * @property {boolean} useAgent
 * */
export default class ChatClient {
	userChatPrompt: string;
	authIdToken: string;
	useAgent: boolean;
	constructor() {
		this.userChatPrompt = "";
		this.authIdToken = "";
		this.useAgent = false;
	}

	/**
	 * @description
	 * Post a message to the chat server. When ``useAgent`` is true, the server
	 * runs the opt-in Agents SDK example; the default request is unchanged.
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

		try {
			const payload: { message: string; agent?: boolean } = { message };
			if (this.useAgent) payload.agent = true;

			const body: string = JSON.stringify(payload);
			const response = await fetch("http://localhost:8000/chat", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Authorization": `Bearer ${this.authIdToken}`
				},
				body: body,
			});
			return response;
		} catch (error) {
			console.error(error);
			throw error;
		}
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
}
