import { runToCompletion } from "@convex-dev/migrations";
import { getAuthUserId } from "@convex-dev/auth/server";
import { components, internal } from "./_generated/api";
import { env } from "./_generated/server";
import { action, internalMutation, internalQuery, query } from "./_generated/server";
import { v } from "convex/values";
import { getActionUserId } from "./lib/auth";

const LEGACY_USER_ID = "user-1";
const SETUP_KEY = "legacy-data";

export const getStatus = query({
  args: {},
  handler: async (ctx) => {
    const setup = await ctx.db
      .query("setup_state")
      .withIndex("by_key", (q) => q.eq("key", SETUP_KEY))
      .unique();
    const userId = await getAuthUserId(ctx);
    if (!userId) {
      return { ready: setup?.ready ?? false, isInitialOwner: false };
    }

    const verifiedEmail = await ctx.runQuery(
      components.authEmail.verifiedEmails.getPrimaryEmail,
      { userId },
    );
    const initialOwnerEmail = env.INITIAL_OWNER_EMAIL?.trim().toLowerCase();
    return {
      ready: setup?.ready ?? false,
      isInitialOwner:
        !!initialOwnerEmail &&
        verifiedEmail?.trim().toLowerCase() === initialOwnerEmail,
    };
  },
});

export const getLegacyData = internalQuery({
  args: {},
  handler: async (ctx) => {
    const connection = await ctx.db
      .query("mt5_connections")
      .withIndex("by_userId", (q) => q.eq("userId", LEGACY_USER_ID))
      .unique();
    const exness = await ctx.db
      .query("exness_connections")
      .withIndex("by_userId", (q) => q.eq("userId", LEGACY_USER_ID))
      .unique();
    const trade = await ctx.db
      .query("mt5_trades")
      .withIndex("by_userId", (q) => q.eq("userId", LEGACY_USER_ID))
      .first();
    const positions = await ctx.db
      .query("exness_open_positions")
      .withIndex("by_userId_positionId", (q) => q.eq("userId", LEGACY_USER_ID))
      .first();

    if (!connection && !exness && !trade && !positions) return null;
    const method = connection?.method ?? (exness ? "exness-api" : "mt5");
    return {
      method,
      serverName: connection?.serverName ?? (method === "exness-api" ? "Exness API" : "MT5"),
      accountLogin: connection?.accountLogin ?? exness?.accountId ?? "Legacy account",
      externalAccountId:
        method === "exness-api"
          ? exness?.accountId ?? "legacy-user-1"
          : connection?.accountLogin ?? "legacy-user-1",
      label: connection?.serverName ?? (method === "exness-api" ? "Exness Account" : "MT5 Account"),
    };
  },
});

export const prepareLegacyMigration = internalMutation({
  args: { ownerUserId: v.id("users") },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("setup_state")
      .withIndex("by_key", (q) => q.eq("key", SETUP_KEY))
      .unique();
    if (existing?.ready) return null;
    if (existing?.legacyBrokerAccountId) {
      await ctx.db.patch(existing._id, { ownerUserId: args.ownerUserId });
      return existing.legacyBrokerAccountId;
    }

    const legacy = await ctx.db
      .query("mt5_connections")
      .withIndex("by_userId", (q) => q.eq("userId", LEGACY_USER_ID))
      .unique();
    const exness = await ctx.db
      .query("exness_connections")
      .withIndex("by_userId", (q) => q.eq("userId", LEGACY_USER_ID))
      .unique();
    const hasTrades = await ctx.db
      .query("mt5_trades")
      .withIndex("by_userId", (q) => q.eq("userId", LEGACY_USER_ID))
      .first();
    const hasPositions = await ctx.db
      .query("exness_open_positions")
      .withIndex("by_userId_positionId", (q) => q.eq("userId", LEGACY_USER_ID))
      .first();
    const hasLegacyData = !!legacy || !!exness || !!hasTrades || !!hasPositions;

    if (!hasLegacyData) {
      await ctx.db.insert("setup_state", {
        key: SETUP_KEY,
        ready: true,
        ownerUserId: args.ownerUserId,
        completedAt: Date.now(),
      });
      return null;
    }

    const legacyMethod = legacy?.method ?? (exness ? "exness-api" : "mt5");
    const source =
      legacyMethod === "csv"
        ? "csv"
        : legacyMethod === "exness-api"
          ? "exness-api"
          : "mt5";
    const accountId = await ctx.db.insert("broker_accounts", {
      userId: args.ownerUserId,
      broker: "Exness",
      label: legacy?.serverName ?? (source === "exness-api" ? "Exness Account" : "MT5 Account"),
      externalAccountId:
        source === "exness-api"
          ? exness?.accountId ?? "legacy-user-1"
          : legacy?.accountLogin ?? "legacy-user-1",
      source,
      status: legacy?.isConnected || exness?.isConnected ? "connected" : "disconnected",
      serverName: legacy?.serverName,
      accountLogin: legacy?.accountLogin,
      accountCurrency: exness?.accountCurrency,
      includeAllHistory: true,
      lastSyncedAt: Math.max(legacy?.lastSynced ?? 0, exness?.lastSynced ?? 0) || undefined,
      nextUpdateRequestId: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await ctx.db.insert("setup_state", {
      key: SETUP_KEY,
      ready: false,
      ownerUserId: args.ownerUserId,
      legacyBrokerAccountId: accountId,
    });
    return accountId;
  },
});

export const finishLegacyMigration = internalMutation({
  args: { ownerUserId: v.id("users") },
  handler: async (ctx, args) => {
    const setup = await ctx.db
      .query("setup_state")
      .withIndex("by_key", (q) => q.eq("key", SETUP_KEY))
      .unique();
    if (!setup || setup.ownerUserId !== args.ownerUserId) {
      throw new Error("Initial journal migration state changed unexpectedly");
    }
    await ctx.db.patch(setup._id, { ready: true, completedAt: Date.now() });
  },
});

export const completeInitialSetup = action({
  args: {},
  handler: async (ctx) => {
    const ownerUserId = await getActionUserId(ctx);
    if (!ownerUserId) throw new Error("Sign in with the configured owner email first");
    const verifiedEmail: string | null = await ctx.runQuery(
      components.authEmail.verifiedEmails.getPrimaryEmail,
      { userId: ownerUserId },
    );
    const initialOwnerEmail = env.INITIAL_OWNER_EMAIL?.trim().toLowerCase();
    if (
      !initialOwnerEmail ||
      verifiedEmail?.trim().toLowerCase() !== initialOwnerEmail
    ) {
      throw new Error("Only the configured, verified initial owner can complete setup");
    }

    const state = await ctx.runQuery(internal.setup.getLegacyData, {});
    const brokerAccountId = await ctx.runMutation(
      internal.setup.prepareLegacyMigration,
      { ownerUserId },
    );
    if (state && brokerAccountId) {
      await runToCompletion(ctx, components.migrations, internal.migrations.migrateLegacyTrades);
      await runToCompletion(ctx, components.migrations, internal.migrations.migrateLegacyMT5Connections);
      await runToCompletion(ctx, components.migrations, internal.migrations.migrateLegacyExnessConnections);
      await runToCompletion(ctx, components.migrations, internal.migrations.migrateLegacyExnessPositions);
      await runToCompletion(ctx, components.migrations, internal.migrations.migrateLegacyExnessDeals);
    }
    await ctx.runMutation(internal.setup.finishLegacyMigration, { ownerUserId });
    return { success: true };
  },
});
