function getFirebaseAdminAuth() {
  // Lazy-load the Admin SDK so public route tests and build-time imports do
  // not require service-account credentials.
  const { cert, getApps, initializeApp } = require('firebase-admin/app');
  const { getAuth } = require('firebase-admin/auth');
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawServiceAccount) {
    const error = new Error('Firebase Admin is not configured.');
    error.code = 'FIREBASE_NOT_CONFIGURED';
    throw error;
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(rawServiceAccount);
  } catch {
    const error = new Error('FIREBASE_SERVICE_ACCOUNT_JSON must contain valid service-account JSON.');
    error.code = 'FIREBASE_CONFIGURATION_INVALID';
    throw error;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID || serviceAccount.project_id;
  const appName = 'niw-school-manager-plug-admin';
  const existing = getApps().find((item) => item.name === appName);
  const app = existing || initializeApp({
    credential: cert({ ...serviceAccount, projectId }),
    projectId,
  }, appName);

  return getAuth(app);
}

module.exports = { getFirebaseAdminAuth };
