# 04: Position and close lifecycle

**What to build:** The Journal shows open Positions, partial closing fills remain Trades, fully closed Positions move to Trade history, and source replacement preserves Journal Annotations.

**Blocked by:** 02: Exness account-aware sync; 03: MT5 terminal and CSV account sources

**Status:** ready-for-agent

- [ ] Open broker positions appear as Positions.
- [ ] A partial close creates a closing Trade fill while preserving the remaining open Position.
- [ ] A fully closed Position disappears from open Positions and appears in Trade history.
- [ ] Closing fills remain associated with their Position aggregation.
- [ ] Broker identity and execution fields remain read-only.
- [ ] Source replacement updates broker data without deleting user annotations.
- [ ] The Journal distinguishes Positions, Trades, and Balance Movements.

