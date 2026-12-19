# Ark Intelligence Trading Journal

Shared language for the accounts and imported activity in Ark Intelligence's Trading Journal.

## Language

**Broker Account**:
A user's trading account at a broker. A Broker Account has one selected source of trading records.

**Broker Source**:
The method selected to supply a Broker Account's records: Exness Trading API or MT5 Investor Access.

**Journal Annotation**:
User-authored context associated with an imported record, such as notes, setup, emotion, rating, or lessons. An annotation is separate from broker-reported execution data.

**Position**:
A broker-reported trading position that remains open.

**Trade**:
A completed trading record imported from a broker source.

**Balance Movement**:
A deposit or withdrawal that changes account balance but is not a Trade.

**MT5 Investor Access**:
Read-only history access through a user's MT5 terminal. The investor password belongs in MT5, not in Ark.

**CSV Import**:
A manual import of trading records from a file. It is separate from an active Broker Source connection.
