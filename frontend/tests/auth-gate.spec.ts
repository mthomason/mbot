import { expect, test } from '@playwright/test';
import { signIn, signOut } from './support/auth';

test('disables the chat and prompts for login when signed out', async ({ page }) => {
	await page.goto('/');

	const prompt = page.getByPlaceholder('Write a message...');
	const send = page.getByRole('button', { name: 'Send' });
	const alert = page.getByRole('alert');

	await expect(alert).toContainText('You are not logged in');
	await expect(alert.getByRole('button', { name: 'Login' })).toBeVisible();
	await expect(prompt).toBeDisabled();
	await expect(send).toBeDisabled();
	await expect(page.getByLabel('Use agent example (tool use)')).toBeDisabled();
});

test('enables the chat while signed in and disables it again on sign-out', async ({ page }) => {
	await page.goto('/');
	await signIn(page);

	const prompt = page.getByPlaceholder('Write a message...');
	const send = page.getByRole('button', { name: 'Send' });

	await expect(page.getByRole('alert')).toHaveCount(0);
	await expect(prompt).toBeEnabled();
	await expect(send).toBeEnabled();
	await expect(page.getByLabel('Use agent example (tool use)')).toBeEnabled();

	await signOut(page);

	await expect(page.getByRole('alert')).toContainText('You are not logged in');
	await expect(prompt).toBeDisabled();
	await expect(send).toBeDisabled();
});
