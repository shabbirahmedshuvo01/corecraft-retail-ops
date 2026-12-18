"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  PackageCheck,
  Plus,
  Trash2,
  Truck,
} from "lucide-react";

interface LocationItem {
  id: string;
  name: string;
  type: "WAREHOUSE" | "OUTLET";
}

interface WarehouseStockItem {
  id: string;
  variantId: string;
  quantity: number;
  location: { id: string; name: string; type: "WAREHOUSE" | "OUTLET" };
  variant: {
    id: string;
    sku: string;
    size: string;
    color: string;
    product: { id: string; name: string };
  };
}

interface TransferItemRecord {
  id: string;
  variantId: string;
  sentQty: number;
  receivedQty: number;
  missingQty: number;
  variant: {
    sku: string;
    size: string;
    color: string;
    product: { name: string };
  };
}

interface TransferRecord {
  id: string;
  transferNo: string;
  status: "IN_TRANSIT" | "RECEIVED" | "RECEIVED_WITH_DISCREPANCY";
  notes: string | null;
  createdAt: string;
  receivedAt: string | null;
  fromLocation: { id: string; name: string };
  toLocation: { id: string; name: string };
  items: TransferItemRecord[];
}

interface DispatchRow {
  variantId: string;
  sentQty: number;
}

interface TransfersClientProps {
  userRole: "OWNER" | "MANAGER";
  assignedLocationId: string | null;
}

function StatusBadge({ status }: { status: TransferRecord["status"] }) {
  if (status === "IN_TRANSIT") {
    return (
      <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold text-blue-700">
        IN_TRANSIT
      </span>
    );
  }
  if (status === "RECEIVED") {
    return (
      <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
        RECEIVED
      </span>
    );
  }
  return (
    <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
      RECEIVED_WITH_DISCREPANCY
    </span>
  );
}

export function TransfersClient({
  userRole,
  assignedLocationId,
}: TransfersClientProps) {
  const [outlets, setOutlets] = useState<LocationItem[]>([]);
  const [warehouseStocks, setWarehouseStocks] = useState<WarehouseStockItem[]>(
    []
  );
  const [transfers, setTransfers] = useState<TransferRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Dispatch form state (OWNER only)
  const [toLocationId, setToLocationId] = useState("");
  const [dispatchNotes, setDispatchNotes] = useState("");
  const [dispatchRows, setDispatchRows] = useState<DispatchRow[]>([
    { variantId: "", sentQty: 1 },
  ]);
  const [dispatching, setDispatching] = useState(false);

  // Receive shipment state
  const [receivingTransfer, setReceivingTransfer] =
    useState<TransferRecord | null>(null);
  const [receivedQtys, setReceivedQtys] = useState<Record<string, number>>({});
  const [receiveNotes, setReceiveNotes] = useState("");
  const [submittingReceive, setSubmittingReceive] = useState(false);

  const refreshData = useCallback(async () => {
    try {
      const transfersRes = await fetch("/api/transfers");
      const transfersData = await transfersRes.json();
      if (!transfersRes.ok) {
        setError(transfersData.error ?? "Failed to load transfers.");
      } else {
        setTransfers(transfersData.transfers ?? []);
      }

      if (userRole === "OWNER") {
        const [locRes, stockRes] = await Promise.all([
          fetch("/api/locations"),
          fetch("/api/stock"),
        ]);
        const [locData, stockData] = await Promise.all([
          locRes.json(),
          stockRes.json(),
        ]);

        if (locRes.ok) {
          const allLocations = (locData.locations ?? []) as LocationItem[];
          const outletList = allLocations.filter((l) => l.type === "OUTLET");
          setOutlets(outletList);
          setToLocationId((prev) => prev || outletList[0]?.id || "");
        }

        if (stockRes.ok) {
          const whStocks = (
            (stockData.stocks ?? []) as WarehouseStockItem[]
          ).filter((s) => s.location.type === "WAREHOUSE");
          setWarehouseStocks(whStocks);
          setDispatchRows((prev) =>
            prev.map((row, idx) =>
              idx === 0 && !row.variantId && whStocks[0]
                ? { ...row, variantId: whStocks[0].variantId }
                : row
            )
          );
        }
      }
    } catch {
      setError("Failed to load transfer data.");
    } finally {
      setLoading(false);
    }
  }, [userRole]);

  useEffect(() => {
    let active = true;

    async function loadInitial() {
      try {
        const transfersRes = await fetch("/api/transfers");
        const transfersData = await transfersRes.json();
        if (!active) return;

        if (!transfersRes.ok) {
          setError(transfersData.error ?? "Failed to load transfers.");
        } else {
          setTransfers(transfersData.transfers ?? []);
        }

        if (userRole === "OWNER") {
          const [locRes, stockRes] = await Promise.all([
            fetch("/api/locations"),
            fetch("/api/stock"),
          ]);
          const [locData, stockData] = await Promise.all([
            locRes.json(),
            stockRes.json(),
          ]);
          if (!active) return;

          if (locRes.ok) {
            const allLocations = (locData.locations ?? []) as LocationItem[];
            const outletList = allLocations.filter((l) => l.type === "OUTLET");
            setOutlets(outletList);
            setToLocationId((prev) => prev || outletList[0]?.id || "");
          }

          if (stockRes.ok) {
            const whStocks = (
              (stockData.stocks ?? []) as WarehouseStockItem[]
            ).filter((s) => s.location.type === "WAREHOUSE");
            setWarehouseStocks(whStocks);
            setDispatchRows((prev) =>
              prev.map((row, idx) =>
                idx === 0 && !row.variantId && whStocks[0]
                  ? { ...row, variantId: whStocks[0].variantId }
                  : row
              )
            );
          }
        }
      } catch {
        if (active) setError("Failed to load transfer data.");
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadInitial();

    return () => {
      active = false;
    };
  }, [userRole]);

  function addDispatchRow() {
    const defaultVariantId = warehouseStocks[0]?.variantId ?? "";
    setDispatchRows((prev) => [
      ...prev,
      { variantId: defaultVariantId, sentQty: 1 },
    ]);
  }

  function removeDispatchRow(index: number) {
    setDispatchRows((prev) => prev.filter((_, idx) => idx !== index));
  }

  function updateDispatchRow(
    index: number,
    patch: Partial<DispatchRow>
  ) {
    setDispatchRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, ...patch } : row))
    );
  }

  async function handleDispatch(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setDispatching(true);

    try {
      const res = await fetch("/api/transfers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          toLocationId,
          notes: dispatchNotes.trim() || undefined,
          items: dispatchRows.map((r) => ({
            variantId: r.variantId,
            sentQty: Number(r.sentQty),
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to dispatch transfer.");
        return;
      }

      setSuccessMsg(
        `Dispatched ${data.transfer.transferNo} to ${data.transfer.toLocation.name} (IN_TRANSIT).`
      );
      setDispatchNotes("");
      setDispatchRows([
        { variantId: warehouseStocks[0]?.variantId ?? "", sentQty: 1 },
      ]);
      await refreshData();
    } catch {
      setError("Network error while dispatching transfer.");
    } finally {
      setDispatching(false);
    }
  }

  function openReceivePanel(transfer: TransferRecord) {
    setError(null);
    setSuccessMsg(null);
    setReceivingTransfer(transfer);
    setReceiveNotes("");
    const initial: Record<string, number> = {};
    for (const item of transfer.items) {
      initial[item.id] = item.sentQty;
    }
    setReceivedQtys(initial);
  }

  async function handleConfirmReceive(e: React.FormEvent) {
    e.preventDefault();
    if (!receivingTransfer) return;

    setError(null);
    setSuccessMsg(null);
    setSubmittingReceive(true);

    try {
      const res = await fetch(
        `/api/transfers/${encodeURIComponent(receivingTransfer.id)}/receive`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            notes: receiveNotes.trim() || undefined,
            items: receivingTransfer.items.map((item) => ({
              transferItemId: item.id,
              receivedQty: Number(receivedQtys[item.id] ?? 0),
            })),
          }),
        }
      );

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to receive shipment.");
        return;
      }

      setSuccessMsg(
        `Transfer ${data.transfer.transferNo} marked as ${data.transfer.status}.`
      );
      setReceivingTransfer(null);
      await refreshData();
    } catch {
      setError("Network error while receiving shipment.");
    } finally {
      setSubmittingReceive(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">
          Warehouse-to-Outlet Transfers
        </h1>
        <p className="text-sm text-slate-500">
          Track in-transit shipments and record received vs. missing quantities.
        </p>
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

      {/* Owner-only Dispatch Form */}
      {userRole === "OWNER" && (
        <form
          onSubmit={handleDispatch}
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Truck className="h-4 w-4 text-slate-700" />
            <h2 className="text-sm font-semibold text-slate-900">
              Dispatch Transfer (Central Warehouse → Outlet)
            </h2>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="to-outlet"
                className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-500"
              >
                Destination Outlet
              </label>
              <select
                id="to-outlet"
                value={toLocationId}
                onChange={(e) => setToLocationId(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
              >
                {outlets.map((outlet) => (
                  <option key={outlet.id} value={outlet.id}>
                    {outlet.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="dispatch-notes"
                className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-500"
              >
                Notes (Optional)
              </label>
              <input
                id="dispatch-notes"
                type="text"
                value={dispatchNotes}
                onChange={(e) => setDispatchNotes(e.target.value)}
                placeholder="e.g. Weekly restock batch"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
                Items to Dispatch
              </span>
              <button
                type="button"
                onClick={addDispatchRow}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Item
              </button>
            </div>

            {dispatchRows.map((row, index) => (
              <div
                key={index}
                className="flex flex-wrap items-center gap-2 sm:flex-nowrap"
              >
                <select
                  value={row.variantId}
                  onChange={(e) =>
                    updateDispatchRow(index, { variantId: e.target.value })
                  }
                  required
                  className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                >
                  {warehouseStocks.map((ws) => (
                    <option key={ws.variantId} value={ws.variantId}>
                      {ws.variant.sku} — {ws.variant.product.name} (
                      {ws.variant.size}/{ws.variant.color}) · WH Stock:{" "}
                      {ws.quantity}
                    </option>
                  ))}
                </select>

                <input
                  type="number"
                  min={1}
                  value={row.sentQty}
                  onChange={(e) =>
                    updateDispatchRow(index, {
                      sentQty: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                  required
                  className="w-24 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
                  aria-label="Sent quantity"
                />

                {dispatchRows.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeDispatchRow(index)}
                    className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    aria-label="Remove row"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={dispatching || !toLocationId}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
            >
              {dispatching ? "Dispatching..." : "Dispatch Transfer"}
            </button>
          </div>
        </form>
      )}

      {/* Receive Shipment Inline Panel */}
      {receivingTransfer && (
        <form
          onSubmit={handleConfirmReceive}
          className="space-y-4 rounded-xl border-2 border-slate-900 bg-white p-5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <PackageCheck className="h-4 w-4 text-slate-900" />
              <h2 className="text-sm font-semibold text-slate-900">
                Receive Shipment — {receivingTransfer.transferNo} (
                {receivingTransfer.toLocation.name})
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setReceivingTransfer(null)}
              className="text-xs font-medium text-slate-500 hover:text-slate-900"
            >
              Cancel
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-3 py-2 font-medium">SKU</th>
                  <th className="px-3 py-2 font-medium">Product</th>
                  <th className="px-3 py-2 font-medium">Sent Qty</th>
                  <th className="px-3 py-2 font-medium">Received Qty</th>
                  <th className="px-3 py-2 font-medium">Missing (Shrinkage)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {receivingTransfer.items.map((item) => {
                  const recQty = receivedQtys[item.id] ?? 0;
                  const missing = Math.max(0, item.sentQty - recQty);
                  return (
                    <tr key={item.id}>
                      <td className="px-3 py-2.5 font-mono text-xs font-medium text-slate-800">
                        {item.variant.sku}
                      </td>
                      <td className="px-3 py-2.5 text-slate-900">
                        {item.variant.product.name} ({item.variant.size}/
                        {item.variant.color})
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-slate-900">
                        {item.sentQty}
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="number"
                          min={0}
                          max={item.sentQty}
                          value={recQty}
                          onChange={(e) => {
                            const val = Math.min(
                              item.sentQty,
                              Math.max(0, Number(e.target.value) || 0)
                            );
                            setReceivedQtys((prev) => ({
                              ...prev,
                              [item.id]: val,
                            }));
                          }}
                          className="w-24 rounded-md border border-slate-300 px-2.5 py-1.5 text-sm text-slate-900 outline-none focus:border-slate-900"
                        />
                      </td>
                      <td className="px-3 py-2.5">
                        <span
                          className={`font-semibold ${
                            missing > 0 ? "text-amber-700" : "text-slate-500"
                          }`}
                        >
                          {missing}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <input
              type="text"
              value={receiveNotes}
              onChange={(e) => setReceiveNotes(e.target.value)}
              placeholder="Optional receipt/discrepancy notes..."
              className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 outline-none focus:border-slate-900"
            />
            <button
              type="submit"
              disabled={submittingReceive}
              className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:opacity-50"
            >
              {submittingReceive ? "Confirming..." : "Confirm Receipt"}
            </button>
          </div>
        </form>
      )}

      {/* Transfers Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">
            Transfer History
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Transfer No</th>
                <th className="px-4 py-3 font-medium">Route</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Sent / Rec / Miss</th>
                <th className="px-4 py-3 font-medium">Timestamps</th>
                <th className="px-4 py-3 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    Loading transfers...
                  </td>
                </tr>
              ) : transfers.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    No transfers found.
                  </td>
                </tr>
              ) : (
                transfers.map((trf) => {
                  const totalSent = trf.items.reduce(
                    (s, i) => s + i.sentQty,
                    0
                  );
                  const totalRec = trf.items.reduce(
                    (s, i) => s + i.receivedQty,
                    0
                  );
                  const totalMiss = trf.items.reduce(
                    (s, i) => s + i.missingQty,
                    0
                  );
                  const canReceive =
                    trf.status === "IN_TRANSIT" &&
                    (userRole === "OWNER" ||
                      trf.toLocation.id === assignedLocationId);

                  return (
                    <tr key={trf.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <div className="font-mono text-xs font-semibold text-slate-900">
                          {trf.transferNo}
                        </div>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {trf.items
                            .map((i) => `${i.variant.sku} × ${i.sentQty}`)
                            .join(", ")}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium">
                          {trf.fromLocation.name}
                          <ArrowRight className="h-3 w-3 text-slate-400" />
                          {trf.toLocation.name}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={trf.status} />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {totalSent} / {totalRec} /{" "}
                        <span
                          className={
                            totalMiss > 0 ? "font-semibold text-amber-700" : ""
                          }
                        >
                          {totalMiss}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        <div>
                          Sent: {new Date(trf.createdAt).toLocaleString()}
                        </div>
                        {trf.receivedAt && (
                          <div>
                            Rec: {new Date(trf.receivedAt).toLocaleString()}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {canReceive ? (
                          <button
                            type="button"
                            onClick={() => openReceivePanel(trf)}
                            className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800"
                          >
                            Receive Shipment
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
