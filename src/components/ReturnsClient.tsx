"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";

interface SaleItemOption {
  id: string;
  variantId: string;
  quantity: number;
  returnedQty: number;
  unitPrice: string | number;
  variant: {
    id: string;
    sku: string;
    size: string;
    color: string;
    product: { name: string };
  };
}

interface LookedUpSale {
  id: string;
  invoiceNo: string;
  createdAt: string;
  paymentMethod: "CASH" | "CARD" | "BKASH";
  totalAmount: string | number;
  location: { id: string; name: string };
  items: SaleItemOption[];
}

interface OutletStockOption {
  variantId: string;
  quantity: number;
  variant: {
    id: string;
    sku: string;
    size: string;
    color: string;
    price: string | number;
    product: { name: string };
  };
}

interface ReturnHistoryRecord {
  id: string;
  type: "RETURN" | "EXCHANGE";
  reason: string | null;
  refundAmount: string | number;
  createdAt: string;
  sale: {
    invoiceNo: string;
    location: { name: string };
  };
  exchangeSale: {
    invoiceNo: string;
    totalAmount: string | number;
  } | null;
  items: {
    id: string;
    quantity: number;
    condition: "RESTOCKABLE" | "DAMAGED";
    variant: {
      sku: string;
      product: { name: string };
    };
  }[];
}

interface ReturnItemSelection {
  quantity: number;
  condition: "RESTOCKABLE" | "DAMAGED";
}

interface ExchangeRow {
  variantId: string;
  quantity: number;
}

function formatBDT(value: string | number) {
  return `৳${Number(value).toLocaleString("en-BD", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function ReturnsClient() {
  const [invoiceInput, setInvoiceInput] = useState("");
  const [searching, setSearching] = useState(false);
  const [lookedUpSale, setLookedUpSale] = useState<LookedUpSale | null>(null);
  const [lookupMeta, setLookupMeta] = useState<{
    daysElapsed: number;
    isExpired: boolean;
  }>({ daysElapsed: 0, isExpired: false });
  const [outletStocks, setOutletStocks] = useState<OutletStockOption[]>([]);

  const [returnType, setReturnType] = useState<"RETURN" | "EXCHANGE">("RETURN");
  const [reason, setReason] = useState("");
  const [selections, setSelections] = useState<
    Record<string, ReturnItemSelection>
  >({});
  const [exchangeRows, setExchangeRows] = useState<ExchangeRow[]>([]);
  const [exchangePaymentMethod, setExchangePaymentMethod] = useState<
    "CASH" | "CARD" | "BKASH"
  >("CASH");

  const [returnsHistory, setReturnsHistory] = useState<ReturnHistoryRecord[]>(
    []
  );
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadReturnsHistory = useCallback(async () => {
    try {
      const res = await fetch("/api/returns");
      const data = await res.json();
      if (res.ok) {
        setReturnsHistory(data.returns ?? []);
      }
    } catch {
      // Ignore transient history error
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/returns")
      .then((res) => res.json())
      .then((data) => {
        if (active && data.returns) {
          setReturnsHistory(data.returns);
        }
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = invoiceInput.trim();
    if (!trimmed) return;

    setError(null);
    setSuccessMsg(null);
    setSearching(true);
    setLookedUpSale(null);

    try {
      const res = await fetch(
        `/api/sales?invoiceNo=${encodeURIComponent(trimmed)}`
      );
      const data = await res.json();

      if (!res.ok) {
        setError(data.error ?? "Failed to look up invoice.");
        return;
      }

      const sale = (data.sales?.[0] as LookedUpSale | undefined) ?? null;
      if (!sale) {
        setError(`No accessible sale found for invoice "${trimmed}".`);
        return;
      }

      const elapsedMs = Date.now() - new Date(sale.createdAt).getTime();
      setLookupMeta({
        daysElapsed: Math.floor(elapsedMs / (1000 * 60 * 60 * 24)),
        isExpired: elapsedMs > 7 * 24 * 60 * 60 * 1000,
      });
      setLookedUpSale(sale);
      setExchangePaymentMethod(sale.paymentMethod);

      const initialSelections: Record<string, ReturnItemSelection> = {};
      for (const item of sale.items) {
        initialSelections[item.id] = { quantity: 0, condition: "RESTOCKABLE" };
      }
      setSelections(initialSelections);

      const stockRes = await fetch(
        `/api/stock?locationId=${encodeURIComponent(sale.location.id)}`
      );
      const stockData = await stockRes.json();
      if (stockRes.ok) {
        const available = ((stockData.stocks ?? []) as OutletStockOption[]).filter(
          (s) => s.quantity > 0
        );
        setOutletStocks(available);
        setExchangeRows(
          available[0] ? [{ variantId: available[0].variantId, quantity: 1 }] : []
        );
      }
    } catch {
      setError("Network error while looking up invoice.");
    } finally {
      setSearching(false);
    }
  }

  async function handleSubmitReturn(e: React.FormEvent) {
    e.preventDefault();
    if (!lookedUpSale) return;

    const selectedItems = Object.entries(selections)
      .filter(([, val]) => val.quantity > 0)
      .map(([saleItemId, val]) => ({
        saleItemId,
        quantity: val.quantity,
        condition: val.condition,
      }));

    if (selectedItems.length === 0) {
      setError("Select at least one item quantity to return.");
      return;
    }

    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/returns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          invoiceNo: lookedUpSale.invoiceNo,
          type: returnType,
          reason: reason.trim() || undefined,
          items: selectedItems,
          exchangeItems:
            returnType === "EXCHANGE" ? exchangeRows : undefined,
          exchangePaymentMethod:
            returnType === "EXCHANGE" ? exchangePaymentMethod : undefined,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to process return.");
        return;
      }

      const rec = data.returnRecord as ReturnHistoryRecord;
      setSuccessMsg(
        rec.exchangeSale
          ? `Processed ${rec.type} for ${rec.sale.invoiceNo}. Replacement invoice: ${rec.exchangeSale.invoiceNo}.`
          : `Processed ${rec.type} for ${rec.sale.invoiceNo} (Refund value: ${formatBDT(rec.refundAmount)}).`
      );
      setLookedUpSale(null);
      setReason("");
      await loadReturnsHistory();
    } catch {
      setError("Network error while submitting return.");
    } finally {
      setSubmitting(false);
    }
  }

  const { daysElapsed, isExpired } = lookupMeta;

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">
          7-Day Returns &amp; Exchanges
        </h1>
        <p className="text-sm text-slate-500">
          Look up an invoice, inspect item condition, and restock or exchange.
        </p>
      </div>

      {/* Invoice Lookup Bar */}
      <form
        onSubmit={handleLookup}
        className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={invoiceInput}
            onChange={(e) => setInvoiceInput(e.target.value)}
            placeholder="Enter invoice number (e.g. INV-20261218-A1B2)"
            required
            className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 text-sm text-slate-900 outline-none focus:border-slate-900"
          />
        </div>
        <button
          type="submit"
          disabled={searching}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
        >
          {searching ? "Searching..." : "Lookup Invoice"}
        </button>
      </form>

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

      {/* Return / Exchange Form */}
      {lookedUpSale && (
        <form
          onSubmit={handleSubmitReturn}
          className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <RotateCcw className="h-4 w-4 text-slate-700" />
                <h2 className="font-mono text-base font-semibold text-slate-900">
                  {lookedUpSale.invoiceNo}
                </h2>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {lookedUpSale.location.name} · Sold{" "}
                {new Date(lookedUpSale.createdAt).toLocaleString()}
              </p>
            </div>

            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                isExpired
                  ? "bg-red-100 text-red-700"
                  : "bg-emerald-50 text-emerald-700"
              }`}
            >
              {daysElapsed} day(s) elapsed{" "}
              {isExpired ? "(Expired > 7 days)" : "(Eligible)"}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-500">
                Action Type
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["RETURN", "EXCHANGE"] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setReturnType(t)}
                    className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                      returnType === t
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="return-reason"
                className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-500"
              >
                Reason (Optional)
              </label>
              <input
                id="return-reason"
                type="text"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="e.g. Size mismatch, stitching defect"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">SKU</th>
                  <th className="px-3 py-2 font-medium">Product</th>
                  <th className="px-3 py-2 font-medium">Unit Price</th>
                  <th className="px-3 py-2 font-medium">Returnable</th>
                  <th className="px-3 py-2 font-medium">Return Qty</th>
                  <th className="px-3 py-2 font-medium">Condition</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {lookedUpSale.items.map((item) => {
                  const returnableQty = item.quantity - item.returnedQty;
                  const current = selections[item.id] ?? {
                    quantity: 0,
                    condition: "RESTOCKABLE" as const,
                  };
                  return (
                    <tr key={item.id}>
                      <td className="px-3 py-2.5 font-mono text-xs font-medium text-slate-800">
                        {item.variant.sku}
                      </td>
                      <td className="px-3 py-2.5 text-slate-900">
                        {item.variant.product.name} ({item.variant.size}/
                        {item.variant.color})
                      </td>
                      <td className="px-3 py-2.5 text-slate-700">
                        {formatBDT(item.unitPrice)}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                        {returnableQty} / {item.quantity}
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="number"
                          min={0}
                          max={returnableQty}
                          disabled={returnableQty === 0}
                          value={current.quantity}
                          onChange={(e) => {
                            const val = Math.min(
                              returnableQty,
                              Math.max(0, Number(e.target.value) || 0)
                            );
                            setSelections((prev) => ({
                              ...prev,
                              [item.id]: { ...current, quantity: val },
                            }));
                          }}
                          className="w-20 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-slate-900 disabled:bg-slate-100"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <select
                          value={current.condition}
                          disabled={returnableQty === 0}
                          onChange={(e) =>
                            setSelections((prev) => ({
                              ...prev,
                              [item.id]: {
                                ...current,
                                condition: e.target.value as
                                  | "RESTOCKABLE"
                                  | "DAMAGED",
                              },
                            }))
                          }
                          className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 outline-none focus:border-slate-900 disabled:bg-slate-100"
                        >
                          <option value="RESTOCKABLE">RESTOCKABLE</option>
                          <option value="DAMAGED">DAMAGED</option>
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {returnType === "EXCHANGE" && (
            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-700">
                  Replacement Items ({lookedUpSale.location.name})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setExchangeRows((prev) => [
                      ...prev,
                      {
                        variantId: outletStocks[0]?.variantId ?? "",
                        quantity: 1,
                      },
                    ])
                  }
                  disabled={outletStocks.length === 0}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Replacement
                </button>
              </div>

              {outletStocks.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No in-stock variants available at this outlet for exchange.
                </p>
              ) : (
                <>
                  {exchangeRows.map((row, index) => (
                    <div key={index} className="flex items-center gap-2">
                      <select
                        value={row.variantId}
                        onChange={(e) =>
                          setExchangeRows((prev) =>
                            prev.map((r, i) =>
                              i === index
                                ? { ...r, variantId: e.target.value }
                                : r
                            )
                          )
                        }
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                      >
                        {outletStocks.map((s) => (
                          <option key={s.variantId} value={s.variantId}>
                            {s.variant.sku} — {s.variant.product.name} (
                            {s.variant.size}/{s.variant.color}) ·{" "}
                            {formatBDT(s.variant.price)} · Stock: {s.quantity}
                          </option>
                        ))}
                      </select>

                      <input
                        type="number"
                        min={1}
                        value={row.quantity}
                        onChange={(e) =>
                          setExchangeRows((prev) =>
                            prev.map((r, i) =>
                              i === index
                                ? {
                                    ...r,
                                    quantity: Math.max(
                                      1,
                                      Number(e.target.value) || 1
                                    ),
                                  }
                                : r
                            )
                          )
                        }
                        className="w-20 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                      />

                      {exchangeRows.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExchangeRows((prev) =>
                              prev.filter((_, i) => i !== index)
                            )
                          }
                          className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}

                  <div className="flex items-center gap-2 pt-1">
                    <span className="text-xs font-medium text-slate-600">
                      Exchange Payment Method:
                    </span>
                    <select
                      value={exchangePaymentMethod}
                      onChange={(e) =>
                        setExchangePaymentMethod(
                          e.target.value as "CASH" | "CARD" | "BKASH"
                        )
                      }
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-900"
                    >
                      <option value="CASH">CASH</option>
                      <option value="CARD">CARD</option>
                      <option value="BKASH">BKASH</option>
                    </select>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
            >
              {submitting ? "Processing..." : `Submit ${returnType}`}
            </button>
          </div>
        </form>
      )}

      {/* Returns History Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Recent Returns &amp; Exchanges
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Original Invoice</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Outlet</th>
                <th className="px-4 py-3 font-medium">Returned Items</th>
                <th className="px-4 py-3 font-medium">Refund / Exchange</th>
                <th className="px-4 py-3 font-medium">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loadingHistory ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    Loading returns...
                  </td>
                </tr>
              ) : returnsHistory.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    No returns or exchanges recorded yet.
                  </td>
                </tr>
              ) : (
                returnsHistory.map((rec) => (
                  <tr key={rec.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      {rec.sale.invoiceNo}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          rec.type === "EXCHANGE"
                            ? "bg-indigo-50 text-indigo-700"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {rec.type}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {rec.sale.location.name}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {rec.items
                        .map(
                          (i) =>
                            `${i.variant.sku} × ${i.quantity} (${i.condition})`
                        )
                        .join(", ")}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-semibold text-slate-900">
                        {formatBDT(rec.refundAmount)}
                      </div>
                      {rec.exchangeSale && (
                        <div className="font-mono text-indigo-700">
                          → {rec.exchangeSale.invoiceNo} (
                          {formatBDT(rec.exchangeSale.totalAmount)})
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(rec.createdAt).toLocaleString()}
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
