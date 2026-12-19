import { ConvexHttpClient } from "convex/browser";
import { NextResponse } from "next/server";
import { api } from "../../../../../convex/_generated/api";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 256 * 1024;
const MAX_TRADES_PER_BATCH = 100;
const TRADE_TYPES = new Set(["BUY", "SELL", "DEPOSIT", "WITHDRAWAL"]);

type TerminalTrade = {
  ticket: number;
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
  isDeposit: boolean;
  stopLoss: number;
  takeProfit: number;
  closeReason: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function bearerToken(request: Request) {
  const value = request.headers.get("authorization");
  const match = value?.match(/^Bearer\s+([^\s]+)$/i);
  return match?.[1] && match[1].length <= 128 ? match[1] : null;
}

function parseTrades(value: unknown): TerminalTrade[] | null {
  if (!Array.isArray(value) || value.length > MAX_TRADES_PER_BATCH) return null;
  const trades: TerminalTrade[] = [];
  for (const item of value) {
    if (!isRecord(item)) return null;
    if (
      typeof item.ticket !== "number" ||
      !Number.isSafeInteger(item.ticket) ||
      item.ticket <= 0 ||
      typeof item.symbol !== "string" ||
      item.symbol.length > 32 ||
      typeof item.type !== "string" ||
      !TRADE_TYPES.has(item.type) ||
      typeof item.isDeposit !== "boolean" ||
      typeof item.closeReason !== "string" ||
      item.closeReason.length > 32
    ) {
      return null;
    }

    const numberFields = [
      "lots",
      "openPrice",
      "closePrice",
      "openTime",
      "closeTime",
      "profit",
      "commission",
      "swap",
      "stopLoss",
      "takeProfit",
    ] as const;
    if (
      numberFields.some(
        (field) =>
          typeof item[field] !== "number" || !Number.isFinite(item[field]),
      )
    ) {
      return null;
    }

    trades.push({
      ticket: item.ticket,
      symbol: item.symbol,
      type: item.type as TerminalTrade["type"],
      lots: item.lots as number,
      openPrice: item.openPrice as number,
      closePrice: item.closePrice as number,
      openTime: item.openTime as number,
      closeTime: item.closeTime as number,
      profit: item.profit as number,
      commission: item.commission as number,
      swap: item.swap as number,
      isDeposit: item.isDeposit,
      stopLoss: item.stopLoss as number,
      takeProfit: item.takeProfit as number,
      closeReason: item.closeReason,
    });
  }
  return trades;
}

function getClient() {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!convexUrl) throw new Error("Convex is not configured");
  return new ConvexHttpClient(convexUrl);
}

export async function GET(request: Request) {
  const syncToken = bearerToken(request);
  if (!syncToken) {
    return NextResponse.json({ error: "Bearer token required" }, { status: 401 });
  }
  try {
    const result = await getClient().action(api.mt5Actions.pollMT5Update, {
      syncToken,
    });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const unauthorized = message.includes("Unauthorized");
    if (!unauthorized) {
      console.error("[mt5-sync] Poll request failed:", message);
    }
    return NextResponse.json(
      { error: unauthorized ? "Unauthorized" : "MT5 update check failed" },
      { status: unauthorized ? 401 : 502 },
    );
  }
}

export async function POST(request: Request) {
  const syncToken = bearerToken(request);
  if (!syncToken) {
    return NextResponse.json({ error: "Bearer token required" }, { status: 401 });
  }
  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Request body is too large" }, { status: 413 });
  }

  let payload: unknown;
  try {
    const body = await request.text();
    if (Buffer.byteLength(body, "utf8") > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "Request body is too large" }, { status: 413 });
    }
    payload = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "Request body must be valid JSON" }, { status: 400 });
  }
  if (!isRecord(payload)) {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const trades = parseTrades(payload.trades);
  if (
    !Number.isSafeInteger(payload.requestId) ||
    (payload.requestId as number) < 1 ||
    typeof payload.serverName !== "string" ||
    payload.serverName.length === 0 ||
    payload.serverName.length > 128 ||
    typeof payload.accountLogin !== "string" ||
    !/^\d{1,20}$/.test(payload.accountLogin) ||
    typeof payload.isFinalBatch !== "boolean" ||
    trades === null
  ) {
    return NextResponse.json({ error: "Invalid MT5 update batch" }, { status: 400 });
  }

  try {
    const result = await getClient().action(api.mt5Actions.uploadMT5Batch, {
      syncToken,
      requestId: payload.requestId as number,
      serverName: payload.serverName,
      accountLogin: payload.accountLogin,
      trades,
      isFinalBatch: payload.isFinalBatch,
    });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const unauthorized = message.includes("Unauthorized");
    if (!unauthorized) {
      console.error("[mt5-sync] Upload failed:", message);
    }
    return NextResponse.json(
      {
        error: unauthorized
          ? "Unauthorized"
          : message.includes("no longer active")
            ? "MT5 update is no longer active"
            : "Failed to save MT5 history",
      },
      { status: unauthorized ? 401 : 502 },
    );
  }
}
