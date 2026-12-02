import { expect, test, type Page } from '@playwright/test';

const PREVIEW_ORIGIN = 'http://127.0.0.1:4173';

const CORS_HEADERS = {
	'access-control-allow-origin': PREVIEW_ORIGIN,
	'access-control-allow-methods': 'GET, OPTIONS',
	'access-control-allow-headers': 'content-type'
};

async function mockStatus(page: Page, body: unknown): Promise<void> {
	await page.route('http://localhost:8000/setup/status', async (route) => {
		await route.fulfill({
			status: 200,
			headers: { ...CORS_HEADERS, 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
	});
}

const INCOMPLETE = {
	complete: false,
	firebase_project_id: 'my-project',
	checks: []
};

test('shows an incomplete banner and links to setup', async ({ page }) => {
	await mockStatus(page, INCOMPLETE);
	await page.goto('/home');

	const banner = page.getByTestId('setup-banner');
	await expect(banner).toHaveAttribute('data-checked', 'true');
	await expect(banner).toHaveAttribute('data-visible', 'true');
	await expect(page.getByRole('link', { name: 'Open setup' })).toHaveAttribute(
		'href',
		'/setup'
	);
});

test('hides the banner when the backend is complete', async ({ page }) => {
	await mockStatus(page, {
		complete: true,
		firebase_project_id: 'my-project',
		checks: []
	});
	await page.goto('/home');

	const banner = page.getByTestId('setup-banner');
	await expect(banner).toHaveAttribute('data-checked', 'true');
	await expect(banner).toHaveAttribute('data-visible', 'false');
});

test('hides the banner when the status fetch fails', async ({ page }) => {
	await page.route('http://localhost:8000/setup/status', (route) => route.abort());
	await page.goto('/home');

	const banner = page.getByTestId('setup-banner');
	await expect(banner).toHaveAttribute('data-checked', 'true');
	await expect(banner).toHaveAttribute('data-visible', 'false');
});

test('dismisses the banner for the session', async ({ page }) => {
	await mockStatus(page, INCOMPLETE);
	await page.goto('/home');

	await page.getByRole('button', { name: 'Dismiss' }).click();
	await expect(page.getByTestId('setup-banner')).toHaveAttribute(
		'data-visible',
		'false'
	);
});

test('stays hidden on the setup page', async ({ page }) => {
	await mockStatus(page, INCOMPLETE);
	await page.goto('/setup');

	const banner = page.getByTestId('setup-banner');
	await expect(banner).toHaveAttribute('data-checked', 'true');
	await expect(banner).toHaveAttribute('data-visible', 'false');
});
