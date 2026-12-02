<!-- /frontend/src/components/ChatWindow.svelte -->

<script lang="ts">
	import { onMount, afterUpdate } from "svelte";
	import { resolve } from "$app/paths";
	import MarkdownIt from "markdown-it";
	import ChatClient, { BackendUnreachableError } from "../lib/ChatClient.ts";
	import ChatStreamParser from "../lib/ChatStreamParser.ts";
	import { createChatStore } from "../stores/chat.store.ts";
	import { authentication } from "../stores/auth.store.ts";
	import Login from "./Login.svelte";

	export let conversationId: string | null = null;
	export let resetToken: number = 0;
	export let onConversationChange: (id: string | null) => void = () => {};
	export let onTurnComplete: () => void = () => {};
	export let onStreamingChange: (streaming: boolean) => void = () => {};
	export let onLoadingChange: (loading: boolean) => void = () => {};

	let chatClient: ChatClient = new ChatClient();
	let chatWindowElement: HTMLDivElement;
	let agentEnabled: boolean = false;
	// Internal bookkeeping rather than UI state: mutating these properties must
	// not re-trigger the reactive selection block.
	const loadState: { loadedConversationId: string | null; requestId: number } = {
		loadedConversationId: null,
		requestId: 0
	};
	let lastPropConversationId: string | null = null;
	let lastResetToken: number = resetToken;
	let isLoadingConversation: boolean = false;
	let lastUserId: string | null = null;
	const markdownDecoder: InstanceType<typeof MarkdownIt> = new MarkdownIt();
	const {
		chat,
		appendError,
		applyChatEvent,
		beginUserTurn,
		endTurn,
		hydrate,
		reset,
		setConversationId
	} = createChatStore();

	// Mirror the store into reactive values so the template tracks the
	// dependencies directly (function calls inside the template do not).
	let authResolved: boolean;
	let isAuthenticated: boolean;
	$: authResolved = $authentication.firebase_controlled;
	$: isAuthenticated = $authentication.user_active;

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

	function setLoading(loading: boolean): void {
		isLoadingConversation = loading;
		onLoadingChange(loading);
	}

	// Reading the bookkeeping through helpers keeps it out of the reactive
	// statement's dependency graph; it is only a re-entry guard.
	function hasLoadedConversation(): boolean {
		return loadState.loadedConversationId !== null;
	}

	function isConversationLoaded(id: string): boolean {
		return loadState.loadedConversationId === id;
	}

	/**
	 * @function resetChat
	 * @description
	 * Clear the live transcript and detach from the selected conversation.
	 * @returns void
	 */
	function resetChat(): void {
		// Invalidate any in-flight transcript fetch before clearing state.
		loadState.requestId += 1;
		setLoading(false);
		chatClient.userChatPrompt = "";
		chatClient.conversationId = null;
		loadState.loadedConversationId = null;
		reset();
	}

	/**
	 * @function loadConversation
	 * @description
	 * Load a saved transcript, including tool activity, into the chat window.
	 * @param {string} id
	 * @returns {Promise<void>}
	 */
	async function loadConversation(id: string): Promise<void> {
		const requestId: number = ++loadState.requestId;
		chatClient.authIdToken = $authentication?.id_token ?? "";
		setLoading(true);
		try {
			const detail = await chatClient.fetchConversation(id);

			// A New chat click, a different selection, or a sign-out may have
			// happened while this request was in flight.
			if (requestId !== loadState.requestId || conversationId !== id) return;

			chatClient.conversationId = detail.id;
			loadState.loadedConversationId = detail.id;
			hydrate(detail.id, detail.messages);
		} catch (error: unknown) {
			if (requestId !== loadState.requestId) return;

			chatClient.conversationId = null;
			loadState.loadedConversationId = null;
			reset();
			appendError(
				error instanceof Error ? error.message : "Unable to load the conversation."
			);
			console.error(error);
		} finally {
			if (requestId === loadState.requestId) setLoading(false);
		}
	}

	$: onStreamingChange($chat.isStreaming);

	// A New chat click must also clear a draft while already on a new chat.
	$: if (resetToken !== lastResetToken) {
		// Read on the next reactive run, not later in this block.
		// eslint-disable-next-line no-useless-assignment
		lastResetToken = resetToken;
		resetChat();
	}

	// Never carry one user's transcript or resume id into another session.
	$: if ($authentication.unique_user_id !== lastUserId) {
		// eslint-disable-next-line no-useless-assignment
		lastUserId = $authentication.unique_user_id;
		resetChat();
	}

	// React to the parent selecting a conversation, but not to the id this
	// component adopted after creating one (that would reload mid-stream).
	$: if ($authentication.user_active && conversationId !== lastPropConversationId) {
		// eslint-disable-next-line no-useless-assignment
		lastPropConversationId = conversationId;
		if (conversationId === null) {
			if (hasLoadedConversation()) resetChat();
		} else if (!isConversationLoaded(conversationId)) {
			void loadConversation(conversationId);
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
		if (!isAuthenticated || $chat.isStreaming || !chatClient.userChatPrompt ||
			isLoadingConversation) return;

		event.preventDefault();

		const prompt: string = chatClient.userChatPrompt;
		chatClient.userChatPrompt = "";
		chatClient.authIdToken = $authentication?.id_token ?? "";
		chatClient.useAgent = agentEnabled;

		beginUserTurn(prompt);

		try {
			const response: Response = await chatClient.postChatMessage(prompt);
			if (!response.ok) {
				const detail: string = await readErrorDetail(response);

				if ((response.status === 404 || response.status === 410) &&
					chatClient.conversationId !== null) {
					// The saved chat was deleted elsewhere. Drop the dead resume
					// target so the next send starts a new conversation.
					chatClient.conversationId = null;
					loadState.loadedConversationId = null;
					setConversationId(null);
					onConversationChange(null);
				}

				throw new Error(detail);
			}

			const parser = new ChatStreamParser();
			for await (const streamEvent of parser.read(response)) {
				if (chatClient.conversationId === null &&
					streamEvent.conversationId !== null) {
					// Adopt the server-assigned id once, then let the stream
					// continue in the same component instance.
					chatClient.conversationId = streamEvent.conversationId;
					loadState.loadedConversationId = streamEvent.conversationId;
					setConversationId(streamEvent.conversationId);
					onConversationChange(streamEvent.conversationId);
				}

				applyChatEvent(streamEvent);
				if (streamEvent.type === "message" && streamEvent.isEnd) break;
			}
		} catch (error: unknown) {
			const message: string = error instanceof BackendUnreachableError
				? "Cannot reach the backend at http://localhost:8000. Check that it is running, or open /setup."
				: error instanceof Error ? error.message : "An error occurred.";
			appendError(message);
			console.error(error);
		} finally {
			endTurn();
			onTurnComplete();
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

{#if !authResolved}
	<div id="login-required-note"
		 class="mb-3 rounded-lg border border-gray-300 bg-gray-100 p-3 text-sm
				text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
		 role="status">
		Checking sign-in status…
	</div>
{:else if !isAuthenticated}
	<div id="login-required-note"
		 class="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg
				border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900
				dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
		 role="alert">
		<p>You are not logged in. Please log in to use the chat.</p>
		<Login />
	</div>
{/if}

{#if isLoadingConversation}
	<div class="mb-3 rounded-lg border border-gray-300 bg-gray-100 p-3 text-sm
				text-gray-700 dark:border-gray-600 dark:bg-gray-800 dark:text-gray-200"
		 role="status">
		Loading saved chat…
	</div>
{/if}

<div id="chat-window" bind:this={chatWindowElement}
	 aria-busy={$chat.isStreaming || isLoadingConversation}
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
					<div class="prose max-w-none dark:prose-invert">{@html renderMarkdown(entry.content)}</div>
				{:else}
					<p>{entry.content}</p>
				{/if}
			</div>
		{/if}
	{/each}
</div>

<div class="mt-3">
	<label class="flex items-center gap-2 text-sm {isAuthenticated ? '' : 'opacity-60'}"
		   for="agent-toggle">
		<input id="agent-toggle" type="checkbox" bind:checked={agentEnabled}
			   disabled={!isAuthenticated} />
		Use agent example (tool use)
	</label>

	<a class="mt-2 inline-block text-sm text-primary-500 hover:underline"
	   href={resolve('/tools')}>
		View the tools available to the agent
	</a>
</div>

<div id="mbot-prompt" class="mt-4 flex items-center">
	<textarea bind:value={chatClient.userChatPrompt}
			  on:keydown={handleKeyDown}
			  class="bg-surface-200 ring-0 flex-grow mx-2 p-2
						rounded-lg border-2 border-gray-200 text-black
						disabled:cursor-not-allowed disabled:opacity-60"
			  name="prompt"
			  id="prompt"
			  placeholder="Write a message..."
			  disabled={!isAuthenticated || isLoadingConversation}
			  aria-describedby={!isAuthenticated ? "login-required-note" : undefined}
			  rows="1">
	</textarea>
	<button class="variant-filled-primary bg-blue-500 text-white p-2
						rounded-lg disabled:cursor-not-allowed disabled:opacity-60"
			disabled={!isAuthenticated || $chat.isStreaming || isLoadingConversation}
			on:click={handleClick}>Send</button>
</div>

<style>
	.message {
		max-width: 80%;
		word-wrap: break-word;
	}
</style>
