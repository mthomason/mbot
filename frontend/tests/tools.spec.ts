import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

const PREVIEW_ORIGIN = 'http://127.0.0.1:4173';

const AGENT_TOOLS = [
	{
		name: 'get_local_time',
		description: 'Return the current local time for an IANA time zone.'
	},
	{
		name: 'random_number',
		description: 'Return a random number.\n\nUses a uniform distribution.'
	}
];

async function mockToolCatalog(page: Page, status: number, body: unknown): Promise<void> {
	await page.route('http://localhost:8000/chat/agent/tools', async (route) => {
		await route.fulfill({
			status,
			headers: {
				'access-control-allow-origin': PREVIEW_ORIGIN,
				'content-type': 'application/json'
			},
			body: JSON.stringify(body)
		});
	});
}

test('lists the tools available to the agent', async ({ page }) => {
	await mockToolCatalog(page, 200, AGENT_TOOLS);

	await page.goto('/tools');

	await expect(page.getByRole('heading', { name: 'Tools', level: 2 })).toBeVisible();
	await expect(page.getByText('get_local_time')).toBeVisible();
	await expect(
		page.getByText('Return the current local time for an IANA time zone.')
	).toBeVisible();
	await expect(page.getByText('random_number')).toBeVisible();
	await expect(page.getByText(/Uses a uniform distribution/)).toBeVisible();
});

test('shows an error when the tool catalog is unavailable', async ({ page }) => {
	await mockToolCatalog(page, 500, {});

	await page.goto('/tools');

	await expect(page.getByRole('alert')).toContainText(
		'The agent tool list is unavailable.'
	);
});

test('links from the chat to the tools page instead of listing tools inline', async ({
	page
}) => {
	await mockToolCatalog(page, 200, AGENT_TOOLS);

	await page.goto('/');

	await expect(page.getByText('all registered tools')).toHaveCount(0);
	await page.getByRole('link', { name: 'View the tools available to the agent' }).click();

	await expect(page).toHaveURL(/\/tools$/);
	await expect(page.getByRole('heading', { name: 'Tools', level: 2 })).toBeVisible();
	await expect(page.getByText('get_local_time')).toBeVisible();
});
