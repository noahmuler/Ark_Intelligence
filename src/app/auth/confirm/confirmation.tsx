"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "../../../../convex/_generated/api";
import {
  useSignInWithEmailMagicLink,
} from "@convex-dev/auth/methods/email-magic-link/react";
import {
  useCompleteChangeEmail,
  useCompletePasswordRecovery,
  useCompleteSignUpWithEmailPassword,
} from "@convex-dev/auth/methods/email-password/react";

export default function AuthConfirmation() {
  const params = useSearchParams();
  const flow = params.get("flow");
  const code = params.get("code") ?? "";
  if (!code) return <ResultMessage text="This email link is missing its verification code." />;
  if (flow === "magic") return <MagicLink code={code} />;
  if (flow === "signup") return <SignUp code={code} />;
  if (flow === "recovery") return <Recovery code={code} />;
  if (flow === "change-email") return <ChangeEmail code={code} />;
  return <ResultMessage text="This email link is not recognized." />;
}

function MagicLink({ code }: { code: string }) {
  const state = useSignInWithEmailMagicLink(api.auth, { emailCode: code });
  return <FlowState state={state} />;
}

function SignUp({ code }: { code: string }) {
  const state = useCompleteSignUpWithEmailPassword(api.auth, { emailCode: code });
  return <FlowState state={state} />;
}

function ChangeEmail({ code }: { code: string }) {
  const state = useCompleteChangeEmail(api.auth, { emailCode: code });
  return <FlowState state={state} />;
}

function Recovery({ code }: { code: string }) {
  const state = useCompletePasswordRecovery(api.auth, { emailCode: code });
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const router = useRouter();

  useEffect(() => {
    if (state.status === "complete") router.replace("/");
  }, [router, state.status]);

  if (state.status === "loading") return <ResultMessage text="Checking your recovery link…" />;
  if (state.status === "error") return <ResultMessage text="This recovery link is invalid or expired." />;
  if (state.status === "complete") return <ResultMessage text="Password updated. Redirecting…" />;

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-white">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          setError("");
          const result = await state.completePasswordRecovery({ newPassword: password });
          if (result.status === "error") {
            setError(result.userError.error.toLowerCase().replaceAll("_", " "));
          }
        }}
        className="w-full max-w-md space-y-4 rounded-2xl border border-purple-800 bg-purple-950 p-7"
      >
        <h1 className="text-2xl font-bold">Reset your password</h1>
        <label className="block text-sm text-purple-200">
          New password
          <input
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="mt-1 w-full rounded-lg border border-purple-700 bg-slate-900 px-3 py-2.5"
          />
        </label>
        {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
        <button
          type="submit"
          disabled={state.pending}
          className="w-full rounded-lg bg-purple-600 px-4 py-3 font-semibold disabled:opacity-50"
        >
          Update password
        </button>
      </form>
    </main>
  );
}

function FlowState({
  state,
}: {
  state:
    | { status: "loading" }
    | { status: "complete" }
    | { status: "error"; userError: { error: string } };
}) {
  const router = useRouter();
  useEffect(() => {
    if (state.status === "complete") router.replace("/");
  }, [router, state.status]);
  if (state.status === "loading") return <ResultMessage text="Verifying your email link…" />;
  if (state.status === "complete") return <ResultMessage text="Verified. Redirecting…" />;
  return <ResultMessage text="This email link is invalid, expired, or already used." />;
}

function ResultMessage({ text }: { text: string }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-950 px-4 text-center text-purple-200">
      <p>{text}</p>
    </main>
  );
}
