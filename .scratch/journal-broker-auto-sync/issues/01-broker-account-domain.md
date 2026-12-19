# 01: Broker Account domain and persistence

**What to build:** Traders can create, list, label, select, disconnect, archive, and retain up to 10 Broker Accounts. The account model replaces the current single implicit connection and persists account identity, selected source, account currency, label, status, and last successful sync.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] A trader can create a Broker Account identified by broker and account ID or login.
- [ ] A trader can assign an optional label and distinguish accounts with the same broker.
- [ ] The Journal prevents more than 10 Broker Accounts.
- [ ] A trader can select one account as the active context and aggregate across active accounts.
- [ ] Disconnecting an account keeps its history and marks it inactive.
- [ ] Reconnection is required before future sync resumes.
- [ ] Removing an account requires account-specific confirmation and preserves archived history and annotations.

