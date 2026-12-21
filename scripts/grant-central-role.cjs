const { cert, getApps, initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');

async function main() {
  const [emailArg, roleArg, assignmentsArg = ''] = process.argv.slice(2);
  const email = String(emailArg || '').trim().toLowerCase();
  const role = String(roleArg || '').trim().toUpperCase();
  if (!email || !['NIW_SUPER_ADMIN', 'NIW_OPERATIONS_ADMIN'].includes(role)) {
    throw new Error('Usage: npm run admin:grant-role -- <email> <NIW_SUPER_ADMIN|NIW_OPERATIONS_ADMIN> [comma-separated-application-ids]');
  }

  const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!serviceAccountJson) throw new Error('Set FIREBASE_SERVICE_ACCOUNT_JSON in your local environment before running this command.');

  const serviceAccount = JSON.parse(serviceAccountJson);
  const app = getApps()[0] || initializeApp({ credential: cert(serviceAccount), projectId: serviceAccount.project_id });
  const auth = getAuth(app);
  const user = await auth.getUserByEmail(email);
  if (!user.emailVerified) throw new Error('The Firebase user must verify their email before receiving a NiW central role.');

  const previousClaims = { ...(user.customClaims || {}) };
  delete previousClaims.niwRole;
  delete previousClaims.niwApplicationIds;
  const applicationIds = assignmentsArg.split(',').map((id) => id.trim()).filter(Boolean);
  if (role === 'NIW_OPERATIONS_ADMIN' && applicationIds.length === 0) {
    throw new Error('Operations administrators must be assigned at least one application ID.');
  }
  if (applicationIds.length > 40) throw new Error('A maximum of 40 application IDs can be assigned in custom claims. Use a smaller assignment set and rotate it as work changes.');
  const claims = { ...previousClaims, niwRole: role };
  if (role === 'NIW_OPERATIONS_ADMIN') claims.niwApplicationIds = applicationIds;
  if (JSON.stringify(claims).length > 850) throw new Error('The custom-claims payload is too large. Reduce the Operations Administrator application assignments.');

  await auth.setCustomUserClaims(user.uid, claims);
  await auth.revokeRefreshTokens(user.uid);
  process.stdout.write(`Granted ${role} to ${email}. The user must sign in again for the role claim to be refreshed.\n`);
}

main().catch((error) => {
  process.stderr.write((error && error.message ? error.message : String(error)) + '\n');
  process.exitCode = 1;
});
