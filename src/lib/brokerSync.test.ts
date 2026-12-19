import assert from "node:assert/strict";
import test from "node:test";
import {
  canSyncExnessAccount,
  getAccountSyncStatus,
  isTradeRecord,
  stableImportedRecordIdentity,
  selectLookback,
  withDeduplicatedRecords,
} from "./brokerSync.ts";

test("successful account sync is healthy and not stale", () => {
  assert.equal(
    getAccountSyncStatus({
      isConnected: true,
      lastSynced: Date.now() - 2 * 60_000,
      now: Date.now(),
    }),
    "connected",
  );
});

test("account sync becomes stale after 10 minutes", () => {
  assert.equal(
    getAccountSyncStatus({
      isConnected: true,
      lastSynced: Date.now() - 11 * 60_000,
      now: Date.now(),
    }),
    "stale",
  );
});

test("disconnected accounts remain history-only", () => {
  assert.equal(
    getAccountSyncStatus({
      isConnected: false,
      lastSynced: Date.now(),
      now: Date.now(),
    }),
    "disconnected",
  );
});

test("Exness sync is available only for an active API connection", () => {
  assert.equal(
    canSyncExnessAccount({
      source: "exness-api",
      status: "pending",
      hasActiveExnessConnection: false,
    }),
    false,
  );
  assert.equal(
    canSyncExnessAccount({
      source: "exness-api",
      status: "connected",
      hasActiveExnessConnection: false,
    }),
    false,
  );
  assert.equal(
    canSyncExnessAccount({
      source: "exness-api",
      status: "connected",
      hasActiveExnessConnection: true,
    }),
    true,
  );
});

test("provider deal identity includes account and provider ID", () => {
  assert.equal(
    stableImportedRecordIdentity("Exness", "123", "deal-456"),
    "Exness:123:deal-456",
  );
});

test("repeated provider records remain deduplicated", () => {
  const record = { identity: "Exness:123:deal-456", profit: 25 };
  assert.deepEqual(
    withDeduplicatedRecords([], [record]),
    [record],
  );
  assert.deepEqual(
    withDeduplicatedRecords([record], [{ ...record, profit: 30 }]),
    [{ ...record, profit: 30 }],
  );
});

test("deposits and withdrawals are excluded from trade metrics", () => {
  assert.equal(isTradeRecord({ type: "BUY" }), true);
  assert.equal(isTradeRecord({ type: "SELL" }), true);
  assert.equal(isTradeRecord({ type: "DEPOSIT" }), false);
  assert.equal(isTradeRecord({ type: "WITHDRAWAL" }), false);
});

test("lookback supports 30-day default and provider-bounded All", () => {
  assert.equal(selectLookback("30d", 365, Date.now()).days, 30);
  assert.equal(selectLookback("all", 365, Date.now()).days, 365);
});
