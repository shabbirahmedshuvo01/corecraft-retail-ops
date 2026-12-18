import { NextResponse } from "next/server";
import { LocationType, Prisma } from "@prisma/client";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { HttpError, handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import {
  getOutletDaySalesSummary,
  parseBusinessDate,
} from "@/lib/reconciliation";

export const dynamic = "force-dynamic";

const createReconciliationSchema = z.object({
  locationId: z.string().min(1).optional(),
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format."),
  declaredCash: z
    .number()
    .min(0, "Declared cash cannot be negative.")
    .finite("Declared cash must be a valid number."),
  notes: z.string().trim().max(500).optional(),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuth();
    const { searchParams } = new URL(request.url);
    const requestedLocationId = searchParams.get("locationId");
    const dateParam = searchParams.get("date");

    const where: Prisma.CashReconciliationWhereInput = {};

    if (session.role === "MANAGER") {
      if (!session.locationId) {
        throw new HttpError(403, "Manager account is missing an assigned location.");
      }
      if (requestedLocationId && requestedLocationId !== session.locationId) {
        throw new HttpError(
          403,
          "Forbidden: managers can only view reconciliations for their assigned outlet."
        );
      }
      where.locationId = session.locationId;
    } else if (requestedLocationId) {
      where.locationId = requestedLocationId;
    }

    if (dateParam) {
      const { dbDate } = parseBusinessDate(dateParam);
      where.date = dbDate;
    }

    const reconciliations = await prisma.cashReconciliation.findMany({
      where,
      include: {
        location: { select: { id: true, name: true, type: true } },
        submittedBy: {
          select: { id: true, name: true, email: true, role: true },
        },
      },
      orderBy: [{ date: "desc" }, { updatedAt: "desc" }],
      take: 50,
    });

    return NextResponse.json({ reconciliations });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth();
    const body = await request.json().catch(() => null);
    const parsed = createReconciliationSchema.safeParse(body);

    if (!parsed.success) {
      throw new HttpError(
        400,
        parsed.error.issues[0]?.message ?? "Invalid reconciliation payload."
      );
    }

    const {
      locationId: requestedLocationId,
      date: dateStr,
      declaredCash,
      notes,
    } = parsed.data;

    let targetLocationId: string;
    if (session.role === "MANAGER") {
      if (!session.locationId) {
        throw new HttpError(403, "Manager account is missing an assigned location.");
      }
      if (requestedLocationId && requestedLocationId !== session.locationId) {
        throw new HttpError(
          403,
          "Forbidden: managers can only submit reconciliation for their assigned outlet."
        );
      }
      targetLocationId = session.locationId;
    } else {
      if (!requestedLocationId) {
        throw new HttpError(
          400,
          "locationId is required for owner reconciliation."
        );
      }
      targetLocationId = requestedLocationId;
    }

    const location = await prisma.location.findUnique({
      where: { id: targetLocationId },
      select: { id: true, name: true, type: true },
    });

    if (!location) {
      throw new HttpError(404, "Outlet location not found.");
    }
    if (location.type !== LocationType.OUTLET) {
      throw new HttpError(
        400,
        "Cash reconciliation is only available for OUTLET locations."
      );
    }

    const { dbDate, rangeStart, rangeEnd } = parseBusinessDate(dateStr);

    const reconciliation = await prisma.$transaction(async (tx) => {
      const summary = await getOutletDaySalesSummary(
        tx,
        location.id,
        rangeStart,
        rangeEnd
      );

      const expectedCash = summary.expectedCash;
      const declaredDecimal = new Prisma.Decimal(declaredCash);
      const variance = declaredDecimal.minus(expectedCash);

      return tx.cashReconciliation.upsert({
        where: {
          locationId_date: {
            locationId: location.id,
            date: dbDate,
          },
        },
        update: {
          expectedCash,
          declaredCash: declaredDecimal,
          variance,
          notes: notes || null,
          submittedById: session.userId,
        },
        create: {
          locationId: location.id,
          date: dbDate,
          expectedCash,
          declaredCash: declaredDecimal,
          variance,
          notes: notes || null,
          submittedById: session.userId,
        },
        include: {
          location: { select: { id: true, name: true, type: true } },
          submittedBy: {
            select: { id: true, name: true, email: true, role: true },
          },
        },
      });
    });

    return NextResponse.json({ reconciliation }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
