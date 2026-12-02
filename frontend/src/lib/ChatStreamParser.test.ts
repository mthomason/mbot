import { describe, expect, it, vi } from 'vitest';
import ChatStreamParser from './ChatStreamParser';

describe('ChatStreamParser', () => {
	it('parses complete message records', () => {
		const parser = new ChatStreamParser();

		const events = parser.push(
			[
				JSON.stringify({ user_id: 'u', content: 'Hello', is_end: false }),
				JSON.stringify({ user_id: 'u', content: ' world', is_end: true })
			].join('\n') + '\n'
		);

		expect(events).toEqual([
			{ type: 'message', content: 'Hello', isEnd: false, conversationId: null },
			{ type: 'message', content: ' world', isEnd: true, conversationId: null }
		]);
	});

	it('buffers a record split across network chunks', () => {
		const parser = new ChatStreamParser();

		expect(parser.push('{"content":"Hel')).toEqual([]);
		expect(parser.push('lo","is_end":false}\n')).toEqual([
			{ type: 'message', content: 'Hello', isEnd: false, conversationId: null }
		]);
	});

	it('parses tool progress events', () => {
		const parser = new ChatStreamParser();

		const events = parser.push(
			[
				JSON.stringify({ event: 'tool_start', tool_name: 'get_local_time', tool_call_id: 'call-1' }),
				JSON.stringify({ event: 'tool_end', tool_name: 'get_local_time', tool_call_id: 'call-1' })
			].join('\n') + '\n'
		);

		expect(events).toEqual([
			{
				type: 'tool_start',
				toolName: 'get_local_time',
				toolCallId: 'call-1',
				conversationId: null
			},
			{
				type: 'tool_end',
				toolName: 'get_local_time',
				toolCallId: 'call-1',
				conversationId: null
			}
		]);
	});

	it('treats the terminal done event as an end marker', () => {
		const parser = new ChatStreamParser();

		expect(parser.push('{"event":"done","is_end":true}\n')).toEqual([
			{ type: 'message', content: '', isEnd: true, conversationId: null }
		]);
	});

	it('keeps older records without an event field working', () => {
		const parser = new ChatStreamParser();

		expect(parser.push('{"user_id":"u","content":"hi","is_end":false}\n')).toEqual([
			{ type: 'message', content: 'hi', isEnd: false, conversationId: null }
		]);
	});

	it('exposes the conversation id from each record', () => {
		const parser = new ChatStreamParser();

		expect(
			parser.push('{"content":"hi","is_end":false,"conversation_id":"chat-1"}\n')
		).toEqual([
			{ type: 'message', content: 'hi', isEnd: false, conversationId: 'chat-1' }
		]);
	});

	it('parses a trailing record on flush', () => {
		const parser = new ChatStreamParser();

		expect(parser.push('{"content":"tail","is_end":true}')).toEqual([]);
		expect(parser.flush()).toEqual([
			{ type: 'message', content: 'tail', isEnd: true, conversationId: null }
		]);
	});

	it('skips malformed records without throwing', () => {
		const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const parser = new ChatStreamParser();

		expect(parser.push('not json\n')).toEqual([]);
		expect(errorSpy).toHaveBeenCalled();

		errorSpy.mockRestore();
	});
});
