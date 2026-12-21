# Foundation Build Status

## Implemented in 0.1.2
- Independent project directory and frontend package structure.
- Public product landing page shell.
- School registration, school login and NiW Control Centre route placeholders, explicitly labelled as not connected to live services.
- Apps Script API health endpoint.
- Initial central registry and per-school workbook contracts.
- Core product decisions and tenant-isolation rules documented.
- Five-colour academic visual identity documented and applied to the frontend theme: dark, grey, summer green, off-white and gold.
- Source Sans 3 retained throughout for a clear, restrained academic tone.

## Not implemented yet
- Persisted school registration form submission.
- GhanaPostGPS provider connection or interactive map.
- NiW authentication and role enforcement.
- Central application queue, review decisions and clarification messaging.
- School ID / School Code allocation service.
- Drive folder and workbook provisioning.
- School administrator invitations and activation.
- Tenant-aware school portal services.

## Validation status
- All JSON files parse successfully.
- Apps Script source passes JavaScript syntax checking.
- CSS parsing and palette assertions pass.
- Full React/TypeScript production build is not yet verified; run `npm install`, `npm run typecheck` and `npm run build` in an environment with npm registry access before deployment.
