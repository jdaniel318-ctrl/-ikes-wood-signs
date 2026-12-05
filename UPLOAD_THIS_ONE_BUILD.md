# Upload Board Measure 8.8.20.206

Use `DarkSky8820206-BoardMeasure-Upload.zip`, not the full backup or rollback.
1. Extract the ZIP. Open its single folder. Upload ALL files inside to the existing repository ROOT; replace matching files and KEEP all other files. Commit the upload.
2. After deployment open the Engine and confirm `8.8.20.206 · BOARD MEASURE`. Do not clear Safari data, reset records or change permissions.
3. Open the sign shop and photograph a known plank or a new plank with the correct-size shop gauge.

The storefront reads a matched tape record, a calibrated shop gauge or an imported Sightline scan. Customers see the board face and wood price alongside their plank. The approved order carries its measurement source.
The upload itself executes no database commands. Shared specialist components retain their own revision labels; this is intentional reuse, not a mixed upload. Exact SHA-256 checks still run before Engine scripts execute.

Full backup: application source ONLY; not Supabase, customer media or device drafts.
Rollback: restore prior software files only. Never restore old permissions or business data. New root tooling files remain unused by the old app.
No passkeys/Face ID or performance gain is claimed.
