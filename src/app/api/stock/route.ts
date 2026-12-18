import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { HttpError, handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await requireAuth();
    const { searchParams } = new URL(request.url);
    const requestedLocationId = searchParams.get("locationId");

    let where: { locationId?: string } = {};

    if (session.role === "MANAGER") {
      if (!session.locationId) {
        throw new HttpError(403, "Manager account is missing an assigned location.");
      }
      if (requestedLocationId && requestedLocationId !== session.locationId) {
        throw new HttpError(403, "Forbidden: cannot query another location's stock.");
      }
      where = { locationId: session.locationId };
    } else if (requestedLocationId) {
      where = { locationId: requestedLocationId };
    }

    const stocks = await prisma.stock.findMany({
      where,
      include: {
        location: {
          select: { id: true, name: true, type: true },
        },
        variant: {
          include: {
            product: {
              select: { id: true, name: true, category: true },
            },
          },
        },
      },
      orderBy: [
        { location: { name: "asc" } },
        { variant: { sku: "asc" } },
      ],
    });

    return NextResponse.json({ stocks });
  } catch (error) {
    return handleApiError(error);
  }
}
