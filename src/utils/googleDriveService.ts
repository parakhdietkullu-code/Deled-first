import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = ['https://www.googleapis.com/auth/drive.file'];

const env = import.meta.env;
const resolvedFirebaseConfig = {
  ...firebaseConfig,
  apiKey: env.VITE_FIREBASE_API_KEY || env.VITE_API_KEY || firebaseConfig.apiKey,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || firebaseConfig.authDomain,
  projectId: env.VITE_FIREBASE_PROJECT_ID || firebaseConfig.projectId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || firebaseConfig.storageBucket,
  messagingSenderId:
    env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseConfig.messagingSenderId,
  appId: env.VITE_FIREBASE_APP_ID || firebaseConfig.appId,
};

let auth: ReturnType<typeof getAuth> | null = null;
try {
  if (resolvedFirebaseConfig.apiKey && resolvedFirebaseConfig.projectId) {
    const app = getApps().length > 0 ? getApp() : initializeApp(resolvedFirebaseConfig);
    auth = getAuth(app);
  }
} catch {
  auth = null;
}

const provider = new GoogleAuthProvider();
SCOPES.forEach((scope) => provider.addScope(scope));

// In-memory token cache only (never stored in localStorage/sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Google Drive session expired. Please sign in again.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export function initDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  if (!auth) {
    onAuthFailure?.();
    return () => {};
  }
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
}

export async function signInWithGoogleDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  if (!auth) {
    throw new Error(
      'Google Drive backup is not configured for this environment. Use the free Offline JSON Backup & Restore below.'
    );
  }
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain Google Drive permission token.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === 'auth/unauthorized-domain') {
      throw new Error(
        `Domain "${window.location.hostname}" is not authorized in Firebase Auth yet. Add it in Firebase Console → Authentication → Settings → Authorized domains, or use Offline JSON Backup.`
      );
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export function getDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  if (auth) {
    await auth.signOut();
  }
}

const PORTAL_FOLDER_NAME = 'DIET Kullu Reports & Backups';

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      ...(init?.headers || {}),
      Authorization: `Bearer ${token}`,
    },
  });
  if (res.status === 401) {
    cachedAccessToken = null;
    throw new DriveAuthExpiredError();
  }
  return res;
}

export async function ensurePortalDriveFolder(token: string): Promise<DriveFileItem> {
  const q = encodeURIComponent(
    `name = '${PORTAL_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchRes = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,webViewLink)&spaces=drive`,
    token
  );
  if (!searchRes.ok) {
    throw new Error('Failed to check DIET Kullu folder in Google Drive.');
  }
  const searchData = (await searchRes.json()) as { files?: DriveFileItem[] };
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0];
  }

  const createRes = await driveFetch(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,webViewLink',
    token,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: PORTAL_FOLDER_NAME,
        mimeType: 'application/vnd.google-apps.folder',
      }),
    }
  );
  if (!createRes.ok) {
    throw new Error('Failed to create DIET Kullu folder in Google Drive.');
  }
  return (await createRes.json()) as DriveFileItem;
}

export async function listPortalDriveFiles(
  token: string,
  folderId?: string
): Promise<DriveFileItem[]> {
  const parentClause = folderId ? `'${folderId}' in parents and ` : '';
  const q = encodeURIComponent(
    `${parentClause}mimeType != 'application/vnd.google-apps.folder' and trashed = false`
  );
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)&orderBy=modifiedTime desc&pageSize=30`,
    token
  );
  if (!res.ok) {
    throw new Error('Unable to load files from Google Drive.');
  }
  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files || [];
}

export async function uploadBlobToDrive(
  token: string,
  params: {
    fileName: string;
    mimeType: string;
    blob: Blob;
    folderId?: string;
  }
): Promise<DriveFileItem> {
  const metadata: { name: string; mimeType: string; parents?: string[] } = {
    name: params.fileName,
    mimeType: params.mimeType,
  };
  if (params.folderId) {
    metadata.parents = [params.folderId];
  }

  const form = new FormData();
  form.append(
    'metadata',
    new Blob([JSON.stringify(metadata)], { type: 'application/json' })
  );
  form.append('file', params.blob);

  const res = await driveFetch(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink',
    token,
    {
      method: 'POST',
      body: form,
    }
  );
  if (!res.ok) {
    throw new Error(`Failed to upload "${params.fileName}" to Google Drive.`);
  }
  return (await res.json()) as DriveFileItem;
}

export async function downloadDriveFileText(
  token: string,
  fileId: string
): Promise<string> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    token
  );
  if (!res.ok) {
    throw new Error('Failed to download backup file from Google Drive.');
  }
  return res.text();
}

export async function deleteDriveFile(
  token: string,
  fileId: string
): Promise<void> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    token,
    { method: 'DELETE' }
  );
  if (!res.ok) {
    throw new Error('Failed to delete file from Google Drive.');
  }
}
