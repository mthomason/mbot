import type { Page } from '@playwright/test';

/*
 * The callbacks below run inside the browser, so they cannot reference
 * Node-side helpers; each one inlines its own guard.
 */

/** Wait for hydration to install the test-only auth stub. */
async function waitForStub(page: Page): Promise<void> {
	await page.waitForFunction(() => window.mbotE2EAuth !== undefined);
}

/** Sign in through the test-only auth stub exposed by the E2E build. */
export async function signIn(page: Page): Promise<void> {
	await waitForStub(page);
	await page.evaluate(() => {
		if (!window.mbotE2EAuth) {
			throw new Error(
				'The E2E auth stub is unavailable. Build the app with VITE_E2E_AUTH_BYPASS=1.'
			);
		}
		window.mbotE2EAuth.signIn();
	});
}

/** Sign out through the test-only auth stub exposed by the E2E build. */
export async function signOut(page: Page): Promise<void> {
	await waitForStub(page);
	await page.evaluate(() => {
		if (!window.mbotE2EAuth) {
			throw new Error(
				'The E2E auth stub is unavailable. Build the app with VITE_E2E_AUTH_BYPASS=1.'
			);
		}
		window.mbotE2EAuth.signOut();
	});
}
