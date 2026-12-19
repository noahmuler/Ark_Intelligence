export type AccountSyncStatus = "connected" | "stale" | "disconnected";

export interface AccountSyncState {
  isConnected: boolean;
  lastSynced: number;
  now: number;
}

export interface ExnessSyncAccountState {
  source: string;
  status: string;
  hasActiveExnessConnection: boolean;
}

export function canSyncExnessAccount(
  account: ExnessSyncAccountState,
): boolean {
  return (
    account.source === "exness-api" &&
    account.status === "connected" &&
    account.hasActiveExnessConnection
  );
}

export function getAccountSyncStatus(
  state: AccountSyncState,
): AccountSyncStatus {
  if (!state.isConnected) return "disconnected";
  if (state.lastSynced <= 0 || state.now - state.lastSynced > 10 * 60_000) {
    return "stale";
  }
  return "connected";
}

export function stableImportedRecordIdentity(
  broker: string,
  accountId: string,
  providerDealId: string,
): string {
  return `${broker}:${accountId}:${providerDealId}`;
}

export interface DeduplicatableRecord {
  identity: string;
}

export function withDeduplicatedRecords<T extends DeduplicatableRecord>(
  existing: T[],
  incoming: T[],
): T[] {
  const records = new Map(existing.map((record) => [record.identity, record]));
  for (const record of incoming) records.set(record.identity, record);
  return Array.from(records.values());
}

export function isTradeRecord(record: { type: string }): boolean {
  return record.type === "BUY" || record.type === "SELL";
}

export type HistoryLookback = "7d" | "30d" | "90d" | "180d" | "365d" | "all";

export function selectLookback(
  lookback: HistoryLookback,
  providerHistoryAgeDays: number,
  now: number,
): { days: number; cutoff: number } {
  const cappedProviderAge = Math.max(0, providerHistoryAgeDays);
  const selected =
    lookback === "all"
      ? cappedProviderAge
      : Number.parseInt(lookback.replace("d", ""), 10);
  const days = lookback === "all"
    ? cappedProviderAge
    : Math.min(selected, cappedProviderAge);
  return { days, cutoff: now - days * 24 * 60 * 60_000 };
}
