import { getAuthUserId } from "@convex-dev/auth/server";
import { components } from "../_generated/api";
import type { ActionCtx, MutationCtx, QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

type DatabaseAuthContext =
  | Pick<QueryCtx, "auth" | "db" | "runQuery">
  | Pick<MutationCtx, "auth" | "db" | "runQuery">;

export async function requireReadyUserId(ctx: DatabaseAuthContext) {
  const userId = await getAuthUserId(ctx);
  if (!userId) throw new Error("Authentication required");

  const setup = await ctx.db
    .query("setup_state")
    .withIndex("by_key", (q) => q.eq("key", "legacy-data"))
    .unique();
  if (!setup?.ready) throw new Error("Initial journal setup is not complete");
  return userId;
}

export async function getActionUserId(
  ctx: Pick<ActionCtx, "auth" | "runQuery">,
): Promise<Id<"users"> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  const session = await ctx.runQuery(components.auth.public.getSession, {
    sessionId: identity.subject,
  });
  return session ? (session.userId as Id<"users">) : null;
}
