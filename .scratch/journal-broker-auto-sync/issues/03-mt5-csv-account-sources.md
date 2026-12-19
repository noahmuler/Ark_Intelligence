# 03: MT5 terminal and CSV account sources

**What to build:** MT5 terminal and CSV imports attach to the selected Broker Account, identify the account consistently, and preserve one authoritative source without silently switching sources.

**Blocked by:** 01: Broker Account domain and persistence

**Status:** ready-for-agent

- [ ] A trader can connect MT5 terminal data to a Broker Account.
- [ ] A trader can import CSV history into a Broker Account.
- [ ] The selected Broker Source is visible on the account.
- [ ] Import failures do not silently switch to another source.
- [ ] Imported MT5 and CSV records use the same stable account-and-ticket identity.
- [ ] Broker execution fields remain read-only after import.
- [ ] Journal Annotations attached to matching records survive re-import.

