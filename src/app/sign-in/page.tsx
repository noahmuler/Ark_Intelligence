"use client";

import { useEffect, useState } from "react";
import { useAction, useQuery, useConvexAuth } from "convex/react";
import { useRouter } from "next/navigation";
import { useAuthActions } from "@convex-dev/auth/react";
import {
  useSendEmailMagicLink,
} from "@convex-dev/auth/methods/email-magic-link/react";
import {
  useSignInWithEmailPassword,
  useSignUpWithEmailPassword,
  useStartPasswordRecovery,
} from "@convex-dev/auth/methods/email-password/react";
import { api } from "../../../convex/_generated/api";

type FormMode = "password" | "magic" | "signup" | "recovery";

function messageFor(error: string) {
  return error.toLowerCase().replaceAll("_", " ");
}

export default function SignInPage() {
  const router = useRouter();
  const { isAuthenticated } = useConvexAuth();
  const { signOut } = useAuthActions();
  const setupStatus = useQuery(api.setup.getStatus, {});
  const completeInitialSetup = useAction(api.setup.completeInitialSetup);
  const passwordSignIn = useSignInWithEmailPassword(api.auth);
  const passwordSignUp = useSignUpWithEmailPassword(api.auth);
  const sendMagicLink = useSendEmailMagicLink(api.auth);
  const startPasswordRecovery = useStartPasswordRecovery(api.auth);
  const [mode, setMode] = useState<FormMode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [setupPending, setSetupPending] = useState(false);

  useEffect(() => {
    if (isAuthenticated && setupStatus?.ready) router.replace("/");
  }, [isAuthenticated, router, setupStatus]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setNotice("");
    try {
      if (mode === "password") {
        const result = await passwordSignIn.signIn({ email, password });
        if (result.status === "error") setError(messageFor(result.userError.error));
      } else if (mode === "signup") {
        const result = await passwordSignUp.signUp({ email, password });
        if (result.success) {
          setNotice("Check your email and open the verification link in this browser.");
        } else {
          setError(messageFor(result.userError.error));
        }
      } else if (mode === "magic") {
        const result = await sendMagicLink.sendMagicLink({ email });
        if (result.success) {
          setNotice("If the address can sign in, a one-time link will arrive by email.");
        } else {
          setError(messageFor(result.userError.error));
        }
      } else {
        const result = await startPasswordRecovery.startPasswordRecovery({ email });
        if (result.success) {
          setNotice(`If the address has an account, recovery instructions were sent to ${result.sentTo}.`);
        } else {
          setError(messageFor(result.userError.error));
        }
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "The request failed");
    }
  };

  const handleInitialSetup = async () => {
    setSetupPending(true);
    setError("");
    setNotice("");
    try {
      await completeInitialSetup({});
      setNotice("Initial setup is complete. Your journal is ready.");
      router.replace("/");
    } catch (setupError) {
      setError(setupError instanceof Error ? setupError.message : "Initial setup failed");
    } finally {
      setSetupPending(false);
    }
  };

  const pending =
    passwordSignIn.pending ||
    passwordSignUp.pending ||
    sendMagicLink.pending ||
    startPasswordRecovery.pending;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-10 text-white">
      <section className="w-full max-w-md rounded-2xl border border-purple-800/70 bg-purple-950/70 p-7 shadow-2xl">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-purple-300">
          Ark Intelligence
        </p>
        <h1 className="mt-3 text-2xl font-bold">
          {isAuthenticated ? "Finish initial setup" : "Sign in to your journal"}
        </h1>

        {isAuthenticated ? (
          <div className="mt-6 space-y-4">
            {setupStatus === undefined ? (
              <p className="text-sm text-purple-200">Checking account setup…</p>
            ) : setupStatus.ready ? (
              <p className="text-sm text-purple-200">Your journal is ready.</p>
            ) : setupStatus.isInitialOwner ? (
              <>
                <p className="text-sm text-purple-200">
                  Complete the one-time transfer of the existing journal to this verified owner account.
                  Self-registration becomes available after this migration finishes.
                </p>
                <button
                  type="button"
                  onClick={handleInitialSetup}
                  disabled={setupPending}
                  className="w-full rounded-lg bg-emerald-600 px-4 py-3 font-semibold hover:bg-emerald-500 disabled:opacity-50"
                >
                  {setupPending ? "Migrating journal data…" : "Migrate existing journal"}
                </button>
              </>
            ) : (
              <p className="text-sm text-amber-200">
                Initial setup is pending. Sign out and use the configured, verified owner email.
              </p>
            )}
            {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
            {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
            <button
              type="button"
              onClick={() => signOut()}
              className="w-full rounded-lg border border-purple-700 px-4 py-2 text-sm text-purple-200 hover:bg-purple-900"
            >
              Sign out
            </button>
          </div>
        ) : (
          <>
            <div className="mt-6 grid grid-cols-2 gap-2 rounded-lg bg-slate-900 p-1">
              <button
                type="button"
                onClick={() => setMode("password")}
                className={`rounded-md px-3 py-2 text-sm ${mode === "password" ? "bg-purple-700 text-white" : "text-purple-300"}`}
              >
                Password
              </button>
              <button
                type="button"
                onClick={() => setMode("magic")}
                className={`rounded-md px-3 py-2 text-sm ${mode === "magic" ? "bg-purple-700 text-white" : "text-purple-300"}`}
              >
                Email link
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <label className="block text-sm text-purple-200">
                Email
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-purple-700 bg-slate-900 px-3 py-2.5 text-white outline-none focus:border-purple-400"
                />
              </label>
              {(mode === "password" || mode === "signup") && (
                <label className="block text-sm text-purple-200">
                  Password
                  <input
                    type="password"
                    autoComplete={mode === "signup" ? "new-password" : "current-password"}
                    required
                    minLength={8}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="mt-1 w-full rounded-lg border border-purple-700 bg-slate-900 px-3 py-2.5 text-white outline-none focus:border-purple-400"
                  />
                </label>
              )}
              {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
              {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
              <button
                type="submit"
                disabled={pending}
                className="w-full rounded-lg bg-purple-600 px-4 py-3 font-semibold hover:bg-purple-500 disabled:opacity-50"
              >
                {pending
                  ? "Please wait…"
                  : mode === "signup"
                    ? "Create account"
                    : mode === "magic"
                      ? "Send sign-in link"
                      : mode === "recovery"
                        ? "Send recovery link"
                        : "Sign in"}
              </button>
            </form>

            <div className="mt-4 flex flex-wrap justify-between gap-3 text-sm text-purple-300">
              {mode !== "signup" && (
                <button type="button" onClick={() => { setError(""); setNotice(""); setMode("signup"); }}>
                  Create account
                </button>
              )}
              {mode === "password" && (
                <button type="button" onClick={() => { setError(""); setNotice(""); setMode("recovery"); }}>
                  Forgot password?
                </button>
              )}
              {mode !== "password" && (
                <button type="button" onClick={() => { setError(""); setNotice(""); setMode("password"); }}>
                  Back to sign in
                </button>
              )}
            </div>
            {!setupStatus?.ready && (
              <p className="mt-5 text-xs leading-relaxed text-purple-400">
                Existing journal data remains locked until the configured owner completes the one-time migration.
              </p>
            )}
          </>
        )}
      </section>
    </main>
  );
}
