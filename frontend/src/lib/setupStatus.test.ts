import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	buildFrontendEnv,
	buildRootEnv,
	checkPublicConfig,
	fetchBackendStatus,
	frontendEnvTemplate,
	isPublicConfigComplete,
	mapBackendStatus,
	parseBackendStatus,
	projectIdMismatch,
	showEnvForms
} from './setupStatus';

afterEach(() => {
	vi.unstubAllGlobals();
});

const EXAMPLE_ENV = {
	VITE_FIREBASE_API_KEY: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ-1234567890',
	VITE_FIREBASE_AUTH_DOMAIN: 'your-project.firebaseapp.com',
	VITE_FIREBASE_PROJECT_ID: 'my-firebase-project-id',
	VITE_FIREBASE_STORAGE_BUCKET: 'your-project.appspot.com',
	VITE_FIREBASE_MESSAGING_SENDER_ID: '000000000000',
	VITE_FIREBASE_APP_ID: '1:000000000000:web:0000000000000000000000'
};

const VALID_ENV = {
	VITE_FIREBASE_API_KEY: 'real-api-key',
	VITE_FIREBASE_AUTH_DOMAIN: 'real.firebaseapp.com',
	VITE_FIREBASE_PROJECT_ID: 'real-project',
	VITE_FIREBASE_STORAGE_BUCKET: 'real.appspot.com',
	VITE_FIREBASE_MESSAGING_SENDER_ID: '123456789012',
	VITE_FIREBASE_APP_ID: '1:123456789012:web:abc123def456'
};

describe('checkPublicConfig', () => {
	it('marks empty required values as missing', () => {
		const checks = checkPublicConfig({});
		expect(
			checks
				.filter((check) => check.required)
				.every((check) => check.state === 'missing')
		).toBe(true);
		expect(isPublicConfigComplete(checks)).toBe(false);
	});

	it('marks the .env.example values as placeholders', () => {
		const checks = checkPublicConfig(EXAMPLE_ENV);
		expect(
			checks
				.filter((check) => check.required)
				.every((check) => check.state === 'placeholder')
		).toBe(true);
		expect(isPublicConfigComplete(checks)).toBe(false);
	});

	it('is complete when every required value is set', () => {
		expect(isPublicConfigComplete(checkPublicConfig(VALID_ENV))).toBe(true);
	});
});

describe('env builders', () => {
	it('builds the root file with comments and defaults', () => {
		const text = buildRootEnv({
			openaiApiKey: 'sk-test',
			googleProjectId: 'my-project',
			model: '',
			baseUrl: ''
		});
		expect(text).toContain('OPENAI_API_KEY_MBOT=sk-test');
		expect(text).toContain('GOOGLE_PROJECT_ID_MBOT=my-project');
		expect(text).toContain('AI_MODEL_CHAT_FAST=gpt-4o-mini');
		expect(text).toContain('# OPENAI_BASE_URL_MBOT=');
		expect(text).toContain('Any OpenAI-compatible provider works');
	});

	it('uses placeholders for blank required values', () => {
		expect(
			buildRootEnv({
				openaiApiKey: '',
				googleProjectId: '',
				model: '',
				baseUrl: ''
			})
		).toContain('OPENAI_API_KEY_MBOT=sk-xxxxxxxxxxxxxxxxxxxxxxxx');
	});

	it('builds the frontend file', () => {
		const text = buildFrontendEnv({
			apiKey: 'real-key',
			authDomain: 'real.firebaseapp.com',
			projectId: 'real-project',
			storageBucket: 'real.appspot.com',
			messagingSenderId: '123456789012',
			appId: '1:123456789012:web:abc',
			measurementId: 'G-TEST'
		});
		expect(text).toContain('VITE_FIREBASE_API_KEY=real-key');
		expect(text).toContain('VITE_FIREBASE_PROJECT_ID=real-project');
	});
});

describe('projectIdMismatch', () => {
	it('detects only a real mismatch', () => {
		expect(projectIdMismatch('frontend', 'backend')).toBe(true);
		expect(projectIdMismatch('same', 'same')).toBe(false);
		expect(projectIdMismatch('', 'backend')).toBe(false);
		expect(projectIdMismatch(undefined, 'backend')).toBe(false);
	});
});

describe('showEnvForms', () => {
	it('is visible in dev and under the E2E bypass only', () => {
		expect(showEnvForms({ DEV: true })).toBe(true);
		expect(showEnvForms({ DEV: false, VITE_E2E_AUTH_BYPASS: '1' })).toBe(true);
		expect(showEnvForms({ DEV: false })).toBe(false);
	});
});

describe('frontendEnvTemplate', () => {
	it('uses values the detector treats as placeholders', () => {
		const template = frontendEnvTemplate();
		expect(template).toContain(
			'VITE_FIREBASE_API_KEY=ABCDEFGHIJKLMNOPQRSTUVWXYZ-1234567890'
		);

		const env = Object.fromEntries(
			template
				.split('\n')
				.filter((line) => line && !line.startsWith('#'))
				.map((line) => {
					const [key, ...rest] = line.split('=');
					return [key, rest.join('=')];
				})
		);
		const required = checkPublicConfig(env).filter((check) => check.required);
		expect(required.every((check) => check.state === 'placeholder')).toBe(true);
	});
});

describe('parseBackendStatus', () => {
	it('returns null for malformed responses', () => {
		expect(parseBackendStatus(null)).toBeNull();
		expect(
			parseBackendStatus({
				complete: 'no',
				firebase_project_id: 'p',
				checks: []
			})
		).toBeNull();
		expect(
			parseBackendStatus({
				complete: false,
				firebase_project_id: 'p',
				checks: 'nope'
			})
		).toBeNull();
	});

	it('maps a valid response', () => {
		expect(
			parseBackendStatus({
				complete: false,
				firebase_project_id: 'p',
				checks: [
					{
						id: 'openai_api_key',
						label: 'Provider API key',
						required: true,
						state: 'missing'
					}
				]
			})
		).toEqual({
			complete: false,
			firebaseProjectId: 'p',
			checks: [
				{
					id: 'openai_api_key',
					label: 'Provider API key',
					required: true,
					state: 'missing'
				}
			]
		});
	});
});

describe('mapBackendStatus', () => {
	it('maps snake_case backend fields to camelCase', () => {
		const status = mapBackendStatus({
			complete: true,
			firebase_project_id: 'real-project',
			checks: [
				{
					id: 'openai_api_key',
					label: 'Provider API key',
					required: true,
					state: 'set'
				}
			]
		});
		expect(status.firebaseProjectId).toBe('real-project');
		expect(status.checks[0].state).toBe('set');
	});
});

describe('fetchBackendStatus', () => {
	it('returns null when the backend is unreachable', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('refused')));
		await expect(fetchBackendStatus()).resolves.toBeNull();
	});

	it('returns mapped status for a successful response', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						complete: false,
						firebase_project_id: 'real-project',
						checks: []
					}),
					{ status: 200 }
				)
			)
		);
		await expect(fetchBackendStatus()).resolves.toEqual({
			complete: false,
			firebaseProjectId: 'real-project',
			checks: []
		});
	});

	it('returns null for a non-JSON body', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(new Response('not json', { status: 200 }))
		);
		await expect(fetchBackendStatus()).resolves.toBeNull();
	});

	it('returns null for a well-formed JSON body with the wrong shape', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn().mockResolvedValue(
				new Response(
					JSON.stringify({
						complete: false,
						firebase_project_id: 'real-project',
						checks: 'nope'
					}),
					{ status: 200 }
				)
			)
		);
		await expect(fetchBackendStatus()).resolves.toBeNull();
	});
});
