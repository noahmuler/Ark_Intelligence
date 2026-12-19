# 02: Exness account-aware sync

**What to build:** Connecting or refreshing an Exness account imports the trader-selected lookback, reports provider history limits, deduplicates stable fills, and keeps Broker Account source and sync health separate. Repeated sync updates existing records instead of duplicating them.

**Blocked by:** 01: Broker Account domain and persistence

**Status:** ready-for-agent

- [ ] 7, 30, 90, 180, 365-day and All lookback options are available with 30 days selected by default.
- [ ] All imports provider-returned history only and exposes provider age/range limits.
- [ ] Exness API remains the preferred source for Exness accounts.
- [ ] A repeated sync cannot create duplicate Trades or Balance Movements.
- [ ] Stable identity is Broker Account plus provider deal or ticket ID.
- [ ] Repeated sync updates broker execution fields while preserving Journal Annotations.
- [ ] Successful sync records last successful sync and failed sync retains the last snapshot.

