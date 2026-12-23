# School Administrator Activation

## Status

Implementation is being developed on `feature/school-admin-activation-gmail`. This work is TEST-only. It must not be merged to the development branch or deployed to Production without explicit approval.

## Provider decision

- Firebase Authentication remains the identity provider.
- During the initial rollout, Google Apps Script sends invitation messages using `MailApp`, authorised by the NiW Google account that owns/runs the Apps Script project.
- The intended sender account is `niwtechnologies@gmail.com`.
- Resend is a future email-delivery provider. Its API integration should be isolated behind an email-provider interface and remain unconfigured until NiW verifies a domain.
- The application URL may remain the Vercel `*.vercel.app` URL. A custom domain is not a prerequisite for activation.

## Required invitation lifecycle

1. A NiW Super Administrator starts or resends an invitation for a successfully provisioned school.
2. The server derives the school, primary administrator, workbook and role from the trusted central registry and workbook. The browser cannot choose a School ID, recipient, user ID or role.
3. The server creates a high-entropy, single-use token. Only its SHA-256 hash is persisted in the private central registry. The raw token is used only to construct the email link.
4. The invitation is bound to the School ID, User ID, administrator email and `ROLE-SCHOOL-ADMIN` assignment. It expires, can be revoked, and cannot be replayed.
5. The Apps Script email sender sends the link directly to the administrator's email address. No manual forwarding by NiW is part of the workflow.
6. The administrator opens the link, the server validates it, and the administrator chooses a password.
7. The server creates or safely links the Firebase identity, marks the email verified only after successful possession of the invitation link, links the Firebase UID to the existing `School_Users` row, activates the matching role assignment, and marks the school account active.
8. The audit trail records invite, resend, revoke, activation and failure events without storing raw tokens or passwords.

## Security boundaries

- School administrators are not central administrators. Do not add `NIW_SUPER_ADMIN` or `NIW_OPERATIONS_ADMIN` claims to school administrator accounts.
- Do not broaden the central authentication allowlist to include school roles.
- School API authorisation must derive School ID membership server-side from trusted records and must enforce tenant isolation on every request.
- A client-supplied School ID must never grant access.
- Passwords and Firebase service-account credentials must never be written to Google Sheets, logs, source control or browser storage.
- Invitation tokens must be generated with a cryptographically secure random generator, stored only as hashes, expire, be single-use, and be invalidated on resend/revocation.
- Public activation responses must not disclose whether an arbitrary email address or school exists.
- Rate-limit invitation creation/resend and public token verification/activation.

## Initial Gmail sender setup

The Apps Script project must be authorised by `niwtechnologies@gmail.com` for the sender identity to be correct. The manifest now requests the `script.send_mail` OAuth scope. In the TEST Apps Script project, set Script Property `NIW_GMAIL_SENDER_EMAIL` to `niwtechnologies@gmail.com`. Then sign into the Apps Script editor as that account and run `runNiWEmailSenderAuthorizationTest`. Approve the Google mail-sending permission when prompted. The test sends only to `niwtechnologies@gmail.com`; it does not invite a school administrator. Confirm receipt and a `PASS` result before enabling invitation delivery.

The adapter validates the configured sender against the effective Apps Script execution account, checks the daily recipient quota, validates message fields, and sends both plain-text and HTML bodies. The sender account is not a Vercel environment secret; it is the Google account that authorises and owns execution of the TEST Apps Script project. Do not add OAuth tokens or Gmail passwords to Script Properties, Vercel or GitHub.

## Future Resend migration

Implement an email-provider abstraction so Gmail and Resend are interchangeable delivery adapters. When a NiW-owned domain is acquired and verified, configure Resend credentials only in the Vercel TEST environment first, verify delivery, then change the selected provider through server configuration. Do not change Firebase identities, school memberships or invitation semantics during this migration.

## Acceptance tests

- School A and School B each receive a separate invitation at their own registered administrator email.
- Invitation links are unique, expire and cannot be reused.
- Resending invalidates the previous link.
- Wrong-email, expired, revoked, malformed and replayed tokens are rejected.
- Passwords are never persisted outside Firebase Authentication.
- Firebase UID is linked to the correct `School_Users` row and school-scoped role assignment.
- School A cannot read or mutate School B records, even if a request supplies School B's ID.
- School administrators cannot access central Control Centre APIs.
- Email send failure leaves the account unactivated and allows a safe resend.
- All work is tested in Vercel Preview/TEST; no Production deployment or merge occurs without approval.
