<!-- /frontend/src/routes/chat/+page.svelte -->
<script lang="ts">
	import { page } from "$app/state";
	import { goto } from "$app/navigation";
	import { resolve } from "$app/paths";
	import ChatWindow from "../../components/ChatWindow.svelte";
	import ConversationList from "../../components/ConversationList.svelte";
	import ChatClient, { type ConversationSummary } from "../../lib/ChatClient.ts";
	import { authentication } from "../../stores/auth.store.ts";

	const chatClient: ChatClient = new ChatClient();

	let conversationId: string | null = page.url.searchParams.get("conversation");
	let lastUrl: string = page.url.href;
	let conversations: ConversationSummary[] = [];
	let isLoadingConversations: boolean = false;
	let conversationError: string | null = null;
	let isStreaming: boolean = false;
	let resetToken: number = 0;
	let loadedForUser: boolean = false;

	function updateUrl(id: string | null, replace: boolean): void {
		const url = new URL(resolve('/chat'), page.url.href);
		if (id === null) url.searchParams.delete("conversation");
		else url.searchParams.set("conversation", id);

		// Shallow navigation updates the URL without remounting the page, so an
		// in-flight chat stream keeps running. The base path comes from resolve().
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		void goto(url, { shallow: true, replace, reset: false });
	}

	function selectConversation(id: string): void {
		if (isStreaming) return;
		conversationId = id;
		updateUrl(id, false);
	}

	function startNewChat(): void {
		if (isStreaming) return;
		resetToken += 1;
		conversationId = null;
		updateUrl(null, false);
	}

	function handleConversationChange(id: string | null): void {
		if (id === null || id === conversationId) return;

		// A new conversation was created mid-stream. Replace the URL instead of
		// pushing an entry, and refresh the sidebar title/timestamp.
		conversationId = id;
		updateUrl(id, true);
		void loadConversations();
	}

	function handleTurnComplete(): void {
		void loadConversations();
	}

	function handleStreamingChange(streaming: boolean): void {
		isStreaming = streaming;
	}

	async function loadConversations(): Promise<void> {
		if (!$authentication.user_active) return;

		chatClient.authIdToken = $authentication.id_token ?? "";
		isLoadingConversations = true;
		conversationError = null;
		try {
			conversations = await chatClient.listConversations();
		} catch (error: unknown) {
			conversationError = error instanceof Error
				? error.message
				: "Unable to load chats.";
		} finally {
			isLoadingConversations = false;
		}
	}

	async function handleDelete(id: string): Promise<void> {
		if (isStreaming) return;
		if (typeof window !== "undefined" && !window.confirm("Delete this chat?")) return;

		chatClient.authIdToken = $authentication.id_token ?? "";
		try {
			await chatClient.deleteConversation(id);
			if (conversationId === id) startNewChat();
			await loadConversations();
		} catch (error: unknown) {
			conversationError = error instanceof Error
				? error.message
				: "Unable to delete the chat.";
		}
	}

	// Load the saved list after Firebase resolves the signed-in user.
	$: if ($authentication.user_active && !loadedForUser) {
		loadedForUser = true;
		void loadConversations();
	}

	$: if ($authentication.firebase_controlled && !$authentication.user_active &&
		loadedForUser) {
		// Read on the next reactive run, not later in this block.
		// eslint-disable-next-line no-useless-assignment
		loadedForUser = false;
		conversations = [];
	}

	// Keep selection in sync with browser back/forward and pasted links.
	$: if (page.url.href !== lastUrl) {
		// Read on the next reactive run, not later in this block.
		// eslint-disable-next-line no-useless-assignment
		lastUrl = page.url.href;
		conversationId = page.url.searchParams.get("conversation");
	}
</script>

<svelte:head>
	<title>Chat</title>
</svelte:head>

<div class="container p-10 space-y-4">
	<header class="bg-secondary flex justify-between items-center">
		<h2 class="h2 font-sans font-bold text-sm md:text-2xl tracking-widest">Chat</h2>
	</header>
	<main>
		<div class="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
			<ConversationList
				{conversations}
				selectedId={conversationId}
				disabled={isStreaming}
				loading={isLoadingConversations}
				error={conversationError}
				onSelect={selectConversation}
				onNew={startNewChat}
				onDelete={handleDelete}
			/>
			<div class="app-chat-block">
				<ChatWindow
					{conversationId}
					{resetToken}
					onConversationChange={handleConversationChange}
					onTurnComplete={handleTurnComplete}
					onStreamingChange={handleStreamingChange}
				/>
			</div>
		</div>
	</main>
</div>

<style>

</style>
