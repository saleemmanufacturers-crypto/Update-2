import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type Auth,
  type UserCredential,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

let lazyAuth: Auth | null = null;

function getFirebaseAuth(): Auth {
  if (!lazyAuth) {
    const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
    lazyAuth = getAuth(app);
  }
  return lazyAuth;
}

// In-memory only OAuth access token cache for Google Workspace APIs (never persisted to localStorage/sessionStorage).
let cachedGoogleAccessToken: string | null = null;

export const getGoogleAccessToken = (): string | null => cachedGoogleAccessToken;

export const clearGoogleAccessToken = (): void => {
  cachedGoogleAccessToken = null;
};

function extractAccessToken(result: UserCredential): string | null {
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    cachedGoogleAccessToken = credential.accessToken;
    return credential.accessToken;
  }
  return null;
}

export const connectGoogleSheets = async (): Promise<string | null> => {
  const provider = new GoogleAuthProvider();
  provider.addScope('https://www.googleapis.com/auth/spreadsheets');
  const result = await signInWithPopup(getFirebaseAuth(), provider);
  const accessToken = extractAccessToken(result);
  if (!accessToken) {
    throw new Error('Could not obtain Google Sheets access permission. Please try again.');
  }
  return accessToken;
};

export const logOut = async () => {
  cachedGoogleAccessToken = null;
  if (lazyAuth) {
    await signOut(lazyAuth);
  }
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
