import { describe, expect, it } from 'vitest';
import {
	addUserMessage,
	appendBotContent,
	createChatState,
	finishTool,
	hydrateChatState,
	reduceChatEvent,
	setConversationId,
	setStreaming,
	startTool
} from './ChatState';

describe('ChatState', () => {
	it('adds a user message and merges consecutive bot chunks', () => {
		let state = createChatState();

		state = addUserMessage(state, 'Hello');
		state = appendBotContent(state, 'Hi');
		state = appendBotContent(state, ' there');

		expect(state.entries).toEqual([
			{ id: 1, kind: 'message', role: 'user', content: 'Hello' },
			{ id: 2, kind: 'message', role: 'bot', content: 'Hi there' }
		]);
	});

	it('tracks a tool call from running to done', () => {
		let state = createChatState();

		state = startTool(state, 'get_local_time', 'call-1');
		expect(state.entries).toEqual([
			{
				id: 1,
				kind: 'tool',
				name: 'get_local_time',
				status: 'running',
				callId: 'call-1'
			}
		]);

		state = finishTool(state, 'get_local_time', 'call-1');
		expect(state.entries).toEqual([
			{
				id: 1,
				kind: 'tool',
				name: 'get_local_time',
				status: 'done',
				callId: 'call-1'
			}
		]);
	});

	it('starts a new bot message after tool activity so order is preserved', () => {
		let state = createChatState();

		state = appendBotContent(state, 'Checking.');
		state = startTool(state, 'get_local_time', 'call-1');
		state = finishTool(state, 'get_local_time', 'call-1');
		state = appendBotContent(state, 'It is noon.');

		expect(state.entries.map((entry) => entry.kind)).toEqual([
			'message',
			'tool',
			'message'
		]);
		expect(state.entries[state.entries.length - 1]).toEqual({
			id: 3,
			kind: 'message',
			role: 'bot',
			content: 'It is noon.'
		});
	});

	it('falls back to the running tool when a finish event lacks a call id', () => {
		let state = createChatState();

		state = startTool(state, 'get_local_time', null);
		state = finishTool(state, null, null);

		expect(state.entries[0]).toMatchObject({
			kind: 'tool',
			name: 'get_local_time',
			status: 'done'
		});
	});

	it('reduces parsed stream events', () => {
		let state = createChatState();

		state = reduceChatEvent(state, {
			type: 'tool_start',
			toolName: 'get_local_time',
			toolCallId: 'call-1',
			conversationId: null
		});
		state = reduceChatEvent(state, {
			type: 'tool_end',
			toolName: 'get_local_time',
			toolCallId: 'call-1',
			conversationId: null
		});
		state = reduceChatEvent(state, {
			type: 'message',
			content: 'It is noon.',
			isEnd: true,
			conversationId: null
		});

		expect(state.entries.map((entry) => entry.kind)).toEqual(['tool', 'message']);
	});

	it('keeps an error separate from a partially streamed answer', () => {
		let state = createChatState();

		state = appendBotContent(state, 'Partial answer');
		state = reduceChatEvent(state, {
			type: 'error',
			content: 'The agent request failed.',
			conversationId: null
		});

		expect(state.entries).toHaveLength(2);
		expect(state.entries[1]).toMatchObject({
			kind: 'message',
			role: 'bot',
			content: 'The agent request failed.'
		});
	});

	it('tracks whether a request is streaming', () => {
		const state = setStreaming(createChatState(), true);

		expect(state.isStreaming).toBe(true);
	});

	it('hydrates a saved transcript including tool activity', () => {
		const state = hydrateChatState('chat-1', [
			{ role: 'user', content: 'What time is it?' },
			{
				role: 'tool',
				content: '',
				toolName: 'get_local_time',
				toolCallId: 'call-1',
				toolStatus: 'done'
			},
			{ role: 'assistant', content: 'It is noon.' }
		]);

		expect(state.conversationId).toBe('chat-1');
		expect(state.isStreaming).toBe(false);
		expect(state.nextEntryId).toBe(4);
		expect(state.entries).toEqual([
			{ id: 1, kind: 'message', role: 'user', content: 'What time is it?' },
			{
				id: 2,
				kind: 'tool',
				name: 'get_local_time',
				status: 'done',
				callId: 'call-1'
			},
			{ id: 3, kind: 'message', role: 'bot', content: 'It is noon.' }
		]);
	});

	it('records the conversation id after the server creates one', () => {
		const state = setConversationId(createChatState(), 'chat-1');

		expect(state.conversationId).toBe('chat-1');
	});
});
