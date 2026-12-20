import assert from "node:assert/strict";
import test from "node:test";
import {
  buildDealHistoryRangeQuery,
  buildSignedGetPayload,
  formatExnessHttpError,
} from "../../convex/lib/exnessProtocol.ts";

test("formats Exness deal-history from/to query values as ISO-8601", () => {
  const from = Date.parse("2026-12-20T07:15:54.325Z");
  const to = Date.parse("2026-12-20T07:37:17.444Z");

  assert.equal(
    buildDealHistoryRangeQuery(from, to, 200),
    `?from=${encodeURIComponent(new Date(from).toISOString())}&to=${encodeURIComponent(new Date(to).toISOString())}&limit=200`,
  );
});

test("preserves Exness description alongside error_message for HTTP 403 code 1002", () => {
  const message = formatExnessHttpError({
    operation: "access-point discovery",
    status: 403,
    contentType: "application/json",
    parsed: {
      code: 1002,
      error_message: "AUTH_PERMISSION_DENIED",
      description: "insufficient scope",
    },
  });

  assert.match(message, /access-point discovery/);
  assert.match(message, /HTTP 403/);
  assert.match(message, /code 1002/);
  assert.match(message, /AUTH_PERMISSION_DENIED/);
  assert.match(message, /insufficient scope/);
  assert.match(message, /not Partnership\/Transfers/);
  assert.match(message, /Exness Key Management/);
  assert.ok(message.length <= 300, `Expected <= 300 chars, got ${message.length}`);
});

test("extracts nested error object message and description without throwing away details", () => {
  const message = formatExnessHttpError({
    operation: "deal history",
    status: 403,
    contentType: "application/json",
    parsed: {
      error: {
        code: 1002,
        error_message: "AUTH_PERMISSION_DENIED",
        description: "account not allowed",
      },
    },
  });

  assert.match(message, /deal history/);
  assert.match(message, /code 1002/);
  assert.match(message, /AUTH_PERMISSION_DENIED/);
  assert.match(message, /account not allowed/);
});

test("does not duplicate identical error_message and description", () => {
  const message = formatExnessHttpError({
    operation: "account metadata",
    status: 400,
    contentType: "application/json",
    parsed: {
      code: 2001,
      error_message: "BAD_REQUEST",
      description: "BAD_REQUEST",
    },
  });

  assert.equal(message.match(/BAD_REQUEST/g)?.length, 1);
});

test("adds actionable hint for HTTP 401 code 1000 invalid api key", () => {
  const message = formatExnessHttpError({
    operation: "access-point discovery",
    status: 401,
    contentType: "application/json",
    parsed: {
      code: 1000,
      error_message: "AUTH_INVALID_API_KEY",
      description: "Invalid api_key. Please check your credentials and try again",
    },
  });

  assert.match(message, /AUTH_INVALID_API_KEY/);
  assert.match(message, /Invalid api_key/);
  assert.match(message, /exnsk-/);
});

test("adds actionable hint for invalid deal-history time range", () => {
  const message = formatExnessHttpError({
    operation: "deal history",
    status: 400,
    contentType: "application/json; charset=utf-8",
    parsed: {
      code: 3004,
      error_message: "REQUEST_INVALID_TIME_RANGE",
      description: "Fix from/to values",
    },
  });

  assert.match(message, /deal history/);
  assert.match(message, /REQUEST_INVALID_TIME_RANGE/);
  assert.match(message, /ISO-8601 UTC/);
  assert.match(message, /history age and range/);
});

test("formats non-JSON error responses with optional plain text", () => {
  assert.equal(
    formatExnessHttpError({
      operation: "history limits",
      status: 404,
      contentType: "text/plain; charset=utf-8",
      plainText: "404 page not found",
    }),
    "Exness history limits failed (HTTP 404, text/plain; charset=utf-8): 404 page not found",
  );
});

test("keeps full query string inside canonical EXN-DATA signed path", () => {
  const payload = buildSignedGetPayload({
    apiKey: "exnsk-example",
    timestamp: 1797748472710,
    path: "/v1/trading/access-point?account_id=123456789",
    bodyHash: "47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU",
  });

  assert.deepEqual(payload, {
    api_key: "exnsk-example",
    idempotency_key: "",
    timestamp: 1797748472710,
    sign_version: 1,
    method: "GET",
    path: "/v1/trading/access-point?account_id=123456789",
    body_hash: "47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU",
  });
});
