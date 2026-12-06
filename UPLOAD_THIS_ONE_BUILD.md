# Upload Voice Booth 8.8.20.220

Use `VoiceBooth.zip`.
1. Extract the ZIP. Open its single folder. Upload ALL files inside to the existing repository ROOT; replace matching files and KEEP all other files. Commit the upload.
2. After deployment open the Engine and confirm `8.8.20.220 · VOICE BOOTH`. Do not clear Safari data, reset records or change permissions.
3. Open Services & programs, then Fleet Studio. Choose a production or open a storyboard and tap Record narration.

Fleet Studio records a spoken take with cue changes, then creates a narrated video. Includes the Maker Payout update.
The upload itself executes no database commands. Shared specialist components retain their own revision labels; this is intentional reuse, not a mixed upload. Exact SHA-256 checks still run before Engine scripts execute.

Full backup: application source ONLY; not Supabase, customer media or device drafts.
Rollback: restore prior software files only. Never restore old permissions or business data. New root tooling files remain unused by the old app.
No passkeys/Face ID or performance gain is claimed.
