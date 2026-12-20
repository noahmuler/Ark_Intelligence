#!/usr/bin/env node
/**
 * Read-only diagnostic probe for Exness Trading API access-point discovery.
 *
 * Reproduces convex/exnessActions.ts verbatim (baseUrl, loadSigningKey,
 * signGetRequest, GET /v1/trading/access-point?account_id=...) using
 * environment variables so credentials never touch source control or chat.
 *
 * Required env vars:
 *   EXNESS_API_KEY          Public Trading API key ID
 *   EXNESS_PRIVATE_KEY      128-char hex seed+pub OR unencrypted PKCS#8 PEM
 *                           (alternatively set EXNESS_PRIVATE_KEY_FILE)
 *   EXNESS_ACCOUNT_ID       Numeric trading account ID
 *   EXNESS_GATEWAY_URL      HTTPS Exness gateway origin from Key Management
 *
 * Optional flags:
 *   --probe-path-variants   If discovery returns 401/403, also test signing
 *                           without query string and signing base64url(data)
 *                           to isolate canonicalization mismatches.
 *   --self-test             Run offline checks with an ephemeral test key.
 */

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign,
} from "node:crypto";
import { readFileSync } from "node:fs";

const SAFE_RESPONSE_HEADERS = new Set([
  "content-type",
  "content-length",
  "date",
  "server",
  "via",
  "cf-ray",
  "cf-cache-status",
  "x-request-id",
  "x-trace-id",
  "x-correlation-id",
  "x-amzn-requestid",
  "x-amz-cf-id",
  "x-envoy-upstream-service-time",
  "retry-after",
  "www-authenticate",
  "x-ratelimit-limit",
  "x-ratelimit-remaining",
  "x-ratelimit-reset",
]);

const REDACT_KEY_RE =
  /secret|token|signature|private|password|credential|authorization|cookie|api_?key/i;

function isRecord(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function maskSuffix(value) {
  const s = String(value);
  return s.length <= 4 ? "••••" : `••••${s.slice(-4)}`;
}

function describeApiKey(apiKey) {
  const prefixMatch = /^([a-zA-Z]{2,10}[-_])/.exec(apiKey);
  return {
    prefix: prefixMatch ? prefixMatch[1] : "(none)",
    length: apiKey.length,
    hadOuterWhitespace: apiKey !== apiKey.trim(),
    hasInnerWhitespace: /\s/.test(apiKey.trim()),
  };
}

function redactValue(value, key = "") {
  if (key && REDACT_KEY_RE.test(key)) {
    return "<REDACTED>";
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item));
  }
  if (isRecord(value)) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = redactValue(v, k);
    }
    return out;
  }
  if (typeof value === "string") {
    const apiKey = process.env.EXNESS_API_KEY?.trim();
    const accountId = process.env.EXNESS_ACCOUNT_ID?.trim();
    let result = value;
    if (apiKey && apiKey.length >= 6 && result.includes(apiKey)) {
      result = result.replaceAll(apiKey, "<REDACTED_API_KEY>");
    }
    if (accountId && accountId.length >= 5 && result.includes(accountId)) {
      result = result.replaceAll(accountId, maskSuffix(accountId));
    }
    return result;
  }
  return value;
}

function baseUrl(value) {
  const url = new URL(value);
  const hostname = url.hostname.toLowerCase();
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    !(
      hostname === "exness.com" ||
      hostname.endsWith(".exness.com") ||
      hostname === "exness-api.com" ||
      hostname.endsWith(".exness-api.com")
    )
  ) {
    throw new Error(
      "Exness API hosts must be HTTPS Exness domains copied from Key Management",
    );
  }
  return url.origin;
}

function loadSigningKey(textValue) {
  const input = textValue.trim();
  let key;
  let format;

  if (input.startsWith("-----BEGIN PRIVATE KEY-----")) {
    format = "pkcs8-pem";
    key = createPrivateKey(input);
  } else {
    if (!/^[0-9a-fA-F]{128}$/.test(input)) {
      throw new Error(
        `Private key format invalid (length ${input.length}; expected 128 hex chars or unencrypted PKCS#8 PEM)`,
      );
    }
    format = "128-hex";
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
    throw new Error(`Expected Ed25519 private key, got ${key.asymmetricKeyType}`);
  }
  return { key, format };
}

function buildSignedHeaders(apiKey, privateKey, signedPath, mode = "production") {
  const timestamp = Date.now();
  const bodyHash = createHash("sha256").update("").digest("base64url");
  const payloadObj = {
    api_key: apiKey,
    idempotency_key: "",
    timestamp,
    sign_version: 1,
    method: "GET",
    path: signedPath,
    body_hash: bodyHash,
  };
  const payload = Buffer.from(JSON.stringify(payloadObj), "utf8");
  const encodedData = payload.toString("base64url");
  const bytesToSign =
    mode === "sign-base64url" ? Buffer.from(encodedData, "utf8") : payload;

  return {
    timestamp,
    bodyHash,
    headers: {
      "EXN-API-KEY": apiKey,
      "EXN-IDEMPOTENCY-KEY": "",
      "EXN-TIMESTAMP": String(timestamp),
      "EXN-SIGN-VERSION": "1",
      "EXN-DATA": encodedData,
      "EXN-SIGN": sign(null, bytesToSign, privateKey).toString("base64url"),
      "User-Agent": "ArkIntelligence/0.1.0",
      Accept: "application/json",
    },
  };
}

function extractSafeHeaders(headers) {
  const out = {};
  for (const [k, v] of headers.entries()) {
    if (SAFE_RESPONSE_HEADERS.has(k.toLowerCase())) {
      out[k.toLowerCase()] = v;
    }
  }
  return out;
}

function parseRedactedBody(body, contentType) {
  if (!body) return "(empty)";
  try {
    return redactValue(JSON.parse(body));
  } catch {
    if (!contentType.toLowerCase().includes("json") && !body.includes("<")) {
      return redactValue(body.trim().replace(/\s+/g, " ").slice(0, 300));
    }
    return `(non-JSON body, ${body.length} bytes, content-type: ${contentType})`;
  }
}

async function probeEndpoint({
  label,
  host,
  requestPath,
  signedPath,
  signMode,
  apiKey,
  privateKey,
  fetchImpl = fetch,
}) {
  const signed = buildSignedHeaders(apiKey, privateKey, signedPath, signMode);
  const startedAt = Date.now();
  const response = await fetchImpl(`${host}${requestPath}`, {
    method: "GET",
    headers: signed.headers,
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  const elapsedMs = Date.now() - startedAt;
  const rawBody = await response.text();
  const safeHeaders = extractSafeHeaders(response.headers);
  const serverDateMs = safeHeaders.date ? Date.parse(safeHeaders.date) : NaN;
  const clockSkewMs = Number.isFinite(serverDateMs)
    ? signed.timestamp - serverDateMs
    : null;
  const contentType = safeHeaders["content-type"] ?? "unknown";
  const redactedBody = parseRedactedBody(rawBody, contentType);
  const redirectLocation = response.headers.get("location");

  console.log(`\n=== ${label} ===`);
  console.log(
    JSON.stringify(
      {
        host,
        requestPathShape: requestPath.replace(
          /account_id=[^&]+|\/accounts\/[^/]+/,
          (m) => (m.startsWith("account_id=") ? "account_id=<MASKED>" : "/accounts/<MASKED>"),
        ),
        signedPathMatchesRequestPath: signedPath === requestPath,
        signMode,
        httpStatus: response.status,
        statusText: response.statusText,
        elapsedMs,
        clockSkewMs,
        ...(redirectLocation ? { redirectLocation: redactValue(redirectLocation) } : {}),
        headers: safeHeaders,
        body: redactedBody,
      },
      null,
      2,
    ),
  );

  return { ok: response.ok, status: response.status, rawBody, parsed: safeJsonParse(rawBody) };
}

function safeJsonParse(raw) {
  try {
    return raw ? JSON.parse(raw) : {};
  } catch {
    return null;
  }
}

async function runSelfTest() {
  const { privateKey: keyObj } = generateKeyPairSync("ed25519");
  const pem = keyObj.export({ format: "pem", type: "pkcs8" }).toString();
  const loaded = loadSigningKey(pem);
  const sampleHost = baseUrl("https://api.exness.com");
  const signed = buildSignedHeaders(
    "exnsk_test_secret_value",
    loaded.key,
    "/v1/trading/access-point?account_id=12345678",
    "production",
  );
  if (!signed.headers["EXN-SIGN"] || !signed.headers["EXN-DATA"]) {
    throw new Error("Self-test failed: missing signature headers");
  }
  const redacted = redactValue({
    code: "AUTH_PERMISSION_DENIED",
    message: "denied for exnsk_test_secret_value",
    api_key: "exnsk_test_secret_value",
    nested: { token: "abc", reason: "scope" },
  });
  if (redacted.code !== "AUTH_PERMISSION_DENIED" || redacted.api_key !== "<REDACTED>") {
    throw new Error("Self-test failed: redaction mismatch");
  }
  const mockFetch = async () =>
    new Response(
      JSON.stringify({ code: "AUTH_PERMISSION_DENIED", message: "operation denied" }),
      {
        status: 403,
        statusText: "Forbidden",
        headers: {
          "content-type": "application/json",
          date: new Date().toUTCString(),
          "x-request-id": "req-selftest-1",
          "set-cookie": "should-never-appear=1",
        },
      },
    );
  const result = await probeEndpoint({
    label: "SELF-TEST (mock 403 AUTH_PERMISSION_DENIED)",
    host: sampleHost,
    requestPath: "/v1/trading/access-point?account_id=12345678",
    signedPath: "/v1/trading/access-point?account_id=12345678",
    signMode: "production",
    apiKey: "exnsk_test_secret_value",
    privateKey: loaded.key,
    fetchImpl: mockFetch,
  });
  if (result.ok || result.status !== 403) {
    throw new Error("Self-test failed: expected mock 403");
  }
  console.log("\nSelf-test passed (offline mock reproduced 403 and redacted secrets).");
}

async function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has("--self-test")) {
    await runSelfTest();
    return;
  }

  const probeVariants = args.has("--probe-path-variants");
  const probeDirect = args.has("--probe-direct");
  const probeMatrix = args.has("--probe-scope-matrix");
  const rawApiKey = process.env.EXNESS_API_KEY ?? "";
  const rawPrivateKey = process.env.EXNESS_PRIVATE_KEY_FILE
    ? readFileSync(process.env.EXNESS_PRIVATE_KEY_FILE, "utf8")
    : (process.env.EXNESS_PRIVATE_KEY ?? "");
  const rawAccountId = process.env.EXNESS_ACCOUNT_ID ?? "";
  const rawGateway = process.env.EXNESS_GATEWAY_URL ?? "";

  const missing = [];
  if (!rawApiKey.trim()) missing.push("EXNESS_API_KEY");
  if (!rawPrivateKey.trim()) missing.push("EXNESS_PRIVATE_KEY (or EXNESS_PRIVATE_KEY_FILE)");
  if (!rawAccountId.trim()) missing.push("EXNESS_ACCOUNT_ID");
  if (!rawGateway.trim()) missing.push("EXNESS_GATEWAY_URL");
  if (missing.length > 0) {
    console.error(`Missing required environment variables: ${missing.join(", ")}`);
    process.exit(2);
  }

  const apiKey = rawApiKey.trim();
  const accountId = rawAccountId.trim();
  const gateway = baseUrl(rawGateway.trim());
  const { key: privateKey, format: keyFormat } = loadSigningKey(rawPrivateKey);

  console.log("=== INPUT SHAPE (redacted) ===");
  console.log(
    JSON.stringify(
      {
        gateway,
        accountId: {
          masked: maskSuffix(accountId),
          length: accountId.length,
          digitsOnly: /^[1-9][0-9]*$/.test(accountId),
        },
        apiKey: describeApiKey(rawApiKey),
        privateKey: { format: keyFormat, type: privateKey.asymmetricKeyType },
      },
      null,
      2,
    ),
  );

  const discoveryPathNoQuery = "/v1/trading/access-point";
  const discoveryPath = `${discoveryPathNoQuery}?account_id=${encodeURIComponent(accountId)}`;
  const discovery = await probeEndpoint({
    label: "1. Access-point discovery (exact exnessActions.ts request)",
    host: gateway,
    requestPath: discoveryPath,
    signedPath: discoveryPath,
    signMode: "production",
    apiKey,
    privateKey,
  });

  if (!discovery.ok) {
    if (probeMatrix) {
      const encodedId = encodeURIComponent(accountId);
      const matrixPaths = [
        ["M1. /v1/trading/access-point (NO query string)", "/v1/trading/access-point"],
        ["M2. /v1/configuration/access-point?account_id=<id>", `/v1/configuration/access-point?account_id=${encodedId}`],
        ["M3. /v1/history/access-point?account_id=<id>", `/v1/history/access-point?account_id=${encodedId}`],
        ["M4. /v1/accounts/<id>/balance", `/v1/accounts/${encodedId}/balance`],
        ["M5. /v1/accounts", "/v1/accounts"],
        ["M6. /v1/trading/accounts", "/v1/trading/accounts"],
        ["M7. /v1/partnership/reports/clients?limit=1&offset=0", "/v1/partnership/reports/clients?limit=1&offset=0"],
      ];
      for (const [label, path] of matrixPaths) {
        await probeEndpoint({
          label,
          host: gateway,
          requestPath: path,
          signedPath: path,
          signMode: "production",
          apiKey,
          privateKey,
        });
      }
    }
    if (probeDirect && discovery.status === 403) {
      const accountPath = `/v1/configuration/accounts/${encodeURIComponent(accountId)}/account`;
      const limitsPath = `/v1/configuration/accounts/${encodeURIComponent(accountId)}/limits`;
      const now = Date.now();
      const dealsPath = `/v1/history/accounts/${encodeURIComponent(accountId)}/deals?from=${Math.trunc(now - 86_400_000)}&to=${Math.trunc(now)}&limit=1`;
      await probeEndpoint({
        label: "2a. Direct gateway probe: /v1/configuration/accounts/<id>/account",
        host: gateway,
        requestPath: accountPath,
        signedPath: accountPath,
        signMode: "production",
        apiKey,
        privateKey,
      });
      await probeEndpoint({
        label: "2b. Direct gateway probe: /v1/configuration/accounts/<id>/limits",
        host: gateway,
        requestPath: limitsPath,
        signedPath: limitsPath,
        signMode: "production",
        apiKey,
        privateKey,
      });
      await probeEndpoint({
        label: "2c. Direct gateway probe: /v1/history/accounts/<id>/deals (limit=1)",
        host: gateway,
        requestPath: dealsPath,
        signedPath: dealsPath,
        signMode: "production",
        apiKey,
        privateKey,
      });
      const altHost =
        gateway === "https://api.exness.com"
          ? "https://api.exness-api.com"
          : "https://api.exness.com";
      await probeEndpoint({
        label: `2d. Alternative gateway probe: /v1/trading/access-point on ${altHost}`,
        host: altHost,
        requestPath: discoveryPath,
        signedPath: discoveryPath,
        signMode: "production",
        apiKey,
        privateKey,
      });
    }
    if (probeVariants && (discovery.status === 401 || discovery.status === 403)) {
      await probeEndpoint({
        label: "1a. Variant: sign path WITHOUT query string",
        host: gateway,
        requestPath: discoveryPath,
        signedPath: discoveryPathNoQuery,
        signMode: "production",
        apiKey,
        privateKey,
      });
      await probeEndpoint({
        label: "1b. Variant: sign base64url(EXN-DATA) string bytes",
        host: gateway,
        requestPath: discoveryPath,
        signedPath: discoveryPath,
        signMode: "sign-base64url",
        apiKey,
        privateKey,
      });
    }
    process.exit(1);
  }

  const rawAccessPoint = isRecord(discovery.parsed)
    ? discovery.parsed.access_point
    : undefined;
  if (typeof rawAccessPoint !== "string") {
    console.error("Discovery returned 2xx without an access_point string.");
    process.exit(1);
  }

  const accessPoint = baseUrl(rawAccessPoint);
  console.log(`\nDiscovered access_point: ${accessPoint}`);

  const accountPath = `/v1/configuration/accounts/${encodeURIComponent(accountId)}/account`;
  const limitsPath = `/v1/configuration/accounts/${encodeURIComponent(accountId)}/limits`;
  const accountRes = await probeEndpoint({
    label: "2. Account metadata (read-only)",
    host: accessPoint,
    requestPath: accountPath,
    signedPath: accountPath,
    signMode: "production",
    apiKey,
    privateKey,
  });
  const limitsRes = await probeEndpoint({
    label: "3. Account limits (read-only)",
    host: accessPoint,
    requestPath: limitsPath,
    signedPath: limitsPath,
    signMode: "production",
    apiKey,
    privateKey,
  });

  if (!accountRes.ok || !limitsRes.ok) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
