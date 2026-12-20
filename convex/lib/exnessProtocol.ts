type ExnessRecord = Record<string, unknown>;

function isRecord(value: unknown): value is ExnessRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" || typeof value === "number"
    ? String(value)
    : undefined;
}

function firstValue(record: ExnessRecord, fields: string[]): unknown {
  for (const field of fields) {
    if (record[field] !== undefined && record[field] !== null) return record[field];
  }
  return undefined;
}

export type ExnessSignedPayload = {
  api_key: string;
  idempotency_key: string;
  timestamp: number;
  sign_version: 1;
  method: "GET";
  path: string;
  body_hash: string;
};

/**
 * Builds the canonical JSON payload for EXN-DATA and Ed25519 EXN-SIGN.
 *
 * Exness verifies the raw UTF-8 JSON bytes and requires `path` to include the
 * exact query string sent on the wire (omitting it fails with code 1001 "path
 * mismatch"; signing base64url(EXN-DATA) fails with code 1001 "signature
 * verification failed").
 */
export function buildSignedGetPayload(params: {
  apiKey: string;
  timestamp: number;
  path: string;
  bodyHash: string;
}): ExnessSignedPayload {
  return {
    api_key: params.apiKey,
    idempotency_key: "",
    timestamp: params.timestamp,
    sign_version: 1,
    method: "GET",
    path: params.path,
    body_hash: params.bodyHash,
  };
}

export function buildDealHistoryRangeQuery(
  from: number,
  to: number,
  limit: number,
): string {
  const fromIso = encodeURIComponent(new Date(from).toISOString());
  const toIso = encodeURIComponent(new Date(to).toISOString());
  return `?from=${fromIso}&to=${toIso}&limit=${limit}`;
}

function errorSource(parsed: unknown): ExnessRecord | undefined {
  if (!isRecord(parsed)) return undefined;
  return isRecord(parsed.error) ? parsed.error : parsed;
}

function remediationHint(
  code: string | undefined,
  label: string | undefined,
  description: string | undefined,
): string | undefined {
  const combined = `${label ?? ""} ${description ?? ""}`.toLowerCase();
  if (code === "1002" || combined.includes("auth_permission_denied")) {
    return combined.includes("scope")
      ? "Create a Trading API key with read-only account/history scopes (not Partnership/Transfers) in Exness Key Management."
      : "Verify this key is authorized for the account and required scopes in Exness Key Management.";
  }
  if (code === "1000" || combined.includes("auth_invalid_api_key")) {
    return "Check that the full active Trading API key ID (exnsk-...) was copied with no missing characters.";
  }
  if (code === "3004" || combined.includes("invalid_time_range")) {
    return "Send from/to as ISO-8601 UTC date-times and keep them inside Exness's allowed history age and range.";
  }
  return undefined;
}

export function formatExnessHttpError(params: {
  operation: string;
  status: number;
  contentType: string;
  parsed?: unknown;
  plainText?: string;
}): string {
  const { operation, status, contentType, parsed, plainText } = params;
  if (parsed === undefined) {
    return `Exness ${operation} failed (HTTP ${status}, ${contentType})${plainText ? `: ${plainText}` : ""}`;
  }

  const source = errorSource(parsed);
  const code = source
    ? (text(source.code) ?? (isRecord(parsed) ? text(parsed.code) : undefined))
    : undefined;
  const label = source
    ? text(firstValue(source, ["error_message", "error"]))
    : undefined;
  const description = source
    ? text(firstValue(source, ["description", "message"]))
    : undefined;
  const parts: string[] = [];
  if (label) parts.push(label);
  if (description && description.toLowerCase() !== label?.toLowerCase()) {
    parts.push(description);
  }
  const detail = parts.length > 0 ? parts.join(" — ") : "request denied";
  const hint = remediationHint(code, label, description);
  const header = `Exness ${operation} failed (HTTP ${status}, ${contentType}${code ? `, code ${code}` : ""})`;
  return hint ? `${header}: ${detail}. ${hint}` : `${header}: ${detail}`;
}
