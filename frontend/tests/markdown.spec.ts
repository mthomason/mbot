import { expect, test } from '@playwright/test';
import { signIn } from './support/auth';

const PREVIEW_ORIGIN = 'http://127.0.0.1:4173';

const MARKDOWN = `# Header 1

## Header 2

### Header 3

- One
- Two

**Bold text**`;

test('renders markdown headings with distinct styles', async ({ page }) => {
	await page.route('http://localhost:8000/chat', async (route) => {
		const request = route.request();
		const corsHeaders = {
			'access-control-allow-origin': PREVIEW_ORIGIN,
			'access-control-allow-methods': 'POST, OPTIONS',
			'access-control-allow-headers': 'authorization, content-type'
		};

		if (request.method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders });
			return;
		}

		await route.fulfill({
			status: 200,
			headers: {
				...corsHeaders,
				'content-type': 'application/x-ndjson'
			},
			body:
				JSON.stringify({
					user_id: 'test-user',
					conversation_id: 'markdown-conversation',
					event: 'message',
					content: MARKDOWN,
					is_end: true
				}) + '\n'
		});
	});

	await page.goto('/');
	await signIn(page);
	await page.getByPlaceholder('Write a message...').fill('Show me markdown');
	await page.getByRole('button', { name: 'Send' }).click();

	const bot = page.locator('.bot').last();
	await expect(bot.locator('h1')).toHaveText('Header 1');
	await expect(bot.locator('h2')).toHaveText('Header 2');
	await expect(bot.locator('h3')).toHaveText('Header 3');

	// Block markdown must live inside the styled prose container.
	await expect(bot.locator('.prose h1')).toHaveCount(1);

	const sizes = await bot.evaluate((element) => {
		return ['h1', 'h2', 'h3'].map((tag) => {
			const heading = element.querySelector(tag);
			return heading ? parseFloat(getComputedStyle(heading).fontSize) : 0;
		});
	});

	expect(sizes[0]).toBeGreaterThan(sizes[1]);
	expect(sizes[1]).toBeGreaterThan(sizes[2]);
});
