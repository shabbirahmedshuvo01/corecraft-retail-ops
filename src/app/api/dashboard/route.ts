import { NextResponse } from "next/server";
import { LocationType, PaymentMethod, TransferStatus } from "@prisma/client";
import { requireOwner } from "@/lib/auth";
import { handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { parseBusinessDate } from "@/lib/reconciliation";

export const dynamic = "force-dynamic";

function getVarianceStatus(variance: number): "EXACT" | "SHORTAGE" | "OVERAGE" {
  if (variance === 0) return "EXACT";
  return variance < 0 ? "SHORTAGE" : "OVERAGE";
}

export async function GET(request: Request) {
  try {
    await requireOwner();
    const { searchParams } = new URL(request.url);
    const dateParam = searchParams.get("date");
    const { dateStr, dbDate, rangeStart, rangeEnd } =
      parseBusinessDate(dateParam);

    const [outlets, allSales, reconciliations, transfers, allStocks] =
      await Promise.all([
        prisma.location.findMany({
          where: { type: LocationType.OUTLET },
          orderBy: { name: "asc" },
          select: { id: true, name: true },
        }),
        prisma.sale.findMany({
          select: {
            locationId: true,
            paymentMethod: true,
            totalAmount: true,
            createdAt: true,
          },
        }),
        prisma.cashReconciliation.findMany({
          include: {
            location: { select: { id: true, name: true } },
            submittedBy: { select: { id: true, name: true } },
          },
          orderBy: [{ date: "desc" }, { updatedAt: "desc" }],
          take: 30,
        }),
        prisma.transfer.findMany({
          where: {
            status: {
              in: [
                TransferStatus.IN_TRANSIT,
                TransferStatus.RECEIVED_WITH_DISCREPANCY,
              ],
            },
          },
          include: {
            toLocation: { select: { id: true, name: true } },
            items: {
              include: {
                variant: {
                  include: {
                    product: { select: { name: true } },
                  },
                },
              },
            },
          },
          orderBy: { createdAt: "desc" },
        }),
        prisma.stock.findMany({
          include: {
            location: { select: { id: true, name: true, type: true } },
            variant: {
              include: {
                product: { select: { id: true, name: true, category: true } },
              },
            },
          },
          orderBy: [{ quantity: "asc" }, { location: { name: "asc" } }],
        }),
      ]);

    // 1. Per-outlet sales (selected date + all-time)
    const outletSales = outlets.map((outlet) => {
      let dayRevenue = 0;
      let dayCash = 0;
      let dayCard = 0;
      let dayBkash = 0;
      let daySaleCount = 0;

      let allTimeRevenue = 0;
      let allTimeCash = 0;
      let allTimeCard = 0;
      let allTimeBkash = 0;
      let allTimeSaleCount = 0;

      for (const sale of allSales) {
        if (sale.locationId !== outlet.id) continue;
        const amount = Number(sale.totalAmount);

        allTimeRevenue += amount;
        allTimeSaleCount += 1;
        if (sale.paymentMethod === PaymentMethod.CASH) allTimeCash += amount;
        else if (sale.paymentMethod === PaymentMethod.CARD) allTimeCard += amount;
        else if (sale.paymentMethod === PaymentMethod.BKASH) allTimeBkash += amount;

        if (sale.createdAt >= rangeStart && sale.createdAt < rangeEnd) {
          dayRevenue += amount;
          daySaleCount += 1;
          if (sale.paymentMethod === PaymentMethod.CASH) dayCash += amount;
          else if (sale.paymentMethod === PaymentMethod.CARD) dayCard += amount;
          else if (sale.paymentMethod === PaymentMethod.BKASH) dayBkash += amount;
        }
      }

      return {
        locationId: outlet.id,
        locationName: outlet.name,
        dayRevenue,
        dayCash,
        dayCard,
        dayBkash,
        daySaleCount,
        allTimeRevenue,
        allTimeCash,
        allTimeCard,
        allTimeBkash,
        allTimeSaleCount,
      };
    });

    // 2. Cash variances
    let selectedDateTotalVariance = 0;
    let allTimeTotalVariance = 0;
    let shortageCount = 0;
    let overageCount = 0;

    const varianceRecords = reconciliations.map((rec) => {
      const variance = Number(rec.variance);
      const status = getVarianceStatus(variance);

      allTimeTotalVariance += variance;
      if (rec.date.getTime() === dbDate.getTime()) {
        selectedDateTotalVariance += variance;
      }
      if (status === "SHORTAGE") shortageCount += 1;
      if (status === "OVERAGE") overageCount += 1;

      return {
        id: rec.id,
        date: rec.date.toISOString().slice(0, 10),
        locationName: rec.location.name,
        expectedCash: Number(rec.expectedCash),
        declaredCash: Number(rec.declaredCash),
        variance,
        status,
        notes: rec.notes,
        submittedByName: rec.submittedBy.name,
      };
    });

    // 3. Transfers & shrinkage summary
    let inTransitCount = 0;
    let unitsInTransit = 0;
    let discrepancyCount = 0;
    let totalMissingQty = 0;

    const discrepancyTransfers: {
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
    }[] = [];

    for (const trf of transfers) {
      if (trf.status === TransferStatus.IN_TRANSIT) {
        inTransitCount += 1;
        for (const item of trf.items) {
          unitsInTransit += item.sentQty;
        }
      } else if (trf.status === TransferStatus.RECEIVED_WITH_DISCREPANCY) {
        discrepancyCount += 1;
        const missingItems = trf.items
          .filter((i) => i.missingQty > 0)
          .map((i) => ({
            sku: i.variant.sku,
            productName: i.variant.product.name,
            sentQty: i.sentQty,
            receivedQty: i.receivedQty,
            missingQty: i.missingQty,
          }));
        const trfMissing = missingItems.reduce((s, i) => s + i.missingQty, 0);
        totalMissingQty += trfMissing;

        discrepancyTransfers.push({
          id: trf.id,
          transferNo: trf.transferNo,
          toLocationName: trf.toLocation.name,
          receivedAt: trf.receivedAt ? trf.receivedAt.toISOString() : null,
          missingQty: trfMissing,
          items: missingItems,
        });
      }
    }

    // 4. Low-stock alerts (quantity <= lowStockThreshold)
    const lowStockAlerts = allStocks
      .filter((s) => s.quantity <= s.variant.lowStockThreshold)
      .map((s) => ({
        id: s.id,
        locationName: s.location.name,
        locationType: s.location.type,
        sku: s.variant.sku,
        productName: s.variant.product.name,
        size: s.variant.size,
        color: s.variant.color,
        quantity: s.quantity,
        lowStockThreshold: s.variant.lowStockThreshold,
      }));

    // 5. Top-level KPIs
    const dayRevenueTotal = outletSales.reduce((s, o) => s + o.dayRevenue, 0);
    const allTimeRevenueTotal = outletSales.reduce(
      (s, o) => s + o.allTimeRevenue,
      0
    );

    return NextResponse.json({
      date: dateStr,
      kpis: {
        dayRevenue: dayRevenueTotal,
        allTimeRevenue: allTimeRevenueTotal,
        selectedDateVariance: selectedDateTotalVariance,
        totalCashVariance: allTimeTotalVariance,
        unitsInTransit,
        totalMissingQty,
        lowStockCount: lowStockAlerts.length,
      },
      outletSales,
      cashVariances: {
        records: varianceRecords,
        selectedDateTotalVariance,
        allTimeTotalVariance,
        shortageCount,
        overageCount,
      },
      transfersSummary: {
        inTransitCount,
        unitsInTransit,
        discrepancyCount,
        totalMissingQty,
        discrepancyTransfers,
      },
      lowStockAlerts,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
