# Broker Account Auto-Sync

The Journal supports up to 10 Broker Accounts for the single-user MVP. Exness API is the preferred Broker Source, with MT5 terminal/CSV available as a fallback.

The implementation will treat broker identity and execution fields as imported read-only data, while Journal Annotations remain user-owned and must never be deleted by source replacement or synchronization. Source switches replace broker data but preserve annotations. Combined metrics use a selectable base currency, with USD as the default and no converted aggregate when dedicated FX data is unavailable.
