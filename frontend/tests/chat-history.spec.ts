import { expect, test, type Page } from '@playwright/test';
import { signIn, signOut } from './support/auth';

const PREVIEW_ORIGIN = 'http://127.0.0.1:4173';

const corsHeaders = {
	'access-control-allow-origin': PREVIEW_ORIGIN,
	'access-control-allow-methods': 'GET, POST, DELETE, OPTIONS',
	'access-control-allow-headers': 'authorization, content-type'
};

const savedSummary = {
	id: 'chat-1',
	title: 'Saved chat',
	created_at: '2026-12-01T10:00:00+00:00',
	updated_at: '2026-12-01T10:05:00+00:00',
	message_count: 3
};

const savedMessages = [
	{
		id: 1,
		role: 'user',
		content: 'What time is it?',
		tool_name: null,
		tool_call_id: null,
		tool_status: null,
		created_at: '2026-12-01T10:00:00+00:00'
	},
	{
		id: 2,
		role: 'tool',
		content: '',
		tool_name: 'get_local_time',
		tool_call_id: 'call-1',
		tool_status: 'done',
		created_at: '2026-12-01T10:00:01+00:00'
	},
	{
		id: 3,
		role: 'assistant',
		content: 'It is noon.',
		tool_name: null,
		tool_call_id: null,
		tool_status: null,
		created_at: '2026-12-01T10:00:02+00:00'
	}
];

async function mockHistoryApi(
	page: Page,
	summaries: Array<typeof savedSummary>,
	detailGate: Promise<void> = Promise.resolve()
): Promise<void> {
	await page.route('http://localhost:8000/chat/conversations**', async (route) => {
		const request = route.request();

		if (request.method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders });
			return;
		}

		const path = new URL(request.url()).pathname;
		if (request.method() === 'GET' && path === '/chat/conversations') {
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify(summaries)
			});
			return;
		}

		if (request.method() === 'GET') {
			await detailGate;
			await route.fulfill({
				status: 200,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({
					id: savedSummary.id,
					title: savedSummary.title,
					created_at: savedSummary.created_at,
					updated_at: savedSummary.updated_at,
					messages: savedMessages
				})
			});
			return;
		}

		if (request.method() === 'DELETE') {
			const id = path.split('/').pop();
			const index = summaries.findIndex((summary) => summary.id === id);
			if (index >= 0) summaries.splice(index, 1);
			await route.fulfill({ status: 204, headers: corsHeaders });
			return;
		}

		await route.fulfill({ status: 404, headers: corsHeaders });
	});
}

async function mockChat(
	page: Page,
	events: Array<Record<string, unknown>>,
	onBody?: (body: unknown) => void
): Promise<void> {
	await page.route('http://localhost:8000/chat', async (route) => {
		const request = route.request();

		if (request.method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders });
			return;
		}

		onBody?.(JSON.parse(request.postData() ?? '{}'));
		await route.fulfill({
			status: 200,
			headers: {
				...corsHeaders,
				'content-type': 'application/x-ndjson'
			},
			body: events.map((event) => JSON.stringify(event)).join('\n') + '\n'
		});
	});
}

test('lists saved chats and replays a selected transcript', async ({ page }) => {
	await mockHistoryApi(page, [{ ...savedSummary }]);

	await page.goto('/chat');
	await signIn(page);

	const savedChat = page.getByRole('button', { name: /^Saved chat/ });
	await expect(savedChat).toBeVisible();
	await savedChat.click();

	await expect(page.locator('.user')).toContainText('What time is it?');
	const toolActivity = page.locator('.tool-activity');
	await expect(toolActivity).toContainText('get_local_time');
	await expect(toolActivity).toContainText('Used');
	await expect(page.locator('.bot')).toContainText('It is noon.');
	await expect(page).toHaveURL(/conversation=chat-1/);
});

test('loads a conversation from the URL after sign-in', async ({ page }) => {
	await mockHistoryApi(page, [{ ...savedSummary }]);

	await page.goto('/chat?conversation=chat-1');
	await signIn(page);

	await expect(page.locator('.user')).toContainText('What time is it?');
	await expect(page.locator('.tool-activity')).toContainText('get_local_time');
	await expect(page.locator('.bot')).toContainText('It is noon.');
});

test('resumes a selected chat when sending another message', async ({ page }) => {
	await mockHistoryApi(page, [{ ...savedSummary }]);
	const bodies: unknown[] = [];
	await mockChat(
		page,
		[
			{
				user_id: 'e2e-user',
				conversation_id: 'chat-1',
				content: 'It is 12:30 there too.',
				is_end: true
			}
		],
		(body) => bodies.push(body)
	);

	await page.goto('/chat');
	await signIn(page);
	await page.getByRole('button', { name: /^Saved chat/ }).click();
	await expect(page.locator('.user')).toContainText('What time is it?');

	await page.getByPlaceholder('Write a message...').fill('And in Tokyo?');
	await page.getByRole('button', { name: 'Send' }).click();

	await expect(page.locator('.bot').last()).toContainText(
		'It is 12:30 there too.'
	);
	expect(bodies[0]).toEqual({
		message: 'And in Tokyo?',
		conversation_id: 'chat-1'
	});
});

test('starts a new chat and adopts the server-assigned id', async ({ page }) => {
	await mockHistoryApi(page, []);
	const bodies: unknown[] = [];
	await mockChat(
		page,
		[
			{
				user_id: 'e2e-user',
				conversation_id: 'chat-new',
				content: 'Hello back.',
				is_end: true
			}
		],
		(body) => bodies.push(body)
	);

	await page.goto('/chat');
	await signIn(page);

	await page.getByPlaceholder('Write a message...').fill('Brand new chat');
	await page.getByRole('button', { name: 'Send' }).click();

	await expect(page.locator('.bot').last()).toContainText('Hello back.');
	await expect(page).toHaveURL(/conversation=chat-new/);
	expect(bodies[0]).toEqual({ message: 'Brand new chat' });
});

test('deletes a saved chat', async ({ page }) => {
	await mockHistoryApi(page, [{ ...savedSummary }]);
	page.on('dialog', (dialog) => dialog.accept());

	await page.goto('/chat');
	await signIn(page);
	await page.getByRole('button', { name: /^Saved chat/ }).click();
	await expect(page.locator('.user')).toContainText('What time is it?');
	await expect(page).toHaveURL(/conversation=chat-1/);

	await page.getByRole('button', { name: 'Delete Saved chat' }).click();

	await expect(page.getByRole('button', { name: /^Saved chat/ })).toHaveCount(0);
	await expect(page).not.toHaveURL(/conversation=chat-1/);
});

test('follows browser history between saved chats and new chats', async ({ page }) => {
	await mockHistoryApi(page, [{ ...savedSummary }]);

	await page.goto('/chat');
	await signIn(page);
	await page.getByRole('button', { name: /^Saved chat/ }).click();
	await expect(page).toHaveURL(/conversation=chat-1/);
	await expect(page.locator('.user')).toContainText('What time is it?');

	await page.getByRole('button', { name: 'New chat' }).click();
	await expect(page).not.toHaveURL(/conversation=/);

	await page.goBack();
	await expect(page).toHaveURL(/conversation=chat-1/);
	await expect(page.locator('.user')).toContainText('What time is it?');
	await expect(page.locator('.tool-activity')).toContainText('get_local_time');
});

test('does not reuse the previous conversation after New chat', async ({ page }) => {
	await mockHistoryApi(page, [{ ...savedSummary }]);
	const bodies: unknown[] = [];
	await mockChat(
		page,
		[
			{
				user_id: 'e2e-user',
				conversation_id: 'chat-2',
				content: 'Fresh answer.',
				is_end: true
			}
		],
		(body) => bodies.push(body)
	);

	await page.goto('/chat');
	await signIn(page);
	await page.getByRole('button', { name: /^Saved chat/ }).click();
	await expect(page.locator('.user')).toContainText('What time is it?');

	await page.getByRole('button', { name: 'New chat' }).click();
	await expect(page.locator('.user')).toHaveCount(0);

	await page.getByPlaceholder('Write a message...').fill('Fresh start');
	await page.getByRole('button', { name: 'Send' }).click();

	await expect(page.locator('.bot').last()).toContainText('Fresh answer.');
	expect(bodies[0]).toEqual({ message: 'Fresh start' });
});

test('clears the selected chat when signing out', async ({ page }) => {
	await mockHistoryApi(page, [{ ...savedSummary }]);

	await page.goto('/chat');
	await signIn(page);
	await page.getByRole('button', { name: /^Saved chat/ }).click();
	await expect(page.locator('.user')).toContainText('What time is it?');

	await signOut(page);

	await expect(page.getByRole('alert')).toContainText('You are not logged in');
	await expect(page.locator('.user')).toHaveCount(0);
	await expect(page).not.toHaveURL(/conversation=chat-1/);
});

test('disables history controls while a transcript loads', async ({ page }) => {
	let releaseDetail: () => void = () => {};
	const detailGate = new Promise<void>((resolve) => {
		releaseDetail = resolve;
	});
	await mockHistoryApi(page, [{ ...savedSummary }], detailGate);

	await page.goto('/chat');
	await signIn(page);
	await page.getByRole('button', { name: /^Saved chat/ }).click();

	await expect(page.getByRole('button', { name: 'New chat' })).toBeDisabled();
	await expect(page.getByRole('button', { name: /^Saved chat/ })).toBeDisabled();

	releaseDetail();

	await expect(page.locator('.user')).toContainText('What time is it?');
	await expect(page.getByRole('button', { name: 'New chat' })).toBeEnabled();
});

test('recovers when a saved chat was deleted elsewhere', async ({ page }) => {
	await mockHistoryApi(page, [{ ...savedSummary }]);
	const bodies: unknown[] = [];
	let postCount = 0;

	await page.route('http://localhost:8000/chat', async (route) => {
		const request = route.request();
		if (request.method() === 'OPTIONS') {
			await route.fulfill({ status: 204, headers: corsHeaders });
			return;
		}

		postCount += 1;
		bodies.push(JSON.parse(request.postData() ?? '{}'));

		if (postCount === 1) {
			await route.fulfill({
				status: 404,
				headers: { ...corsHeaders, 'content-type': 'application/json' },
				body: JSON.stringify({ detail: 'Conversation not found' })
			});
			return;
		}

		await route.fulfill({
			status: 200,
			headers: { ...corsHeaders, 'content-type': 'application/x-ndjson' },
			body: JSON.stringify({
				user_id: 'e2e-user',
				conversation_id: 'chat-new',
				content: 'Recovered.',
				is_end: true
			}) + '\n'
		});
	});

	await page.goto('/chat');
	await signIn(page);
	await page.getByRole('button', { name: /^Saved chat/ }).click();
	await expect(page.locator('.user')).toContainText('What time is it?');

	await page.getByPlaceholder('Write a message...').fill('First try');
	await page.getByRole('button', { name: 'Send' }).click();
	await expect(page.locator('.bot').last()).toContainText('Conversation not found');
	await expect(page).not.toHaveURL(/conversation=chat-1/);

	await page.getByPlaceholder('Write a message...').fill('Second try');
	await page.getByRole('button', { name: 'Send' }).click();
	await expect(page.locator('.bot').last()).toContainText('Recovered.');
	await expect(page).toHaveURL(/conversation=chat-new/);

	expect(bodies[0]).toEqual({
		message: 'First try',
		conversation_id: 'chat-1'
	});
	expect(bodies[1]).toEqual({ message: 'Second try' });
});
