import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { LocationType, Prisma, TransferStatus } from "@prisma/client";
import { z } from "zod";
import { requireAuth, requireOwner } from "@/lib/auth";
import { HttpError, handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const createTransferSchema = z.object({
  toLocationId: z.string().min(1, "Destination outlet is required."),
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        variantId: z.string().min(1, "Variant ID is required."),
        sentQty: z.number().int().min(1, "Sent quantity must be at least 1."),
      })
    )
    .min(1, "At least one item is required."),
});

function generateTransferNo(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const suffix = randomBytes(2).toString("hex").toUpperCase();
  return `TRF-${y}${m}${d}-${suffix}`;
}

export async function GET(request: Request) {
  try {
    const session = await requireAuth();
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");

    const where: Prisma.TransferWhereInput = {};

    if (session.role === "MANAGER") {
      if (!session.locationId) {
        throw new HttpError(403, "Manager account is missing an assigned location.");
      }
      where.toLocationId = session.locationId;
    }

    if (statusParam) {
      if (
        !Object.values(TransferStatus).includes(statusParam as TransferStatus)
      ) {
        throw new HttpError(400, "Invalid transfer status filter.");
      }
      where.status = statusParam as TransferStatus;
    }

    const transfers = await prisma.transfer.findMany({
      where,
      include: {
        fromLocation: { select: { id: true, name: true, type: true } },
        toLocation: { select: { id: true, name: true, type: true } },
        createdBy: { select: { id: true, name: true } },
        receivedBy: { select: { id: true, name: true } },
        items: {
          include: {
            variant: {
              include: {
                product: { select: { id: true, name: true, category: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    });

    return NextResponse.json({ transfers });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireOwner();
    const body = await request.json().catch(() => null);
    const parsed = createTransferSchema.safeParse(body);

    if (!parsed.success) {
      throw new HttpError(
        400,
        parsed.error.issues[0]?.message ?? "Invalid transfer payload."
      );
    }

    const { toLocationId, notes, items } = parsed.data;

    const [warehouse, toLocation] = await Promise.all([
      prisma.location.findFirst({
        where: { type: LocationType.WAREHOUSE },
        select: { id: true, name: true },
      }),
      prisma.location.findUnique({
        where: { id: toLocationId },
        select: { id: true, name: true, type: true },
      }),
    ]);

    if (!warehouse) {
      throw new HttpError(404, "Central warehouse location not found.");
    }
    if (!toLocation) {
      throw new HttpError(404, "Destination outlet not found.");
    }
    if (toLocation.type !== LocationType.OUTLET) {
      throw new HttpError(400, "Transfers can only be dispatched to an OUTLET.");
    }

    // Aggregate quantities if duplicate variantIds are submitted
    const aggregatedMap = new Map<string, number>();
    for (const item of items) {
      aggregatedMap.set(
        item.variantId,
        (aggregatedMap.get(item.variantId) ?? 0) + item.sentQty
      );
    }
    const normalizedItems = Array.from(aggregatedMap.entries()).map(
      ([variantId, sentQty]) => ({ variantId, sentQty })
    );

    const transfer = await prisma.$transaction(async (tx) => {
      const variants = await tx.productVariant.findMany({
        where: { id: { in: normalizedItems.map((i) => i.variantId) } },
        include: { product: { select: { name: true } } },
      });
      const variantById = new Map(variants.map((v) => [v.id, v]));

      if (variantById.size !== normalizedItems.length) {
        throw new HttpError(404, "One or more product variants were not found.");
      }

      for (const item of normalizedItems) {
        const variant = variantById.get(item.variantId)!;

        // Atomic conditional decrement from Central Warehouse
        const updated = await tx.stock.updateMany({
          where: {
            locationId: warehouse.id,
            variantId: item.variantId,
            quantity: { gte: item.sentQty },
          },
          data: {
            quantity: { decrement: item.sentQty },
          },
        });

        if (updated.count === 0) {
          throw new HttpError(
            409,
            `Insufficient warehouse stock for ${variant.sku} (${variant.product.name}).`
          );
        }
      }

      return tx.transfer.create({
        data: {
          transferNo: generateTransferNo(),
          fromLocationId: warehouse.id,
          toLocationId: toLocation.id,
          status: TransferStatus.IN_TRANSIT,
          notes: notes || null,
          createdById: session.userId,
          items: {
            create: normalizedItems.map((item) => ({
              variantId: item.variantId,
              sentQty: item.sentQty,
              receivedQty: 0,
              missingQty: 0,
            })),
          },
        },
        include: {
          fromLocation: { select: { id: true, name: true, type: true } },
          toLocation: { select: { id: true, name: true, type: true } },
          createdBy: { select: { id: true, name: true } },
          items: {
            include: {
              variant: {
                include: {
                  product: { select: { id: true, name: true, category: true } },
                },
              },
            },
          },
        },
      });
    });

    return NextResponse.json({ transfer }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
