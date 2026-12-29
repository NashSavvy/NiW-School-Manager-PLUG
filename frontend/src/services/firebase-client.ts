import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  inMemoryPersistence,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';

const config = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY as string | undefined,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined,
  appId: import.meta.env.VITE_FIREBASE_APP_ID as string | undefined,
};

function getFirebaseAuth() {
  if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId) {
    throw new Error('NiW central authentication has not been configured. Please contact the platform administrator.');
  }
  const app = getApps().length ? getApp() : initializeApp(config);
  return getAuth(app);
}

export async function signInCentralAdministrator(email: string, password: string) {
  const auth = getFirebaseAuth();
  await setPersistence(auth, inMemoryPersistence);

  try {
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    if (!credential.user.emailVerified) {
      await signOut(auth);
      throw new Error('Please verify your email address before accessing the NiW Control Centre.');
    }

    const idToken = await credential.user.getIdToken(true);
    const response = await fetch('/api/central/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });
    const result = await response.json().catch(() => ({})) as {
      ok?: boolean;
      message?: string;
      user?: { email: string; displayName: string; role: string; uid: string };
    };

    if (!response.ok || result.ok !== true || !result.user) {
      await signOut(auth);
      throw new Error(result.message || 'This account is not authorised for the NiW Control Centre.');
    }

    // The server now holds the Firebase session in an HttpOnly cookie. Clear
    // browser SDK state so the long-lived identity token is not kept in storage.
    await signOut(auth);
    return result.user;
  } catch (error) {
    if (auth.currentUser) await signOut(auth).catch(() => undefined);
    if (error instanceof Error) throw error;
    throw new Error('Unable to sign in. Check your details and try again.');
  }
}

export async function sendCentralPasswordReset(email: string) {
  const auth = getFirebaseAuth();
  await sendPasswordResetEmail(auth, email.trim());
}

export function authConfigurationReady() {
  return Boolean(config.apiKey && config.authDomain && config.projectId && config.appId);
}

export async function signInSchoolAdministrator(email: string, password: string, schoolCode: string) {
  const auth = getFirebaseAuth();
  await setPersistence(auth, inMemoryPersistence);
  try {
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    if (!credential.user.emailVerified) {
      await signOut(auth);
      throw new Error('Your email address must be verified before accessing the school workspace.');
    }
    const idToken = await credential.user.getIdToken(true);
    const response = await fetch('/api/school-admin/login', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, schoolCode: schoolCode.trim().toUpperCase() }),
    });
    const result = await response.json().catch(() => ({})) as {
      ok?: boolean; message?: string;
      user?: { uid: string; email: string; schoolId: string; schoolCode: string; schoolName: string; userId: string; roleId: string };
    };
    if (!response.ok || result.ok !== true || !result.user) {
      await signOut(auth);
      throw new Error(result.message || 'This account is not authorised for the selected school.');
    }
    await signOut(auth);
    return result.user;
  } catch (error) {
    if (auth.currentUser) await signOut(auth).catch(() => undefined);
    if (error instanceof Error) throw error;
    throw new Error('Unable to sign in. Check your details and try again.');
  }
}


export async function signInSchoolStaff(email: string, password: string, schoolCode: string) {
  const auth = getFirebaseAuth();
  await setPersistence(auth, inMemoryPersistence);
  try {
    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    if (!credential.user.emailVerified) {
      await signOut(auth);
      throw new Error('Your email address must be verified before accessing the staff workspace.');
    }
    const idToken = await credential.user.getIdToken(true);
    const response = await fetch('/api/school-staff/login', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, schoolCode: schoolCode.trim().toUpperCase() }),
    });
    const result = await response.json().catch(() => ({})) as {
      ok?: boolean; message?: string;
      user?: { uid: string; email: string; schoolId: string; schoolCode: string; schoolName: string; userId: string; staffId: string; roles: string[] };
    };
    if (!response.ok || result.ok !== true || !result.user) {
      await signOut(auth);
      throw new Error(result.message || 'This account is not authorised for the selected school staff workspace.');
    }
    await signOut(auth);
    return result.user;
  } catch (error) {
    if (auth.currentUser) await signOut(auth).catch(() => undefined);
    if (error instanceof Error) throw error;
    throw new Error('Unable to sign in. Check your details and try again.');
  }
}
