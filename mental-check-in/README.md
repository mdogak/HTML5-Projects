# Mental Health Check-In

This is a session-based dial, not a leaderboard. Each session has a private URL and its own latest-only record: title, numerical dial value (0–100, or null before the first adjustment), and last adjustment timestamp (null before the first adjustment). No scores, rankings, public list, or history are provided.

GitHub Pages runs in local-only preview mode until a separate private sync endpoint is configured. No session records are committed to GitHub.

## Enable online sync (Cloudflare Git integration)
1. In Cloudflare Workers & Pages choose Create application and import the `mdogak/HTML5-Projects` GitHub repository.
2. Set the Worker name to `private-checkin-api`, production branch `main`, root directory `mental-check-in/backend`, no build command, deploy command `npx wrangler deploy`. The Wrangler config requests automatic D1 provisioning. If build permissions do not allow provisioning, use the manual setup below.
3. After deployment, open the Worker URL followed by `/health`. A successful response is `{\"ok\":true,\"storage\":\"D1\"}`.
4. Set `window.CHECKIN_API` in `mental-check-in/config.js` to the deployed HTTPS Worker origin, without `/health` or any trailing path. Commit and test with a neutral test session on two devices.
5. To migrate an existing local session, open its original link on the browser that created it after online sync is connected. Choose Enable Online Sharing and confirm. The server inserts only if the session is absent; existing online data is never overwritten by migration.

## Manual setup
1. Create a separate Cloudflare D1 database and execute backend/schema.sql.
2. Create a Cloudflare Worker using backend/worker.mjs and bind the database as CHECKINS. Deploy the Worker.
3. Set window.CHECKIN_API in config.js to the deployed HTTPS Worker origin and commit.
4. Open the app, select New Session, enter a neutral title, and select Create Session. After it saves, use Copy session link. Share the full link including the fragment. Each new session generates a new independent 256-bit random link key.
5. Test on two devices with non-sensitive data before actual use. Verify the title, percentage and timestamp match and that creating another session leaves the first one unchanged.

The title, value and timestamp are encrypted with AES-GCM before upload. The database stores one encrypted payload per session, indexed by a SHA-256 digest of the link key. Anyone with the full link can read and change that session. Cloud hosting can still observe access metadata; do not add analytics. The app refreshes every 15 seconds while visible and on returning to the tab. Times use each device's local time. The app provides no emergency alerting or continuous monitoring. Preview sessions remain local until explicitly migrated using Enable Online Sharing; this preserves the existing link. If a link is compromised, create a fresh session and remove the old database row.
