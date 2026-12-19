import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { terminalTradeValidator } from "./mt5Validators";

const csvTradeValidator = v.object({
  ticket: v.union(v.number(), v.string()),
  symbol: v.string(),
  type: v.string(),
  lots: v.number(),
  openPrice: v.number(),
  closePrice: v.number(),
  openTime: v.number(),
  closeTime: v.number(),
  profit: v.number(),
  commission: v.number(),
  swap: v.number(),
  isDeposit: v.optional(v.boolean()),
  stopLoss: v.optional(v.number()),
  takeProfit: v.optional(v.number()),
  closeReason: v.optional(v.string()),
});

export const getTokenOwner = internalQuery({
  args: { tokenHash: v.string() },
  handler: async (ctx, args) => {
    const token = await ctx.db
      .query("mt5_sync_tokens")
      .withIndex("by_tokenHash", (q) => q.eq("tokenHash", args.tokenHash))
      .unique();
    if (!token?.active) return null;
    const account = await ctx.db.get(token.brokerAccountId);
    if (
      !account ||
      account.userId !== token.userId ||
      account.source !== "mt5" ||
      account.status === "disconnected"
    ) {
      return null;
    }
    return {
      userId: token.userId,
      brokerAccountId: token.brokerAccountId,
      tokenId: token._id,
    };
  },
});

export const createToken = internalMutation({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
    tokenHash: v.string(),
  },
  handler: async (ctx, args) => {
    const account = await ctx.db.get(args.brokerAccountId);
    if (
      !account ||
      account.userId !== args.userId ||
      account.source !== "mt5"
    ) {
      throw new Error("Active MT5 broker account not found");
    }
    const token = await ctx.db
      .query("mt5_sync_tokens")
      .withIndex("by_account", (q) => q.eq("brokerAccountId", account._id))
      .first();
    const now = Date.now();
    if (token) {
      await ctx.db.patch(token._id, {
        tokenHash: args.tokenHash,
        active: true,
        createdAt: now,
        lastUsedAt: undefined,
      });
    } else {
      await ctx.db.insert("mt5_sync_tokens", {
        userId: args.userId,
        brokerAccountId: account._id,
        tokenHash: args.tokenHash,
        active: true,
        createdAt: now,
      });
    }
    await ctx.db.patch(account._id, {
      status: "connected",
      updatedAt: Date.now(),
    });
  },
});

export const touchToken = internalMutation({
  args: { tokenId: v.id("mt5_sync_tokens") },
  handler: async (ctx, args) => {
    const token = await ctx.db.get(args.tokenId);
    if (token?.active) await ctx.db.patch(token._id, { lastUsedAt: Date.now() });
  },
});

export const getUpdateCommand = internalQuery({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
  },
  handler: async (ctx, args) => {
    const account = await ctx.db.get(args.brokerAccountId);
    if (
      !account ||
      account.userId !== args.userId ||
      account.source !== "mt5" ||
      account.updateStatus !== "pending" ||
      !account.updateRequestId
    ) {
      return null;
    }
    return {
      requestId: account.updateRequestId,
      includeAllHistory: account.includeAllHistory ?? true,
    };
  },
});

export const startUpdate = internalMutation({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
    requestId: v.number(),
  },
  handler: async (ctx, args) => {
    const account = await ctx.db.get(args.brokerAccountId);
    if (
      account?.userId === args.userId &&
      account.source === "mt5" &&
      account.updateStatus === "pending" &&
      account.updateRequestId === args.requestId
    ) {
      await ctx.db.patch(account._id, {
        updateStatus: "syncing",
        updatedAt: Date.now(),
      });
    }
  },
});

export const upsertTerminalTrades = internalMutation({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
    requestId: v.number(),
    serverName: v.string(),
    accountLogin: v.string(),
    trades: v.array(terminalTradeValidator),
    isFinalBatch: v.boolean(),
  },
  handler: async (ctx, args) => {
    const account = await ctx.db.get(args.brokerAccountId);
    if (
      !account ||
      account.userId !== args.userId ||
      account.source !== "mt5" ||
      account.updateRequestId !== args.requestId ||
      !["pending", "syncing"].includes(account.updateStatus ?? "")
    ) {
      throw new Error("This MT5 update is no longer active");
    }
    if (
      account.serverName !== args.serverName ||
      account.accountLogin !== args.accountLogin
    ) {
      throw new Error("MT5 terminal account does not match the selected broker account");
    }

    let insertedTrades = 0;
    for (const trade of args.trades) {
      const existing = await ctx.db
        .query("mt5_trades")
        .withIndex("by_userId_account_ticket", (q) =>
          q
            .eq("userId", args.userId)
            .eq("brokerAccountId", account._id)
            .eq("ticket", trade.ticket),
        )
        .unique();
      const fields = {
        symbol: trade.symbol,
        type: trade.type,
        lots: trade.lots,
        openPrice: trade.openPrice,
        closePrice: trade.closePrice,
        openTime: trade.openTime,
        closeTime: trade.closeTime,
        profit: trade.profit,
        commission: trade.commission,
        swap: trade.swap,
        isDeposit: trade.isDeposit,
        stopLoss: trade.stopLoss,
        takeProfit: trade.takeProfit,
        closeReason: trade.closeReason,
      };
      if (existing) {
        await ctx.db.patch(existing._id, fields);
      } else {
        await ctx.db.insert("mt5_trades", {
          userId: args.userId,
          brokerAccountId: account._id,
          ticket: trade.ticket,
          ...fields,
        });
        insertedTrades++;
      }
    }

    const now = Date.now();
    await ctx.db.patch(account._id, {
      updateStatus: args.isFinalBatch ? "completed" : "syncing",
      ...(args.isFinalBatch
        ? {
            updateCompletedAt: now,
            lastSyncedAt: now,
            status: "connected" as const,
          }
        : {}),
      lastError: undefined,
      updatedAt: now,
    });
    return { insertedTrades, lastSynced: now };
  },
});

export const importCSVTrades = internalMutation({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
    trades: v.array(csvTradeValidator),
  },
  handler: async (ctx, args) => {
    const account = await ctx.db.get(args.brokerAccountId);
    if (
      !account ||
      account.userId !== args.userId ||
      account.source !== "csv"
    ) {
      throw new Error("CSV import account not found");
    }

    let insertedTrades = 0;
    for (const trade of args.trades) {
      const existing = await ctx.db
        .query("mt5_trades")
        .withIndex("by_userId_account_ticket", (q) =>
          q
            .eq("userId", args.userId)
            .eq("brokerAccountId", account._id)
            .eq("ticket", trade.ticket),
        )
        .unique();
      const { ticket, ...fields } = trade;
      if (existing) {
        await ctx.db.patch(existing._id, fields);
      } else {
        await ctx.db.insert("mt5_trades", {
          userId: args.userId,
          brokerAccountId: account._id,
          ticket,
          ...fields,
        });
        insertedTrades++;
      }
    }
    await ctx.db.patch(account._id, {
      status: "connected",
      lastSyncedAt: Date.now(),
      updatedAt: Date.now(),
    });
    return { insertedTrades };
  },
});
