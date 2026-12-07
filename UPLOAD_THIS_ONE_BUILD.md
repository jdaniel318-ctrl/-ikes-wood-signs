# Private Passage · 8.8.20.221

This update removes shared default staff PINs from the current source and moves verification to Fleet Core. It preserves named owner sign-in and online password recovery. An old offline PIN-only owner password reset is not part of this release.

1. Keep your current Engine Room tab open. Extract PrivatePassage.zip. Upload the contents of Passage, including the assets folder with its paths intact, to the root of the existing GitHub repository on main in one commit. Do not upload the Passage folder itself or flatten assets into the root.
2. After GitHub Pages deploys, open a fresh tab and confirm 8.8.20.221 · Private Passage. Use your usual named Admiral account. After sign-in, use Set up existing PIN for Engine Room, then verify the same PIN. Set up the Captain/Admiral or project-specific PIN on first use when requested. Never put a PIN in the repo, a screenshot, or chat.
3. Confirm the Engine Room opens and a named owner link still opens the correct vessel sign-in. Repeat on iPhone after the iPad. If a new entrance fails, stop and keep the existing tab; revert the upload commit if needed. Never reset data or restore business records to roll back code.

The existing Fleet Core verifier is required. This ZIP does not set or rotate PINs, change owner identities, migrate records, or affect the existing Harbor PIN. Prior Git commits may still expose the old values. Changing those PINs is a separate follow-up after verifying the rollout.
