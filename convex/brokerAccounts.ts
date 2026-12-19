import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { requireReadyUserId } from "./lib/auth";

const sourceValidator = v.union(
  v.literal("exness-api"),
  v.literal("mt5"),
  v.literal("csv"),
);

export const list = query({
  args: {},
  handler: async (ctx) => {
    const userId = await requireReadyUserId(ctx);
    const accounts = await ctx.db
      .query("broker_accounts")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .order("desc")
      .collect();
    return Promise.all(
      accounts.map(async (account) => {
        const [activeToken, exnessConnection] = await Promise.all([
          ctx.db
            .query("mt5_sync_tokens")
            .withIndex("by_account_active", (q) =>
              q.eq("brokerAccountId", account._id).eq("active", true),
            )
            .first(),
          account.source === "exness-api"
            ? ctx.db
                .query("exness_connections")
                .withIndex("by_userId_account", (q) =>
                  q.eq("userId", userId).eq("brokerAccountId", account._id),
                )
                .first()
            : Promise.resolve(null),
        ]);
        return {
          ...account,
          hasActiveSyncToken: activeToken !== null,
          hasActiveExnessConnection:
            exnessConnection?.isConnected === true &&
            exnessConnection.encryptedCredentials.length > 0,
        };
      }),
    );
  },
});

export const create = mutation({
  args: {
    source: sourceValidator,
    label: v.string(),
    externalAccountId: v.string(),
    serverName: v.optional(v.string()),
    accountLogin: v.optional(v.string()),
    includeAllHistory: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const userId = await requireReadyUserId(ctx);
    const label = args.label.trim();
    const externalAccountId = args.externalAccountId.trim();
    if (!label || label.length > 80) throw new Error("Account label must be 1–80 characters");
    if (!externalAccountId || externalAccountId.length > 128) {
      throw new Error("Account identifier must be 1–128 characters");
    }
    const accounts = await ctx.db
      .query("broker_accounts")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();
    if (accounts.length >= 10) throw new Error("A user can connect up to 10 broker accounts");
    const duplicate = await ctx.db
      .query("broker_accounts")
      .withIndex("by_userId_source_externalAccountId", (q) =>
        q
          .eq("userId", userId)
          .eq("source", args.source)
          .eq("externalAccountId", externalAccountId),
      )
      .unique();
    if (duplicate) {
      throw new Error("This account and source already exist; select that Broker Account instead");
    }

    return ctx.db.insert("broker_accounts", {
      userId,
      broker: "Exness",
      label,
      externalAccountId,
      source: args.source,
      status: "pending",
      serverName: args.serverName,
      accountLogin: args.accountLogin,
      includeAllHistory: args.includeAllHistory ?? true,
      updateStatus: "idle",
      nextUpdateRequestId: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  },
});

export const configureMT5 = mutation({
  args: {
    brokerAccountId: v.id("broker_accounts"),
    label: v.string(),
    serverName: v.string(),
    accountLogin: v.string(),
    includeAllHistory: v.boolean(),
    confirmSourceReplacement: v.boolean(),
  },
  handler: async (ctx, args) => {
    const userId = await requireReadyUserId(ctx);
    const account = await ctx.db.get(args.brokerAccountId);
    if (!account || account.userId !== userId) {
      throw new Error("Broker account not found");
    }
    const label = args.label.trim();
    const serverName = args.serverName.trim();
    const accountLogin = args.accountLogin.trim();
    if (!label || label.length > 80) throw new Error("Account label must be 1–80 characters");
    if (!serverName || serverName.length > 128) throw new Error("Enter a valid MT5 server name");
    if (!/^\d{1,20}$/.test(accountLogin)) throw new Error("MT5 account login must contain 1–20 digits");

    const externalAccountId = `${serverName}:${accountLogin}`;
    if (
      account.source !== "mt5" ||
      account.externalAccountId !== externalAccountId
    ) {
      if (!args.confirmSourceReplacement) {
        throw new Error("Confirm source replacement before replacing this account's history");
      }
      await ctx.runMutation(internal.brokerAccounts.activateSource, {
        userId,
        brokerAccountId: account._id,
        source: "mt5",
        externalAccountId,
        label,
        serverName,
        accountLogin,
        includeAllHistory: args.includeAllHistory,
      });
    } else {
      await ctx.db.patch(account._id, {
        label,
        serverName,
        accountLogin,
        includeAllHistory: args.includeAllHistory,
        updatedAt: Date.now(),
      });
    }
    return account._id;
  },
});

export const getOwned = internalQuery({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
  },
  handler: async (ctx, args) => {
    const account = await ctx.db.get(args.brokerAccountId);
    return account?.userId === args.userId ? account : null;
  },
});

export const activateSource = internalMutation({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
    source: sourceValidator,
    externalAccountId: v.string(),
    label: v.optional(v.string()),
    serverName: v.optional(v.string()),
    accountLogin: v.optional(v.string()),
    includeAllHistory: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const account = await ctx.db.get(args.brokerAccountId);
    if (!account || account.userId !== args.userId) {
      throw new Error("Broker account not found");
    }
    const duplicate = await ctx.db
      .query("broker_accounts")
      .withIndex("by_userId_source_externalAccountId", (q) =>
        q
          .eq("userId", args.userId)
          .eq("source", args.source)
          .eq("externalAccountId", args.externalAccountId),
      )
      .unique();
    if (duplicate && duplicate._id !== account._id) {
      throw new Error("Another Broker Account already uses this source and account ID");
    }

    const trades = await ctx.db
      .query("mt5_trades")
      .withIndex("by_userId_account_ticket", (q) =>
        q.eq("userId", args.userId).eq("brokerAccountId", account._id),
      )
      .collect();
    for (const trade of trades) await ctx.db.delete(trade._id);

    const openPositions = await ctx.db
      .query("exness_open_positions")
      .withIndex("by_userId_account", (q) =>
        q.eq("userId", args.userId).eq("brokerAccountId", account._id),
      )
      .collect();
    for (const position of openPositions) await ctx.db.delete(position._id);

    const processedDeals = await ctx.db
      .query("exness_processed_deals")
      .withIndex("by_userId_account", (q) =>
        q.eq("userId", args.userId).eq("brokerAccountId", account._id),
      )
      .collect();
    for (const deal of processedDeals) await ctx.db.delete(deal._id);

    const exnessConnections = await ctx.db
      .query("exness_connections")
      .withIndex("by_userId_account", (q) =>
        q.eq("userId", args.userId).eq("brokerAccountId", account._id),
      )
      .collect();
    for (const connection of exnessConnections) {
      await ctx.db.delete(connection._id);
    }

    const activeToken = await ctx.db
      .query("mt5_sync_tokens")
      .withIndex("by_account_active", (q) =>
        q.eq("brokerAccountId", account._id).eq("active", true),
      )
      .first();
    if (activeToken) await ctx.db.patch(activeToken._id, { active: false });

    await ctx.db.patch(account._id, {
      source: args.source,
      externalAccountId: args.externalAccountId,
      label: args.label?.trim() || account.label,
      serverName: args.serverName,
      accountLogin: args.accountLogin,
      includeAllHistory: args.includeAllHistory ?? true,
      status: "pending",
      accountCurrency: undefined,
      lastSyncedAt: undefined,
      lastError: undefined,
      updateStatus: "idle",
      updateRequestId: undefined,
      updateRequestedAt: undefined,
      updateCompletedAt: undefined,
      updatedAt: Date.now(),
    });
    return account._id;
  },
});

export const saveExnessConnection = internalMutation({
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
    await ctx.db.insert("exness_connections", {
      ...args,
      userId: args.userId,
      isConnected: true,
    });
    await ctx.db.patch(account._id, {
      externalAccountId: args.accountId,
      accountCurrency: args.accountCurrency,
      status: "connected",
      lastSyncedAt: args.lastSynced,
      lastError: undefined,
      updatedAt: Date.now(),
    });
  },
});

export const markSyncResult = internalMutation({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
    lastSyncedAt: v.number(),
    accountCurrency: v.optional(v.string()),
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
      status: "connected",
      lastSyncedAt: args.lastSyncedAt,
      accountCurrency: args.accountCurrency ?? account.accountCurrency,
      lastError: undefined,
      updatedAt: Date.now(),
    });
  },
});

export const disconnect = mutation({
  args: { brokerAccountId: v.id("broker_accounts") },
  handler: async (ctx, args) => {
    const userId = await requireReadyUserId(ctx);
    const account = await ctx.db.get(args.brokerAccountId);
    if (!account || account.userId !== userId) throw new Error("Broker account not found");
    const activeToken = await ctx.db
      .query("mt5_sync_tokens")
      .withIndex("by_account_active", (q) =>
        q.eq("brokerAccountId", account._id).eq("active", true),
      )
      .first();
    if (activeToken) await ctx.db.patch(activeToken._id, { active: false });
    const connections = await ctx.db
      .query("exness_connections")
      .withIndex("by_userId_account", (q) =>
        q.eq("userId", userId).eq("brokerAccountId", account._id),
      )
      .collect();
    for (const connection of connections) {
      await ctx.db.patch(connection._id, {
        encryptedCredentials: "",
        iv: "",
        authTag: "",
        isConnected: false,
      });
    }
    await ctx.db.patch(account._id, {
      status: "disconnected",
      lastError: undefined,
      updateStatus: "idle",
      updatedAt: Date.now(),
    });
  },
});

export const requestMT5Update = mutation({
  args: { brokerAccountId: v.id("broker_accounts") },
  handler: async (ctx, args) => {
    const userId = await requireReadyUserId(ctx);
    const account = await ctx.db.get(args.brokerAccountId);
    if (
      !account ||
      account.userId !== userId ||
      account.source !== "mt5"
    ) {
      throw new Error("Active MT5 account not found");
    }
    const activeToken = await ctx.db
      .query("mt5_sync_tokens")
      .withIndex("by_account_active", (q) =>
        q.eq("brokerAccountId", account._id).eq("active", true),
      )
      .first();
    if (!activeToken) throw new Error("Create an MT5 sync token before requesting an update");
    if (
      (account.updateStatus === "pending" ||
        account.updateStatus === "syncing") &&
      account.updateRequestedAt &&
      Date.now() - account.updateRequestedAt < 120_000
    ) {
      throw new Error("An MT5 update is already in progress");
    }
    await ctx.db.patch(account._id, {
      updateRequestId: account.nextUpdateRequestId,
      updateRequestedAt: Date.now(),
      updateCompletedAt: undefined,
      updateStatus: "pending",
      nextUpdateRequestId: account.nextUpdateRequestId + 1,
      lastError: undefined,
      updatedAt: Date.now(),
    });
    return { requestId: account.nextUpdateRequestId };
  },
});

export const getOwnedAccountForAction = internalQuery({
  args: {
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
  },
  handler: async (ctx, args) => {
    const account = await ctx.db.get(args.brokerAccountId);
    return account?.userId === args.userId ? account : null;
  },
});

export const getAccountOwner = internalQuery({
  args: { brokerAccountId: v.id("broker_accounts") },
  handler: async (ctx, args) => {
    const account = await ctx.db.get(args.brokerAccountId);
    return account?.source === "exness-api" ? account.userId : null;
  },
});
