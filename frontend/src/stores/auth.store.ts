import { writable, type Writable } from "svelte/store";
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut,
	type Auth, type User, type UserCredential, } from "firebase/auth";
import { initializeApp, getApp, getApps,
	type FirebaseOptions, type FirebaseApp
} from "firebase/app";
import "@sveltejs/kit";
import { isPublicConfigReady } from "../lib/setupStatus.ts";

const firebaseConfig: FirebaseOptions = {
	apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
	authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
	projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
	storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
	messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
	appId: import.meta.env.VITE_FIREBASE_APP_ID,
	measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID
};

let auth: Auth | null = null;

export const authentication: Writable<{
	user_active: boolean,
	firebase_controlled: boolean,
	id_token: string | null,
	unique_user_id: string | null,
	user: User | null}> = writable(
		{
			user_active: false,
			firebase_controlled: false,
			id_token: null,
			unique_user_id: null,
			user: null
		}
	);

// End-to-end tests cannot complete the Google popup flow. When Playwright
// builds the app with this flag, expose a small sign-in stub so authenticated
// UI can be exercised. Production builds never define the flag, so this branch
// is compiled out and Firebase still controls authentication.
const e2eAuthBypass: boolean = import.meta.env.VITE_E2E_AUTH_BYPASS === "1";

// getAuth throws when the API key is missing or still the example placeholder.
// Skip Firebase entirely in that state so the layout can render the setup page
// instead of failing before routing.
if (!e2eAuthBypass && isPublicConfigReady) {
	const firebaseApp: FirebaseApp = (getApps().length === 0) ?
		initializeApp(firebaseConfig) : getApp();
	auth = getAuth(firebaseApp);
}

if (e2eAuthBypass) {
	authentication.set({
		user_active: false,
		firebase_controlled: true,
		id_token: null,
		unique_user_id: null,
		user: null
	});

	if (typeof window !== "undefined") {
		window.mbotE2EAuth = {
			signIn(): void {
				authentication.set({
					user_active: true,
					firebase_controlled: true,
					id_token: "e2e-token",
					unique_user_id: "e2e-user",
					user: null
				});
			},
			signOut(): void {
				authentication.set({
					user_active: false,
					firebase_controlled: true,
					id_token: null,
					unique_user_id: null,
					user: null
				});
			}
		};
	}
} else if (!isPublicConfigReady) {
	// Resolved but signed out: downstream components can render without
	// waiting for an auth callback that will never arrive.
	authentication.set({
		user_active: false,
		firebase_controlled: true,
		id_token: null,
		unique_user_id: null,
		user: null
	});
}

async function applyAuthState(user: User | null): Promise<void> {
	// The test stub owns the store while the bypass is active.
	if (e2eAuthBypass) return;

	console.log("Auth state changed.");

	//let user_active: boolean;
	//let firebase_controlled: boolean;
	//let unique_user_id: string | null;
	//let user_id_token: string | null;

	if (user) {
		//user_active = true;
		//firebase_controlled = true;
		//unique_user_id = user.uid;
		//user_id_token = await user.getIdToken();

		const idToken: string = await user.getIdToken();
		authentication.set({
			user_active: true,
			firebase_controlled: true,
			id_token: idToken,
			unique_user_id: user.uid,
			user: user
		});
		console.log("User is logged in.");
		console.log(user);
	} else {
		//user_active = false;
		//firebase_controlled = true;
		//unique_user_id = null;
		//user_id_token = null;

		authentication.set({
			user_active: false,
			firebase_controlled: true,
			id_token: null,
			unique_user_id: null,
			user: null
		});
		console.log("User is not logged in.");
	}
}

if (auth !== null) {
	void auth.onAuthStateChanged(applyAuthState);
}

export async function login() {
	const currentAuth: Auth | null = auth;
	if (currentAuth === null) return;

	try {
		const provider: GoogleAuthProvider = new GoogleAuthProvider();
		const result: UserCredential = await signInWithPopup(currentAuth, provider);
		const webAuthToken: string = await result.user.getIdToken();
		authentication.set({
			user_active: true,
			firebase_controlled: true,
			id_token: webAuthToken,
			unique_user_id: result.user.uid,
			user: result.user
		});
	} catch (error) {
		console.error("Error logging in.", error);
	}
}

export async function logout() {
	const currentAuth: Auth | null = auth;
	if (currentAuth === null) return;

	try {
		await signOut(currentAuth);
		authentication.set({
			user_active: false,
			firebase_controlled: true,
			id_token: null,
			unique_user_id: null,
			user: null
		});
	} catch (error) {
		console.error("Error logging out.", error);
	}
}
