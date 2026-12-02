import { afterEach, describe, expect, it, vi } from 'vitest';
import ChatClient, { BackendUnreachableError } from './ChatClient';

describe('ChatClient', () => {
	let fetchMock: ReturnType<typeof vi.fn>;

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	function useFetchMock() {
		fetchMock = vi.fn();
		vi.stubGlobal('fetch', fetchMock);
		return fetchMock;
	}

	it('wraps a rejected fetch in BackendUnreachableError', async () => {
		const fetch = useFetchMock();
		fetch.mockRejectedValue(new TypeError('Failed to fetch'));
		const client = new ChatClient();

		await expect(client.postChatMessage('Hi')).rejects.toBeInstanceOf(
			BackendUnreachableError
		);
	});

	it('rejects an empty prompt without calling fetch', async () => {
		const fetch = useFetchMock();
		const client = new ChatClient();

		await expect(client.postChatMessage()).rejects.toThrow('Message is empty');
		expect(fetch).not.toHaveBeenCalled();
	});

	it('posts the prompt and bearer token to the chat endpoint', async () => {
		const fetch = useFetchMock();
		const response = new Response('', { status: 200 });
		fetch.mockResolvedValue(response);

		const client = new ChatClient();
		client.userChatPrompt = 'Hello mbot';
		client.authIdToken = 'token-123';

		await expect(client.postChatMessage()).resolves.toBe(response);
		expect(fetch).toHaveBeenCalledWith('http://localhost:8000/chat', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: 'Bearer token-123'
			},
			body: JSON.stringify({ message: 'Hello mbot' })
		});
	});

	it('opts in to the agent example only when requested', async () => {
		const fetch = useFetchMock();
		fetch.mockResolvedValue(new Response('', { status: 200 }));

		const client = new ChatClient();
		client.useAgent = true;

		await client.postChatMessage('Use a tool');

		expect(fetch).toHaveBeenCalledWith('http://localhost:8000/chat', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: 'Bearer '
			},
			body: JSON.stringify({ message: 'Use a tool', agent: true })
		});
	});

	it('fetches the agent tool catalog', async () => {
		const fetch = useFetchMock();
		const tools = [
			{ name: 'get_local_time', description: 'Return the current local time.' }
		];
		fetch.mockResolvedValue(
			new Response(JSON.stringify(tools), { status: 200 })
		);

		const client = new ChatClient();

		await expect(client.fetchAgentTools()).resolves.toEqual(tools);
		expect(fetch).toHaveBeenCalledWith('http://localhost:8000/chat/agent/tools');
	});

	it('rejects when the agent tool catalog is unavailable', async () => {
		const fetch = useFetchMock();
		fetch.mockResolvedValue(new Response('', { status: 500 }));

		const client = new ChatClient();

		await expect(client.fetchAgentTools()).rejects.toThrow(
			'Unable to load agent tools (500)'
		);
	});

	it('resumes a saved conversation when an id is set', async () => {
		const fetch = useFetchMock();
		fetch.mockResolvedValue(new Response('', { status: 200 }));

		const client = new ChatClient();
		client.authIdToken = 'token-123';
		client.conversationId = 'chat-1';

		await client.postChatMessage('Continue');

		expect(fetch).toHaveBeenCalledWith('http://localhost:8000/chat', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				Authorization: 'Bearer token-123'
			},
			body: JSON.stringify({ message: 'Continue', conversation_id: 'chat-1' })
		});
	});

	it('lists saved conversations and maps the response fields', async () => {
		const fetch = useFetchMock();
		fetch.mockResolvedValue(
			new Response(
				JSON.stringify([
					{
						id: 'chat-1',
						title: 'First chat',
						created_at: '2026-12-01T10:00:00+00:00',
						updated_at: '2026-12-01T10:05:00+00:00',
						message_count: 4
					}
				]),
				{ status: 200 }
			)
		);

		const client = new ChatClient();
		client.authIdToken = 'token-123';

		await expect(client.listConversations()).resolves.toEqual([
			{
				id: 'chat-1',
				title: 'First chat',
				createdAt: '2026-12-01T10:00:00+00:00',
				updatedAt: '2026-12-01T10:05:00+00:00',
				messageCount: 4
			}
		]);
		expect(fetch).toHaveBeenCalledWith(
			'http://localhost:8000/chat/conversations',
			{ headers: { Authorization: 'Bearer token-123' } }
		);
	});

	it('loads a saved conversation transcript', async () => {
		const fetch = useFetchMock();
		fetch.mockResolvedValue(
			new Response(
				JSON.stringify({
					id: 'chat-1',
					title: 'Tools',
					created_at: '2026-12-01T10:00:00+00:00',
					updated_at: '2026-12-01T10:05:00+00:00',
					messages: [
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
						}
					]
				}),
				{ status: 200 }
			)
		);

		const client = new ChatClient();
		client.authIdToken = 'token-123';

		const detail = await client.fetchConversation('chat-1');

		expect(detail.messages[1]).toEqual({
			id: 2,
			role: 'tool',
			content: '',
			toolName: 'get_local_time',
			toolCallId: 'call-1',
			toolStatus: 'done',
			createdAt: '2026-12-01T10:00:01+00:00'
		});
		expect(fetch).toHaveBeenCalledWith(
			'http://localhost:8000/chat/conversations/chat-1',
			{ headers: { Authorization: 'Bearer token-123' } }
		);
	});

	it('deletes a saved conversation', async () => {
		const fetch = useFetchMock();
		fetch.mockResolvedValue(new Response(null, { status: 204 }));

		const client = new ChatClient();
		client.authIdToken = 'token-123';

		await expect(client.deleteConversation('chat-1')).resolves.toBeUndefined();
		expect(fetch).toHaveBeenCalledWith(
			'http://localhost:8000/chat/conversations/chat-1',
			{ method: 'DELETE', headers: { Authorization: 'Bearer token-123' } }
		);
	});

	it('rejects when a saved conversation cannot be loaded', async () => {
		const fetch = useFetchMock();
		fetch.mockResolvedValue(new Response('', { status: 404 }));

		const client = new ChatClient();

		await expect(client.fetchConversation('missing')).rejects.toThrow(
			'Unable to load conversation (404)'
		);
	});

	it('wraps network errors in BackendUnreachableError', async () => {
		const fetch = useFetchMock();
		const error = new Error('network down');
		fetch.mockRejectedValue(error);

		const client = new ChatClient();
		client.userChatPrompt = 'Hello';

		await expect(client.postChatMessage()).rejects.toBeInstanceOf(
			BackendUnreachableError
		);
	});
});
