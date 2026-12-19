"use node";

import { createHash, randomBytes } from "node:crypto";
import Papa from "papaparse";
import { action } from "./_generated/server";
import { api, internal } from "./_generated/api";
import { v } from "convex/values";
import { terminalTradeValidator } from "./mt5Validators";
import type { Id } from "./_generated/dataModel";
import { getActionUserId } from "./lib/auth";

const DAY_MS = 24 * 60 * 60 * 1000;
const CSV_BATCH_SIZE = 200;

type TokenOwner = {
  userId: Id<"users">;
  brokerAccountId: Id<"broker_accounts">;
  tokenId: Id<"mt5_sync_tokens">;
};

type CsvTrade = {
  ticket: number | string;
  symbol: string;
  type: string;
  lots: number;
  openPrice: number;
  closePrice: number;
  openTime: number;
  closeTime: number;
  profit: number;
  commission: number;
  swap: number;
  isDeposit?: boolean;
  stopLoss?: number;
  takeProfit?: number;
  closeReason?: string;
};

function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function validateSyncToken(token: string) {
  if (token.length < 32 || token.length > 128) {
    throw new Error("Invalid MT5 sync token");
  }
}

export const createMT5SyncToken = action({
  args: { brokerAccountId: v.id("broker_accounts") },
  handler: async (ctx, args) => {
    const userId = await getActionUserId(ctx);
    if (!userId) throw new Error("Authentication required");
    const account = await ctx.runQuery(internal.brokerAccounts.getOwned, {
      userId,
      brokerAccountId: args.brokerAccountId,
    });
    if (!account || account.source !== "mt5") {
      throw new Error("Active MT5 broker account not found");
    }

    const token = `arkmt5_${randomBytes(32).toString("base64url")}`;
    await ctx.runMutation(internal.mt5.createToken, {
      userId,
      brokerAccountId: account._id,
      tokenHash: hashToken(token),
    });
    return { token };
  },
});

export const pollMT5Update = action({
  args: { syncToken: v.string() },
  handler: async (
    ctx,
    args,
  ): Promise<
    | { syncRequested: false }
    | { syncRequested: true; requestId: number; historyFrom: number }
  > => {
    validateSyncToken(args.syncToken);
    const owner: TokenOwner | null = await ctx.runQuery(internal.mt5.getTokenOwner, {
      tokenHash: hashToken(args.syncToken),
    });
    if (!owner) throw new Error("Unauthorized MT5 sync request");
    await ctx.runMutation(internal.mt5.touchToken, { tokenId: owner.tokenId });
    const command: { requestId: number; includeAllHistory: boolean } | null =
      await ctx.runQuery(internal.mt5.getUpdateCommand, owner);
    if (!command) return { syncRequested: false };
    await ctx.runMutation(internal.mt5.startUpdate, {
      ...owner,
      requestId: command.requestId,
    });
    return {
      syncRequested: true,
      requestId: command.requestId,
      historyFrom: command.includeAllHistory
        ? 0
        : Math.floor((Date.now() - 30 * DAY_MS) / 1000),
    };
  },
});

export const uploadMT5Batch = action({
  args: {
    syncToken: v.string(),
    requestId: v.number(),
    serverName: v.string(),
    accountLogin: v.string(),
    trades: v.array(terminalTradeValidator),
    isFinalBatch: v.boolean(),
  },
  handler: async (ctx, args): Promise<{ insertedTrades: number; lastSynced: number }> => {
    validateSyncToken(args.syncToken);
    if (args.trades.length > 100) throw new Error("MT5 batches may contain at most 100 records");
    if (!Number.isSafeInteger(args.requestId) || args.requestId < 1) {
      throw new Error("Invalid MT5 update request");
    }
    const owner: TokenOwner | null = await ctx.runQuery(internal.mt5.getTokenOwner, {
      tokenHash: hashToken(args.syncToken),
    });
    if (!owner) throw new Error("Unauthorized MT5 sync request");
    await ctx.runMutation(internal.mt5.touchToken, { tokenId: owner.tokenId });
    const result: { insertedTrades: number; lastSynced: number } =
      await ctx.runMutation(internal.mt5.upsertTerminalTrades, {
      userId: owner.userId,
      brokerAccountId: owner.brokerAccountId,
      requestId: args.requestId,
      serverName: args.serverName,
      accountLogin: args.accountLogin,
      trades: args.trades,
      isFinalBatch: args.isFinalBatch,
    });
    return result;
  },
});

function parseCsvDate(value: string): number | undefined {
  const parsed = Date.parse(value.trim());
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseFiniteNumber(value: string | undefined, fallback?: number) {
  if (value === undefined || value.trim() === "") return fallback;
  const number = Number(value.trim());
  return Number.isFinite(number) ? number : undefined;
}

function normalizeTradeType(value: string): { type: string; isDeposit?: boolean } {
  const normalized = value.trim().toLowerCase();
  if (normalized.includes("buy")) return { type: "BUY" };
  if (normalized.includes("sell")) return { type: "SELL" };
  if (normalized.includes("deposit") || normalized.includes("balance")) {
    return { type: "DEPOSIT", isDeposit: true };
  }
  if (normalized.includes("withdraw")) {
    return { type: "WITHDRAWAL", isDeposit: false };
  }
  return { type: value.trim().toUpperCase() };
}

function parseCsv(csvData: string): { trades: CsvTrade[]; skippedLines: number } {
  const parsed = Papa.parse<string[]>(csvData, {
    skipEmptyLines: "greedy",
    dynamicTyping: false,
  });
  if (parsed.errors.some((error) => error.type === "Delimiter")) {
    throw new Error("Could not detect the CSV delimiter");
  }
  const rows = parsed.data;
  if (rows.length < 2) return { trades: [], skippedLines: 0 };

  const headers = rows[0].map((header) => header.trim().toLowerCase());
  const exnessFormat =
    headers.includes("ticket") &&
    headers.includes("opening_time_utc") &&
    headers.includes("closing_time_utc");
  const headerIndex = (name: string) => headers.indexOf(name);
  const trades: CsvTrade[] = [];
  let skippedLines = 0;

  for (const columns of rows.slice(1)) {
    const valueAt = (name: string, fallbackIndex: number) =>
      columns[exnessFormat ? headerIndex(name) : fallbackIndex]?.trim() ?? "";
    const ticketRaw = valueAt("ticket", 0);
    const ticketNumber = Number(ticketRaw);
    const ticket =
      ticketRaw && Number.isSafeInteger(ticketNumber) ? ticketNumber : ticketRaw;
    const symbol = valueAt("symbol", 1);
    const rawType = valueAt("type", 2);
    const normalized = normalizeTradeType(rawType);
    const lots = parseFiniteNumber(valueAt("lots", 3));
    const openPrice = parseFiniteNumber(valueAt("opening_price", 4));
    const closePrice = parseFiniteNumber(valueAt("closing_price", 5));
    const openTime = parseCsvDate(valueAt("opening_time_utc", 6));
    const closeTime = parseCsvDate(valueAt("closing_time_utc", 7));
    const profit = parseFiniteNumber(valueAt("profit", 8), 0);
    const commission = parseFiniteNumber(valueAt("commission", 9), 0);
    const swap = parseFiniteNumber(valueAt("swap", 10), 0);
    const stopLoss = parseFiniteNumber(valueAt("stop_loss", 11));
    const takeProfit = parseFiniteNumber(valueAt("take_profit", 12));
    const closeReason = valueAt("close_reason", 13) || undefined;

    if (
      !ticketRaw ||
      !symbol ||
      !normalized.type ||
      lots === undefined ||
      openPrice === undefined ||
      closePrice === undefined ||
      openTime === undefined ||
      closeTime === undefined ||
      profit === undefined ||
      commission === undefined ||
      swap === undefined
    ) {
      skippedLines++;
      continue;
    }
    trades.push({
      ticket,
      symbol,
      type: normalized.type,
      lots,
      openPrice,
      closePrice,
      openTime,
      closeTime,
      profit,
      commission,
      swap,
      ...(normalized.isDeposit !== undefined
        ? { isDeposit: normalized.isDeposit }
        : {}),
      ...(stopLoss !== undefined && stopLoss !== 0 ? { stopLoss } : {}),
      ...(takeProfit !== undefined && takeProfit !== 0 ? { takeProfit } : {}),
      ...(closeReason ? { closeReason } : {}),
    });
  }
  return { trades, skippedLines };
}

export const importTradesFromCSV = action({
  args: {
    brokerAccountId: v.id("broker_accounts"),
    csvData: v.string(),
  },
  handler: async (ctx, args) => {
    const userId = await getActionUserId(ctx);
    if (!userId) throw new Error("Authentication required");
    if (args.csvData.length > 5_000_000) {
      throw new Error("CSV file exceeds the 5 MB import limit");
    }
    const account = await ctx.runQuery(internal.brokerAccounts.getOwned, {
      userId,
      brokerAccountId: args.brokerAccountId,
    });
    if (!account || account.source !== "csv") {
      throw new Error("CSV import account not found");
    }
    const { trades, skippedLines } = parseCsv(args.csvData);
    let importedTrades = 0;
    for (let offset = 0; offset < trades.length; offset += CSV_BATCH_SIZE) {
      const batch = trades.slice(offset, offset + CSV_BATCH_SIZE);
      const result = await ctx.runMutation(internal.mt5.importCSVTrades, {
        userId,
        brokerAccountId: account._id as Id<"broker_accounts">,
        trades: batch,
      });
      importedTrades += result.insertedTrades;
    }
    return {
      success: true,
      tradesCount: importedTrades,
      skippedLines,
      message: trades.length === 0 ? "No valid trades found in the CSV file." : undefined,
    };
  },
});
