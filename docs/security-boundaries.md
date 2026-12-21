# Security and Data-Isolation Boundaries

## Non-negotiable rules

1. School users must not discover another school's registration, school name, account status, administrators, teachers, learners or academic/financial records.
2. Only authorised NiW central administrators can access the central school directory and application queue.
3. A school applicant can access only their own application status and clarification conversation, using an opaque reference/token.
4. The browser never supplies an authoritative `School_ID`, Drive folder ID or workbook ID.
5. The server derives school membership from the authenticated identity and resolves the matching workspace through the central registry.
6. Every protected backend action checks authentication, account status, tenant membership and action-level permission.
7. Google Sheets and school workbooks do not store passwords, password hashes, access tokens, session tokens or raw activation secrets.
8. Crest files and generated reports are private school assets; Drive permissions must not make them publicly discoverable by default.
9. Central and school audit records are append-oriented and access-restricted.
10. Administrative suspension disables access without deleting school data.

## Authentication gate

The approved product design requires individual accounts and School Code-based school identification. The concrete authentication provider is not yet selected. Do not implement a custom password database in Sheets. Before live login is enabled, document the provider, token verification method, session lifecycle, email verification and recovery policy.

## Tenant routing pattern

`request -> verify identity token -> resolve user -> resolve school membership -> check school account state -> check role/permission -> look up workspace by School_ID in central registry -> operate on that workbook -> append audit event`

Reject requests that attempt to override the authenticated tenant with a caller-provided workbook or School ID.

## Application privacy

Public pages must not expose an application listing endpoint. Applicant status lookup must use a high-entropy opaque token; store only a hash of the token centrally and avoid sequential IDs as status secrets. Do not reveal whether another school's application exists.