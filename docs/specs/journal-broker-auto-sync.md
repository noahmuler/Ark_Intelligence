# Journal Broker Auto-Sync

## Problem Statement

Journal users need broker activity to appear automatically instead of relying on manual exports or manual trade entry. The current app has partial Exness API, MT5 terminal, and CSV paths, but they do not yet provide a coherent multi-account model, consistent sync health, or reliable user-owned annotations.

## Solution

Create an automatically synchronized Journal for up to 10 Broker Accounts. Exness API is preferred, with MT5 terminal and CSV available as fallbacks. The Journal displays open Positions, completed Trades and fills, and Balance Movements; shows each account's sync status; and updates metrics across accounts or for a selected account.

## User Stories

1. As a trader, I want to connect an Exness account, so that my Journal receives my broker activity automatically.
2. As a trader, I want to connect an MT5 terminal account, so that I can journal when Exness API is unavailable.
3. As a trader, I want to import account history through CSV, so that I can populate the Journal without API or terminal access.
4. As a trader, I want to connect up to 10 Broker Accounts, so that I can manage activity across my brokers.
5. As a trader, I want each account to have an optional label, so that I can distinguish accounts sharing a broker or login.
6. As a trader, I want Broker Accounts identified by broker and account ID or login, so that account records remain unique.
7. As a trader, I want Exness API to be the preferred Broker Source, so that Exness accounts do not depend on a local terminal.
8. As a trader, I want MT5 terminal or CSV to act as a fallback, so that I can continue importing when API access fails.
9. As a trader, I want the app to stop and display stale status rather than silently changing sources, so that I know which source produced the data.
10. As a trader, I want automatic synchronization every 5 minutes, so that open and closed activity stays current.
11. As a trader, I want a manual Refresh now action, so that I can sync immediately.
12. As a trader, I want successful background syncs to stay quiet, so that routine refreshes do not interrupt me.
13. As a trader, I want failed or stale accounts to show an error status and retry action, so that missing data is obvious.
14. As a trader, I want an account marked stale after 10 minutes without a successful sync, so that I can distinguish fresh and outdated snapshots.
15. As a trader, I want stale accounts to retain their last snapshot, so that old Journal data remains useful.
16. As a trader, I want to choose a 7-day, 30-day, 90-day, 180-day, 365-day, or All history window, with 30 days default, so that imports match my intended review period.
17. As a trader, I want All to mean provider-returned history, so that the app never claims to contain unavailable history.
18. As a trader, I want provider history age and range limits reflected in the UI, so that I understand exactly what was imported.
19. As a trader, I want open broker positions displayed as Positions, so that I can see live exposure.
20. As a trader, I want completed broker activity displayed as Trades, so that my performance history is readable.
21. As a trader, I want deposits and withdrawals displayed as Balance Movements, so that cash flows are not counted as trades.
22. As a trader, I want a closing fill to create a Trade even when only part of a Position closes, so that partial exits are preserved.
23. As a trader, I want the remaining open Position to stay associated with its closing fills, so that partial closes remain understandable.
24. As a trader, I want a fully closed Position to move from the open Positions view into Trade history, so that lifecycle status stays accurate.
25. As a trader, I want symbols, sides, lot sizes, prices, timestamps, P&L, commission, and swap from the broker to be read-only, so that broker truth is not altered accidentally.
26. As a trader, I want notes, setup, emotion, rating, and lessons attached to imported records, so that I can add Journal context.
27. As a trader, I want source replacement to preserve Journal Annotations, so that changing data sources does not erase my work.
28. As a trader, I want repeated syncs to deduplicate by Broker Account plus provider deal or ticket ID, so that refreshes do not create duplicate Trades.
29. As a trader, I want repeated syncs to update existing records, so that status and broker execution fields stay current.
30. As a trader, I want source switching to replace broker-provided data while retaining annotations, so that the authoritative snapshot is clear.
31. As a trader, I want combined analytics to include all accounts by default, so that I can see portfolio-level results.
32. As a trader, I want an account filter for analytics, so that I can isolate one Broker Account.
33. As a trader, I want combined P&L expressed in a selected base currency, so that unlike account currencies are comparable.
34. As a trader, I want USD as the default base currency, so that the Journal has a predictable initial view.
35. As a trader, I want converted totals withheld unless dedicated FX data is available, so that I do not see misleading aggregates.
36. As a trader, I want FX data refreshed only on page load, so that combined totals follow the MVP refresh policy.
37. As a trader, I want unavailable FX conversion shown explicitly, so that I know a base-currency total is not available.
38. As a trader, I want a disconnected account to retain history, so that disconnecting does not destroy my Journal.
39. As a trader, I want a disconnected account marked inactive, so that I do not mistake it for live sync.
40. As a trader, I want reconnection required before future sync resumes, so that inactive accounts remain dormant.
41. As a trader, I want account removal to follow an account-specific confirmation flow, so that destructive actions are explicit.
42. As a trader, I want removed accounts to retain archived history and annotations initially, so that removal is reversible by an account-management operation.
43. As a trader, I want a later explicit permanent deletion confirmation, so that irreversible removal is not accidental.
44. As a trader, I want to see whether an account uses Exness API, MT5 terminal, or CSV, so that I can diagnose sync behavior.
45. As a trader, I want to see the last successful sync time, so that data freshness is understandable.
46. As a trader, I want account-level sync failures kept separate from overall Journal health, so that one broken account does not hide another account's successful data.
47. As a trader, I want a Broker Account to persist across browser refreshes, so that connections are stable.
48. As a trader, I want credentials stored securely and kept outside normal Journal fields, so that secret material is not exposed in UI records.
49. As a trader, I want account-native totals and metrics available even when base-currency conversion is unavailable, so that missing FX data does not erase useful information.
50. As a trader, I want all account and trade actions to preserve existing user Journal context, so that source maintenance never replaces my annotations.

## Implementation Decisions

- Implement the feature in the existing single-user MVP represented by the current fixed user scope; do not introduce authentication or multi-tenant authorization in this feature.
- Support no more than 10 Broker Accounts per user.
- Identify a Broker Account by broker plus account ID or login and optionally store a user label.
- Exness API is the primary Broker Source for Exness accounts.
- MT5 terminal and CSV are fallback sources.
- One Broker Account has one selected authoritative source. The system must not silently switch sources when the selected source fails.
- Synchronize every 5 minutes while an account is connected.
- Provide manual Refresh now and status-aware retry behavior.
- Mark an account stale if it has not recorded a successful sync within 10 minutes.
- Keep the last successful snapshot visible after stale or failed sync.
- Successful background sync is silent.
- Failed, stale, and disconnected states are visible in the account and Journal UI.
- Initial history options are 7, 30, 90, 180, 365 days, and All.
- 30 days is the default lookback.
- All means only data available within provider history limits; provider exact age and range limits must be shown rather than assumed.
- Remove the existing 90-day application cap for Exness imports if provider limits permit more.
- Import open Positions, closing Trades and fills, and Balance Movements.
- Fully closed Positions become Trade history and disappear from the open Positions view.
- Partial closes create closing fills and retain the remaining Position and Position aggregation.
- Stable imported record identity is Broker Account plus provider deal/ticket ID.
- Broker identity and execution fields are read-only by Journal users.
- Journal Annotations are notes, setup, emotion, rating, and lessons.
- Source replacement updates broker fields but never deletes or replaces existing Journal Annotations.
- Repeated synchronization is deduplicating and update-oriented, not insert-only.
- Default analytics aggregate all active accounts.
- Analytics provide a Broker Account filter.
- Combined P&L uses a user-selectable base currency.
- USD is the default base currency.
- A dedicated FX provider supplies conversion data.
- FX refresh occurs on page load only for the MVP.
- Missing or stale FX data prevents misleading converted aggregate totals and is explicitly identified.
- Account-native metrics remain available when conversion is unavailable.
- Disconnecting deactivates the account but preserves history and annotations.
- Removing an account follows a per-account confirmation flow and initially retains archived history.
- Permanent deletion requires a separate explicit confirmation and is outside normal account removal.
- A source snapshot, account status, imported fill, open Position, and Journal annotation should be modeled as separate data concerns where existing persistence permits.
- The existing fixed demo/user identity remains unchanged.

## Testing Decisions

- The primary test seam is the externally observable Journal UI plus the broker sync/API boundary.
- Tests should assert visible account status, imported records, account filtering, metrics, annotations, and refresh behavior rather than internal database calls or implementation classes.
- Good tests simulate end-to-end sync inputs and verify the resulting Journal behavior: connect, initial import, repeated sync, partial close, full close, failed sync, stale sync, disconnect, source replacement, and account removal.
- Repeat the same provider records across sync attempts and assert exactly one visible fill, one stable identity, and no annotation loss.
- Test that a successful sync does not display success noise, while failed, stale, and disconnected states show an actionable status.
- Test that open Positions become Trades at full closure and that partial closes retain both the remaining Position and closing fill.
- Test that deposit and withdrawal records never enter Trade metrics.
- Test both account-native and base-currency analytics; verify that missing or stale FX data suppresses converted totals instead of fabricating a value.
- Test lookback selection and All-provider-history behavior using synthetic provider limits.
- Test the 10-account limit and the account identity/label behavior.
- Existing automated test infrastructure is not present in the repository; add the smallest runner or test harness that supports external behavior tests at the Journal UI and sync/API boundary.
- Browser-level tests should prefer the existing application routes and real displayed output rather than component internals.
- Importer/API tests may supplement browser tests, but they do not replace the agreed external-behavior seam.

## Out of Scope

- Real authentication or multi-tenant user isolation.
- A Broker Account limit higher than 10.
- Automatic source switching.
- Manual editing of broker execution fields.
- General portfolio accounting beyond the Journal feature.
- Historical FX reconstruction unless it is required by the selected implementation.
- Real-time intraday Position streaming; sync is every 5 minutes.
- Client-side-only credential storage.
- A permanent-deletion flow in the first implementation pass.
- Supporting brokers beyond Exness and MT5/CSV.

## Further Notes

- Respect the Broker Account Auto-Sync ADR and Glossary as the domain source of truth.
- This spec supersedes ambiguity around source replacement: source replacement updates broker data while Journal Annotations are always retained.
- The account-native and combined metric views must remain separate enough that missing base-currency conversion never degrades account-native usefulness.
