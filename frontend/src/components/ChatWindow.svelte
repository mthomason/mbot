<!-- /frontend/src/components/ChatWindow.svelte -->

<script lang="ts">
	import { onMount, afterUpdate } from "svelte";
	import MarkdownIt from "markdown-it";
	import ChatClient, { type AgentToolInfo } from "../lib/ChatClient.ts";
	import ChatStreamParser from "../lib/ChatStreamParser.ts";
	import { createChatStore } from "../stores/chat.store.ts";
	import { authentication } from "../stores/auth.store.ts";

	let chatClient: ChatClient = new ChatClient();
	let chatWindowElement: HTMLDivElement;
	let agentEnabled: boolean = false;
	let agentTools: AgentToolInfo[] = [];
	let agentToolsError: string = "";
	const markdownDecoder: InstanceType<typeof MarkdownIt> = new MarkdownIt();
	const {
		chat,
		appendError,
		applyChatEvent,
		beginUserTurn,
		endTurn
	} = createChatStore();

	function renderMarkdown(content: string): string {
		return markdownDecoder.render(content);
	}

	async function readErrorDetail(response: Response): Promise<string> {
		const text: string = await response.text();
		try {
			const body = JSON.parse(text) as { detail?: unknown };
			if (typeof body.detail === "string") return body.detail;
		} catch {
			// Not a JSON error body; fall back to the raw text.
		}
		return text || `Chat request failed (${response.status})`;
	}

	async function loadAgentTools(): Promise<void> {
		try {
			agentTools = await chatClient.fetchAgentTools();
		} catch {
			agentToolsError = "The agent tool list is unavailable.";
		}
	}

	/**
	 * @function sendChatMessageAsync
	 * @description
	 * Send a message to the chat server and apply the parsed stream events.
	 * @param {Event} event
	 * @returns void
	 */
	async function sendChatMessageAsync(event: Event) {
		if ($chat.isStreaming || !chatClient.userChatPrompt) return;

		event.preventDefault();

		const prompt: string = chatClient.userChatPrompt;
		chatClient.userChatPrompt = "";
		chatClient.authIdToken = $authentication?.id_token ?? "";
		chatClient.useAgent = agentEnabled;

		beginUserTurn(prompt);

		try {
			const response: Response = await chatClient.postChatMessage(prompt);
			if (!response.ok) {
				throw new Error(await readErrorDetail(response));
			}

			const parser = new ChatStreamParser();
			for await (const streamEvent of parser.read(response)) {
				applyChatEvent(streamEvent);
				if (streamEvent.type === "message" && streamEvent.isEnd) break;
			}
		} catch (error: unknown) {
			appendError(error instanceof Error ? error.message : "An error occurred.");
			console.error(error);
		} finally {
			endTurn();
		}
	}

	/**
	 * @function handleKeyDown
	 * @description
	 * Send a message to the chat server and receive a response.
	 * @param {KeyboardEvent} event
	 * @returns void
	 */
	async function handleKeyDown(event: KeyboardEvent) {
		// keyCode 13 is the Enter key
		const key = event.key || String.fromCharCode(event.keyCode);
		if ((key === 'Enter' || key === '\n') && !event.shiftKey) {
			await sendChatMessageAsync(event);
		}
	}

	/**
	 * @function handleClick
	 * @description
	 * Send a message to the chat server and receive a response.
	 * @param {MouseEvent} event
	 * @returns void
	 */
	async function handleClick(event: MouseEvent) {
		try {
			if (event.shiftKey) {
				chatClient.userChatPrompt += "\n";
			} else {
				await sendChatMessageAsync(event);
			}
		} catch (error) {
			console.error(error);
		}
	}

	/**
	 * @function onMount
	 * @description
	 * Run after the component mounts.
	 * @param void
	 * @returns void
	 */
	onMount(() => {
		try {
			chatWindowElement.focus();
			chatWindowElement.scrollTop = chatWindowElement.scrollHeight;
		} catch (error) {
			console.error(error);
		}

		void loadAgentTools();
	});

	/**
	 * @function afterUpdate
	 * @description
	 * Run after the component updates.
	 * @param void
	 * @returns void
	 */
	afterUpdate(() => {
		try {
			chatWindowElement.scrollTop = chatWindowElement.scrollHeight;
		} catch (error) {
			console.error(error);
		}
	});
</script>

<div id="chat-window" bind:this={chatWindowElement}
	 aria-busy={$chat.isStreaming}
	 class="w-full h-96 overflow-auto p-4 bg-surface-200 rounded-lg variant-filled-surface">
	{#each $chat.entries as entry (entry.id)}
		{#if entry.kind === "tool"}
			<div class="tool-activity flex items-center gap-2 p-2 mb-2 rounded-lg
						bg-gray-300 text-gray-900 dark:bg-gray-700 dark:text-gray-100
						mr-auto text-sm"
				 role="status"
				 data-status={entry.status}>
				<span aria-hidden="true">{entry.status === "running" ? "⏳" : "✓"}</span>
				<span>
					{entry.status === "running" ? "Running" : "Used"}
					<code class="bg-gray-200 text-gray-900 dark:bg-gray-600 dark:text-gray-100">{entry.name}</code>
				</span>
			</div>
		{:else}
			<div class="{entry.role}
						{`message p-2 mb-2 rounded-lg ${entry.role === 'user' ?
							'bg-blue-400 text-white ml-auto' :
							'bg-gray-400 text-black mr-auto'}`}">
				{#if entry.role === "bot"}
					<p class="prose">{@html renderMarkdown(entry.content)}</p>
				{:else}
					<p class="prose">{entry.content}</p>
				{/if}
			</div>
		{/if}
	{/each}
</div>

<div class="mt-3">
	<label class="flex items-center gap-2 text-sm" for="agent-toggle">
		<input id="agent-toggle" type="checkbox" bind:checked={agentEnabled} />
		Use agent example (tool use)
	</label>

	{#if agentTools.length > 0}
		<details class="mt-2 text-sm text-gray-600 dark:text-gray-300">
			<summary class="cursor-pointer">
				When enabled, the agent can use all registered tools
				({agentTools.length}): {agentTools.map((tool) => tool.name).join(", ")}
			</summary>
			<ul class="mt-2 space-y-2">
				{#each agentTools as tool (tool.name)}
					<li>
						<code class="bg-gray-200 text-gray-900 dark:bg-gray-700 dark:text-gray-100">{tool.name}</code>
						— {tool.description.split("\n\n")[0]}
					</li>
				{/each}
			</ul>
		</details>
	{:else if agentToolsError}
		<p class="mt-2 text-xs text-gray-600 dark:text-gray-300">{agentToolsError}</p>
	{/if}
</div>

<div id="mbot-prompt" class="mt-4 flex items-center">
	<textarea bind:value={chatClient.userChatPrompt}
			  on:keydown={handleKeyDown}
			  class="bg-surface-200 ring-0 flex-grow mx-2 p-2
						rounded-lg border-2 border-gray-200 text-black"
			  name="prompt"
			  id="prompt"
			  placeholder="Write a message..."
			  rows="1">
	</textarea>
	<button class="variant-filled-primary bg-blue-500 text-white p-2
						rounded-lg"
			disabled={$chat.isStreaming}
			on:click={handleClick}>Send</button>
</div>

<style>
	.message {
		max-width: 80%;
		word-wrap: break-word;
	}
</style>
