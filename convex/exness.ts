import { internalMutation, internalQuery } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { v } from "convex/values";

const openDealValidator = v.object({
  dealId: v.string(),
  positionId: v.string(),
  symbol: v.string(),
  type: v.union(v.literal("BUY"), v.literal("SELL")),
  lots: v.number(),
  openPrice: v.number(),
  openTime: v.number(),
  stopLoss: v.optional(v.number()),
  takeProfit: v.optional(v.number()),
});

const tradeValidator = v.object({
  ticket: v.string(),
  positionId: v.optional(v.string()),
  symbol: v.string(),
  type: v.union(
    v.literal("BUY"),
    v.literal("SELL"),
    v.literal("DEPOSIT"),
    v.literal("WITHDRAWAL"),
  ),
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

export const getStoredConnection = internalQuery({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
  },
  handler: async (ctx, args) => {
    const account = await ctx.db.get(args.brokerAccountId);
    if (
      !account ||
      account.userId !== args.userId ||
      account.source !== "exness-api"
    ) {
      return null;
    }
    const connection = await ctx.db
      .query("exness_connections")
      .withIndex("by_userId_account", (q) =>
        q.eq("userId", args.userId).eq("brokerAccountId", account._id),
      )
      .first();
    return connection?.isConnected ? connection : null;
  },
});

export const getConnectedConnections = internalQuery({
  args: {},
  handler: async (ctx) => {
    const connections = await ctx.db
      .query("exness_connections")
      .withIndex("by_isConnected", (q) => q.eq("isConnected", true))
      .collect();
    const result: Array<
      Omit<Doc<"exness_connections">, "userId"> & { userId: Id<"users"> }
    > = [];
    for (const connection of connections) {
      if (!connection.brokerAccountId) continue;
      const account = await ctx.db.get(connection.brokerAccountId);
      if (!account || account.source !== "exness-api") continue;
      result.push({ ...connection, userId: account.userId });
    }
    return result;
  },
});

export const storeDeals = internalMutation({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
    openDeals: v.array(openDealValidator),
    trades: v.array(tradeValidator),
  },
  handler: async (ctx, args) => {
    const account = await ctx.db.get(args.brokerAccountId);
    if (
      !account ||
      account.userId !== args.userId ||
      account.source !== "exness-api"
    ) {
      throw new Error("Exness source is no longer active for this account");
    }

    for (const deal of args.openDeals) {
      const processedDeal = await ctx.db
        .query("exness_processed_deals")
        .withIndex("by_account_deal", (q) =>
          q
            .eq("userId", args.userId)
            .eq("brokerAccountId", account._id)
            .eq("dealId", deal.dealId),
        )
        .unique();
      if (processedDeal) continue;

      await ctx.db.insert("exness_processed_deals", {
        userId: args.userId,
        brokerAccountId: account._id,
        dealId: deal.dealId,
      });

      const existing = await ctx.db
        .query("exness_open_positions")
        .withIndex("by_account_position", (q) =>
          q
            .eq("userId", args.userId)
            .eq("brokerAccountId", account._id)
            .eq("positionId", deal.positionId),
        )
        .unique();
      if (existing) {
        await ctx.db.patch(existing._id, {
          ...deal,
          lots: existing.lots + deal.lots,
        });
      } else {
        await ctx.db.insert("exness_open_positions", {
          userId: args.userId,
          brokerAccountId: account._id,
          ...deal,
        });
      }
    }

    let insertedTrades = 0;
    for (const trade of args.trades) {
      const existingTrade = await ctx.db
        .query("mt5_trades")
        .withIndex("by_userId_account_ticket", (q) =>
          q
            .eq("userId", args.userId)
            .eq("brokerAccountId", account._id)
            .eq("ticket", trade.ticket),
        )
        .unique();
      const position = trade.positionId
        ? await ctx.db
            .query("exness_open_positions")
            .withIndex("by_account_position", (q) =>
              q
                .eq("userId", args.userId)
                .eq("brokerAccountId", account._id)
                .eq("positionId", trade.positionId!),
            )
            .unique()
        : null;

      const { positionId, ...tradeFields } = trade;
      const fields = {
        ...tradeFields,
        openPrice: position?.openPrice ?? trade.openPrice,
        openTime: position?.openTime ?? trade.openTime,
        stopLoss: position?.stopLoss ?? trade.stopLoss,
        takeProfit: position?.takeProfit ?? trade.takeProfit,
        type: position?.type ?? trade.type,
      };
      if (existingTrade) {
        await ctx.db.patch(existingTrade._id, fields);
      } else {
        await ctx.db.insert("mt5_trades", {
          userId: args.userId,
          brokerAccountId: account._id,
          ...fields,
        });
        insertedTrades++;
      }

      if (positionId && position) {
        const remainingLots = Math.max(0, position.lots - trade.lots);
        if (remainingLots === 0) {
          await ctx.db.delete(position._id);
        } else {
          await ctx.db.patch(position._id, { lots: remainingLots });
        }
      }
    }
    return { insertedTrades };
  },
});

export const saveConnection = internalMutation({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
    accountId: v.string(),
    encryptedCredentials: v.string(),
    iv: v.string(),
    authTag: v.string(),
    accessPoint: v.string(),
    accountCurrency: v.optional(v.string()),
    lastSynced: v.number(),
  },
  handler: async (ctx, args) => {
    const account = await ctx.db.get(args.brokerAccountId);
    if (
      !account ||
      account.userId !== args.userId ||
      account.source !== "exness-api"
    ) {
      throw new Error("Exness source is no longer active for this account");
    }
    const existing = await ctx.db
      .query("exness_connections")
      .withIndex("by_userId_account", (q) =>
        q.eq("userId", args.userId).eq("brokerAccountId", account._id),
      )
      .first();
    const values = {
      userId: args.userId,
      brokerAccountId: account._id,
      accountId: args.accountId,
      encryptedCredentials: args.encryptedCredentials,
      iv: args.iv,
      authTag: args.authTag,
      accessPoint: args.accessPoint,
      accountCurrency: args.accountCurrency,
      lastSynced: args.lastSynced,
      isConnected: true,
    };
    if (existing) {
      await ctx.db.patch(existing._id, values);
    } else {
      await ctx.db.insert("exness_connections", values);
    }
  },
});

export const updateLastSynced = internalMutation({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
    lastSynced: v.number(),
    accountCurrency: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const connection = await ctx.db
      .query("exness_connections")
      .withIndex("by_userId_account", (q) =>
        q.eq("userId", args.userId).eq("brokerAccountId", args.brokerAccountId),
      )
      .first();
    const account = await ctx.db.get(args.brokerAccountId);
    if (
      !connection ||
      !account ||
      account.userId !== args.userId ||
      account.source !== "exness-api"
    ) {
      return;
    }
    await ctx.db.patch(connection._id, {
      lastSynced: args.lastSynced,
      ...(args.accountCurrency ? { accountCurrency: args.accountCurrency } : {}),
    });
    await ctx.db.patch(account._id, {
      status: "connected",
      lastSyncedAt: args.lastSynced,
      accountCurrency: args.accountCurrency ?? account.accountCurrency,
      lastError: undefined,
      updatedAt: Date.now(),
    });
  },
});

export const markSyncError = internalMutation({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
    message: v.string(),
  },
  handler: async (ctx, args) => {
    const account = await ctx.db.get(args.brokerAccountId);
    if (
      !account ||
      account.userId !== args.userId ||
      account.source !== "exness-api"
    ) {
      return;
    }
    await ctx.db.patch(account._id, {
      status: "error",
      lastError: args.message.slice(0, 300),
      updatedAt: Date.now(),
    });
  },
});
