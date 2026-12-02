<!-- /frontend/src/routes/tools/+page.svelte -->
<script lang="ts">
	import { onMount } from 'svelte';
	import ChatClient, { type AgentToolInfo } from '../../lib/ChatClient.ts';

	let tools: AgentToolInfo[] = [];
	let error: string = "";
	let loading: boolean = true;

	async function loadTools(): Promise<void> {
		try {
			tools = await new ChatClient().fetchAgentTools();
		} catch {
			error = "The agent tool list is unavailable.";
		} finally {
			loading = false;
		}
	}

	onMount(() => {
		void loadTools();
	});
</script>

<svelte:head>
	<title>Tools</title>
</svelte:head>

<div class="container p-10 space-y-4">
	<header class="bg-secondary flex justify-between items-center">
		<h2 class="h2 font-sans font-bold text-sm md:text-2xl tracking-widest">Tools</h2>
	</header>
	<main class="space-y-4">
		<p>
			These tools are registered with the opt-in agent example. Enable
			<strong>Use agent example (tool use)</strong> in the chat window to let the
			agent call any of them.
		</p>

		{#if loading}
			<p role="status">Loading tools…</p>
		{:else if error}
			<p role="alert"
			   class="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-900
					  dark:border-red-700 dark:bg-red-950 dark:text-red-100">
				{error}
			</p>
		{:else if tools.length === 0}
			<p>No tools are registered with the agent.</p>
		{:else}
			<ul class="space-y-3">
				{#each tools as tool (tool.name)}
					<li class="rounded-lg border border-gray-200 p-4
							   dark:border-gray-700">
						<code class="bg-gray-200 text-gray-900 dark:bg-gray-700 dark:text-gray-100">{tool.name}</code>
						<p class="mt-2 text-sm whitespace-pre-line text-gray-700 dark:text-gray-300">{tool.description}</p>
					</li>
				{/each}
			</ul>
		{/if}
	</main>
</div>
