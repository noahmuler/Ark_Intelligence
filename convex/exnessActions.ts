"use node";

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  sign,
} from "node:crypto";
import { action, internalAction, type ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { getActionUserId } from "./lib/auth";
import {
  decryptCredentials,
  encryptCredentials,
  type ExnessCredentials,
} from "./exnessCrypto";
import {
  buildDealHistoryRangeQuery,
  buildSignedGetPayload,
  formatExnessHttpError,
} from "./lib/exnessProtocol";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_RANGE_REQUESTS = 2_000;
const MAX_PAGES_PER_RANGE = 50;
const PAGE_SIZE = 200;
const BATCH_SIZE = 100;
type UserId = Id<"users">;
type StoredExnessConnection = {
  encryptedCredentials: string;
  iv: string;
  authTag: string;
  accessPoint: string;
  lastSynced: number;
  isConnected: boolean;
};
type ExnessSyncResult = {
  success: true;
  tradesCount: number;
  lastSynced: number;
};

type OpenDeal = {
  dealId: string;
  positionId: string;
  symbol: string;
  type: "BUY" | "SELL";
  lots: number;
  openPrice: number;
  openTime: number;
  stopLoss?: number;
  takeProfit?: number;
};

type ImportedTrade = {
  ticket: string;
  positionId?: string;
  symbol: string;
  type: "BUY" | "SELL" | "DEPOSIT" | "WITHDRAWAL";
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

type DealResult = {
  openDeals: OpenDeal[];
  trades: ImportedTrade[];
};

type ExnessRecord = Record<string, unknown>;

function isRecord(value: unknown): value is ExnessRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : undefined;
}

function finiteNumber(value: unknown): number | undefined {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function requiredNumber(value: unknown, field: string): number {
  const parsed = finiteNumber(value);
  if (parsed === undefined) throw new Error(`Exness deal is missing a valid ${field}`);
  return parsed;
}

function timestamp(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value < 100_000_000_000 ? value * 1000 : value;
  }
  if (typeof value === "string") {
    const asNumber = Number(value);
    if (Number.isFinite(asNumber)) {
      return asNumber < 100_000_000_000 ? asNumber * 1000 : asNumber;
    }
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function requiredTimestamp(value: unknown): number {
  const parsed = timestamp(value);
  if (parsed === undefined) throw new Error("Exness deal is missing a valid event_time");
  return parsed;
}

function firstValue(record: ExnessRecord, fields: string[]): unknown {
  for (const field of fields) {
    if (record[field] !== undefined && record[field] !== null) return record[field];
  }
  return undefined;
}

function baseUrl(value: string): string {
  const url = new URL(value);
  const hostname = url.hostname.toLowerCase();
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    !(hostname === "exness.com" ||
      hostname.endsWith(".exness.com") ||
      hostname === "exness-api.com" ||
      hostname.endsWith(".exness-api.com"))
  ) {
    throw new Error("Exness API hosts must be HTTPS Exness domains copied from Key Management");
  }
  return url.origin;
}

function loadSigningKey(textValue: string) {
  const input = textValue.trim();
  let key;

  if (input.startsWith("-----BEGIN PRIVATE KEY-----")) {
    key = createPrivateKey(input);
  } else {
    if (!/^[0-9a-fA-F]{128}$/.test(input)) {
      throw new Error("The Exness private key must be 128 hex characters or unencrypted PKCS#8 PEM");
    }
    const raw = Buffer.from(input, "hex");
    key = createPrivateKey({
      key: Buffer.concat([
        Buffer.from("302e020100300506032b657004220420", "hex"),
        raw.subarray(0, 32),
      ]),
      format: "der",
      type: "pkcs8",
    });

    const publicKey = createPublicKey(key).export({ format: "jwk" });
    if (!Buffer.from(publicKey.x ?? "", "base64url").equals(raw.subarray(32))) {
      throw new Error("The Exness private key public half does not match its seed");
    }
  }

  if (key.asymmetricKeyType !== "ed25519") {
    throw new Error("The Exness private key must use Ed25519");
  }
  return key;
}

function signGetRequest(
  apiKey: string,
  privateKey: ReturnType<typeof loadSigningKey>,
  path: string,
): HeadersInit {
  const timestamp = Date.now();
  const bodyHash = createHash("sha256").update("").digest("base64url");
  const payload = Buffer.from(
    JSON.stringify(
      buildSignedGetPayload({
        apiKey,
        timestamp,
        path,
        bodyHash,
      }),
    ),
    "utf8",
  );

  return {
    "EXN-API-KEY": apiKey,
    "EXN-IDEMPOTENCY-KEY": "",
    "EXN-TIMESTAMP": String(timestamp),
    "EXN-SIGN-VERSION": "1",
    "EXN-DATA": payload.toString("base64url"),
    "EXN-SIGN": sign(null, payload, privateKey).toString("base64url"),
    "User-Agent": "ArkIntelligence/0.1.0",
    Accept: "application/json",
  };
}

async function getJson<T>(
  operation: string,
  host: string,
  path: string,
  apiKey: string,
  privateKey: ReturnType<typeof loadSigningKey>,
): Promise<T> {
  const response = await fetch(`${host}${path}`, {
    method: "GET",
    headers: signGetRequest(apiKey, privateKey, path),
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });

  const body = await response.text();
  const contentType = response.headers.get("content-type") ?? "unknown content type";
  let parsed: unknown;
  try {
    parsed = body ? JSON.parse(body) : {};
  } catch {
    if (!response.ok) {
      const plainText =
        !contentType.toLowerCase().includes("json") && !body.includes("<")
          ? body.trim().replace(/\s+/g, " ").slice(0, 160)
          : undefined;
      throw new Error(
        formatExnessHttpError({
          operation,
          status: response.status,
          contentType,
          plainText,
        }),
      );
    }
    throw new Error(
      `Exness ${operation} returned an unreadable response (HTTP ${response.status}, ${contentType})`,
    );
  }

  if (!response.ok) {
    throw new Error(
      formatExnessHttpError({
        operation,
        status: response.status,
        contentType,
        parsed,
      }),
    );
  }
  return parsed as T;
}

async function discoverAccessPoint(
  credentials: ExnessCredentials,
  privateKey: ReturnType<typeof loadSigningKey>,
): Promise<string> {
  const gateway = baseUrl(credentials.discoveryBaseUrl);
  const path = `/v1/trading/access-point?account_id=${encodeURIComponent(credentials.accountId)}`;
  const result = await getJson<unknown>(
    "access-point discovery",
    gateway,
    path,
    credentials.apiKey,
    privateKey,
  );
  if (!isRecord(result) || typeof result.access_point !== "string") {
    throw new Error("Exness access-point discovery did not return an access_point");
  }
  return baseUrl(result.access_point);
}

function limitsForHistory(response: unknown): { ageDays: number; rangeDays: number } {
  if (!isRecord(response) || !isRecord(response.limits) || !isRecord(response.limits.rest)) {
    throw new Error("Exness did not return REST limits required for deal-history sync");
  }
  const methods = response.limits.rest.methods;
  if (!Array.isArray(methods)) {
    throw new Error("Exness did not return operation limits for deal-history sync");
  }
  const method = methods.find(
    (item) =>
      isRecord(item) &&
      (item.api_operation_id === "getDealsHistory" ||
        (typeof item.path === "string" &&
          item.path.includes("/history/accounts/") &&
          item.path.endsWith("/deals"))),
  );
  if (!isRecord(method) || !isRecord(method.limits)) {
    throw new Error("Exness did not provide history age and range limits for this API key");
  }
  const ageDays = finiteNumber(method.limits.history_age_days);
  const rangeDays = finiteNumber(method.limits.history_range_days);
  if (!ageDays || ageDays <= 0 || !rangeDays || rangeDays <= 0) {
    throw new Error("Exness returned invalid history age or range limits");
  }
  return { ageDays, rangeDays };
}

function dealsFromResponse(response: unknown): { deals: ExnessRecord[]; nextCursor?: string } {
  if (Array.isArray(response)) {
    if (response.some((item) => !isRecord(item))) {
      throw new Error("Exness returned a malformed deal record");
    }
    return { deals: response };
  }
  if (!isRecord(response)) throw new Error("Exness deal-history response has an invalid shape");

  const rawDeals = firstValue(response, ["deals", "items", "data"]);
  if (!Array.isArray(rawDeals)) {
    throw new Error("Exness deal-history response did not contain a deals array");
  }
  const deals: ExnessRecord[] = [];
  for (const value of rawDeals) {
    if (!isRecord(value)) throw new Error("Exness returned a malformed deal record");
    deals.push(isRecord(value.deal) ? value.deal : value);
  }
  const nextCursor = text(firstValue(response, ["next_cursor", "nextCursor"]));
  return { deals, nextCursor };
}

function directionOf(deal: ExnessRecord): "BUY" | "SELL" | undefined {
  const directions = [
    deal.side,
    deal.direction,
    deal.position_side,
    deal.position_type,
    deal.order_type,
    deal.trade_type,
  ]
    .map(text)
    .filter((value): value is string => value !== undefined)
    .map((value) => value.toLowerCase());
  if (directions.some((value) => value.includes("buy") || value === "long")) {
    return "BUY";
  }
  if (directions.some((value) => value.includes("sell") || value === "short")) {
    return "SELL";
  }
  return undefined;
}

function positionIdOf(deal: ExnessRecord, accountId: string): string | undefined {
  const positionId = text(firstValue(deal, ["position_id", "positionId"]));
  return positionId ? `${accountId}:${positionId}` : undefined;
}

function eventTypeOf(deal: ExnessRecord): string {
  const values = ["deal_type", "entry_type", "operation", "action", "type"]
    .map((field) => text(deal[field])?.toLowerCase())
    .filter((value): value is string => value !== undefined);
  return (
    values.find((value) =>
      ["open", "close", "balance", "deposit", "withdraw"].some((kind) =>
        value.includes(kind),
      ),
    ) ??
    values[0] ??
    ""
  );
}

function mapDeal(deal: ExnessRecord, accountId: string): {
  openDeal?: OpenDeal;
  trade?: ImportedTrade;
} {
  const eventType = eventTypeOf(deal);
  const rawId = text(firstValue(deal, ["deal_id", "id", "ticket"]));
  if (!rawId) throw new Error("Exness returned a deal without a deal ID");
  const id = `${accountId}:${rawId}`;
  const eventTime = requiredTimestamp(
    firstValue(deal, ["event_time", "time", "timestamp"]),
  );
  const symbol =
    text(firstValue(deal, ["instrument", "symbol"])) ?? "UNKNOWN";
  const positionId = positionIdOf(deal, accountId);
  const side = directionOf(deal);

  if (eventType === "open" || eventType.includes("open")) {
    if (!positionId || !side) {
      throw new Error(`Exness open deal ${id} is missing its position ID or buy/sell direction`);
    }
    if (symbol === "UNKNOWN") throw new Error(`Exness open deal ${id} is missing its instrument`);
    return {
      openDeal: {
        dealId: id,
        positionId,
        symbol,
        type: side,
        lots: requiredNumber(firstValue(deal, ["volume", "lots"]), "volume"),
        openPrice: requiredNumber(firstValue(deal, ["price", "open_price"]), "price"),
        openTime: eventTime,
        ...(finiteNumber(firstValue(deal, ["stop_loss", "stopLoss"])) !== undefined
          ? { stopLoss: finiteNumber(firstValue(deal, ["stop_loss", "stopLoss"])) }
          : {}),
        ...(finiteNumber(firstValue(deal, ["take_profit", "takeProfit"])) !== undefined
          ? { takeProfit: finiteNumber(firstValue(deal, ["take_profit", "takeProfit"])) }
          : {}),
      },
    };
  }

  if (
    eventType.includes("balance") ||
    eventType.includes("deposit") ||
    eventType.includes("withdraw")
  ) {
    const amount = requiredNumber(
      firstValue(deal, ["profit", "amount", "balance"]),
      "balance amount",
    );
    const isDeposit = amount >= 0;
    return {
      trade: {
        ticket: `exness:${id}`,
        symbol: "BALANCE",
        type: isDeposit ? "DEPOSIT" : "WITHDRAWAL",
        lots: 0,
        openPrice: 0,
        closePrice: 0,
        openTime: eventTime,
        closeTime: eventTime,
        profit: amount,
        commission: finiteNumber(deal.commission) ?? 0,
        swap: finiteNumber(deal.swap) ?? 0,
        isDeposit,
      },
    };
  }

  if (eventType === "close" || eventType.includes("close")) {
    if (!side) throw new Error(`Exness close deal ${id} is missing its buy/sell direction`);
    if (symbol === "UNKNOWN") throw new Error(`Exness close deal ${id} is missing its instrument`);
    const closePrice = requiredNumber(firstValue(deal, ["price", "close_price"]), "price");
    return {
      trade: {
        ticket: `exness:${id}`,
        ...(positionId ? { positionId } : {}),
        symbol,
        type: side,
        lots: requiredNumber(firstValue(deal, ["volume", "lots"]), "volume"),
        openPrice: finiteNumber(deal.open_price) ?? closePrice,
        closePrice,
        openTime: timestamp(firstValue(deal, ["open_time", "position_open_time"])) ?? eventTime,
        closeTime: eventTime,
        profit: requiredNumber(deal.profit, "profit"),
        commission: finiteNumber(deal.commission) ?? 0,
        swap: finiteNumber(deal.swap) ?? 0,
        ...(finiteNumber(firstValue(deal, ["stop_loss", "stopLoss"])) !== undefined
          ? { stopLoss: finiteNumber(firstValue(deal, ["stop_loss", "stopLoss"])) }
          : {}),
        ...(finiteNumber(firstValue(deal, ["take_profit", "takeProfit"])) !== undefined
          ? { takeProfit: finiteNumber(firstValue(deal, ["take_profit", "takeProfit"])) }
          : {}),
        closeReason: text(firstValue(deal, ["close_reason", "reason"])) ?? "",
      },
    };
  }

  return {};
}

async function fetchDeals(
  credentials: ExnessCredentials,
  privateKey: ReturnType<typeof loadSigningKey>,
  accessPoint: string,
  lastSynced?: number,
  accountCreateDate?: number,
): Promise<DealResult> {
  const limitsPath = `/v1/configuration/accounts/${encodeURIComponent(credentials.accountId)}/limits`;
  const limitsResponse = await getJson<unknown>(
    "history limits",
    accessPoint,
    limitsPath,
    credentials.apiKey,
    privateKey,
  );
  const { ageDays, rangeDays } = limitsForHistory(limitsResponse);
  const now = Date.now();
  const earliest = Math.max(
    now - ageDays * DAY_MS,
    accountCreateDate ?? Number.NEGATIVE_INFINITY,
  );
  const requestedStart = lastSynced
    ? Math.max(lastSynced - 5 * 60_000, earliest)
    : earliest;
  if (requestedStart >= now) {
    return { openDeals: [], trades: [] };
  }
  const rangeSize = rangeDays * DAY_MS;
  const rangeCount = Math.ceil((now - requestedStart) / rangeSize);
  if (rangeCount > MAX_RANGE_REQUESTS) {
    throw new Error("Exness history limits require too many requests for one sync; narrow the account history in Exness");
  }

  const result: DealResult = { openDeals: [], trades: [] };
  let start = requestedStart;
  while (start < now) {
    const end = Math.min(now, start + rangeSize);
    let cursor: string | undefined;
    let pageCount = 0;
    do {
      const query = cursor
        ? `?cursor=${encodeURIComponent(cursor)}&limit=${PAGE_SIZE}`
        : buildDealHistoryRangeQuery(start, end, PAGE_SIZE);
      const path = `/v1/history/accounts/${encodeURIComponent(credentials.accountId)}/deals${query}`;
      const response = await getJson<unknown>(
        "deal history",
        accessPoint,
        path,
        credentials.apiKey,
        privateKey,
      );
      const page = dealsFromResponse(response);
      for (const deal of page.deals) {
        const mapped = mapDeal(deal, credentials.accountId);
        if (mapped.openDeal) result.openDeals.push(mapped.openDeal);
        if (mapped.trade) result.trades.push(mapped.trade);
      }

      cursor = page.nextCursor;
      pageCount++;
      if (cursor && pageCount >= MAX_PAGES_PER_RANGE) {
        throw new Error("Exness returned more than 10,000 deals in one history range; reduce the history range and retry");
      }
    } while (cursor);
    start = end;
  }

  return result;
}

async function getAccount(
  credentials: ExnessCredentials,
  privateKey: ReturnType<typeof loadSigningKey>,
  accessPoint: string,
): Promise<{ currency?: string; createDate?: number }> {
  const path = `/v1/configuration/accounts/${encodeURIComponent(credentials.accountId)}/account`;
  const result = await getJson<unknown>(
    "account metadata",
    accessPoint,
    path,
    credentials.apiKey,
    privateKey,
  );
  if (!isRecord(result)) return {};
  const createDateText = text(result.create_date);
  const createDate = createDateText ? Date.parse(createDateText) : NaN;
  return {
    ...(typeof text(result.currency) === "string"
      ? { currency: text(result.currency) }
      : {}),
    ...(Number.isFinite(createDate) ? { createDate } : {}),
  };
}

async function storeDeals(
  ctx: ActionCtx,
  userId: UserId,
  brokerAccountId: Id<"broker_accounts">,
  deals: DealResult,
) {
  let insertedTrades = 0;
  const total = Math.max(deals.openDeals.length, deals.trades.length);
  for (let offset = 0; offset < total; offset += BATCH_SIZE) {
    const result = await ctx.runMutation(internal.exness.storeDeals, {
      userId,
      brokerAccountId,
      openDeals: deals.openDeals.slice(offset, offset + BATCH_SIZE),
      trades: deals.trades.slice(offset, offset + BATCH_SIZE),
    });
    insertedTrades += result.insertedTrades;
  }
  return insertedTrades;
}

async function syncWithCredentials(
  ctx: ActionCtx,
  userId: UserId,
  brokerAccountId: Id<"broker_accounts">,
  credentials: ExnessCredentials,
  accessPoint: string | undefined,
  lastSynced: number | undefined,
) {
  const privateKey = loadSigningKey(credentials.privateKey);
  const resolvedAccessPoint =
    accessPoint ?? (await discoverAccessPoint(credentials, privateKey));
  const accountInfo = await getAccount(
    credentials,
    privateKey,
    resolvedAccessPoint,
  );
  const deals = await fetchDeals(
    credentials,
    privateKey,
    resolvedAccessPoint,
    lastSynced,
    accountInfo.createDate,
  );
  const insertedTrades = await storeDeals(ctx, userId, brokerAccountId, deals);

  return {
    accessPoint: resolvedAccessPoint,
    accountCurrency: accountInfo.currency,
    insertedTrades,
    lastSynced: Date.now(),
    accountId: credentials.accountId,
  };
}

export const connectExness = action({
  args: {
    brokerAccountId: v.id("broker_accounts"),
    apiKey: v.string(),
    privateKey: v.string(),
    accountId: v.string(),
    discoveryBaseUrl: v.string(),
    confirmSourceReplacement: v.boolean(),
  },
  handler: async (ctx, args) => {
    const userId = await getActionUserId(ctx);
    if (!userId) throw new Error("Authentication required");
    const account = await ctx.runQuery(internal.brokerAccounts.getOwned, {
      userId,
      brokerAccountId: args.brokerAccountId,
    });
    if (!account) throw new Error("Broker account not found");

    const credentials: ExnessCredentials = {
      apiKey: args.apiKey.trim(),
      privateKey: args.privateKey.trim(),
      accountId: args.accountId.trim(),
      discoveryBaseUrl: args.discoveryBaseUrl.trim(),
    };
    if (
      !credentials.apiKey ||
      !credentials.privateKey ||
      !credentials.accountId ||
      !credentials.discoveryBaseUrl
    ) {
      throw new Error("All Exness API fields are required");
    }
    if (
      credentials.apiKey.length > 512 ||
      credentials.privateKey.length > 4096 ||
      credentials.accountId.length > 20
    ) {
      throw new Error("One or more Exness API fields exceed the allowed length");
    }

    const signingKey = loadSigningKey(credentials.privateKey);
    const accessPoint = await discoverAccessPoint(credentials, signingKey);
    const accountInfo = await getAccount(credentials, signingKey, accessPoint);
    const deals = await fetchDeals(
      credentials,
      signingKey,
      accessPoint,
      undefined,
      accountInfo.createDate,
    );

    const sourceChanged =
      account.source !== "exness-api" ||
      account.externalAccountId !== credentials.accountId;
    if (sourceChanged && !args.confirmSourceReplacement) {
      throw new Error("Confirm source replacement before replacing this account's history");
    }
    let sourceActivated = false;
    try {
      if (sourceChanged) {
        await ctx.runMutation(internal.brokerAccounts.activateSource, {
          userId,
          brokerAccountId: account._id,
          source: "exness-api",
          externalAccountId: credentials.accountId,
          includeAllHistory: true,
        });
        sourceActivated = true;
      }

      const encrypted = encryptCredentials(credentials);
      const lastSynced = Date.now();
      await ctx.runMutation(internal.exness.saveConnection, {
        userId,
        brokerAccountId: account._id,
        accountId: credentials.accountId,
        ...encrypted,
        accessPoint,
        ...(accountInfo.currency ? { accountCurrency: accountInfo.currency } : {}),
        lastSynced,
      });
      const insertedTrades = await storeDeals(
        ctx,
        userId,
        account._id,
        deals,
      );
      await ctx.runMutation(internal.exness.updateLastSynced, {
        userId,
        brokerAccountId: account._id,
        lastSynced,
        ...(accountInfo.currency ? { accountCurrency: accountInfo.currency } : {}),
      });
      return {
        success: true,
        accountId: credentials.accountId,
        ...(accountInfo.currency ? { accountCurrency: accountInfo.currency } : {}),
        tradesCount: insertedTrades,
        lastSynced,
      };
    } catch (error) {
      if (sourceActivated) {
        await ctx.runMutation(internal.exness.markSyncError, {
          userId,
          brokerAccountId: account._id,
          message: error instanceof Error ? error.message : "Exness sync failed",
        });
      }
      throw error;
    }
  },
});

export const syncExnessTrades = action({
  args: { brokerAccountId: v.id("broker_accounts") },
  handler: async (ctx, args): Promise<ExnessSyncResult> => {
    const userId = await getActionUserId(ctx);
    if (!userId) throw new Error("Authentication required");
    const stored: StoredExnessConnection | null = await ctx.runQuery(
      internal.exness.getStoredConnection,
      { userId, brokerAccountId: args.brokerAccountId },
    );
    if (!stored?.isConnected || !stored.encryptedCredentials) {
      throw new Error("No active Exness API connection exists for this account");
    }
    return syncStoredConnection(ctx, userId, args.brokerAccountId, stored);
  },
});

async function syncStoredConnection(
  ctx: ActionCtx,
  userId: UserId,
  brokerAccountId: Id<"broker_accounts">,
  stored: {
    encryptedCredentials: string;
    iv: string;
    authTag: string;
    accessPoint: string;
    lastSynced: number;
  },
): Promise<ExnessSyncResult> {
  try {
    const credentials = decryptCredentials(stored);
    const result = await syncWithCredentials(
      ctx,
      userId,
      brokerAccountId,
      credentials,
      stored.accessPoint,
      stored.lastSynced,
    );
    await ctx.runMutation(internal.exness.updateLastSynced, {
      userId,
      brokerAccountId,
      lastSynced: result.lastSynced,
      ...(result.accountCurrency ? { accountCurrency: result.accountCurrency } : {}),
    });
    return {
      success: true,
      tradesCount: result.insertedTrades,
      lastSynced: result.lastSynced,
    };
  } catch (error) {
    await ctx.runMutation(internal.exness.markSyncError, {
      userId,
      brokerAccountId,
      message: error instanceof Error ? error.message : "Exness sync failed",
    });
    throw error;
  }
}

export const syncAllExness = internalAction({
  args: {},
  handler: async (ctx) => {
    const connections = await ctx.runQuery(
      internal.exness.getConnectedConnections,
      {},
    );
    let synced = 0;
    let failed = 0;
    for (const connection of connections) {
      if (!connection.brokerAccountId || !connection.encryptedCredentials) continue;
      try {
        await syncStoredConnection(
          ctx,
          connection.userId,
          connection.brokerAccountId,
          connection,
        );
        synced++;
      } catch (error) {
        failed++;
        console.error(
          "[exness-sync] Scheduled account sync failed:",
          error instanceof Error ? error.message : "unknown error",
        );
      }
    }
    return { synced, failed };
  },
});
