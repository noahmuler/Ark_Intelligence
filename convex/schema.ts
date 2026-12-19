import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    createdAt: v.number(),
  }),

  setup_state: defineTable({
    key: v.string(),
    ready: v.boolean(),
    ownerUserId: v.optional(v.id("users")),
    legacyBrokerAccountId: v.optional(v.id("broker_accounts")),
    completedAt: v.optional(v.number()),
  }).index("by_key", ["key"]),

  broker_accounts: defineTable({
    userId: v.id("users"),
    broker: v.literal("Exness"),
    label: v.string(),
    externalAccountId: v.string(),
    source: v.union(
      v.literal("exness-api"),
      v.literal("mt5"),
      v.literal("csv"),
    ),
    status: v.union(
      v.literal("pending"),
      v.literal("connected"),
      v.literal("disconnected"),
      v.literal("error"),
    ),
    serverName: v.optional(v.string()),
    accountLogin: v.optional(v.string()),
    accountCurrency: v.optional(v.string()),
    includeAllHistory: v.optional(v.boolean()),
    lastSyncedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    updateStatus: v.optional(
      v.union(
        v.literal("idle"),
        v.literal("pending"),
        v.literal("syncing"),
        v.literal("completed"),
        v.literal("error"),
      ),
    ),
    updateRequestId: v.optional(v.number()),
    updateRequestedAt: v.optional(v.number()),
    updateCompletedAt: v.optional(v.number()),
    nextUpdateRequestId: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_externalAccountId", ["userId", "externalAccountId"])
    .index("by_userId_source_externalAccountId", [
      "userId",
      "source",
      "externalAccountId",
    ]),

  mt5_sync_tokens: defineTable({
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
    tokenHash: v.string(),
    active: v.boolean(),
    createdAt: v.number(),
    lastUsedAt: v.optional(v.number()),
  })
    .index("by_tokenHash", ["tokenHash"])
    .index("by_account", ["brokerAccountId"])
    .index("by_account_active", ["brokerAccountId", "active"])
    .index("by_userId", ["userId"]),

  journal_annotations: defineTable({
    userId: v.id("users"),
    brokerAccountId: v.id("broker_accounts"),
    tradeKey: v.string(),
    notes: v.optional(v.string()),
    setup: v.optional(v.string()),
    emotion: v.optional(v.string()),
    rating: v.optional(v.number()),
    lessons: v.optional(v.string()),
    updatedAt: v.number(),
  }).index("by_account_trade", ["userId", "brokerAccountId", "tradeKey"]),

  // Live price data for each asset
  prices: defineTable({
    symbol: v.string(), // e.g., "XAU", "BTC"
    price: v.number(),
    change24h: v.number(),
    high: v.number(),
    low: v.number(),
    history: v.array(v.number()), // sparkline data points
    updatedAt: v.number(),
  }).index("by_symbol", ["symbol"]),

  // Macro economic reports and generated bias mapping
  economic_reports: defineTable({
    title: v.string(),
    country: v.string(),
    actual: v.union(v.string(), v.null()),
    forecast: v.union(v.string(), v.null()),
    previous: v.union(v.string(), v.null()),
    impact: v.string(), // "high" | "medium" | "low"
    biases: v.object({
      XAU: v.string(),
      BTC: v.string(),
      OIL: v.string(),
      DXY: v.string(),
      NQ: v.string(),
      ES: v.string(),
    }),
    timestamp: v.number(),
  }).index("by_timestamp", ["timestamp"]),

  // Short analyst briefs for each asset
  asset_briefs: defineTable({
    symbol: v.string(),
    brief: v.string(), // strict three‑sentence summary
    updatedAt: v.number(),
  }).index("by_symbol", ["symbol"]),

  // MT5 connection state
  mt5_connections: defineTable({
    userId: v.union(v.string(), v.id("users")), // String is retained for legacy migration.
    brokerAccountId: v.optional(v.id("broker_accounts")),
    serverName: v.string(), // Broker server name
    accountLogin: v.string(), // Account number (masked)
    isConnected: v.boolean(), // Connection status
    lastSynced: v.number(), // Last sync timestamp
    method: v.optional(
      v.union(v.literal("mt5"), v.literal("exness-api"), v.literal("csv")),
    ),
  }).index("by_userId", ["userId"]),

  // MT5 trade history
  mt5_trades: defineTable({
    userId: v.union(v.string(), v.id("users")), // String is retained for legacy migration.
    brokerAccountId: v.optional(v.id("broker_accounts")),
    ticket: v.union(v.number(), v.string()), // Trade ticket or provider deal ID
    symbol: v.string(), // Trading symbol (e.g., "XAUUSD")
    type: v.string(), // "BUY" or "SELL" or "DEPOSIT" or "WITHDRAWAL"
    lots: v.number(), // Lot size
    openPrice: v.number(), // Open price
    closePrice: v.number(), // Close price
    openTime: v.number(), // Open timestamp
    closeTime: v.number(), // Close timestamp
    profit: v.number(), // Profit/loss
    commission: v.number(), // Commission
    swap: v.number(), // Swap
    isDeposit: v.optional(v.boolean()), // Whether this is a deposit/withdrawal
    stopLoss: v.optional(v.number()), // Stop loss price
    takeProfit: v.optional(v.number()), // Take profit price
    closeReason: v.optional(v.string()), // Close reason (e.g. "sl", "tp", "user")
  }).index("by_userId", ["userId"])
   .index("by_userId_ticket", ["userId", "ticket"])
   .index("by_userId_account_ticket", ["userId", "brokerAccountId", "ticket"]),

  // Exness API credentials are encrypted before being stored.
  exness_connections: defineTable({
    userId: v.union(v.string(), v.id("users")), // String is retained for legacy migration.
    brokerAccountId: v.optional(v.id("broker_accounts")),
    accountId: v.string(),
    encryptedCredentials: v.string(),
    iv: v.string(),
    authTag: v.string(),
    accessPoint: v.string(),
    accountCurrency: v.optional(v.string()),
    lastSynced: v.number(),
    isConnected: v.boolean(),
  }).index("by_userId", ["userId"])
    .index("by_userId_account", ["userId", "brokerAccountId"])
    .index("by_isConnected", ["isConnected"]),

  // Current Exness positions used to match later close deals to their entries.
  exness_open_positions: defineTable({
    userId: v.union(v.string(), v.id("users")), // String is retained for legacy migration.
    brokerAccountId: v.optional(v.id("broker_accounts")),
    dealId: v.string(),
    positionId: v.string(),
    symbol: v.string(),
    type: v.union(v.literal("BUY"), v.literal("SELL")),
    lots: v.number(),
    openPrice: v.number(),
    openTime: v.number(),
    stopLoss: v.optional(v.number()),
    takeProfit: v.optional(v.number()),
  }).index("by_userId_positionId", ["userId", "positionId"])
    .index("by_userId_account", ["userId", "brokerAccountId"])
    .index("by_account_position", ["userId", "brokerAccountId", "positionId"]),

  exness_processed_deals: defineTable({
    userId: v.union(v.string(), v.id("users")), // String is retained for legacy migration.
    brokerAccountId: v.optional(v.id("broker_accounts")),
    dealId: v.string(),
  }).index("by_userId_dealId", ["userId", "dealId"])
    .index("by_userId_account", ["userId", "brokerAccountId"])
    .index("by_account_deal", ["userId", "brokerAccountId", "dealId"]),

  // Market prices from Yahoo Finance (cached)
  marketPrices: defineTable({
    symbol: v.string(), // e.g., "AAPL", "BTC-USD"
    price: v.number(), // Current price
    changePercent: v.number(), // Percentage change
    type: v.union(v.literal("stock"), v.literal("crypto")), // Asset type
    timestamp: v.number(), // Cache timestamp
    high: v.optional(v.number()), // Day high
    low: v.optional(v.number()), // Day low
    volume: v.optional(v.number()), // Volume
    marketCap: v.optional(v.number()), // Market cap
  }).index("by_symbol", ["symbol"])
   .index("by_type", ["type"])
   .index("by_timestamp", ["timestamp"]),

  // Economic calendar events from Yahoo Finance
  economicCalendar: defineTable({
    event: v.string(), // Event name
    country: v.string(), // Country code
    date: v.string(), // Event date (ISO format)
    importance: v.union(v.literal("high"), v.literal("medium"), v.literal("low")), // Importance level
    actual: v.union(v.string(), v.null()), // Actual value
    forecast: v.union(v.string(), v.null()), // Forecast value
    previous: v.union(v.string(), v.null()), // Previous value
    timestamp: v.number(), // Cache timestamp
  }).index("by_date", ["date"])
   .index("by_importance", ["importance"])
   .index("by_timestamp", ["timestamp"]),
});
