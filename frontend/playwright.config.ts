import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
	testDir: 'tests',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: 'http://127.0.0.1:4173',
		colorScheme: 'light',
		trace: 'on-first-retry'
	},
	projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
	webServer: {
		command: 'npm run build && npm run preview -- --host 127.0.0.1 --port 4173 --strictPort',
		url: 'http://127.0.0.1:4173',
		// Expose the test-only auth stub so specs can reach the signed-in UI.
		// Complete, non-placeholder Firebase values keep the setup fallback out
		// of the E2E build; specs mock the backend instead.
		env: {
			VITE_E2E_AUTH_BYPASS: '1',
			VITE_FIREBASE_API_KEY: 'test-api-key',
			VITE_FIREBASE_AUTH_DOMAIN: 'test-project.firebaseapp.com',
			VITE_FIREBASE_PROJECT_ID: 'test-project',
			VITE_FIREBASE_STORAGE_BUCKET: 'test-project.appspot.com',
			VITE_FIREBASE_MESSAGING_SENDER_ID: '123456789012',
			VITE_FIREBASE_APP_ID: '1:123456789012:web:abc123def456',
			VITE_FIREBASE_MEASUREMENT_ID: 'G-TEST123'
		},
		reuseExistingServer: !process.env.CI,
		timeout: 180_000
	}
});
