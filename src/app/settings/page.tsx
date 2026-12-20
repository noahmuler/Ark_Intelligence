"use client";

import { useEffect, useRef, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import Image from "next/image";
import { api } from "../../../convex/_generated/api";
import type { Doc, Id } from "../../../convex/_generated/dataModel";
import { MainLayout } from "@/components/dashboard/MainLayout";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { canSyncExnessAccount } from "@/lib/brokerSync";
import {
  ArrowRight,
  AlertCircle,
  Bell,
  CheckCircle,
  Copy,
  Database,
  ExternalLink,
  Globe,
  KeyRound,
  Loader2,
  LogOut,
  Palette,
  RefreshCw,
  RotateCw,
  Shield,
  X,
} from "lucide-react";

type Source = "exness-api" | "mt5" | "csv";
type Account = Doc<"broker_accounts"> & {
  hasActiveSyncToken: boolean;
  hasActiveExnessConnection: boolean;
};

function sourceName(source: Source) {
  if (source === "exness-api") return "Exness API";
  if (source === "mt5") return "MT5 Investor";
  return "CSV Import";
}

function maskAccount(value: string) {
  return value.length <= 4 ? "••••" : `••••${value.slice(-4)}`;
}

const EXNESS_GATEWAY_URL = "https://api.exness.com";

export default function Settings() {
  const { signOut } = useAuthActions();
  const accounts = useQuery(api.brokerAccounts.list, {});
  const profile = useQuery(api.users.getCurrentProfile, {});
  const createAccount = useMutation(api.brokerAccounts.create);
  const configureMT5 = useMutation(api.brokerAccounts.configureMT5);
  const disconnectAccount = useMutation(api.brokerAccounts.disconnect);
  const requestMT5Update = useMutation(api.brokerAccounts.requestMT5Update);
  const connectExness = useAction(api.exnessActions.connectExness);
  const syncExness = useAction(api.exnessActions.syncExnessTrades);
  const createMT5SyncToken = useAction(api.mt5Actions.createMT5SyncToken);
  const importTradesFromCSV = useAction(api.mt5Actions.importTradesFromCSV);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [source, setSource] = useState<"exness-api" | "mt5">("exness-api");
  const [selectedAccountId, setSelectedAccountId] = useState("new");
  const [label, setLabel] = useState("");
  const [accountId, setAccountId] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [privateKey, setPrivateKey] = useState("");
  const [serverName, setServerName] = useState("");
  const [accountLogin, setAccountLogin] = useState("");
  const [includeAllHistory, setIncludeAllHistory] = useState(true);
  const [confirmReplacement, setConfirmReplacement] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tokenReveal, setTokenReveal] = useState<{
    accountId: Id<"broker_accounts">;
    token: string;
  } | null>(null);
  const [tokenCopied, setTokenCopied] = useState(false);
  const [csvData, setCsvData] = useState("");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvBusy, setCsvBusy] = useState(false);
  const [waitingUpdate, setWaitingUpdate] = useState<{
    accountId: Id<"broker_accounts">;
    requestId: number;
    startedAt: number;
  } | null>(null);
  const [now, setNow] = useState<number | null>(null);
  const accountsRef = useRef(accounts);

  useEffect(() => {
    accountsRef.current = accounts;
  }, [accounts]);

  useEffect(() => {
    const updateTime = () => setNow(Date.now());
    updateTime();
    const timer = window.setInterval(updateTime, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!waitingUpdate) return;
    const timer = window.setInterval(() => {
      const current = accountsRef.current?.find(
        (account) => account._id === waitingUpdate.accountId,
      );
      if (
        current?.updateRequestId === waitingUpdate.requestId &&
        current.updateStatus === "completed"
      ) {
        setNotice(`${current.label} updated successfully.`);
        setWaitingUpdate(null);
      } else if (Date.now() - waitingUpdate.startedAt >= 120_000) {
        setError("MT5 did not respond within 120 seconds. Check the terminal and retry the update.");
        setWaitingUpdate(null);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [waitingUpdate]);

  const selectedAccount = accounts?.find(
    (account) => account._id === selectedAccountId,
  );
  const externalAccountId =
    source === "exness-api" ? accountId.trim() : `${serverName.trim()}:${accountLogin.trim()}`;
  const sourceWillChange =
    !!selectedAccount &&
    (selectedAccount.source !== source ||
      selectedAccount.externalAccountId !== externalAccountId);

  const resetConnectionForm = () => {
    setDialogOpen(false);
    setSelectedAccountId("new");
    setLabel("");
    setAccountId("");
    setApiKey("");
    setPrivateKey("");
    setServerName("");
    setAccountLogin("");
    setIncludeAllHistory(true);
    setConfirmReplacement(false);
    setError("");
  };

  const handleAccountSelection = (value: string) => {
    setSelectedAccountId(value);
    setConfirmReplacement(false);
    const account = accounts?.find((item) => item._id === value);
    if (!account) {
      setLabel("");
      setAccountId("");
      setServerName("");
      setAccountLogin("");
      setIncludeAllHistory(true);
      return;
    }
    setLabel(account.label);
    setAccountId(account.externalAccountId);
    setServerName(account.serverName ?? "");
    setAccountLogin(account.accountLogin ?? "");
    setIncludeAllHistory(account.includeAllHistory ?? true);
  };

  const handleConnect = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let brokerAccountId: Id<"broker_accounts">;
      if (selectedAccountId === "new") {
        brokerAccountId = await createAccount({
          source,
          label:
            label.trim() || (source === "exness-api" ? "Exness account" : "MT5 account"),
          externalAccountId,
          ...(source === "mt5"
            ? {
                serverName: serverName.trim(),
                accountLogin: accountLogin.trim(),
                includeAllHistory,
              }
            : {}),
        });
      } else {
        if (!selectedAccount) throw new Error("Selected account was not found");
        if (sourceWillChange && !confirmReplacement) {
          throw new Error("Confirm source replacement before continuing");
        }
        brokerAccountId = selectedAccount._id;
      }

      if (source === "exness-api") {
        await connectExness({
          brokerAccountId,
          apiKey,
          privateKey,
          accountId: accountId.trim(),
          discoveryBaseUrl: EXNESS_GATEWAY_URL,
          confirmSourceReplacement: confirmReplacement,
        });
        setNotice("Exness connected. Available provider history is syncing automatically every five minutes.");
        resetConnectionForm();
      } else {
        await configureMT5({
          brokerAccountId,
          label: label.trim(),
          serverName: serverName.trim(),
          accountLogin: accountLogin.trim(),
          includeAllHistory,
          confirmSourceReplacement: confirmReplacement,
        });
        const result = await createMT5SyncToken({ brokerAccountId });
        setTokenReveal({ accountId: brokerAccountId, token: result.token });
        setNotice("MT5 account configured. Copy its one-time sync token into the EA.");
        resetConnectionForm();
      }
    } catch (connectError) {
      setError(connectError instanceof Error ? connectError.message : "Could not connect broker account");
    } finally {
      setBusy(false);
    }
  };

  const handleSync = async (account: Account) => {
    if (!canSyncExnessAccount(account)) {
      setError(`${account.label} has no active Exness API connection. Reconnect it before syncing.`);
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await syncExness({ brokerAccountId: account._id });
      setNotice(`${account.label} synced successfully.`);
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : "Could not sync Exness account");
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async (account: Account) => {
    if (!window.confirm(`Disconnect ${account.label}? Imported history and annotations will be retained.`)) {
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await disconnectAccount({ brokerAccountId: account._id });
      setNotice(`${account.label} disconnected. History is retained.`);
    } catch (disconnectError) {
      setError(disconnectError instanceof Error ? disconnectError.message : "Could not disconnect account");
    } finally {
      setBusy(false);
    }
  };

  const handleRequestUpdate = async (account: Account) => {
    setError("");
    setNotice("");
    try {
      const result = await requestMT5Update({ brokerAccountId: account._id });
      setWaitingUpdate({
        accountId: account._id,
        requestId: result.requestId,
        startedAt: Date.now(),
      });
      setNotice("Update requested. The EA checks for requests every 60 seconds.");
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Could not request MT5 update");
    }
  };

  const handleRotateToken = async (account: Account) => {
    if (!window.confirm("Rotate this account token? The current EA token will stop working immediately.")) {
      return;
    }
    setBusy(true);
    setError("");
    try {
      const result = await createMT5SyncToken({ brokerAccountId: account._id });
      setTokenReveal({ accountId: account._id, token: result.token });
      setNotice("Token rotated. Update the EA input before its next sync.");
    } catch (tokenError) {
      setError(tokenError instanceof Error ? tokenError.message : "Could not rotate MT5 token");
    } finally {
      setBusy(false);
    }
  };

  const handleCopyToken = async () => {
    if (!tokenReveal) return;
    try {
      await navigator.clipboard.writeText(tokenReveal.token);
      setTokenCopied(true);
      window.setTimeout(() => setTokenCopied(false), 2000);
    } catch {
      setError("Could not copy the token. Select and copy it manually.");
    }
  };

  const handleCSVImport = async () => {
    setCsvBusy(true);
    setError("");
    setNotice("");
    try {
      const content = csvFile ? await csvFile.text() : csvData;
      if (!content.trim()) throw new Error("Choose a CSV file or paste CSV data first");
      if (content.length > 5_000_000) throw new Error("CSV file exceeds the 5 MB import limit");
      const brokerAccountId = await createAccount({
        source: "csv",
        label: "CSV Import",
        externalAccountId: `csv-${Date.now()}`,
      });
      const result = await importTradesFromCSV({ brokerAccountId, csvData: content });
      setNotice(
        `Imported ${result.tradesCount} new records${result.skippedLines ? `; skipped ${result.skippedLines} invalid rows` : ""}.`,
      );
      setCsvData("");
      setCsvFile(null);
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : "CSV import failed");
    } finally {
      setCsvBusy(false);
    }
  };

  const endpoint =
    typeof window === "undefined"
      ? ""
      : `${window.location.origin}/api/mt5/sync`;

  return (
    <MainLayout>
      <div className="p-3 sm:p-4 lg:p-6">
        <div className="mx-auto max-w-7xl space-y-6">
          <header>
            <h1 className="text-3xl font-bold text-white">Settings</h1>
            <p className="mt-2 text-sm text-purple-300">
              Manage your account, broker connections, and data preferences.
            </p>
          </header>

          {(error || notice) && (
            <div
              role={error ? "alert" : "status"}
              className={`rounded-lg border p-3 text-sm ${error ? "border-red-700 bg-red-950/50 text-red-200" : "border-emerald-700 bg-emerald-950/40 text-emerald-200"}`}
            >
              {error || notice}
            </div>
          )}

          <section className="grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-purple-800 bg-purple-950/70 p-6">
              <h2 className="mb-5 flex items-center gap-3 text-xl font-semibold text-white">
                <Palette className="h-5 w-5 text-purple-300" />
                Appearance
              </h2>
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium text-white">Theme</p>
                  <p className="text-sm text-purple-300">Choose a light or dark dashboard theme.</p>
                </div>
                <ThemeToggle />
              </div>
            </div>

            <div className="rounded-2xl border border-purple-800 bg-purple-950/70 p-6">
              <h2 className="mb-5 flex items-center gap-3 text-xl font-semibold text-white">
                <Bell className="h-5 w-5 text-purple-300" />
                Notifications
              </h2>
              <p className="text-sm text-purple-300">
                Price alerts, news updates, and AI briefs are managed by your dashboard preferences.
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-purple-800 bg-purple-950/70 p-6">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-3 text-xl font-semibold text-white">
                  <Database className="h-5 w-5 text-purple-300" />
                  Broker Accounts
                </h2>
                <p className="mt-1 text-sm text-purple-300">
                  Up to 10 accounts. Each account has one active source; switching replaces imported data but preserves annotations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => { setDialogOpen(true); setError(""); }}
                disabled={(accounts?.length ?? 0) >= 10}
                className="inline-flex items-center gap-2 rounded-lg bg-purple-600 px-4 py-2.5 font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
              >
                <KeyRound className="h-4 w-4" />
                Connect account
              </button>
            </div>

            {accounts === undefined ? (
              <p className="text-sm text-purple-300">Loading broker accounts…</p>
            ) : accounts.length === 0 ? (
              <p className="rounded-lg border border-dashed border-purple-700 p-5 text-sm text-purple-300">
                No broker accounts connected yet. Choose Exness API or MT5 Investor to get started.
              </p>
            ) : (
              <div className="space-y-3">
                {accounts.map((account) => {
                  const stale =
                    account.status === "connected" &&
                    now !== null &&
                    (!account.lastSyncedAt || now - account.lastSyncedAt > 10 * 60_000);
                  return (
                    <article
                      key={account._id}
                      className="flex flex-col gap-4 rounded-xl border border-purple-800 bg-slate-950/60 p-4 lg:flex-row lg:items-center lg:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold text-white">{account.label}</h3>
                          <span className="rounded-full bg-purple-900 px-2.5 py-1 text-xs text-purple-200">
                            {sourceName(account.source)}
                          </span>
                          <span className={`rounded-full px-2.5 py-1 text-xs ${account.status === "connected" && !stale ? "bg-emerald-950 text-emerald-300" : account.status === "error" || stale ? "bg-purple-900 text-purple-200" : "bg-slate-800 text-slate-300"}`}>
                            {account.status === "connected" && !stale ? "Connected" : stale ? "Stale" : account.status}
                          </span>
                        </div>
                        <p className="mt-1 text-sm text-purple-300">
                          {account.serverName ? `${account.serverName} · ` : ""}
                          Account {maskAccount(account.accountLogin ?? account.externalAccountId)}
                          {account.accountCurrency ? ` · ${account.accountCurrency}` : ""}
                        </p>
                        <p className="mt-1 text-xs text-purple-400">
                          Last sync: {account.lastSyncedAt ? new Date(account.lastSyncedAt).toLocaleString() : "Not synced yet"}
                          {account.source === "mt5" && account.updateStatus === "pending" ? " · Update requested" : ""}
                          {account.source === "mt5" && account.updateStatus === "syncing" ? " · Updating" : ""}
                        </p>
                        {account.lastError && (
                          <p className="mt-1 flex items-center gap-1 text-xs text-red-300">
                            <AlertCircle className="h-3.5 w-3.5" />
                            {account.lastError}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {account.source === "exness-api" && canSyncExnessAccount(account) && (
                          <button
                            type="button"
                            onClick={() => void handleSync(account)}
                            disabled={busy}
                            className="rounded-lg border border-emerald-700 px-3 py-2 text-sm text-emerald-200 hover:bg-emerald-950 disabled:opacity-50"
                          >
                            <RefreshCw className="mr-1.5 inline h-4 w-4" />
                            Sync now
                          </button>
                        )}
                        {account.source === "exness-api" && !canSyncExnessAccount(account) && (
                          <span className="self-center text-xs text-purple-300">
                            Reconnect to enable syncing
                          </span>
                        )}
                        {account.source === "mt5" && account.hasActiveSyncToken && (
                          <button
                            type="button"
                            onClick={() => void handleRequestUpdate(account)}
                            disabled={!!waitingUpdate || account.updateStatus === "pending" || account.updateStatus === "syncing"}
                            className="rounded-lg border border-emerald-700 px-3 py-2 text-sm text-emerald-200 hover:bg-emerald-950 disabled:opacity-50"
                          >
                            <RefreshCw className="mr-1.5 inline h-4 w-4" />
                            Update
                          </button>
                        )}
                        {account.source === "mt5" && (
                          <button
                            type="button"
                            onClick={() => void handleRotateToken(account)}
                            disabled={busy}
                            className="rounded-lg border border-purple-700 px-3 py-2 text-sm text-purple-200 hover:bg-purple-900 disabled:opacity-50"
                          >
                            <RotateCw className="mr-1.5 inline h-4 w-4" />
                            {account.hasActiveSyncToken ? "Rotate token" : "Create token"}
                          </button>
                        )}
                        {account.status !== "disconnected" && (
                          <button
                            type="button"
                            onClick={() => void handleDisconnect(account)}
                            disabled={busy}
                            className="rounded-lg border border-red-900 px-3 py-2 text-sm text-red-200 hover:bg-red-950 disabled:opacity-50"
                          >
                            Disconnect
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-purple-800 bg-purple-950/70 p-6">
            <h2 className="mb-2 flex items-center gap-3 text-xl font-semibold text-white">
              <Database className="h-5 w-5 text-purple-300" />
              CSV Import
            </h2>
            <p className="mb-4 text-sm text-purple-300">
              CSV remains a separate, manual fallback and creates its own Broker Account.
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm text-purple-200">Upload a CSV file</label>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(event) => {
                    setCsvFile(event.target.files?.[0] ?? null);
                    setCsvData("");
                  }}
                  className="w-full rounded-lg border border-purple-700 bg-slate-900 p-3 text-sm text-white file:mr-3 file:rounded-md file:border-0 file:bg-purple-700 file:px-3 file:py-2 file:text-white"
                />
                {csvFile && <p className="mt-2 text-xs text-purple-300">{csvFile.name}</p>}
              </div>
              <div>
                <label htmlFor="csv-data" className="mb-2 block text-sm text-purple-200">
                  Or paste CSV data
                </label>
                <textarea
                  id="csv-data"
                  value={csvData}
                  onChange={(event) => { setCsvData(event.target.value); setCsvFile(null); }}
                  disabled={!!csvFile}
                  rows={5}
                  placeholder="Paste an Exness or MT5 account-history CSV"
                  className="w-full rounded-lg border border-purple-700 bg-slate-900 p-3 text-sm text-white placeholder-purple-500 disabled:opacity-50"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCSVImport()}
              disabled={csvBusy || (!csvFile && !csvData.trim()) || (accounts?.length ?? 0) >= 10}
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2.5 font-semibold text-white hover:bg-emerald-600 disabled:opacity-50"
            >
              {csvBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Database className="h-4 w-4" />}
              Import CSV
            </button>
          </section>

          <section className="grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-purple-800 bg-purple-950/70 p-6">
              <h2 className="mb-4 flex items-center gap-3 text-xl font-semibold text-white">
                <Globe className="h-5 w-5 text-purple-300" />
                Display
              </h2>
              <p className="text-sm text-purple-300">Language, time zone, and currency display options.</p>
            </div>
            <div className="rounded-2xl border border-purple-800 bg-purple-950/70 p-6">
              <h2 className="mb-4 flex items-center gap-3 text-xl font-semibold text-white">
                <Shield className="h-5 w-5 text-purple-300" />
                Security
              </h2>
              <p className="text-sm text-purple-300">
                Signed in as {profile?.email ?? "your verified email"}.
              </p>
              <button
                type="button"
                onClick={() => void signOut()}
                className="mt-4 inline-flex items-center gap-2 rounded-lg border border-purple-700 px-3 py-2 text-sm text-purple-200 hover:bg-purple-900"
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </button>
            </div>
          </section>
        </div>
      </div>

      {dialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/70 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="connect-broker-title"
            className="my-auto w-full max-w-2xl rounded-2xl border border-purple-700 bg-slate-950 p-6 shadow-2xl"
          >
            <div className="mb-5 flex items-start justify-between gap-4">
              <div>
                <h2 id="connect-broker-title" className="text-xl font-bold text-white">Connect broker account</h2>
                <p className="mt-1 text-sm text-purple-300">
                  Choose one authoritative source for this account.
                </p>
              </div>
              <button type="button" onClick={resetConnectionForm} aria-label="Close dialog">
                <X className="h-5 w-5 text-purple-300" />
              </button>
            </div>

            <div className="mb-5 flex gap-2">
              {(["exness-api", "mt5"] as const).map((method) => (
                <button
                  key={method}
                  type="button"
                  onClick={() => { setSource(method); setConfirmReplacement(false); }}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold ${source === method ? "bg-purple-600 text-white" : "border border-purple-800 text-purple-300"}`}
                >
                  {sourceName(method)}
                </button>
              ))}
            </div>

            <form onSubmit={handleConnect} className="space-y-4">
              <label className="block text-sm text-purple-200">
                Broker Account
                <select
                  value={selectedAccountId}
                  onChange={(event) => handleAccountSelection(event.target.value)}
                  className="mt-1 w-full rounded-lg border border-purple-700 bg-slate-900 px-3 py-2.5 text-white"
                >
                  <option value="new">Create a new Broker Account</option>
                  {accounts?.map((account) => (
                    <option key={account._id} value={account._id}>
                      {account.label} · {sourceName(account.source)}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm text-purple-200">
                Account name <span className="text-purple-400">(optional)</span>
                <input
                  required={source === "mt5"}
                  maxLength={80}
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  placeholder="My Exness account"
                  className="mt-1 w-full rounded-lg border border-purple-700 bg-slate-900 px-3 py-2.5 text-white"
                />
              </label>

              {source === "exness-api" ? (
                <>
                  <label className="block text-sm text-purple-200">
                    API key
                    <input
                      type="password"
                      autoComplete="off"
                      required
                      maxLength={512}
                      value={apiKey}
                      onChange={(event) => setApiKey(event.target.value)}
                      placeholder="exnsk-..."
                      className="mt-1 w-full rounded-lg border border-purple-700 bg-slate-900 px-3 py-2.5 text-white placeholder-purple-500"
                    />
                  </label>
                  <label className="block text-sm text-purple-200">
                    Secret / private key
                    <textarea
                      required
                      rows={3}
                      maxLength={4096}
                      autoComplete="off"
                      spellCheck={false}
                      value={privateKey}
                      onChange={(event) => setPrivateKey(event.target.value)}
                      placeholder="128-character hex seed or PKCS#8 PEM"
                      className="mt-1 w-full rounded-lg border border-purple-700 bg-slate-900 px-3 py-2.5 font-mono text-xs text-white placeholder-purple-500"
                    />
                  </label>
                  <label className="block text-sm text-purple-200">
                    Trading account ID
                    <input
                      required
                      inputMode="numeric"
                      pattern="[1-9][0-9]{0,19}"
                      maxLength={20}
                      value={accountId}
                      onChange={(event) => setAccountId(event.target.value)}
                      placeholder="e.g. 123456789"
                      className="mt-1 w-full rounded-lg border border-purple-700 bg-slate-900 px-3 py-2.5 text-white placeholder-purple-500"
                    />
                  </label>
                  <div className="space-y-2 rounded-lg border border-purple-800 bg-purple-900/30 p-3.5 text-xs text-purple-200">
                    <p className="font-semibold text-white">How to get your Exness API key</p>
                    <ol className="list-decimal space-y-1 pl-4 text-purple-300">
                      <li>
                        Open{" "}
                        <a
                          href="https://www.exness.com/"
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-purple-300 underline"
                        >
                          Exness Personal Area <ExternalLink className="h-3 w-3" />
                        </a>{" "}
                        and go to <span className="font-medium text-white">API / Key Management</span>.
                      </li>
                      <li>
                        Create a <span className="font-medium text-white">Trading API</span> key and select the exact Exness platform trading account you want to connect.
                        This must be an Exness platform account—not an MT5-only account server or an MT5 investor login.
                      </li>
                      <li>
                        Enable <span className="font-medium text-white">Trading: Read-only</span> access to account data and history. The Exness key can also show <span className="font-medium text-white">Partnership: Read-only</span>; do not use a Partnership-only or Transfers key.
                      </li>
                      <li>
                        Copy the full key ID (<code className="text-purple-100">exnsk-...</code>) and Ed25519 private signing key above.
                      </li>
                    </ol>
                    <p className="border-t border-purple-800/80 pt-2 text-purple-200">
                      Do <span className="font-semibold">not</span> use a Partnership or Transfers API key — Exness rejects those with HTTP 403 (<code className="text-purple-100">code 1002</code>). If your account is MT5-only and does not appear in Trading API Key Management, switch to the <span className="font-semibold text-white">MT5 Investor</span> tab above.
                    </p>
                    <p className="text-purple-400">
                      Credentials are encrypted before storage and are never shown again.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm text-purple-200">
                      MT5 server name
                      <input
                        required
                        maxLength={128}
                        value={serverName}
                        onChange={(event) => setServerName(event.target.value)}
                        className="mt-1 w-full rounded-lg border border-purple-700 bg-slate-900 px-3 py-2.5 text-white"
                      />
                    </label>
                    <label className="block text-sm text-purple-200">
                      MT5 account login
                      <input
                        required
                        inputMode="numeric"
                        pattern="[0-9]{1,20}"
                        maxLength={20}
                        value={accountLogin}
                        onChange={(event) => setAccountLogin(event.target.value)}
                        className="mt-1 w-full rounded-lg border border-purple-700 bg-slate-900 px-3 py-2.5 text-white"
                      />
                    </label>
                  </div>
                  <label className="flex items-start gap-3 rounded-lg border border-purple-800 p-3 text-sm text-purple-200">
                    <input
                      type="checkbox"
                      checked={includeAllHistory}
                      onChange={(event) => setIncludeAllHistory(event.target.checked)}
                      className="mt-1 accent-purple-500"
                    />
                    <span>
                      Import all trade history
                      <span className="mt-1 block text-xs text-purple-400">
                        If unchecked, import only the last 30 days. The investor password stays inside MT5.
                      </span>
                    </span>
                  </label>
                  <div className="rounded-lg border border-purple-800 bg-purple-900/30 p-3 text-xs text-purple-300">
                    Download the EA after connecting. Run it in your Mac MT5 terminal via Wine, allow the hosted HTTPS endpoint in WebRequest settings, and enter the investor password only in MT5.
                  </div>
                </>
              )}

              {sourceWillChange && (
                <label className="flex items-start gap-3 rounded-lg border border-purple-700 bg-purple-900/30 p-3 text-sm text-purple-200">
                  <input
                    type="checkbox"
                    checked={confirmReplacement}
                    onChange={(event) => setConfirmReplacement(event.target.checked)}
                    className="mt-1 accent-purple-500"
                  />
                  <span>
                    Replace the current source for {selectedAccount?.label}. Existing imported broker records will be replaced; Journal Annotations will be preserved.
                  </span>
                </label>
              )}

              {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={resetConnectionForm}
                  className="rounded-lg border border-purple-800 px-4 py-2 text-sm text-purple-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || (sourceWillChange && !confirmReplacement)}
                  className="inline-flex items-center gap-2 rounded-lg bg-purple-600 px-4 py-2 font-semibold text-white hover:bg-purple-500 disabled:opacity-50"
                >
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {busy ? "Connecting…" : `Connect ${sourceName(source)}`}
                </button>
              </div>
              {source === "exness-api" && (
                <>
                  <div className="flex items-center gap-3 pt-3 text-xs font-semibold uppercase tracking-wider text-purple-500">
                    <span className="h-px flex-1 bg-purple-800" />
                    New to Exness?
                    <span className="h-px flex-1 bg-purple-800" />
                  </div>
                  <section className="rounded-xl border border-purple-700/70 bg-slate-900 p-4">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                      <Image
                        src="/exness-affiliate-qr.png"
                        width={640}
                        height={640}
                        alt="Scan to create an Exness account with my referral link"
                        className="h-28 w-28 self-center rounded-lg bg-white p-2 sm:self-auto"
                      />
                      <div className="min-w-0 flex-1">
                        <h3 className="font-semibold text-white">
                          Don&apos;t have an Exness account?
                        </h3>
                        <p className="mt-1 text-sm text-purple-300">
                          Create one for free, then come back to connect it here.
                        </p>
                        <a
                          href="https://one.toexness.com/a/jlicw1wu2u"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-purple-600 px-4 py-2.5 font-semibold text-white hover:bg-purple-500"
                        >
                          Create Exness Account <ArrowRight className="h-4 w-4" />
                        </a>
                        <p className="mt-2 text-center text-xs text-purple-400">
                          Opens Exness in a new tab. Return here when your account is ready.
                        </p>
                      </div>
                    </div>
                  </section>
                </>
              )}
            </form>
          </section>
        </div>
      )}

      {tokenReveal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="mt5-token-title" className="w-full max-w-lg rounded-2xl border border-purple-700 bg-slate-950 p-6">
            <h2 id="mt5-token-title" className="text-xl font-bold text-white">MT5 sync token</h2>
            <p className="mt-2 text-sm text-purple-300">
              This token is shown once and cannot be recovered. The server stores only its verifier.
            </p>
            <p className="mt-4 text-xs text-purple-400">Hosted endpoint</p>
            <code className="block break-all rounded-lg bg-slate-900 p-3 text-xs text-white">{endpoint}</code>
            <p className="mt-4 text-xs text-purple-400">One-time token</p>
            <code className="mt-1 block break-all rounded-lg bg-slate-900 p-3 text-xs text-white">{tokenReveal.token}</code>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => void handleCopyToken()}
                className="inline-flex items-center gap-2 rounded-lg border border-purple-700 px-4 py-2 text-sm text-purple-200"
              >
                {tokenCopied ? <CheckCircle className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {tokenCopied ? "Copied" : "Copy token"}
              </button>
              <button
                type="button"
                onClick={() => setTokenReveal(null)}
                className="rounded-lg bg-purple-600 px-4 py-2 text-sm font-semibold text-white"
              >
                Done
              </button>
            </div>
            <a href="/mt5/ArkJournalSync.mq5" download className="mt-4 inline-block text-sm text-emerald-300 underline">
              Download ArkJournalSync.mq5
            </a>
          </section>
        </div>
      )}
    </MainLayout>
  );
}
