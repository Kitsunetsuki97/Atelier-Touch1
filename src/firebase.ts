import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  UserCredential,
  getAuth,
  signInWithCredential,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import { isCapacitorNative } from './utils/nativeAndroid';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

interface CapacitorBridgeWindow extends Window {
  Capacitor?: {
    isNativePlatform?: () => boolean;
    getPlatform?: () => string;
    Plugins?: {
      SocialLogin?: {
        login: (opts: {
          provider: 'google';
          options?: { scopes?: string[] };
        }) => Promise<{ result?: { idToken?: string }; idToken?: string }>;
        logout?: (opts: { provider: 'google' }) => Promise<void>;
      };
      FirebaseAuthentication?: {
        signInWithGoogle: () => Promise<{
          credential?: { idToken?: string };
          idToken?: string;
        }>;
        signOut?: () => Promise<void>;
      };
      GoogleAuth?: {
        signIn: () => Promise<{
          authentication?: { idToken?: string };
          idToken?: string;
        }>;
        signOut?: () => Promise<void>;
      };
    };
  };
}

export function isCapacitorNativePlatform(): boolean {
  return isCapacitorNative();
}

function isEmbeddedAndroidWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /\bwv\b|; wv\)/i.test(navigator.userAgent);
}

/**
 * Signs in with Google using native Capacitor plugins inside Android/iOS APK builds
 * (avoiding Google's blocked `disallowed_useragent` OAuth error inside WebViews),
 * and falls back cleanly to standard web popup sign-in in desktop/mobile browsers.
 */
export async function signInWithGoogle(): Promise<UserCredential> {
  const cap =
    typeof window !== 'undefined' ? (window as CapacitorBridgeWindow).Capacitor : undefined;
  const plugins = cap?.Plugins;
  const isNative = isCapacitorNativePlatform();

  // Note: Neither @capgo/capacitor-social-login nor @capacitor-firebase/authentication
  // is installed in package.json yet. APK sign-in requires installing and syncing one
  // of those plugins (`bunx cap sync android`) plus registering the Android SHA-1
  // signing fingerprint(s) in Google Cloud Console / Firebase project settings.
  if (isNative || isEmbeddedAndroidWebView()) {
    let idToken: string | undefined;

    if (plugins?.SocialLogin?.login) {
      const res = await plugins.SocialLogin.login({
        provider: 'google',
        options: { scopes: ['email', 'profile'] },
      });
      idToken = res?.result?.idToken || res?.idToken;
    } else if (plugins?.FirebaseAuthentication?.signInWithGoogle) {
      const res = await plugins.FirebaseAuthentication.signInWithGoogle();
      idToken = res?.credential?.idToken || res?.idToken;
    } else if (plugins?.GoogleAuth?.signIn) {
      const res = await plugins.GoogleAuth.signIn();
      idToken = res?.authentication?.idToken || res?.idToken;
    }

    if (idToken) {
      const credential = GoogleAuthProvider.credential(idToken);
      return signInWithCredential(auth, credential);
    }

    throw new Error(
      'Native Android WebView blocks standard web Google Sign-In. Register @capgo/capacitor-social-login or @capacitor-firebase/authentication with your Android SHA-1 in Google Cloud Console to sign in from the APK.'
    );
  }

  try {
    return await signInWithPopup(auth, googleProvider);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('disallowed_useragent')) {
      throw new Error(
        'Google Sign-In is blocked inside embedded WebViews. Open Atelier Touch in your browser or use the native Capacitor Google Sign-In plugin.'
      );
    }
    throw err;
  }
}

export async function signOutFromStudio(): Promise<void> {
  const plugins =
    typeof window !== 'undefined'
      ? (window as CapacitorBridgeWindow).Capacitor?.Plugins
      : undefined;
  try {
    if (plugins?.SocialLogin?.logout) {
      await plugins.SocialLogin.logout({ provider: 'google' });
    } else if (plugins?.FirebaseAuthentication?.signOut) {
      await plugins.FirebaseAuthentication.signOut();
    } else if (plugins?.GoogleAuth?.signOut) {
      await plugins.GoogleAuth.signOut();
    }
  } catch {
    // Ignore native plugin logout errors and still sign out of Firebase Auth
  }
  await signOut(auth);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    hasEmail?: boolean;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      hasEmail: Boolean(auth.currentUser?.email),
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
