# Upload Workstations 8.8.20.205

Use `DarkSky8820205-Workstations-Upload.zip`, not the full backup or rollback.
1. Extract the ZIP. Open its single folder. Upload ALL files inside to the existing repository ROOT; replace matching files and KEEP all other files. Commit the upload.
2. After deployment open the Engine and confirm `8.8.20.205 · WORKSTATIONS`. Do not clear Safari data, reset records or change permissions.
3. Open Engine Room → Choose a vessel → Open workstation.

Vessel workstations share a branded, responsive layout with a customer entrance, owner workspace or setup, Test Center, Project Control and expandable publication details. Storefront labels follow the existing customer route.
The upload itself executes no database commands. Shared specialist components retain their own revision labels; this is intentional reuse, not a mixed upload. Exact SHA-256 checks still run before Engine scripts execute.

Full backup: application source ONLY; not Supabase, customer media or device drafts.
Rollback: restore prior software files only. Never restore old permissions or business data. New root tooling files remain unused by the old app.
No passkeys/Face ID or performance gain is claimed.
