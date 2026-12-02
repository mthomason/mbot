import fs from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const PREVIEW_ORIGIN = 'http://127.0.0.1:4173';

const CORS_HEADERS = {
	'access-control-allow-origin': PREVIEW_ORIGIN,
	'access-control-allow-methods': 'GET, OPTIONS',
	'access-control-allow-headers': 'content-type'
};

function incompleteStatus() {
	return {
		complete: false,
		firebase_project_id: 'my-project',
		checks: [
			{
				id: 'openai_api_key',
				label: 'Provider API key',
				required: true,
				state: 'missing'
			},
			{
				id: 'google_project_id',
				label: 'Firebase project ID',
				required: true,
				state: 'set'
			},
			{
				id: 'database',
				label: 'SQLite store',
				required: true,
				state: 'ok'
			}
		]
	};
}

function completeStatus() {
	return {
		complete: true,
		firebase_project_id: 'my-project',
		checks: [
			{
				id: 'openai_api_key',
				label: 'Provider API key',
				required: true,
				state: 'set'
			},
			{
				id: 'google_project_id',
				label: 'Firebase project ID',
				required: true,
				state: 'set'
			},
			{
				id: 'database',
				label: 'SQLite store',
				required: true,
				state: 'ok'
			}
		]
	};
}

async function mockStatus(page: Page, body: unknown): Promise<void> {
	await page.route('http://localhost:8000/setup/status', async (route) => {
		await route.fulfill({
			status: 200,
			headers: { ...CORS_HEADERS, 'content-type': 'application/json' },
			body: JSON.stringify(body)
		});
	});
}

test('shows missing checks and restart guidance', async ({ page }) => {
	await mockStatus(page, incompleteStatus());

	await page.goto('/setup');

	await expect(page.getByTestId('setup-summary')).toContainText(
		'Setup incomplete'
	);
	await expect(page.getByTestId('check-openai_api_key')).toContainText(
		'Missing'
	);
	await expect(page.getByText(/restart.*npm run dev/)).toBeVisible();
});

test('shows next steps when setup is complete', async ({ page }) => {
	await mockStatus(page, completeStatus());

	await page.goto('/setup');

	await expect(page.getByTestId('setup-summary')).toContainText(
		'Setup complete'
	);
	await expect(page.getByRole('link', { name: 'Open chat' })).toHaveAttribute(
		'href',
		'/chat'
	);
});

test('downloads a frontend env template in the dev test build', async ({ page }) => {
	await mockStatus(page, incompleteStatus());
	await page.goto('/setup');
	await expect(page.getByTestId('check-openai_api_key')).toBeVisible();

	const apiKey = page.getByLabel('Frontend API key');
	await apiKey.fill('');
	await apiKey.fill('real-key');
	const downloadPromise = page.waitForEvent('download');
	await page.getByTestId('download-frontend-env').click();
	const download = await downloadPromise;
	const path = await download.path();
	const content = fs.readFileSync(path!, 'utf8');

	expect(content).toContain('VITE_FIREBASE_API_KEY=real-key');
});

test('warns when the frontend and backend project IDs differ', async ({ page }) => {
	await mockStatus(page, {
		...incompleteStatus(),
		firebase_project_id: 'backend-project'
	});
	await page.goto('/setup');

	await expect(page.getByTestId('project-mismatch')).toContainText(
		'backend-project'
	);
});

test('reports an unreachable backend with the start command', async ({ page }) => {
	await page.route('http://localhost:8000/setup/status', (route) => route.abort());

	await page.goto('/setup');

	await expect(
		page.getByText('Backend not reachable', { exact: true })
	).toBeVisible();
	await expect(page.getByTestId('setup-progress')).toContainText(
		'backend not reachable'
	);
	await expect(
		page
			.locator('section', { hasText: 'Backend not reachable' })
			.locator('code')
	).toContainText('--env-file ../.env');
});

test('rechecks the backend status on demand', async ({ page }) => {
	let calls = 0;
	await page.route('http://localhost:8000/setup/status', async (route) => {
		calls += 1;
		await route.fulfill({
			status: 200,
			headers: { ...CORS_HEADERS, 'content-type': 'application/json' },
			body: JSON.stringify(incompleteStatus())
		});
	});

	await page.goto('/setup');
	await expect.poll(() => calls, { timeout: 2000 }).toBe(1);

	await page.getByRole('button', { name: 'Recheck' }).click();
	await expect.poll(() => calls, { timeout: 2000 }).toBe(2);
});
