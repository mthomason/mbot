<!-- /frontend/src/components/SetupPanel.svelte -->
<script lang="ts">
	import { onDestroy, onMount } from "svelte";
	import { resolve } from "$app/paths";
	import {
		fetchBackendStatus,
		isPublicConfigReady,
		publicConfigChecks,
		type BackendSetupStatus,
		type CheckState
	} from "../lib/setupStatus.ts";

	let backendStatus: BackendSetupStatus | null = null;
	let backendChecked: boolean = false;
	let complete: boolean = false;
	let pollTimer: ReturnType<typeof setInterval> | null = null;

	const STATE_LABELS: Record<CheckState, string> = {
		missing: "Missing",
		placeholder: "Placeholder",
		set: "Set",
		default: "Using default",
		invalid: "Invalid",
		ok: "Ready",
		error: "Error"
	};

	function stateClass(state: CheckState): string {
		switch (state) {
			case "set":
			case "ok":
				return "text-green-700 dark:text-green-300";
			case "missing":
			case "invalid":
			case "error":
				return "text-red-700 dark:text-red-300";
			case "placeholder":
				return "text-amber-700 dark:text-amber-300";
			default:
				return "text-gray-600 dark:text-gray-300";
		}
	}

	async function refreshBackend(): Promise<void> {
		backendStatus = await fetchBackendStatus();
		backendChecked = true;
	}

	onMount(() => {
		void refreshBackend();
		pollTimer = setInterval(() => {
			void refreshBackend();
		}, 5000);
	});

	onDestroy(() => {
		if (pollTimer !== null) {
			clearInterval(pollTimer);
			pollTimer = null;
		}
	});

	$: complete = isPublicConfigReady && backendStatus?.complete === true;
</script>

<div class="min-h-screen bg-surface-50 p-6 dark:bg-surface-900">
	<div class="mx-auto max-w-3xl space-y-6">
		<section class="card space-y-3 p-6">
			<h1 class="h1">Complete setup</h1>
			<div
				role="status"
				aria-live="polite"
				class="rounded-lg border p-4
					{complete
						? 'border-green-300 bg-green-50 dark:border-green-700 dark:bg-green-950'
						: 'border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950'}"
			>
				<p class="text-lg font-bold">
					{complete ? "Setup complete" : "Setup incomplete"}
				</p>
				{#if complete}
					<p>mbot is ready. Sign in and start chatting.</p>
				{:else}
					<p>
						Finish the items below. Vite and uvicorn read environment
						files only at startup, so restart the affected server after
						each change.
					</p>
				{/if}
			</div>
		</section>

		<section class="card space-y-3 p-6">
			<h2 class="h2">Frontend configuration</h2>
			<p class="text-sm">
				Edit <code class="font-bold">frontend/.env</code>, then restart
				<code class="font-bold">npm run dev</code>.
			</p>
			<ul class="space-y-2">
				{#each publicConfigChecks as check (check.id)}
					<li
						data-testid={`check-${check.id}`}
						class="flex items-center justify-between gap-3 rounded-lg
							bg-surface-100 p-3 text-sm dark:bg-surface-800"
					>
						<span>{check.label}</span>
						<span class="font-bold {stateClass(check.state)}">
							{STATE_LABELS[check.state]}
						</span>
					</li>
				{/each}
			</ul>
		</section>

		<section class="card space-y-3 p-6">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<h2 class="h2">Backend configuration</h2>
				<button type="button" class="btn preset-tonal btn-sm" on:click={refreshBackend}>
					Recheck
				</button>
			</div>

			{#if !backendChecked}
				<p role="status" class="text-sm">Checking backend…</p>
			{:else if backendStatus === null}
				<div class="space-y-2">
					<p class="font-bold text-red-700 dark:text-red-300">
						Backend not reachable
					</p>
					<p class="text-sm">
						Start the backend from the repository root, then press Recheck.
					</p>
					<pre class="overflow-x-auto rounded-lg bg-surface-200 p-4 text-sm dark:bg-surface-800"><code>cd backend && python -m uvicorn main:fastapi_app --reload --env-file ../.env</code></pre>
				</div>
			{:else}
				<ul class="space-y-2">
					{#each backendStatus.checks as check (check.id)}
						<li
							data-testid={`check-${check.id}`}
							class="flex items-center justify-between gap-3 rounded-lg
								bg-surface-100 p-3 text-sm dark:bg-surface-800"
						>
							<span>{check.label}</span>
							<span class="font-bold {stateClass(check.state)}">
								{STATE_LABELS[check.state]}
							</span>
						</li>
					{/each}
				</ul>
				<p class="text-xs opacity-70">
					Firebase project: {backendStatus.firebaseProjectId || "not set"}
				</p>
			{/if}
		</section>

		<section class="card space-y-3 p-6">
			<h2 class="h2">Firebase</h2>
			<ol class="list-decimal space-y-2 pl-5 text-sm">
				<li>
					Create a project at
					<a
						href="https://console.firebase.google.com"
						target="_blank"
						rel="noreferrer"
						class="underline">console.firebase.google.com</a
					>.
				</li>
				<li>Enable Google as a sign-in provider.</li>
				<li>Add a Web app and copy its configuration values.</li>
				<li>
					Put the values in <code class="font-bold">frontend/.env</code>.
					<code class="font-bold">VITE_FIREBASE_PROJECT_ID</code> must equal
					<code class="font-bold">GOOGLE_PROJECT_ID_MBOT</code>.
				</li>
			</ol>
			<pre class="overflow-x-auto rounded-lg bg-surface-200 p-4 text-sm dark:bg-surface-800"><code>VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=my-firebase-project-id
VITE_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=000000000000
VITE_FIREBASE_APP_ID=1:000000000000:web:0000000000000000000000
VITE_FIREBASE_MEASUREMENT_ID=G-XXXXXXXXXX</code></pre>
		</section>

		<section class="card space-y-3 p-6">
			<h2 class="h2">OpenAI</h2>
			<ol class="list-decimal space-y-2 pl-5 text-sm">
				<li>
					Create a key at
					<a
						href="https://platform.openai.com/api-keys"
						target="_blank"
						rel="noreferrer"
						class="underline">platform.openai.com/api-keys</a
					>.
				</li>
				<li>Put it in the repository-root <code class="font-bold">.env</code>.</li>
				<li>Usage may incur costs.</li>
			</ol>
			<pre class="overflow-x-auto rounded-lg bg-surface-200 p-4 text-sm dark:bg-surface-800"><code>OPENAI_API_KEY_MBOT=sk-xxxxxxxxxxxxxxxxxxxxxxxx
GOOGLE_PROJECT_ID_MBOT=my-firebase-project-id
AI_MODEL_CHAT_FAST=gpt-4o-mini</code></pre>
		</section>

		<section class="card space-y-3 p-6">
			<h2 class="h2">Run</h2>
			<pre class="overflow-x-auto rounded-lg bg-surface-200 p-4 text-sm dark:bg-surface-800"><code>cd backend && python -m uvicorn main:fastapi_app --reload --env-file ../.env
cd frontend && npm run dev</code></pre>
			<p class="text-sm">
				Backend: <code class="font-bold">http://localhost:8000</code>. Frontend:
				<code class="font-bold">http://localhost:5173</code>.
			</p>
			<p class="text-sm font-bold">
				After editing an <code>.env</code> file, restart the affected server.
			</p>
		</section>

		{#if complete}
			<section class="card space-y-3 p-6">
				<h2 class="h2">Next steps</h2>
				<div class="flex flex-wrap gap-3">
					<a class="btn preset-filled" href={resolve("/")}>Open home</a>
					<a class="btn preset-tonal" href={resolve("/chat")}>Open chat</a>
				</div>
			</section>
		{/if}
	</div>
</div>
