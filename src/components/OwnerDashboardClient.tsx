"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowLeftRight,
  Calculator,
  PackageX,
  RotateCcw,
  ShoppingBag,
  TrendingUp,
  Truck,
} from "lucide-react";

interface OutletSaleRow {
  locationId: string;
  locationName: string;
  dayRevenue: number;
  dayCash: number;
  dayCard: number;
  dayBkash: number;
  daySaleCount: number;
  allTimeRevenue: number;
  allTimeSaleCount: number;
}

interface VarianceRow {
  id: string;
  date: string;
  locationName: string;
  expectedCash: number;
  declaredCash: number;
  variance: number;
  status: "EXACT" | "SHORTAGE" | "OVERAGE";
  notes: string | null;
  submittedByName: string;
}

interface DiscrepancyTransfer {
  id: string;
  transferNo: string;
  toLocationName: string;
  receivedAt: string | null;
  missingQty: number;
  items: {
    sku: string;
    productName: string;
    sentQty: number;
    receivedQty: number;
    missingQty: number;
  }[];
}

interface LowStockAlert {
  id: string;
  locationName: string;
  locationType: "WAREHOUSE" | "OUTLET";
  sku: string;
  productName: string;
  size: string;
  color: string;
  quantity: number;
  lowStockThreshold: number;
}

interface DashboardData {
  date: string;
  kpis: {
    dayRevenue: number;
    allTimeRevenue: number;
    selectedDateVariance: number;
    totalCashVariance: number;
    unitsInTransit: number;
    totalMissingQty: number;
    lowStockCount: number;
  };
  outletSales: OutletSaleRow[];
  cashVariances: {
    records: VarianceRow[];
    selectedDateTotalVariance: number;
    allTimeTotalVariance: number;
    shortageCount: number;
    overageCount: number;
  };
  transfersSummary: {
    inTransitCount: number;
    unitsInTransit: number;
    discrepancyCount: number;
    totalMissingQty: number;
    discrepancyTransfers: DiscrepancyTransfer[];
  };
  lowStockAlerts: LowStockAlert[];
}

function formatBDT(value: number) {
  return `৳${value.toLocaleString("en-BD", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function OwnerDashboardClient({ defaultDate }: { defaultDate: string }) {
  const [selectedDate, setSelectedDate] = useState(defaultDate);
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/dashboard?date=${encodeURIComponent(selectedDate)}`)
      .then(async (res) => {
        const json = await res.json();
        if (!active) return;
        if (!res.ok) {
          setError(json.error ?? "Failed to load dashboard.");
        } else {
          setData(json as DashboardData);
        }
      })
      .catch(() => {
        if (active) setError("Network error while loading dashboard.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedDate]);

  return (
    <div className="space-y-6">
      {/* Header + Date Selector + Quick Links */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Owner Overview
          </p>
          <h1 className="mt-0.5 text-xl font-semibold text-slate-900">
            CoreCraft Dhaka Retail Operations
          </h1>
          <p className="text-sm text-slate-500">
            Central Warehouse + Dhanmondi, Banani &amp; Uttara Outlets
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label
              htmlFor="dash-date"
              className="text-xs font-medium uppercase tracking-wider text-slate-500"
            >
              Date
            </label>
            <input
              id="dash-date"
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setLoading(true);
                setError(null);
                setSelectedDate(e.target.value);
              }}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 outline-none focus:border-slate-900"
            />
          </div>
        </div>
      </div>

      {/* Quick Action Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Link
          href="/pos"
          className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 shadow-sm hover:border-slate-300 hover:bg-slate-50"
        >
          <ShoppingBag className="h-4 w-4 text-slate-700" />
          <span>POS &amp; Stock</span>
        </Link>
        <Link
          href="/transfers"
          className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 shadow-sm hover:border-slate-300 hover:bg-slate-50"
        >
          <ArrowLeftRight className="h-4 w-4 text-slate-700" />
          <span>Dispatch Transfers</span>
        </Link>
        <Link
          href="/returns"
          className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 shadow-sm hover:border-slate-300 hover:bg-slate-50"
        >
          <RotateCcw className="h-4 w-4 text-slate-700" />
          <span>Returns &amp; Exchanges</span>
        </Link>
        <Link
          href="/reconciliation"
          className="flex items-center gap-2.5 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-medium text-slate-800 shadow-sm hover:border-slate-300 hover:bg-slate-50"
        >
          <Calculator className="h-4 w-4 text-slate-700" />
          <span>Cash Reconciliation</span>
        </Link>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-500">
            <span>Revenue ({selectedDate})</span>
            <TrendingUp className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {loading ? "—" : formatBDT(data?.kpis.dayRevenue ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            All-time: {formatBDT(data?.kpis.allTimeRevenue ?? 0)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-500">
            <span>Cash Variance</span>
            <Calculator className="h-4 w-4 text-slate-400" />
          </div>
          <p
            className={`mt-2 text-2xl font-semibold ${
              (data?.kpis.totalCashVariance ?? 0) < 0
                ? "text-red-700"
                : (data?.kpis.totalCashVariance ?? 0) > 0
                  ? "text-amber-700"
                  : "text-emerald-700"
            }`}
          >
            {loading ? "—" : formatBDT(data?.kpis.totalCashVariance ?? 0)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {selectedDate}: {formatBDT(data?.kpis.selectedDateVariance ?? 0)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-500">
            <span>Units In Transit</span>
            <Truck className="h-4 w-4 text-slate-400" />
          </div>
          <p className="mt-2 text-2xl font-semibold text-slate-900">
            {loading ? "—" : data?.kpis.unitsInTransit ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {data?.transfersSummary.inTransitCount ?? 0} active shipment(s)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-500">
            <span>Shrinkage / Missing</span>
            <PackageX className="h-4 w-4 text-slate-400" />
          </div>
          <p
            className={`mt-2 text-2xl font-semibold ${
              (data?.kpis.totalMissingQty ?? 0) > 0
                ? "text-amber-700"
                : "text-slate-900"
            }`}
          >
            {loading ? "—" : data?.kpis.totalMissingQty ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {data?.transfersSummary.discrepancyCount ?? 0} discrepant transfer(s)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-medium uppercase tracking-wider text-slate-500">
            <span>Low-Stock Alerts</span>
            <AlertTriangle className="h-4 w-4 text-slate-400" />
          </div>
          <p
            className={`mt-2 text-2xl font-semibold ${
              (data?.kpis.lowStockCount ?? 0) > 0
                ? "text-amber-700"
                : "text-emerald-700"
            }`}
          >
            {loading ? "—" : data?.kpis.lowStockCount ?? 0}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            At or below threshold
          </p>
        </div>
      </div>

      {/* Per-Outlet Sales Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Outlet Sales Breakdown
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Outlet</th>
                <th className="px-4 py-3 font-medium">Day Revenue</th>
                <th className="px-4 py-3 font-medium">Day Cash</th>
                <th className="px-4 py-3 font-medium">Day Card + bKash</th>
                <th className="px-4 py-3 font-medium">Day Invoices</th>
                <th className="px-4 py-3 font-medium">All-Time Revenue</th>
                <th className="px-4 py-3 font-medium">All-Time Invoices</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.outletSales ?? []).map((row) => (
                <tr key={row.locationId} className="hover:bg-slate-50/60">
                  <td className="px-4 py-3 font-medium text-slate-900">
                    {row.locationName}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {formatBDT(row.dayRevenue)}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {formatBDT(row.dayCash)}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {formatBDT(row.dayCard + row.dayBkash)}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {row.daySaleCount}
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-900">
                    {formatBDT(row.allTimeRevenue)}
                  </td>
                  <td className="px-4 py-3 text-slate-700">
                    {row.allTimeSaleCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Two-Column Section: Low Stock Alerts + Shrinkage/Discrepancy */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Low Stock Alerts */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Low-Stock Alerts
            </h2>
            <Link
              href="/transfers"
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              Restock via Transfers →
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Location</th>
                  <th className="px-4 py-2.5 font-medium">SKU / Product</th>
                  <th className="px-4 py-2.5 font-medium">Qty / Min</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(data?.lowStockAlerts ?? []).length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="px-4 py-6 text-center text-slate-500"
                    >
                      All stock levels are above threshold.
                    </td>
                  </tr>
                ) : (
                  (data?.lowStockAlerts ?? []).map((alert) => (
                    <tr key={alert.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-2.5 text-xs font-medium text-slate-800">
                        {alert.locationName}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="font-mono text-xs font-semibold text-slate-900">
                          {alert.sku}
                        </div>
                        <div className="text-xs text-slate-500">
                          {alert.productName} ({alert.size}/{alert.color})
                        </div>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs font-semibold text-slate-900">
                        {alert.quantity} / {alert.lowStockThreshold}
                      </td>
                      <td className="px-4 py-2.5">
                        {alert.quantity === 0 ? (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                            OUT
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            LOW
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Transfer Shrinkage / Discrepancies */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              In-Transit &amp; Transfer Shrinkage
            </h2>
            <Link
              href="/transfers"
              className="text-xs font-medium text-indigo-600 hover:underline"
            >
              View All Transfers →
            </Link>
          </div>
          <div className="divide-y divide-slate-100 p-5">
            <div className="pb-3 text-xs text-slate-600">
              Active in-transit shipments:{" "}
              <span className="font-semibold text-slate-900">
                {data?.transfersSummary.inTransitCount ?? 0}
              </span>{" "}
              ({data?.transfersSummary.unitsInTransit ?? 0} units)
            </div>

            {(data?.transfersSummary.discrepancyTransfers ?? []).length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">
                No transfer discrepancies recorded.
              </p>
            ) : (
              (data?.transfersSummary.discrepancyTransfers ?? []).map((trf) => (
                <div key={trf.id} className="py-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-semibold text-slate-900">
                      {trf.transferNo} → {trf.toLocationName}
                    </span>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                      Missing: {trf.missingQty}
                    </span>
                  </div>
                  <div className="mt-1 text-slate-600">
                    {trf.items
                      .map(
                        (i) =>
                          `${i.sku}: sent ${i.sentQty}, rec ${i.receivedQty} (missing ${i.missingQty})`
                      )
                      .join(" · ")}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Cash Variances Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Recent Cash Reconciliations &amp; Variances
          </h2>
          <Link
            href="/reconciliation"
            className="text-xs font-medium text-indigo-600 hover:underline"
          >
            Open Reconciliation →
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Outlet</th>
                <th className="px-4 py-3 font-medium">Expected</th>
                <th className="px-4 py-3 font-medium">Declared</th>
                <th className="px-4 py-3 font-medium">Variance</th>
                <th className="px-4 py-3 font-medium">Submitted By</th>
                <th className="px-4 py-3 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.cashVariances.records ?? []).length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-6 text-center text-slate-500"
                  >
                    No cash reconciliations submitted yet.
                  </td>
                </tr>
              ) : (
                (data?.cashVariances.records ?? []).map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      {rec.date}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {rec.locationName}
                    </td>
                    <td className="px-4 py-3 text-slate-900">
                      {formatBDT(rec.expectedCash)}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {formatBDT(rec.declaredCash)}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          rec.status === "EXACT"
                            ? "bg-emerald-50 text-emerald-700"
                            : rec.status === "SHORTAGE"
                              ? "bg-red-100 text-red-700"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {rec.status} ({formatBDT(rec.variance)})
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {rec.submittedByName}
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
