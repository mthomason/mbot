import { afterEach, describe, expect, it, vi } from 'vitest';

const PUBLIC_KEYS: string[] = [
	'VITE_FIREBASE_API_KEY',
	'VITE_FIREBASE_AUTH_DOMAIN',
	'VITE_FIREBASE_PROJECT_ID',
	'VITE_FIREBASE_STORAGE_BUCKET',
	'VITE_FIREBASE_MESSAGING_SENDER_ID',
	'VITE_FIREBASE_APP_ID'
];

afterEach(() => {
	vi.unstubAllEnvs();
	vi.resetModules();
});

describe('auth store without public config', () => {
	it('resolves to signed out without initializing Firebase', async () => {
		for (const key of PUBLIC_KEYS) {
			vi.stubEnv(key, '');
		}

		const { authentication } = await import('./auth.store');
		let controlled: boolean | undefined;
		let active: boolean | undefined;
		const unsubscribe = authentication.subscribe((value) => {
			controlled = value.firebase_controlled;
			active = value.user_active;
		});
		unsubscribe();

		expect(controlled).toBe(true);
		expect(active).toBe(false);
	});
});
