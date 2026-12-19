import { Migrations } from "@convex-dev/migrations";
import { components } from "./_generated/api";
import type { MutationCtx } from "./_generated/server";
import schema from "./schema";

export const migrations = new Migrations(components.migrations, { schema });

async function getLegacyOwnership(ctx: MutationCtx) {
  const setup = await ctx.db
    .query("setup_state")
    .withIndex("by_key", (q) => q.eq("key", "legacy-data"))
    .unique();
  if (!setup?.ownerUserId || !setup.legacyBrokerAccountId) return null;
  return {
    ownerUserId: setup.ownerUserId,
    brokerAccountId: setup.legacyBrokerAccountId,
  };
}

export const migrateLegacyTrades = migrations.define({
  table: "mt5_trades",
  migrateOne: async (ctx, trade) => {
    if (trade.userId !== "user-1" || trade.brokerAccountId) return;
    const ownership = await getLegacyOwnership(ctx);
    if (!ownership) throw new Error("Legacy journal ownership is not prepared");
    await ctx.db.patch(trade._id, {
      userId: ownership.ownerUserId,
      brokerAccountId: ownership.brokerAccountId,
    });
  },
});

export const migrateLegacyMT5Connections = migrations.define({
  table: "mt5_connections",
  migrateOne: async (ctx, connection) => {
    if (connection.userId !== "user-1" || connection.brokerAccountId) return;
    const ownership = await getLegacyOwnership(ctx);
    if (!ownership) throw new Error("Legacy journal ownership is not prepared");
    await ctx.db.patch(connection._id, {
      userId: ownership.ownerUserId,
      brokerAccountId: ownership.brokerAccountId,
    });
  },
});

export const migrateLegacyExnessConnections = migrations.define({
  table: "exness_connections",
  migrateOne: async (ctx, connection) => {
    if (connection.userId !== "user-1" || connection.brokerAccountId) return;
    const ownership = await getLegacyOwnership(ctx);
    if (!ownership) throw new Error("Legacy journal ownership is not prepared");
    const account = await ctx.db.get(ownership.brokerAccountId);
    if (account?.source !== "exness-api") {
      await ctx.db.delete(connection._id);
      return;
    }
    await ctx.db.patch(connection._id, {
      userId: ownership.ownerUserId,
      brokerAccountId: ownership.brokerAccountId,
    });
  },
});

export const migrateLegacyExnessPositions = migrations.define({
  table: "exness_open_positions",
  migrateOne: async (ctx, position) => {
    if (position.userId !== "user-1" || position.brokerAccountId) return;
    const ownership = await getLegacyOwnership(ctx);
    if (!ownership) throw new Error("Legacy journal ownership is not prepared");
    await ctx.db.patch(position._id, {
      userId: ownership.ownerUserId,
      brokerAccountId: ownership.brokerAccountId,
    });
  },
});

export const migrateLegacyExnessDeals = migrations.define({
  table: "exness_processed_deals",
  migrateOne: async (ctx, deal) => {
    if (deal.userId !== "user-1" || deal.brokerAccountId) return;
    const ownership = await getLegacyOwnership(ctx);
    if (!ownership) throw new Error("Legacy journal ownership is not prepared");
    await ctx.db.patch(deal._id, {
      userId: ownership.ownerUserId,
      brokerAccountId: ownership.brokerAccountId,
    });
  },
});
