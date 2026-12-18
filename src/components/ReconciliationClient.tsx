"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Calculator, CheckCircle2 } from "lucide-react";

interface LocationItem {
  id: string;
  name: string;
  type: "WAREHOUSE" | "OUTLET";
}

interface ReconciliationRecord {
  id: string;
  date: string;
  expectedCash: string | number;
  declaredCash: string | number;
  variance: string | number;
  notes: string | null;
  updatedAt: string;
  location: { id: string; name: string };
  submittedBy: { id: string; name: string; email: string; role: string };
}

interface PreviewData {
  location: { id: string; name: string };
  date: string;
  expectedCash: number;
  cardSales: number;
  bkashSales: number;
  totalSales: number;
  saleCount: number;
  existingReconciliation: ReconciliationRecord | null;
}

interface ReconciliationClientProps {
  userRole: "OWNER" | "MANAGER";
  assignedLocationId: string | null;
  defaultDate: string;
}

function formatBDT(value: string | number) {
  return `৳${Number(value).toLocaleString("en-BD", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function VarianceBadge({ variance }: { variance: number }) {
  if (variance === 0) {
    return (
      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
        EXACT
      </span>
    );
  }
  if (variance < 0) {
    return (
      <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-700">
        SHORTAGE ({formatBDT(variance)})
      </span>
    );
  }
  return (
    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
      OVERAGE (+{formatBDT(variance)})
    </span>
  );
}

export function ReconciliationClient({
  userRole,
  assignedLocationId,
  defaultDate,
}: ReconciliationClientProps) {
  const [outlets, setOutlets] = useState<LocationItem[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState<string>(
    assignedLocationId ?? ""
  );
  const [selectedDate, setSelectedDate] = useState<string>(defaultDate);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [history, setHistory] = useState<ReconciliationRecord[]>([]);

  const [declaredCashInput, setDeclaredCashInput] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/locations")
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        const outletList = ((data.locations ?? []) as LocationItem[]).filter(
          (l) => l.type === "OUTLET"
        );
        setOutlets(outletList);
        if (!assignedLocationId && outletList.length > 0) {
          setSelectedLocationId(outletList[0].id);
        }
      })
      .catch(() => {
        if (active) setError("Failed to load locations.");
      });

    return () => {
      active = false;
    };
  }, [assignedLocationId]);

  const reloadAll = useCallback(
    async (locationId: string, date: string) => {
      if (!locationId || !date) return;
      try {
        const [prevRes, histRes] = await Promise.all([
          fetch(
            `/api/reconciliations/preview?locationId=${encodeURIComponent(
              locationId
            )}&date=${encodeURIComponent(date)}`
          ),
          fetch(
            userRole === "OWNER"
              ? "/api/reconciliations"
              : `/api/reconciliations?locationId=${encodeURIComponent(
                  locationId
                )}`
          ),
        ]);

        const [prevData, histData] = await Promise.all([
          prevRes.json(),
          histRes.json(),
        ]);

        if (!prevRes.ok) {
          setError(prevData.error ?? "Failed to load reconciliation preview.");
        } else {
          setPreview(prevData as PreviewData);
          if (prevData.existingReconciliation) {
            setDeclaredCashInput(
              String(Number(prevData.existingReconciliation.declaredCash))
            );
            setNotes(prevData.existingReconciliation.notes ?? "");
          } else {
            setDeclaredCashInput(String(prevData.expectedCash ?? 0));
            setNotes("");
          }
        }

        if (histRes.ok) {
          setHistory(histData.reconciliations ?? []);
        }
      } catch {
        setError("Failed to load reconciliation data.");
      } finally {
        setLoading(false);
      }
    },
    [userRole]
  );

  useEffect(() => {
    if (!selectedLocationId || !selectedDate) return;
    let active = true;

    Promise.all([
      fetch(
        `/api/reconciliations/preview?locationId=${encodeURIComponent(
          selectedLocationId
        )}&date=${encodeURIComponent(selectedDate)}`
      ),
      fetch(
        userRole === "OWNER"
          ? "/api/reconciliations"
          : `/api/reconciliations?locationId=${encodeURIComponent(
              selectedLocationId
            )}`
      ),
    ])
      .then(async ([prevRes, histRes]) => {
        const [prevData, histData] = await Promise.all([
          prevRes.json(),
          histRes.json(),
        ]);
        if (!active) return;

        if (!prevRes.ok) {
          setError(prevData.error ?? "Failed to load reconciliation preview.");
        } else {
          setPreview(prevData as PreviewData);
          if (prevData.existingReconciliation) {
            setDeclaredCashInput(
              String(Number(prevData.existingReconciliation.declaredCash))
            );
            setNotes(prevData.existingReconciliation.notes ?? "");
          } else {
            setDeclaredCashInput(String(prevData.expectedCash ?? 0));
            setNotes("");
          }
        }

        if (histRes.ok) {
          setHistory(histData.reconciliations ?? []);
        }
      })
      .catch(() => {
        if (active) setError("Failed to load reconciliation data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedLocationId, selectedDate, userRole]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedLocationId || !selectedDate) return;

    const declaredNum = Number(declaredCashInput);
    if (Number.isNaN(declaredNum) || declaredNum < 0) {
      setError("Please enter a valid non-negative declared cash amount.");
      return;
    }

    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/reconciliations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationId: selectedLocationId,
          date: selectedDate,
          declaredCash: declaredNum,
          notes: notes.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to submit reconciliation.");
        return;
      }

      const rec = data.reconciliation as ReconciliationRecord;
      setSuccessMsg(
        `Saved reconciliation for ${rec.location.name} (${selectedDate}). Variance: ${formatBDT(rec.variance)}.`
      );
      await reloadAll(selectedLocationId, selectedDate);
    } catch {
      setError("Network error while submitting reconciliation.");
    } finally {
      setSubmitting(false);
    }
  }

  const expectedCash = preview?.expectedCash ?? 0;
  const parsedDeclared =
    declaredCashInput.trim() === "" ? 0 : Number(declaredCashInput);
  const liveVariance = Number.isNaN(parsedDeclared)
    ? 0
    : parsedDeclared - expectedCash;

  return (
    <div className="space-y-6">
      {/* Header + Filters */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            End-of-Day Cash Reconciliation
          </h1>
          <p className="text-sm text-slate-500">
            Compare physical drawer cash against system CASH sales.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="rec-outlet"
              className="text-xs font-medium uppercase tracking-wider text-slate-500"
            >
              Outlet
            </label>
            {userRole === "OWNER" ? (
              <select
                id="rec-outlet"
                value={selectedLocationId}
                onChange={(e) => {
                  setLoading(true);
                  setError(null);
                  setSuccessMsg(null);
                  setSelectedLocationId(e.target.value);
                }}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 outline-none focus:border-slate-900"
              >
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-2 text-sm font-medium text-slate-800">
                {outlets.find((o) => o.id === selectedLocationId)?.name ??
                  "Assigned Outlet"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <label
              htmlFor="rec-date"
              className="text-xs font-medium uppercase tracking-wider text-slate-500"
            >
              Date
            </label>
            <input
              id="rec-date"
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setLoading(true);
                setError(null);
                setSuccessMsg(null);
                setSelectedDate(e.target.value);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 outline-none focus:border-slate-900"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Preview Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Expected Cash (CASH Sales)
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {loading ? "—" : formatBDT(expectedCash)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {preview?.saleCount ?? 0} total invoice(s) on {selectedDate}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Card Sales
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {loading ? "—" : formatBDT(preview?.cardSales ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Non-cash terminal</p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            bKash Sales
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {loading ? "—" : formatBDT(preview?.bkashSales ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Total Day Sales: {formatBDT(preview?.totalSales ?? 0)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Live Variance Preview
          </p>
          <div className="mt-2">
            <VarianceBadge variance={liveVariance} />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            Declared − Expected Cash
          </p>
        </div>
      </div>

      {/* Submit Reconciliation Form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Calculator className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              {preview?.existingReconciliation
                ? "Update Submitted Reconciliation"
                : "Submit Daily Cash Count"}
            </h2>
          </div>
          {preview?.existingReconciliation && (
            <span className="text-xs text-slate-500">
              Last submitted by {preview.existingReconciliation.submittedBy.name}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="declared-cash"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-500"
            >
              Declared Physical Cash (BDT)
            </label>
            <input
              id="declared-cash"
              type="number"
              min={0}
              step="0.01"
              required
              value={declaredCashInput}
              onChange={(e) => setDeclaredCashInput(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
            />
          </div>

          <div>
            <label
              htmlFor="rec-notes"
              className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-500"
            >
              Notes (Optional)
            </label>
            <input
              id="rec-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Explain any shortage/overage..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting || !selectedLocationId}
            className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
          >
            {submitting
              ? "Saving..."
              : preview?.existingReconciliation
                ? "Update Reconciliation"
                : "Submit Reconciliation"}
          </button>
        </div>
      </form>

      {/* Reconciliation History Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Reconciliation History
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Outlet</th>
                <th className="px-4 py-3 font-medium">Expected Cash</th>
                <th className="px-4 py-3 font-medium">Declared Cash</th>
                <th className="px-4 py-3 font-medium">Variance</th>
                <th className="px-4 py-3 font-medium">Submitted By</th>
                <th className="px-4 py-3 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    No reconciliations submitted yet.
                  </td>
                </tr>
              ) : (
                history.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      {rec.date.slice(0, 10)}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {rec.location.name}
                    </td>
                    <td className="px-4 py-3 text-slate-900">
                      {formatBDT(rec.expectedCash)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {formatBDT(rec.declaredCash)}
                    </td>
                    <td className="px-4 py-3">
                      <VarianceBadge variance={Number(rec.variance)} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {rec.submittedBy.name}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {rec.notes || "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
