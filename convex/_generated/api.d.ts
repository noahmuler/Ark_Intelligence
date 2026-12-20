/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as actions from "../actions.js";
import type * as apiData from "../apiData.js";
import type * as apiDataMutations from "../apiDataMutations.js";
import type * as asset_briefs from "../asset_briefs.js";
import type * as auth from "../auth.js";
import type * as brokerAccounts from "../brokerAccounts.js";
import type * as crons from "../crons.js";
import type * as currencyStrength from "../currencyStrength.js";
import type * as economicCalendar from "../economicCalendar.js";
import type * as exness from "../exness.js";
import type * as exnessActions from "../exnessActions.js";
import type * as exnessCrypto from "../exnessCrypto.js";
import type * as lib_auth from "../lib/auth.js";
import type * as lib_exnessProtocol from "../lib/exnessProtocol.js";
import type * as marketData from "../marketData.js";
import type * as marketDataQueries from "../marketDataQueries.js";
import type * as migrations from "../migrations.js";
import type * as mt5 from "../mt5.js";
import type * as mt5Actions from "../mt5Actions.js";
import type * as mt5Queries from "../mt5Queries.js";
import type * as mt5Validators from "../mt5Validators.js";
import type * as prices from "../prices.js";
import type * as seed from "../seed.js";
import type * as setup from "../setup.js";
import type * as today from "../today.js";
import type * as users from "../users.js";
import type * as week from "../week.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  actions: typeof actions;
  apiData: typeof apiData;
  apiDataMutations: typeof apiDataMutations;
  asset_briefs: typeof asset_briefs;
  auth: typeof auth;
  brokerAccounts: typeof brokerAccounts;
  crons: typeof crons;
  currencyStrength: typeof currencyStrength;
  economicCalendar: typeof economicCalendar;
  exness: typeof exness;
  exnessActions: typeof exnessActions;
  exnessCrypto: typeof exnessCrypto;
  "lib/auth": typeof lib_auth;
  "lib/exnessProtocol": typeof lib_exnessProtocol;
  marketData: typeof marketData;
  marketDataQueries: typeof marketDataQueries;
  migrations: typeof migrations;
  mt5: typeof mt5;
  mt5Actions: typeof mt5Actions;
  mt5Queries: typeof mt5Queries;
  mt5Validators: typeof mt5Validators;
  prices: typeof prices;
  seed: typeof seed;
  setup: typeof setup;
  today: typeof today;
  users: typeof users;
  week: typeof week;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  auth: import("@convex-dev/auth/_generated/component.js").ComponentApi<"auth">;
  authEmail: import("@convex-dev/auth/components/email/_generated/component.js").ComponentApi<"authEmail">;
  authPassword: import("@convex-dev/auth/components/password/_generated/component.js").ComponentApi<"authPassword">;
  migrations: import("@convex-dev/migrations/_generated/component.js").ComponentApi<"migrations">;
  resend: import("@convex-dev/resend/_generated/component.js").ComponentApi<"resend">;
};
