import { expect, test } from '@playwright/test';
import { signIn } from './support/auth';

const PREVIEW_ORIGIN = 'http://127.0.0.1:4173';

const AGENT_TOOLS = [
	{
		name: 'get_local_time',
		description: 'Return the current local time for an IANA time zone.'
	}
];

test.beforeEach(async ({ page }) => {
	await page.route('http://localhost:8000/chat/agent/tools', async (route) => {
		await route.fulfill({
			status: 200,
			headers: {
				'access-control-allow-origin': PREVIEW_ORIGIN,
				'content-type': 'application/json'
			},
			body: JSON.stringify(AGENT_TOOLS)
		});
	});
});

test('sends a prompt and renders the streamed reply', async ({ page }) => {
	let captured: { body: unknown; authorization: string | undefined } | null = null;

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

		captured = {
			body: JSON.parse(request.postData() ?? '{}'),
			authorization: request.headers()['authorization']
		};

		await route.fulfill({
			status: 200,
			headers: {
				...corsHeaders,
				'content-type': 'application/x-ndjson'
			},
			body:
				[
					JSON.stringify({ user_id: 'test-user', content: 'Hello', is_end: false }),
					JSON.stringify({ user_id: 'test-user', content: ' **world**', is_end: true })
				].join('\n') + '\n'
		});
	});

	await page.goto('/');
	await signIn(page);
	await page.getByPlaceholder('Write a message...').fill('Hi there');
	await page.getByRole('button', { name: 'Send' }).click();

	await expect(page.locator('.user')).toContainText('Hi there');

	const botMessage = page.locator('.bot').last();
	await expect(botMessage).toContainText('Hello world');
	await expect(botMessage.locator('strong')).toHaveText('world');

	expect(captured).not.toBeNull();
	expect(captured!.body).toEqual({ message: 'Hi there' });
	expect(captured!.authorization).toMatch(/^Bearer\b/);
});

test('opts into the agent example and renders tool activity', async ({ page }) => {
	let captured: { body: unknown; authorization: string | undefined } | null = null;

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

		captured = {
			body: JSON.parse(request.postData() ?? '{}'),
			authorization: request.headers()['authorization']
		};

		await route.fulfill({
			status: 200,
			headers: {
				...corsHeaders,
				'content-type': 'application/x-ndjson'
			},
			body:
				[
					JSON.stringify({
						user_id: 'test-user',
						event: 'tool_start',
						tool_name: 'get_local_time',
						tool_call_id: 'call-1'
					}),
					JSON.stringify({
						user_id: 'test-user',
						event: 'tool_end',
						tool_name: 'get_local_time',
						tool_call_id: 'call-1'
					}),
					JSON.stringify({
						user_id: 'test-user',
						event: 'message',
						content: 'It is noon.',
						is_end: false
					}),
					JSON.stringify({ user_id: 'test-user', event: 'done', is_end: true })
				].join('\n') + '\n'
		});
	});

	await page.goto('/');
	await signIn(page);

	const toolList = page.locator('details summary');
	await expect(toolList).toContainText('all registered tools');
	await expect(toolList).toContainText('get_local_time');

	await page.getByLabel('Use agent example (tool use)').check();
	await page.getByPlaceholder('Write a message...').fill('What time is it?');
	await page.getByRole('button', { name: 'Send' }).click();

	const toolActivity = page.locator('.tool-activity');
	await expect(toolActivity).toContainText('get_local_time');
	await expect(toolActivity).toContainText('Used');
	await expect(page.locator('.bot').last()).toContainText('It is noon.');

	expect(captured).not.toBeNull();
	expect(captured!.body).toEqual({ message: 'What time is it?', agent: true });
	expect(captured!.authorization).toMatch(/^Bearer\b/);
});
