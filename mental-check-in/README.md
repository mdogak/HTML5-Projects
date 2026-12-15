# Mental Health Check-In

This is a session-based dial, not a leaderboard. Each session has a private URL and its own latest-only record: title, numerical dial value (0–100, or null before the first adjustment), and last adjustment timestamp (null before the first adjustment). No scores, rankings, public list, or history are provided.

GitHub Pages runs in local-only preview mode until a separate private sync endpoint is configured. No session records are committed to GitHub.

## Enable online sync
1. Create a separate Cloudflare D1 database and execute backend/schema.sql.
2. Create a Cloudflare Worker using backend/worker.mjs and bind the database as CHECKINS. Deploy the Worker.
3. Set window.CHECKIN_API in config.js to the deployed HTTPS Worker origin and commit.
4. Open the app, select New Session, enter a neutral title, and select Create Session. After it saves, use Copy session link. Share the full link including the fragment. Each new session generates a new independent 256-bit random link key.
5. Test on two devices with non-sensitive data before actual use. Verify the title, percentage and timestamp match and that creating another session leaves the first one unchanged.

The title, value and timestamp are encrypted with AES-GCM before upload. The database stores one encrypted payload per session, indexed by a SHA-256 digest of the link key. Anyone with the full link can read and change that session. Cloud hosting can still observe access metadata; do not add analytics. The app refreshes every 15 seconds while visible and on returning to the tab. Times use each device's local time. The app provides no emergency alerting or continuous monitoring. Preview sessions remain local and are not automatically migrated. If a link is compromised, create a fresh session and remove the old database row.
