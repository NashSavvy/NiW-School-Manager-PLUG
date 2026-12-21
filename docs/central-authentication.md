# NiW Central Authentication and Access Control

## Identity provider

Firebase Authentication is the selected initial identity provider. It is separate from the Google Sheets application-data store. The future school database can change to PostgreSQL/Supabase without moving school application rows or passwords out of Sheets, because identity is already managed outside the data repository.

The browser uses Firebase email/password sign-in. The Vercel server verifies the Firebase ID token, checks that the email is verified and that the token contains an authorised NiW role, then exchanges it for an 8-hour Firebase session cookie. The session cookie is Secure in production, HttpOnly and SameSite=Lax. The browser holds only a short-lived in-memory Firebase sign-in state and then signs out of the client SDK after the server cookie has been established.

Every protected request validates the session cookie with Firebase Admin and checks revocation. Central APIs also require a same-origin request and a CSRF token on state-changing requests.

## No public central administrator sign-up

There is no central sign-up route, user creation form or public role assignment. A user account must first be created by an authorised NiW owner in Firebase Authentication. The user must verify the email address. A trusted project owner then assigns the NiW custom role using the server-side Admin SDK script below.

### Grant a role

Set the Firebase service-account JSON in a local environment variable, then run:

```bash
npm run admin:grant-role -- admin@example.com NIW_SUPER_ADMIN
```

For an Operations Administrator, pass the application IDs they are assigned:

```bash
npm run admin:grant-role -- reviewer@example.com NIW_OPERATIONS_ADMIN app-id-1,app-id-2
```

Operations administrator custom claims contain up to 40 application IDs and are limited to the Firebase custom-claim size limit. This is an initial lightweight assignment mechanism. If assignments become numerous or change frequently, move them into the central identity/assignment repository and keep the role claim small.

The script revokes existing refresh tokens after changing the user's role. The administrator must sign in again for the new role to appear in the session cookie.

## Roles

### NIW_SUPER_ADMIN
- View all school applications and the central registry.
- Start and manage application reviews.
- Request clarification.
- Approve and reject applications.
- Manage platform settings and roles in later phases.

### NIW_OPERATIONS_ADMIN
- View only application IDs explicitly assigned in the Firebase custom claim.
- Start review and record clarification requests for those assigned applications.
- Cannot approve or reject.
- Cannot list or inspect other applications or the school directory.

School administrators, teachers and applicants are not central roles and cannot use the Control Centre APIs.

## Required Firebase setup

1. Create a Firebase project for NiW School Manager PLUG.
2. Add a Web App and copy its public configuration values into Vercel:
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_APP_ID`
3. Enable Email/Password in Firebase Authentication.
4. Create central administrator accounts through the trusted Firebase project owner workflow. No sign-up page is included in NiW School Manager PLUG.
5. Require email verification, then assign `NIW_SUPER_ADMIN` or `NIW_OPERATIONS_ADMIN` using the role-grant script.
6. Place the Firebase Admin service-account JSON in the Vercel server-only variable `FIREBASE_SERVICE_ACCOUNT_JSON`. Do not use a `VITE_*` prefix.
7. Ensure authorised account owners protect service-account keys and never commit them to GitHub.

## Vercel server environment variables

- `FIREBASE_SERVICE_ACCOUNT_JSON` — Firebase Admin service-account JSON.
- `FIREBASE_PROJECT_ID` — optional explicit Firebase project ID.
- `NIW_APPS_SCRIPT_URL` — deployed Apps Script Web App URL.
- `NIW_CENTRAL_API_SHARED_SECRET` — HMAC secret shared with Apps Script Script Property `NIW_CENTRAL_API_SHARED_SECRET`. If omitted, the Vercel proxy can reuse `NIW_PUBLIC_API_SHARED_SECRET` and Apps Script falls back to `NIW_VERCEL_SHARED_SECRET`.
- Firebase public web config variables listed above.

## Apps Script central API protection

Vercel verifies Firebase session and NiW role before it calls Apps Script. The server adds actor identity/role and `proxyAction` to the signed request parameters. Apps Script verifies the HMAC, freshness and replay cache before dispatching a protected action. Never call a protected Apps Script action directly from browser code.

## Session and security notes

- The server uses an HttpOnly session cookie; JavaScript cannot read it.
- A readable CSRF cookie is paired with an `X-Niw-Csrf-Token` request header on state-changing calls.
- Same-origin validation is applied on login and state-changing requests.
- Sign-out clears the session and CSRF cookies.
- Firebase role claims are access-control attributes only; school profile and application details remain in the central registry.
- A role change should revoke refresh tokens. The server also checks session revocation on protected requests.
- Before production launch, enable MFA for central administrator accounts where supported by the selected Firebase plan, use strong passwords and review Firebase authorised domains.
