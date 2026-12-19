# 05: Sync scheduling and retry health

**What to build:** Connected accounts sync every 5 minutes, manual Refresh now works, stale status appears after 10 minutes, the last snapshot remains visible, and failed or disconnected accounts expose Retry or reconnect actions.

**Blocked by:** 02: Exness account-aware sync; 03: MT5 terminal and CSV account sources

**Status:** ready-for-agent

- [ ] Active accounts attempt synchronization every 5 minutes.
- [ ] A manual Refresh now action syncs the selected account immediately.
- [ ] An account becomes stale after 10 minutes without a successful sync.
- [ ] Stale, failed, and disconnected states are visible per account.
- [ ] The last successful snapshot remains visible in stale or failed states.
- [ ] Failed or stale accounts offer Retry now.
- [ ] Disconnected accounts offer reconnect rather than automatic sync.
- [ ] Successful background sync stays quiet.

