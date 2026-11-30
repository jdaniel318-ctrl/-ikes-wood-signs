# Upload Owner Passage 8.8.20.170

Use `DarkSky8820170-OwnerPassage-Upload.zip`, not the full backup or rollback.
1. Extract the ZIP. Open its single folder. Upload ALL files inside to the existing repository ROOT; replace matching files and KEEP all other files. Commit the upload.
2. After deployment open the Engine and confirm `8.8.20.170 · OWNER PASSAGE`. Do not clear Safari data, reset records or change permissions.
3. Test a vessel invitation with a dedicated account on iPad. Check that it opens the assigned vessel or shows Awaiting vessel assignment.

Email invitations open vessel access. A verified owner continues to their assigned vessel. An account awaiting assignment can check again from the invitation screen.
The upload itself executes no database commands. Shared specialist components retain their own revision labels; this is intentional reuse, not a mixed upload. Exact SHA-256 checks still run before Engine scripts execute.

Full backup: application source ONLY; not Supabase, customer media or device drafts.
Rollback: restore prior software files only. Never restore old permissions or business data. New root tooling files remain unused by the old app.
No passkeys/Face ID or performance gain is claimed.
