import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
export const SHEETS_SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

export type WorkspaceConnectionState = 'NOT_CONNECTED' | 'CONNECTED' | 'EXPIRED';

// Strictly in-memory Google Workspace OAuth access token cache.
// Never persisted in localStorage, sessionStorage, cookies, or database.
// Tokens remain valid for ~1 hour; we apply a 5-minute safety margin.
const TOKEN_LIFETIME_MS = 55 * 60 * 1000;

let cachedAccessToken: string | null = null;
let cachedTokenEmail: string | null = null;
let cachedScopes: Set<string> = new Set();
let cachedTokenExpiresAt = 0;
let hadTokenThisSession = false;
let isSigningIn = false;
let authListenerInitialized = false;

function getFirebaseAuth() {
  const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
  const auth = getAuth(app);
  if (!authListenerInitialized) {
    authListenerInitialized = true;
    onAuthStateChanged(auth, user => {
      // Avoid clearing the freshly obtained token while a popup flow is actively completing.
      if (!user && !isSigningIn) {
        cachedAccessToken = null;
        cachedTokenEmail = null;
        cachedScopes = new Set();
        cachedTokenExpiresAt = 0;
      }
    });
  }
  return auth;
}

function isTokenExpired(): boolean {
  return Boolean(cachedAccessToken) && cachedTokenExpiresAt > 0 && Date.now() >= cachedTokenExpiresAt;
}

export function getWorkspaceAccessToken(): string | null {
  if (!cachedAccessToken) return null;
  if (isTokenExpired()) {
    cachedAccessToken = null;
    cachedTokenExpiresAt = 0;
    return null;
  }
  return cachedAccessToken;
}

export function getWorkspaceConnectedEmail(): string | null {
  return cachedTokenEmail;
}

export function getWorkspaceTokenExpiresAt(): number | null {
  return cachedTokenExpiresAt > 0 ? cachedTokenExpiresAt : null;
}

export function hasWorkspaceScope(scope: string): boolean {
  return Boolean(getWorkspaceAccessToken()) && cachedScopes.has(scope);
}

export function getWorkspaceConnectionState(requiredScope?: string): WorkspaceConnectionState {
  if (cachedAccessToken && isTokenExpired()) {
    return 'EXPIRED';
  }
  const activeToken = getWorkspaceAccessToken();
  if (!activeToken) {
    return hadTokenThisSession ? 'EXPIRED' : 'NOT_CONNECTED';
  }
  if (requiredScope && !cachedScopes.has(requiredScope)) {
    return 'NOT_CONNECTED';
  }
  return 'CONNECTED';
}

export function clearWorkspaceAccessToken(): void {
  cachedAccessToken = null;
  cachedTokenEmail = null;
  cachedScopes = new Set();
  cachedTokenExpiresAt = 0;
  hadTokenThisSession = false;
}

export function markWorkspaceTokenExpired(): void {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
  hadTokenThisSession = true;
}

export function formatWorkspaceAuthError(err: unknown): string {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
  const rawMessage = err instanceof Error ? err.message : '';

  switch (code) {
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google authorization popup. Please allow popups for this site and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google authorization was cancelled before completing. Click Connect to try again.';
    case 'auth/cancelled-popup-request':
      return 'Another authorization popup was already open. Please close extra popups and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Google OAuth popups in Firebase Authentication settings. Ask an administrator to add it.';
    case 'auth/operation-not-allowed':
      return 'Google Sign-In provider is not enabled in the Firebase project configuration. Ask an administrator to enable it.';
    case 'auth/network-request-failed':
      return 'Network error while contacting Google authorization servers. Please check your connection and retry.';
    default:
      if (rawMessage) return rawMessage;
      return 'Google authorization failed. Please try connecting again.';
  }
}

export async function connectGoogleWorkspace(scopes: string[] = [DRIVE_FILE_SCOPE]): Promise<{
  accessToken: string;
  email: string;
  scopes: string[];
}> {
  const auth = getFirebaseAuth();
  const provider = new GoogleAuthProvider();
  const uniqueScopes = Array.from(new Set([...Array.from(cachedScopes), ...scopes]));
  for (const scope of uniqueScopes) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'consent select_account' });

  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;
    if (!accessToken) {
      throw new Error('Google did not return an access token. Please try connecting again and allow the requested permissions.');
    }

    cachedAccessToken = accessToken;
    cachedTokenEmail = result.user?.email || null;
    cachedTokenExpiresAt = Date.now() + TOKEN_LIFETIME_MS;
    hadTokenThisSession = true;
    for (const scope of uniqueScopes) {
      cachedScopes.add(scope);
    }

    return {
      accessToken,
      email: cachedTokenEmail || '',
      scopes: uniqueScopes
    };
  } catch (err) {
    throw new Error(formatWorkspaceAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

export async function disconnectGoogleWorkspace(): Promise<void> {
  clearWorkspaceAccessToken();
  try {
    const auth = getFirebaseAuth();
    await signOut(auth);
  } catch {
    // ignore signOut errors during cleanup
  }
}
