"use strict"

export type CheckState =
	| "missing"
	| "placeholder"
	| "set"
	| "default"
	| "invalid"
	| "ok"
	| "error";

export interface SetupCheck {
	id: string;
	label: string;
	required: boolean;
	state: CheckState;
}

export interface BackendSetupStatus {
	complete: boolean;
	firebaseProjectId: string;
	checks: SetupCheck[];
}

export interface PublicField {
	id: string;
	envKey: string;
	label: string;
	required: boolean;
	example: string;
}

interface RawSetupCheck {
	id: string;
	label: string;
	required: boolean;
	state: CheckState;
}

export interface RawBackendSetupStatus {
	complete: boolean;
	firebase_project_id: string;
	checks: RawSetupCheck[];
}

const BACKEND_SETUP_URL = "http://localhost:8000/setup/status";

// Examples mirror frontend/.env.example. Values copied from the template are
// placeholders, not configuration.
export const PUBLIC_FIELDS: PublicField[] = [
	{
		id: "vite_firebase_api_key",
		envKey: "VITE_FIREBASE_API_KEY",
		label: "Firebase API key",
		required: true,
		example: "ABCDEFGHIJKLMNOPQRSTUVWXYZ-1234567890"
	},
	{
		id: "vite_firebase_auth_domain",
		envKey: "VITE_FIREBASE_AUTH_DOMAIN",
		label: "Firebase auth domain",
		required: true,
		example: "your-project.firebaseapp.com"
	},
	{
		id: "vite_firebase_project_id",
		envKey: "VITE_FIREBASE_PROJECT_ID",
		label: "Firebase project ID",
		required: true,
		example: "my-firebase-project-id"
	},
	{
		id: "vite_firebase_storage_bucket",
		envKey: "VITE_FIREBASE_STORAGE_BUCKET",
		label: "Firebase storage bucket",
		required: true,
		example: "your-project.appspot.com"
	},
	{
		id: "vite_firebase_messaging_sender_id",
		envKey: "VITE_FIREBASE_MESSAGING_SENDER_ID",
		label: "Firebase messaging sender ID",
		required: true,
		example: "000000000000"
	},
	{
		id: "vite_firebase_app_id",
		envKey: "VITE_FIREBASE_APP_ID",
		label: "Firebase app ID",
		required: true,
		example: "1:000000000000:web:0000000000000000000000"
	},
	{
		id: "vite_firebase_measurement_id",
		envKey: "VITE_FIREBASE_MEASUREMENT_ID",
		label: "Firebase measurement ID",
		required: false,
		example: "G-XXXXXXXXXX"
	}
];

/**
 * @description
 * Render a frontend/.env template whose values the detector treats as
 * placeholders, so the in-app instructions cannot drift from the checks.
 * @returns {string}
 */
export function frontendEnvTemplate(): string {
	return [
		"# Copy to frontend/.env.",
		...PUBLIC_FIELDS.map((field) => `${field.envKey}=${field.example}`)
	].join("\n");
}

/**
 * @description
 * Classify the public Firebase config without exposing any values.
 * @param {Record<string, string | undefined>} env
 * @returns {SetupCheck[]}
 */
export function checkPublicConfig(
	env: Record<string, string | undefined>
): SetupCheck[] {
	return PUBLIC_FIELDS.map((field) => {
		const value: string = (env[field.envKey] ?? "").trim();
		let state: CheckState;
		if (!value) {
			state = field.required ? "missing" : "default";
		} else if (value === field.example) {
			state = "placeholder";
		} else {
			state = "set";
		}

		return {
			id: field.id,
			label: field.label,
			required: field.required,
			state
		};
	});
}

/**
 * @description
 * True when every required public value is present and non-placeholder.
 * @param {SetupCheck[]} checks
 * @returns {boolean}
 */
export function isPublicConfigComplete(checks: SetupCheck[]): boolean {
	return checks
		.filter((check) => check.required)
		.every((check) => check.state === "set");
}

/**
 * @description
 * Read the compile-time Vite environment for the public config values.
 * @returns {Record<string, string | undefined>}
 */
export function readPublicEnv(): Record<string, string | undefined> {
	return {
		VITE_FIREBASE_API_KEY: import.meta.env.VITE_FIREBASE_API_KEY,
		VITE_FIREBASE_AUTH_DOMAIN: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
		VITE_FIREBASE_PROJECT_ID: import.meta.env.VITE_FIREBASE_PROJECT_ID,
		VITE_FIREBASE_STORAGE_BUCKET: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
		VITE_FIREBASE_MESSAGING_SENDER_ID:
			import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
		VITE_FIREBASE_APP_ID: import.meta.env.VITE_FIREBASE_APP_ID,
		VITE_FIREBASE_MEASUREMENT_ID: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
	};
}

export const publicConfigChecks: SetupCheck[] = checkPublicConfig(readPublicEnv());
export const isPublicConfigReady: boolean =
	isPublicConfigComplete(publicConfigChecks);

/**
 * @description
 * Map the backend's snake_case status to the frontend's camelCase type.
 * @param {RawBackendSetupStatus} raw
 * @returns {BackendSetupStatus}
 */
export function mapBackendStatus(
	raw: RawBackendSetupStatus
): BackendSetupStatus {
	return {
		complete: raw.complete,
		firebaseProjectId: raw.firebase_project_id,
		checks: raw.checks
	};
}

const CHECK_STATES: readonly CheckState[] = [
	"missing",
	"placeholder",
	"set",
	"default",
	"invalid",
	"ok",
	"error"
];

/**
 * @description
 * Validate an unknown /setup/status body before the panel trusts it.
 * @param {unknown} raw
 * @returns {BackendSetupStatus | null}
 */
export function parseBackendStatus(
	raw: unknown
): BackendSetupStatus | null {
	if (typeof raw !== "object" || raw === null) return null;
	const body = raw as Record<string, unknown>;
	if (typeof body.complete !== "boolean") return null;
	if (typeof body.firebase_project_id !== "string") return null;
	if (!Array.isArray(body.checks)) return null;

	for (const check of body.checks) {
		if (typeof check !== "object" || check === null) return null;
		const item = check as Record<string, unknown>;
		if (
			typeof item.id !== "string" ||
			typeof item.label !== "string" ||
			typeof item.required !== "boolean" ||
			!CHECK_STATES.includes(item.state as CheckState)
		) {
			return null;
		}
	}

	return mapBackendStatus(body as unknown as RawBackendSetupStatus);
}

/**
 * @description
 * Fetch the backend setup status. Returns null when it is unreachable or
 * unhealthy so the page can show a "not running" state instead of throwing.
 * @param {number} timeoutMs
 * @returns {Promise<BackendSetupStatus | null>}
 */
export async function fetchBackendStatus(
	timeoutMs: number = 2000
): Promise<BackendSetupStatus | null> {
	const controller: AbortController = new AbortController();
	const timer: ReturnType<typeof setTimeout> = setTimeout(
		() => controller.abort(),
		timeoutMs
	);

	try {
		const response: Response = await fetch(BACKEND_SETUP_URL, {
			signal: controller.signal
		});
		if (!response.ok) return null;

		const body: unknown = await response.json();
		return parseBackendStatus(body);
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
	}
}
