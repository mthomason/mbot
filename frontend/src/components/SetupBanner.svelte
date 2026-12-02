<!-- /frontend/src/components/SetupBanner.svelte -->
<script lang="ts">
	import { onMount } from "svelte";
	import { resolve } from "$app/paths";
	import { fetchBackendStatus } from "../lib/setupStatus.ts";

	let checked: boolean = false;
	let visible: boolean = false;
	const DISMISS_KEY: string = "mbot-setup-banner-dismissed";

	onMount(() => {
		// The setup page already owns the full checklist; do not duplicate the
		// request or the message there.
		if (typeof window === "undefined" || window.location.pathname === resolve("/setup")) {
			checked = true;
			return;
		}
		if (sessionStorage.getItem(DISMISS_KEY) === "1") {
			checked = true;
			return;
		}
		void fetchBackendStatus().then((status) => {
			visible = status?.complete === false;
			checked = true;
		});
	});

	function dismiss(): void {
		sessionStorage.setItem(DISMISS_KEY, "1");
		visible = false;
	}
</script>

<div data-testid="setup-banner" data-checked={checked} data-visible={visible}>
	{#if checked && visible}
		<div
			class="flex flex-wrap items-center justify-between gap-3 border-b
				border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-900
				dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100"
			role="status"
		>
			<p>Some setup is still required.</p>
			<div class="flex items-center gap-3">
				<a class="underline" href={resolve("/setup")}>Open setup</a>
				<button type="button" class="btn btn-sm preset-tonal" on:click={dismiss}>
					Dismiss
				</button>
			</div>
		</div>
	{/if}
</div>
