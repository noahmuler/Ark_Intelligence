import { Suspense } from "react";
import AuthConfirmation from "./confirmation";

export default function AuthConfirmationPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-950 text-purple-200">
          Checking your email link…
        </main>
      }
    >
      <AuthConfirmation />
    </Suspense>
  );
}
