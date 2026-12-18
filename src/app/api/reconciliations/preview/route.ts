import { NextResponse } from "next/server";
import { LocationType } from "@prisma/client";
import { requireAuth } from "@/lib/auth";
import { HttpError, handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  getOutletDaySalesSummary,
  parseBusinessDate,
} from "@/lib/reconciliation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await requireAuth();
    const { searchParams } = new URL(request.url);
    const requestedLocationId = searchParams.get("locationId");
    const dateParam = searchParams.get("date");

    let targetLocationId: string;
    if (session.role === "MANAGER") {
      if (!session.locationId) {
        throw new HttpError(403, "Manager account is missing an assigned location.");
      }
      if (requestedLocationId && requestedLocationId !== session.locationId) {
        throw new HttpError(
          403,
          "Forbidden: managers can only preview reconciliation for their assigned outlet."
        );
      }
      targetLocationId = session.locationId;
    } else {
      if (!requestedLocationId) {
        throw new HttpError(400, "locationId is required for owner preview.");
      }
      targetLocationId = requestedLocationId;
    }

    const location = await prisma.location.findUnique({
      where: { id: targetLocationId },
      select: { id: true, name: true, type: true },
    });

    if (!location) {
      throw new HttpError(404, "Location not found.");
    }
    if (location.type !== LocationType.OUTLET) {
      throw new HttpError(
        400,
        "Cash reconciliation is only available for OUTLET locations."
      );
    }

    const { dateStr, dbDate, rangeStart, rangeEnd } =
      parseBusinessDate(dateParam);

    const [summary, existingReconciliation] = await Promise.all([
      getOutletDaySalesSummary(prisma, location.id, rangeStart, rangeEnd),
      prisma.cashReconciliation.findUnique({
        where: {
          locationId_date: {
            locationId: location.id,
            date: dbDate,
          },
        },
        include: {
          submittedBy: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
      }),
    ]);

    return NextResponse.json({
      location,
      date: dateStr,
      expectedCash: Number(summary.expectedCash),
      cardSales: Number(summary.cardSales),
      bkashSales: Number(summary.bkashSales),
      totalSales: Number(summary.totalSales),
      saleCount: summary.saleCount,
      existingReconciliation,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
