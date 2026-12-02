<!-- /frontend/src/routes/chat/+page.svelte -->
<script lang="ts">
	import { page } from "$app/state";
	import { afterNavigate, goto } from "$app/navigation";
	import { resolve } from "$app/paths";
	import ChatWindow from "../../components/ChatWindow.svelte";
	import ConversationList from "../../components/ConversationList.svelte";
	import ChatClient, { type ConversationSummary } from "../../lib/ChatClient.ts";
	import { authentication } from "../../stores/auth.store.ts";

	const chatClient: ChatClient = new ChatClient();

	let conversationId: string | null = page.url.searchParams.get("conversation");
	let conversations: ConversationSummary[] = [];
	let isLoadingConversations: boolean = false;
	let isLoadingConversation: boolean = false;
	let conversationError: string | null = null;
	let isStreaming: boolean = false;
	let resetToken: number = 0;
	let loadedForUser: boolean = false;
	let lastUserId: string | null = null;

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
		if (isStreaming || isLoadingConversation) return;
		conversationId = id;
		updateUrl(id, false);
	}

	function startNewChat(): void {
		if (isStreaming || isLoadingConversation) return;
		resetToken += 1;
		conversationId = null;
		updateUrl(null, false);
	}

	function clearConversationSelection(): void {
		// Forced resets (sign-out, account switch, deleted chat) replace the
		// history entry so Back cannot reopen a chat this user cannot load.
		resetToken += 1;
		conversationId = null;
		updateUrl(null, true);
	}

	function handleConversationChange(id: string | null): void {
		if (id === null) {
			// A resume failed (for example, the chat was deleted elsewhere).
			// Keep the visible error but detach the URL from the dead chat.
			if (conversationId !== null) {
				conversationId = null;
				updateUrl(null, true);
			}
			return;
		}

		if (id === conversationId) return;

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

	function handleLoadingChange(loading: boolean): void {
		isLoadingConversation = loading;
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
		if (isStreaming || isLoadingConversation) return;
		if (typeof window !== "undefined" && !window.confirm("Delete this chat?")) return;

		chatClient.authIdToken = $authentication.id_token ?? "";
		try {
			await chatClient.deleteConversation(id);
			if (conversationId === id) clearConversationSelection();
			await loadConversations();
		} catch (error: unknown) {
			conversationError = error instanceof Error
				? error.message
				: "Unable to delete the chat.";
		}
	}

	// Drop the previous user's data when signing out or switching accounts.
	$: if ($authentication.firebase_controlled) {
		const userId: string | null = $authentication.unique_user_id;
		if (userId !== lastUserId) {
			const previous: string | null = lastUserId;
			// Read on the next reactive run, not later in this block.
			// eslint-disable-next-line no-useless-assignment
			lastUserId = userId;
			if (previous !== null) {
				clearConversationSelection();
				conversations = [];
				loadedForUser = false;
			}
		}
	}

	// Load the saved list after Firebase resolves the signed-in user.
	$: if ($authentication.user_active && !loadedForUser) {
		// Read on a later reactive run and in the template.
		// eslint-disable-next-line no-useless-assignment
		loadedForUser = true;
		void loadConversations();
	}

	// `$app/state` is rune-based, so a legacy `$:` block cannot observe it.
	// afterNavigate fires on the initial load and on Back/Forward.
	afterNavigate(({ to }) => {
		if (to === null || to.url.pathname !== resolve('/chat')) return;

		const fromUrl: string | null = to.url.searchParams.get("conversation");
		if (fromUrl === conversationId) return;

		if (isStreaming) {
			// Keep the URL on the conversation that is actually streaming.
			updateUrl(conversationId, true);
			return;
		}

		conversationId = fromUrl;
	});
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
				disabled={isStreaming || isLoadingConversation}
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
					onLoadingChange={handleLoadingChange}
				/>
			</div>
		</div>
	</main>
</div>

<style>

</style>
