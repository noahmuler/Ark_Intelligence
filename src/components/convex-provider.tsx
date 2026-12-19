"use client";

import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { useConvexAuth, useQuery } from "convex/react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { ConvexReactClient } from "convex/react";
import { api } from "../../convex/_generated/api";

const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
if (!convexUrl) {
  throw new Error("NEXT_PUBLIC_CONVEX_URL environment variable is not set. Please configure it in your environment.");
}

const convex = new ConvexReactClient(convexUrl);

function AuthGate({ children }: { children: React.ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const pathname = usePathname();
  const router = useRouter();
  const isPublicRoute =
    pathname === "/sign-in" || pathname.startsWith("/auth/confirm");
  const setupStatus = useQuerySetupStatus(isAuthenticated);

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated && !isPublicRoute) {
      router.replace("/sign-in");
      return;
    }
    if (
      isAuthenticated &&
      setupStatus?.ready &&
      pathname === "/sign-in"
    ) {
      router.replace("/");
    }
    if (
      isAuthenticated &&
      setupStatus &&
      !setupStatus.ready &&
      !isPublicRoute
    ) {
      router.replace("/sign-in?setup=required");
    }
  }, [isAuthenticated, isLoading, isPublicRoute, pathname, router, setupStatus]);

  if (isLoading) return <AuthLoading />;
  if (!isAuthenticated && !isPublicRoute) return <AuthLoading />;
  if (isAuthenticated && setupStatus === undefined && !isPublicRoute) {
    return <AuthLoading />;
  }
  if (
    isAuthenticated &&
    setupStatus &&
    !setupStatus.ready &&
    !isPublicRoute
  ) {
    return <AuthLoading />;
  }
  return <>{children}</>;
}

function useQuerySetupStatus(isAuthenticated: boolean) {
  return useQuery(api.setup.getStatus, isAuthenticated ? {} : "skip");
}

function AuthLoading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 text-purple-200">
      Loading Ark Intelligence…
    </div>
  );
}

export function ConvexProviderWrapper({ children }: { children: React.ReactNode }) {
  return (
    <ConvexAuthProvider
      client={convex}
      api={{
        refreshSession: api.auth.refreshSession,
        signOut: api.auth.signOut,
        isAuthenticated: api.auth.isAuthenticated,
      }}
    >
      <AuthGate>{children}</AuthGate>
    </ConvexAuthProvider>
  );
}
