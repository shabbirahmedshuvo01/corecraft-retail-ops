"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Minus,
  Plus,
  ShoppingCart,
  Trash2,
} from "lucide-react";

interface LocationItem {
  id: string;
  name: string;
  type: "WAREHOUSE" | "OUTLET";
}

interface StockRow {
  id: string;
  locationId: string;
  variantId: string;
  quantity: number;
  location: { id: string; name: string; type: "WAREHOUSE" | "OUTLET" };
  variant: {
    id: string;
    sku: string;
    size: string;
    color: string;
    price: string | number;
    lowStockThreshold: number;
    product: { id: string; name: string; category: string };
  };
}

interface SaleRecord {
  id: string;
  invoiceNo: string;
  paymentMethod: "CASH" | "CARD" | "BKASH";
  totalAmount: string | number;
  createdAt: string;
  location: { id: string; name: string };
  cashier: { id: string; name: string; email: string };
  items: {
    id: string;
    quantity: number;
    unitPrice: string | number;
    variant: {
      sku: string;
      size: string;
      color: string;
      product: { name: string };
    };
  }[];
}

interface CartItem {
  variantId: string;
  sku: string;
  productName: string;
  size: string;
  color: string;
  unitPrice: number;
  quantity: number;
  maxStock: number;
}

interface PosClientProps {
  userRole: "OWNER" | "MANAGER";
  assignedLocationId: string | null;
}

function formatBDT(value: string | number) {
  return `৳${Number(value).toLocaleString("en-BD", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function PosClient({ userRole, assignedLocationId }: PosClientProps) {
  const [outlets, setOutlets] = useState<LocationItem[]>([]);
  const [selectedLocationId, setSelectedLocationId] = useState<string>(
    assignedLocationId ?? ""
  );
  const [stocks, setStocks] = useState<StockRow[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "CARD" | "BKASH">(
    "CASH"
  );
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SaleRecord | null>(null);

  useEffect(() => {
    async function loadLocations() {
      try {
        const res = await fetch("/api/locations");
        const data = await res.json();
        if (!res.ok) {
          setError(data.error ?? "Failed to load locations.");
          return;
        }
        const outletList = (data.locations as LocationItem[]).filter(
          (loc) => loc.type === "OUTLET"
        );
        setOutlets(outletList);
        if (!assignedLocationId && outletList.length > 0) {
          setSelectedLocationId(outletList[0].id);
        }
      } catch {
        setError("Failed to load locations.");
      }
    }
    loadLocations();
  }, [assignedLocationId]);

  const loadOutletData = useCallback(async (locationId: string) => {
    if (!locationId) return;
    try {
      const [stockRes, salesRes] = await Promise.all([
        fetch(`/api/stock?locationId=${encodeURIComponent(locationId)}`),
        fetch(`/api/sales?locationId=${encodeURIComponent(locationId)}`),
      ]);
      const [stockData, salesData] = await Promise.all([
        stockRes.json(),
        salesRes.json(),
      ]);

      if (!stockRes.ok) {
        setError(stockData.error ?? "Failed to load stock.");
      } else {
        setStocks(stockData.stocks ?? []);
      }

      if (salesRes.ok) {
        setSales(salesData.sales ?? []);
      }
    } catch {
      setError("Failed to load outlet data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!selectedLocationId) return;
    let active = true;

    Promise.all([
      fetch(`/api/stock?locationId=${encodeURIComponent(selectedLocationId)}`),
      fetch(`/api/sales?locationId=${encodeURIComponent(selectedLocationId)}`),
    ])
      .then(async ([stockRes, salesRes]) => {
        const [stockData, salesData] = await Promise.all([
          stockRes.json(),
          salesRes.json(),
        ]);
        if (!active) return;

        if (!stockRes.ok) {
          setError(stockData.error ?? "Failed to load stock.");
        } else {
          setStocks(stockData.stocks ?? []);
        }

        if (salesRes.ok) {
          setSales(salesData.sales ?? []);
        }
      })
      .catch(() => {
        if (active) setError("Failed to load outlet data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [selectedLocationId]);

  function handleLocationChange(newLocationId: string) {
    setLoading(true);
    setSelectedLocationId(newLocationId);
    setCart([]);
    setError(null);
    setReceipt(null);
  }

  function addToCart(row: StockRow) {
    setError(null);
    setReceipt(null);
    setCart((prev) => {
      const existing = prev.find((item) => item.variantId === row.variantId);
      if (existing) {
        return prev.map((item) =>
          item.variantId === row.variantId
            ? { ...item, quantity: item.quantity + 1, maxStock: row.quantity }
            : item
        );
      }
      return [
        ...prev,
        {
          variantId: row.variantId,
          sku: row.variant.sku,
          productName: row.variant.product.name,
          size: row.variant.size,
          color: row.variant.color,
          unitPrice: Number(row.variant.price),
          quantity: 1,
          maxStock: row.quantity,
        },
      ];
    });
  }

  function updateCartQty(variantId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) =>
          item.variantId === variantId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  }

  function removeFromCart(variantId: string) {
    setCart((prev) => prev.filter((item) => item.variantId !== variantId));
  }

  const cartTotal = cart.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );

  async function handleCheckout() {
    if (!selectedLocationId || cart.length === 0) return;
    setError(null);
    setReceipt(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locationId: selectedLocationId,
          paymentMethod,
          items: cart.map((item) => ({
            variantId: item.variantId,
            quantity: item.quantity,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to complete sale.");
        return;
      }

      setReceipt(data.sale as SaleRecord);
      setCart([]);
      await loadOutletData(selectedLocationId);
    } catch {
      setError("Network error while completing sale.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header + Outlet Selector */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            Point of Sale &amp; Outlet Stock
          </h1>
          <p className="text-sm text-slate-500">
            Atomic checkout with negative-stock concurrency protection.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label
            htmlFor="outlet-select"
            className="text-sm font-medium text-slate-700"
          >
            Outlet:
          </label>
          {userRole === "OWNER" ? (
            <select
              id="outlet-select"
              value={selectedLocationId}
              onChange={(e) => handleLocationChange(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-900 outline-none focus:border-slate-900"
            >
              {outlets.map((outlet) => (
                <option key={outlet.id} value={outlet.id}>
                  {outlet.name}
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
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {receipt && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-4 w-4 text-emerald-700" />
            <span>Sale Completed — {receipt.invoiceNo}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-4 text-xs text-emerald-800">
            <span>Outlet: {receipt.location.name}</span>
            <span>Payment: {receipt.paymentMethod}</span>
            <span>Total: {formatBDT(receipt.totalAmount)}</span>
            <span>
              Items:{" "}
              {receipt.items
                .map((i) => `${i.variant.sku} × ${i.quantity}`)
                .join(", ")}
            </span>
          </div>
        </div>
      )}

      {/* Main Grid: Stock Table + Cart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-2">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">
              Available Variants
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">SKU</th>
                  <th className="px-4 py-3 font-medium">Product</th>
                  <th className="px-4 py-3 font-medium">Variant</th>
                  <th className="px-4 py-3 font-medium">Price</th>
                  <th className="px-4 py-3 font-medium">Stock</th>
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
                      Loading stock...
                    </td>
                  </tr>
                ) : stocks.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-8 text-center text-slate-500"
                    >
                      No stock records found for this outlet.
                    </td>
                  </tr>
                ) : (
                  stocks.map((row) => {
                    const isOut = row.quantity === 0;
                    const isLow =
                      row.quantity > 0 &&
                      row.quantity <= row.variant.lowStockThreshold;
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 font-mono text-xs font-medium text-slate-800">
                          {row.variant.sku}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {row.variant.product.name}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {row.variant.size} / {row.variant.color}
                        </td>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {formatBDT(row.variant.price)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900">
                              {row.quantity}
                            </span>
                            {isOut && (
                              <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                                Out
                              </span>
                            )}
                            {isLow && (
                              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                Low
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => addToCart(row)}
                            disabled={isOut}
                            className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                          >
                            Add to Cart
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Cart Panel */}
        <div className="flex flex-col rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-slate-700" />
              <h2 className="text-sm font-semibold text-slate-900">Cart</h2>
            </div>
            <span className="text-xs text-slate-500">
              {cart.reduce((sum, i) => sum + i.quantity, 0)} items
            </span>
          </div>

          <div className="flex-1 divide-y divide-slate-100 px-5">
            {cart.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">
                Select variants from the stock table to start a sale.
              </p>
            ) : (
              cart.map((item) => (
                <div
                  key={item.variantId}
                  className="flex items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {item.productName}
                    </p>
                    <p className="font-mono text-xs text-slate-500">
                      {item.sku} · {formatBDT(item.unitPrice)}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.variantId, -1)}
                      className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-6 text-center text-xs font-semibold text-slate-900">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQty(item.variantId, 1)}
                      className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-100"
                      aria-label="Increase quantity"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.variantId)}
                      className="ml-1 rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="space-y-4 border-t border-slate-200 p-5">
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-slate-500">
                Payment Method
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(["CASH", "CARD", "BKASH"] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${
                      paymentMethod === method
                        ? "border-slate-900 bg-slate-900 text-white"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {method}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between text-base font-semibold text-slate-900">
              <span>Total</span>
              <span>{formatBDT(cartTotal)}</span>
            </div>

            <button
              type="button"
              onClick={handleCheckout}
              disabled={submitting || cart.length === 0}
              className="w-full rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
            >
              {submitting ? "Processing..." : "Complete Sale"}
            </button>
          </div>
        </div>
      </div>

      {/* Recent Sales */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">Recent Sales</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Invoice</th>
                <th className="px-4 py-3 font-medium">Outlet</th>
                <th className="px-4 py-3 font-medium">Payment</th>
                <th className="px-4 py-3 font-medium">Items</th>
                <th className="px-4 py-3 font-medium">Total</th>
                <th className="px-4 py-3 font-medium">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sales.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-6 text-center text-slate-500"
                  >
                    No sales recorded yet for this outlet.
                  </td>
                </tr>
              ) : (
                sales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-slate-50/60">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      {sale.invoiceNo}
                    </td>
                    <td className="px-4 py-3 text-slate-700">
                      {sale.location.name}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {sale.paymentMethod}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {sale.items
                        .map((i) => `${i.variant.sku} × ${i.quantity}`)
                        .join(", ")}
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {formatBDT(sale.totalAmount)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(sale.createdAt).toLocaleString()}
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
