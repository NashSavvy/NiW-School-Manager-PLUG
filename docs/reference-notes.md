# Planet Academy Reference Notes

Planet Academy remains a separate system. The reviewed source indicates that the existing Apps Script backend uses `doGet` / `doPost` action dispatch, and the frontend includes Dashboard, Score Entry, Terminal Report and Admin Control Room experiences. These are candidate workflow and interface references, not a multi-tenant architecture to copy wholesale.

The existing backend is tied to a fixed set of school spreadsheets and does not provide the school registry, per-school workspace routing, central approval flow or tenant-aware identity model required by NiW School Manager PLUG.

Reuse plan:
- Reconsider report layout and calculation logic during the reporting phase.
- Reconsider score-entry validation and submission concepts during academic operations.
- Rebuild identity, registration, authorisation, tenant routing and provisioning for NiW.
- Do not modify Planet Academy code, repository, data or deployment as part of this project.
