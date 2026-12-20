# Journal Broker Connections

## Goal

Give each authenticated user a reliable Exness trading journal with two broker connection methods: Exness Trading API and MT5 Investor Access. CSV import remains available as a separate manual source.

## User experience

- Users sign in with a verified email and password or a passwordless email link; password recovery is supported.
- A configured, verified initial owner completes setup and transfers existing `"user-1"` journal data before regular users use the Journal.
- Each user can manage up to 10 Exness Broker Accounts.
- Each Broker Account has one explicitly selected source. The UI never infers that numeric identifiers from different sources refer to the same trading account.
- Exness Trading API credentials are used for read-only access. The selected account must be an Exness platform trading account, not an MT5-only account server or investor login. Successful imports run automatically every five minutes; users can also request a manual sync.
- MT5 Investor Access never asks Ark for the investor password. The password remains in the user's MT5 terminal.
- A hosted MT5 Expert Advisor polls for manual update requests every 60 seconds. Each account has a unique, revocable token that is shown once; only a verifier is stored by Ark.
- MT5 users can select all history (default) or the last 30 days. The update UI reports a timeout after 120 seconds and offers retry.
- CSV files are imported manually and are not represented as a broker connection.
- Disconnecting an account revokes its MT5 token and disables future synchronization while retaining imported history.
- Replacing a source requires explicit confirmation, clears the account's imported broker records, and preserves Journal Annotations.

## Data and security rules

- Broker account data, imported records, and connection secrets are scoped to the authenticated user.
- Exness API keys and private signing keys are encrypted before storage. The encryption key is configured as a Convex environment variable and is never exposed to the browser.
- MT5 sync tokens are random, account-scoped bearer secrets. Ark stores only a cryptographic hash, and rotation invalidates the previously issued token.
- The MT5 request accepts closed trading history and balance movements; it does not expose trade placement or modification.
- Repeated imports update or deduplicate records using the Broker Account and provider record identity.
- A failure or stale sync never silently switches the selected source or removes the last imported snapshot.

## Acceptance checks

- A user cannot read or modify another user's Broker Accounts, credentials, or trades.
- The configured initial owner can complete the legacy-data migration only after verifying the configured owner email.
- Exness credentials are rejected unless the supplied gateway and discovered Access Point use HTTPS Exness domains.
- Exness deal-history `from` and `to` parameters are sent as ISO-8601 UTC date-times. Requests must remain inside provider limits (currently 30-day history age and 30-day maximum range). Ark clips initial syncs to the account creation date and may use incremental sync windows.
- Exness API history refreshes automatically on the five-minute schedule and manually on request.
- MT5 polling returns a pending manual request only to the matching active account token.
- Token rotation and account disconnection make the old token unusable.
- MT5 uploads are validated and accepted in batches; only a matching server, login, and active request may write history.
- Selecting a different source clears imported broker records but leaves Journal Annotations intact.
- A 30-day MT5 request excludes older history; an all-history request includes all records available from the terminal.
- CSV imports remain independent from API and MT5 connection state.

## Operational verification

- Configure Convex `RESEND_API_KEY` and `SENDER_EMAIL` for authentication emails.
- Configure `INITIAL_OWNER_EMAIL` and `SITE_URL` for first-owner setup and authentication callbacks.
- Configure `EXNESS_CREDENTIALS_ENCRYPTION_KEY` before connecting an Exness API account.
- Compile the Expert Advisor with MetaEditor and verify the hosted endpoint from the user's MT5 terminal. This runtime check cannot be completed by the repository build.
- Do not deploy or change a remote Convex deployment as part of local implementation validation.
