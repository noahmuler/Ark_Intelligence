# 08: Base-currency aggregation with FX safety

**What to build:** USD is the default selectable base currency, dedicated FX data supports conversion on page load, and missing or unavailable conversion suppresses combined totals while account-native metrics remain visible.

**Blocked by:** 06: Multi-account Journal analytics

**Status:** ready-for-agent

- [ ] USD is the default base currency.
- [ ] A trader can select another supported base currency.
- [ ] Mixed-currency account totals are converted only when dedicated FX data is available.
- [ ] Converted totals are withheld and explicitly marked unavailable when FX data is missing.
- [ ] Account-native metrics remain visible when base-currency conversion is unavailable.
- [ ] FX data is refreshed on page load for the MVP.
