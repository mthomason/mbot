<!-- /frontend/src/components/ConversationList.svelte -->

<script lang="ts">
	import type { ConversationSummary } from "../lib/ChatClient.ts";

	export let conversations: ConversationSummary[] = [];
	export let selectedId: string | null = null;
	export let disabled: boolean = false;
	export let loading: boolean = false;
	export let error: string | null = null;
	export let onSelect: (id: string) => void = () => {};
	export let onNew: () => void = () => {};
	export let onDelete: (id: string) => void = () => {};

	function formatUpdated(value: string): string {
		const date = new Date(value);
		if (Number.isNaN(date.getTime())) return "";
		return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
	}
</script>

<aside class="rounded-lg border border-gray-200 bg-surface-100 p-3
			  dark:border-gray-700 dark:bg-surface-800"
	   aria-label="Chat history">
	<button type="button"
			class="w-full rounded-lg bg-blue-500 px-3 py-2 text-sm font-semibold
				   text-white hover:bg-blue-600 disabled:cursor-not-allowed
				   disabled:opacity-60"
			disabled={disabled}
			on:click={onNew}>
		New chat
	</button>

	{#if loading && conversations.length === 0}
		<p class="mt-3 text-sm text-gray-600 dark:text-gray-300" role="status">
			Loading chats…
		</p>
	{:else if error}
		<p class="mt-3 text-sm text-red-600 dark:text-red-300" role="alert">{error}</p>
	{:else if conversations.length === 0}
		<p class="mt-3 text-sm text-gray-600 dark:text-gray-300">
			No saved chats yet.
		</p>
	{:else}
		<ul class="mt-3 space-y-1">
			{#each conversations as conversation (conversation.id)}
				<li class="flex items-start gap-1">
					<button type="button"
							class="min-w-0 flex-1 rounded-lg px-2 py-2 text-left text-sm
								   hover:bg-surface-200 dark:hover:bg-surface-700
								   disabled:cursor-not-allowed disabled:opacity-60
								   {conversation.id === selectedId
									   ? 'bg-blue-100 text-blue-900 dark:bg-blue-900 dark:text-blue-100'
									   : 'text-gray-800 dark:text-gray-100'}"
							disabled={disabled}
							aria-current={conversation.id === selectedId ? "page" : undefined}
							on:click={() => onSelect(conversation.id)}>
						<span class="block truncate font-medium">{conversation.title}</span>
						<span class="block text-xs text-gray-500 dark:text-gray-400">
							{formatUpdated(conversation.updatedAt)}
						</span>
					</button>
					<button type="button"
							class="mt-1 rounded px-2 py-1 text-sm text-gray-500
								   hover:bg-red-100 hover:text-red-700
								   dark:text-gray-300 dark:hover:bg-red-950 dark:hover:text-red-200
								   disabled:cursor-not-allowed disabled:opacity-60"
							disabled={disabled}
							aria-label={`Delete ${conversation.title}`}
							on:click={() => onDelete(conversation.id)}>
						×
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</aside>
