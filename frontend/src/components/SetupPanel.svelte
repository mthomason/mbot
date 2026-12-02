<!-- /frontend/src/components/SetupPanel.svelte -->
<script lang="ts">
	import { onDestroy, onMount } from "svelte";
	import { resolve } from "$app/paths";
	import {
		buildFrontendEnv,
		buildRootEnv,
		fetchBackendStatus,
		frontendEnvTemplate,
		isPublicConfigReady,
		projectIdMismatch,
		publicConfigChecks,
		readPublicEnv,
		showEnvForms,
		type BackendSetupStatus,
		type CheckState,
		type FrontendEnvValues,
		type RootEnvValues
	} from "../lib/setupStatus.ts";

	const publicEnv: Record<string, string | undefined> = readPublicEnv();

	let backendStatus: BackendSetupStatus | null = null;
	let backendChecked: boolean = false;
	let complete: boolean;
	let progressText: string;
	let mismatchWarning: boolean;
	let copyMessage: string = "";
	let pollTimer: ReturnType<typeof setInterval> | null = null;

	let rootValues: RootEnvValues = {
		openaiApiKey: "",
		googleProjectId: publicEnv.VITE_FIREBASE_PROJECT_ID ?? "",
		model: "",
		baseUrl: ""
	};

	let frontendValues: FrontendEnvValues = {
		apiKey: publicEnv.VITE_FIREBASE_API_KEY ?? "",
		authDomain: publicEnv.VITE_FIREBASE_AUTH_DOMAIN ?? "",
		projectId: publicEnv.VITE_FIREBASE_PROJECT_ID ?? "",
		storageBucket: publicEnv.VITE_FIREBASE_STORAGE_BUCKET ?? "",
		messagingSenderId: publicEnv.VITE_FIREBASE_MESSAGING_SENDER_ID ?? "",
		appId: publicEnv.VITE_FIREBASE_APP_ID ?? "",
		measurementId: publicEnv.VITE_FIREBASE_MEASUREMENT_ID ?? ""
	};

	const envFormsVisible: boolean = showEnvForms({
		DEV: import.meta.env.DEV,
		VITE_E2E_AUTH_BYPASS: import.meta.env.VITE_E2E_AUTH_BYPASS
	});

	// One source of truth for the root template, shared with the download form.
	const rootEnvTemplate: string = buildRootEnv({
		openaiApiKey: "",
		googleProjectId: "",
		model: "",
		baseUrl: ""
	});

	const inputClass: string =
		"w-full rounded-lg border border-gray-300 bg-white p-2 text-sm " +
		"dark:border-gray-600 dark:bg-gray-800";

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

	async function copyText(text: string, label: string): Promise<void> {
		if (!navigator.clipboard) {
			copyMessage = "Clipboard access is unavailable.";
			return;
		}
		try {
			await navigator.clipboard.writeText(text);
			copyMessage = `${label} copied.`;
		} catch {
			copyMessage = `Could not copy ${label}.`;
		}
	}

	function downloadEnv(filename: string, text: string): void {
		const blob: Blob = new Blob([text], { type: "text/plain" });
		const url: string = URL.createObjectURL(blob);
		const anchor: HTMLAnchorElement = document.createElement("a");
		anchor.href = url;
		anchor.download = filename;
		document.body.appendChild(anchor);
		anchor.click();
		anchor.remove();
		setTimeout(() => URL.revokeObjectURL(url), 0);
	}

	$: complete = isPublicConfigReady && backendStatus?.complete === true;
	$: mismatchWarning =
		backendStatus !== null &&
		projectIdMismatch(
			publicEnv.VITE_FIREBASE_PROJECT_ID,
			backendStatus.firebaseProjectId
		);
	$: {
		const frontendRequired = publicConfigChecks.filter((check) => check.required);
		const frontendReady = frontendRequired.filter(
			(check) => check.state === "set" || check.state === "ok"
		).length;

		if (!backendChecked) {
			progressText = `${frontendReady} of ${frontendRequired.length} frontend checks ready; checking backend…`;
		} else if (backendStatus === null) {
			progressText = `${frontendReady} of ${frontendRequired.length} frontend checks ready; backend not reachable`;
		} else {
			const backendRequired = backendStatus.checks.filter(
				(check) => check.required
			);
			const backendReady = backendRequired.filter(
				(check) => check.state === "set" || check.state === "ok"
			).length;
			progressText = `${frontendReady + backendReady} of ${
				frontendRequired.length + backendRequired.length
			} required checks ready`;
		}
	}
</script>

<div class="min-h-screen bg-surface-50 p-6 dark:bg-surface-900">
	<div class="mx-auto max-w-3xl space-y-6">
		<section class="card space-y-3 p-6">
			<h1 class="h1">Complete setup</h1>
			<div
				data-testid="setup-summary"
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
				<p data-testid="setup-progress" class="mt-2 text-sm font-bold">
					{progressText}
				</p>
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
				{#if mismatchWarning}
					<div
						data-testid="project-mismatch"
						class="rounded-lg border border-red-300 bg-red-50 p-3 text-sm
							text-red-900 dark:border-red-700 dark:bg-red-950
							dark:text-red-100"
						role="alert"
					>
						Frontend project ID
						<code class="font-bold">{publicEnv.VITE_FIREBASE_PROJECT_ID}</code>
						does not match the backend project ID
						<code class="font-bold">{backendStatus.firebaseProjectId}</code>.
					</div>
				{/if}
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
			<pre class="overflow-x-auto rounded-lg bg-surface-200 p-4 text-sm dark:bg-surface-800"><code>{frontendEnvTemplate()}</code></pre>
		</section>

		<section class="card space-y-3 p-6">
			<h2 class="h2">Model provider (OpenAI-compatible)</h2>
			<p class="text-sm">
				Any service with an OpenAI-compatible Chat Completions API works —
				OpenAI, DeepSeek, Google Gemini, and 100+ others. Only the key, base
				URL, and model change.
			</p>
			<ol class="list-decimal space-y-2 pl-5 text-sm">
				<li>
					Create a key with your provider — for example
					<a
						href="https://platform.openai.com/api-keys"
						target="_blank"
						rel="noreferrer"
						class="underline">OpenAI</a
					>,
					<a
						href="https://platform.deepseek.com/api_keys"
						target="_blank"
						rel="noreferrer"
						class="underline">DeepSeek</a
					>, or
					<a
						href="https://aistudio.google.com/apikey"
						target="_blank"
						rel="noreferrer"
						class="underline">Google AI Studio</a
					>.
				</li>
				<li>
					Put it in the repository-root <code class="font-bold">.env</code> as
					<code class="font-bold">OPENAI_API_KEY_MBOT</code>.
				</li>
				<li>
					For a non-OpenAI provider, also set
					<code class="font-bold">OPENAI_BASE_URL_MBOT</code> and
					<code class="font-bold">AI_MODEL_CHAT_FAST</code>.
				</li>
				<li>Usage may incur costs.</li>
			</ol>
			<pre class="overflow-x-auto rounded-lg bg-surface-200 p-4 text-sm dark:bg-surface-800"><code>{rootEnvTemplate}</code></pre>
			<pre class="overflow-x-auto rounded-lg bg-surface-200 p-4 text-sm dark:bg-surface-800"><code># DeepSeek example
OPENAI_BASE_URL_MBOT=https://api.deepseek.com/v1
AI_MODEL_CHAT_FAST=deepseek-chat

# Google Gemini example
OPENAI_BASE_URL_MBOT=https://generativelanguage.googleapis.com/v1beta/openai/
AI_MODEL_CHAT_FAST=gemini-2.0-flash</code></pre>
			<p class="text-sm">
				OpenAI typically streams token-sized deltas; some providers send
				larger chunks. The UI handles both.
			</p>
		</section>

		{#if envFormsVisible}
			<section class="card space-y-4 p-6">
				<h2 class="h2">Prepare environment files</h2>
				<p class="text-sm">
					These values stay in your browser. Never commit
					<code class="font-bold">.env</code> files.
				</p>

				<div class="grid gap-6 md:grid-cols-2">
					<div class="space-y-2">
						<h3 class="h3">Root .env</h3>
						<label class="block text-sm" for="root-openai-key">Provider API key</label>
						<input
							id="root-openai-key"
							type="password"
							class={inputClass}
							bind:value={rootValues.openaiApiKey}
						/>
						<label class="block text-sm" for="root-google-project">Firebase project ID</label>
						<input
							id="root-google-project"
							class={inputClass}
							bind:value={rootValues.googleProjectId}
						/>
						<label class="block text-sm" for="root-model">Chat model</label>
						<input
							id="root-model"
							class={inputClass}
							placeholder="gpt-4o-mini"
							bind:value={rootValues.model}
						/>
						<label class="block text-sm" for="root-base-url">Provider base URL (optional)</label>
						<input
							id="root-base-url"
							class={inputClass}
							placeholder="Optional"
							bind:value={rootValues.baseUrl}
						/>
						<div class="flex gap-2">
							<button
								type="button"
								class="btn btn-sm preset-tonal"
								on:click={() => copyText(buildRootEnv(rootValues), "root .env")}
							>
								Copy
							</button>
							<button
								type="button"
								class="btn btn-sm preset-tonal"
								data-testid="download-root-env"
								on:click={() =>
									downloadEnv("mbot-root.env", buildRootEnv(rootValues))}
							>
								Download
							</button>
						</div>
					</div>

					<div class="space-y-2">
						<h3 class="h3">frontend/.env</h3>
						<label class="block text-sm" for="frontend-api-key">Frontend API key</label>
						<input
							id="frontend-api-key"
							class={inputClass}
							bind:value={frontendValues.apiKey}
						/>
						<label class="block text-sm" for="frontend-auth-domain">Auth domain</label>
						<input
							id="frontend-auth-domain"
							class={inputClass}
							bind:value={frontendValues.authDomain}
						/>
						<label class="block text-sm" for="frontend-project-id">Project ID</label>
						<input
							id="frontend-project-id"
							class={inputClass}
							bind:value={frontendValues.projectId}
						/>
						<label class="block text-sm" for="frontend-storage-bucket">Storage bucket</label>
						<input
							id="frontend-storage-bucket"
							class={inputClass}
							bind:value={frontendValues.storageBucket}
						/>
						<label class="block text-sm" for="frontend-sender-id">Messaging sender ID</label>
						<input
							id="frontend-sender-id"
							class={inputClass}
							bind:value={frontendValues.messagingSenderId}
						/>
						<label class="block text-sm" for="frontend-app-id">App ID</label>
						<input
							id="frontend-app-id"
							class={inputClass}
							bind:value={frontendValues.appId}
						/>
						<label class="block text-sm" for="frontend-measurement-id">Measurement ID</label>
						<input
							id="frontend-measurement-id"
							class={inputClass}
							bind:value={frontendValues.measurementId}
						/>
						<div class="flex gap-2">
							<button
								type="button"
								class="btn btn-sm preset-tonal"
								on:click={() =>
									copyText(buildFrontendEnv(frontendValues), "frontend/.env")}
							>
								Copy
							</button>
							<button
								type="button"
								class="btn btn-sm preset-tonal"
								data-testid="download-frontend-env"
								on:click={() =>
									downloadEnv(
										"mbot-frontend.env",
										buildFrontendEnv(frontendValues)
									)}
							>
								Download
							</button>
						</div>
					</div>
				</div>

				{#if copyMessage}
					<p role="status" class="text-sm">{copyMessage}</p>
				{/if}
			</section>
		{/if}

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
