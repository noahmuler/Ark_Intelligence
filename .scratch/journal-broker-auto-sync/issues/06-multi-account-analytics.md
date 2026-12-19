# 06: Multi-account Journal analytics

**What to build:** The Journal defaults to combined analytics across active Broker Accounts, supports account filtering, and excludes Balance Movements from Trade metrics.

**Blocked by:** 04: Position and close lifecycle; 05: Sync scheduling and retry health

**Status:** ready-for-agent

- [ ] Combined analytics include active accounts by default.
- [ ] A trader can filter analytics and Trade history to one account.
- [ ] Account-native P&L, win rate, expectancy, and equity remain available.
- [ ] Balance Movements are never counted as Trades.
- [ ] A stale or disconnected account remains distinguishable in combined and account-filtered views.
- [ ] Open Positions and closing fills are reflected consistently in account metrics.

