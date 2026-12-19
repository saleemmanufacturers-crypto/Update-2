import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type UserCredential,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/spreadsheets',
] as const;

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const googleAuthProvider = new GoogleAuthProvider();

export const googleSheetsProvider = new GoogleAuthProvider();
googleSheetsProvider.addScope('https://www.googleapis.com/auth/spreadsheets');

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

export const signInWithGoogle = async () => {
  const result = await signInWithPopup(auth, googleAuthProvider);
  return { user: result.user, accessToken: null };
};

export const connectGoogleSheets = async (): Promise<string | null> => {
  const result = await signInWithPopup(auth, googleSheetsProvider);
  const accessToken = extractAccessToken(result);
  if (!accessToken) {
    throw new Error('Could not obtain Google Sheets access permission. Please try again.');
  }
  return accessToken;
};

export const logOut = async () => {
  cachedGoogleAccessToken = null;
  await signOut(auth);
};

export async function authFetch(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('User must be signed in.');
  }
  const makeRequest = async (forceRefresh: boolean) => {
    const token = await user.getIdToken(forceRefresh);
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    if (typeof init.body === 'string' && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    return fetch(input, { ...init, headers });
  };
  const res = await makeRequest(false);
  if (res.status === 401) {
    return makeRequest(true);
  }
  return res;
}
