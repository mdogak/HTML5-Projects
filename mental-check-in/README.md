# Mental Health Check-In

The GitHub Pages app works as a local-only preview until a private sync endpoint is configured. No personal information or mood records belong in this public repository.

## Enable online sync
1. In Cloudflare, create a new D1 database and run backend/schema.sql in its console.
2. Create a new Worker, replace its code with backend/worker.mjs, and bind the D1 database to the Worker as CHECKINS. Deploy it.
3. Set window.CHECKIN_API in config.js to the HTTPS origin of the deployed Worker. Commit the change.
4. Open the Pages app. It creates a random 256-bit key in the URL fragment. Copy the entire private link using the app's button. Open the same link on both devices. Do not post the link publicly. Both people with the link can read and change the status.
5. Test a non-sensitive adjustment and verify the second device refreshes and shows the same timestamp. Then create a fresh link for actual use.

The browser encrypts the position and device-generated adjustment timestamp using AES-GCM. The Worker stores only the latest ciphertext under the SHA-256 digest of the key; no history or names are stored. The random identifier acts as a capability token, and possession of the full link grants access to the check-in. Cloud hosting can still observe access metadata. GitHub Pages code is public and trusted by the browsers. Do not add analytics. The timestamp is formatted in each device's local time. The app refreshes every 15 seconds when open and on returning to the tab. It provides no alerting, emergency monitoring, or clinical assessment. If a link is compromised, create a fresh one and remove the old database row. Local preview data is not uploaded automatically.

