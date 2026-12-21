# Public School Registration Module — Stage 2

## Form structure

1. School profile: school name, optional short name/year, ownership type and one or more basic-school education levels.
2. School location: GhanaPostGPS digital address, resolve action, interactive map pin, coordinates, region, district, community and physical directions.
3. School contacts and leadership: official school email/phone, optional website, head of school and position.
4. Applicant details: name, position, email, telephone, relationship to the school, optional capacity estimates and declarations.

No document-upload field or school identity document is collected. The school crest is added after account activation from the school's own portal, not as part of registration.

## GhanaPostGPS integration boundary

The UI calls same-origin Vercel endpoints:
- `POST /api/location/resolve` with `{ "address": "GA-123-4567" }`.
- `POST /api/location/reverse` with `{ "latitude": 5.60, "longitude": -0.18 }`.

The server-side adapter uses `GHANAPOSTGPS_RESOLVE_URL` and `GHANAPOSTGPS_REVERSE_URL`. It accepts JSON or `application/x-www-form-urlencoded` provider requests (selected with `GHANAPOSTGPS_REQUEST_FORMAT`) and normalises common GhanaPostGPS API response fields such as `GPSName`, `CenterLatitude`, `CenterLongitude`, `Region`, `District` and `Area`.

NiW must configure an approved/contracted provider endpoint and credentials before automatic lookup/reverse lookup is available. No unofficial provider endpoint is hard-coded into the application. If the resolver is unavailable, the applicant can still select coordinates manually and enter the digital address.

The interactive map uses Leaflet from a CDN and OpenStreetMap tiles for the initial low-volume development release. Before public production launch at scale, select a tile provider whose usage policy and service limits are appropriate for the expected traffic. OpenStreetMap attribution is displayed in the map.

## Submission flow

The browser posts the application to `POST /api/registration/submit`. The Vercel function validates the payload, derives a one-way hash of the source IP for throttling, signs the payload with HMAC-SHA256 and forwards it to the Apps Script Web App. The shared secret is stored server-side in Vercel and Apps Script Script Properties only.

Apps Script verifies the timestamped HMAC, validates the submitted fields again, applies a basic hourly request limit, then calls the application repository interface. The initial adapter writes a row to the private central `School_Applications` tab in the configured central registry spreadsheet.

On successful submission, the applicant sees an application reference and a one-time status access code. The raw access code is not stored in Sheets; only its SHA-256 hash is stored. Applicant notification email and status lookup are later work items.

## Required Vercel environment variables

- `NIW_APPS_SCRIPT_URL`: deployed Apps Script Web App URL.
- `NIW_PUBLIC_API_SHARED_SECRET`: high-entropy shared HMAC secret.
- `GHANAPOSTGPS_RESOLVE_URL`: approved provider endpoint for address-to-coordinate lookup.
- `GHANAPOSTGPS_REVERSE_URL`: approved provider endpoint for coordinate-to-address lookup.
- Optional `GHANAPOSTGPS_API_KEY`, `GHANAPOSTGPS_API_KEY_HEADER` and `GHANAPOSTGPS_REQUEST_FORMAT`.

These variables must be set in Vercel Project Settings for Preview and Production as appropriate. They are not public `VITE_*` values.

## Required Apps Script Script Properties

- `NIW_VERCEL_SHARED_SECRET`: the same value as `NIW_PUBLIC_API_SHARED_SECRET`.
- `NIW_CENTRAL_SPREADSHEET_ID`: ID of the private NiW central registry workbook.
- `NIW_DATA_STORE_PROVIDER`: set to `GOOGLE_SHEETS` for the initial release.

Deploy Apps Script as a Web App with an execution identity that can write to the central registry spreadsheet. Restrict direct editing of the central spreadsheet to authorised NiW personnel. The Vercel proxy is the intended public entry point; the HMAC check prevents anonymous callers from invoking the submission action directly.

## Current limits and explicit non-features

- A real submission returns a service-configuration error until the Vercel and Apps Script settings above are populated and the Web App is deployed.
- The map can place coordinates even when the GhanaPostGPS resolver provider is not yet configured, but the digital address must then be entered by the applicant.
- Email delivery, applicant status lookup, central application review and clarification messaging are not yet implemented.
- This stage does not create School IDs, School Codes, Drive folders or school workbooks; those are triggered only after NiW approval in a later stage.
