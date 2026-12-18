import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { LocationType, Prisma } from "@prisma/client";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { HttpError, handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const createSaleSchema = z.object({
  locationId: z.string().min(1).optional(),
  paymentMethod: z.enum(["CASH", "CARD", "BKASH"]),
  items: z
    .array(
      z.object({
        variantId: z.string().min(1, "Variant ID is required."),
        quantity: z.number().int().min(1, "Quantity must be at least 1."),
      })
    )
    .min(1, "At least one item is required."),
});

function generateInvoiceNo(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const suffix = randomBytes(2).toString("hex").toUpperCase();
  return `INV-${y}${m}${d}-${suffix}`;
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth();
    const body = await request.json().catch(() => null);
    const parsed = createSaleSchema.safeParse(body);

    if (!parsed.success) {
      throw new HttpError(
        400,
        parsed.error.issues[0]?.message ?? "Invalid sale payload."
      );
    }

    const { locationId: requestedLocationId, paymentMethod, items } = parsed.data;

    let targetLocationId: string;
    if (session.role === "MANAGER") {
      if (!session.locationId) {
        throw new HttpError(403, "Manager account is missing an assigned location.");
      }
      if (requestedLocationId && requestedLocationId !== session.locationId) {
        throw new HttpError(403, "Forbidden: managers can only sell from their assigned outlet.");
      }
      targetLocationId = session.locationId;
    } else {
      if (!requestedLocationId) {
        throw new HttpError(400, "locationId is required for owner sales.");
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
      throw new HttpError(400, "POS sales can only be recorded at an OUTLET, not a WAREHOUSE.");
    }

    // Aggregate quantities if the same variantId appears multiple times
    const aggregatedMap = new Map<string, number>();
    for (const item of items) {
      aggregatedMap.set(
        item.variantId,
        (aggregatedMap.get(item.variantId) ?? 0) + item.quantity
      );
    }
    const normalizedItems = Array.from(aggregatedMap.entries()).map(
      ([variantId, quantity]) => ({ variantId, quantity })
    );

    const sale = await prisma.$transaction(async (tx) => {
      const variants = await tx.productVariant.findMany({
        where: { id: { in: normalizedItems.map((i) => i.variantId) } },
        include: { product: { select: { name: true } } },
      });

      const variantById = new Map(variants.map((v) => [v.id, v]));
      if (variantById.size !== normalizedItems.length) {
        throw new HttpError(404, "One or more product variants were not found.");
      }

      let totalAmount = new Prisma.Decimal(0);
      const saleItemsData: {
        variantId: string;
        quantity: number;
        unitPrice: Prisma.Decimal;
      }[] = [];

      for (const item of normalizedItems) {
        const variant = variantById.get(item.variantId)!;

        // Atomic conditional decrement prevents negative stock under concurrency
        const updated = await tx.stock.updateMany({
          where: {
            locationId: targetLocationId,
            variantId: item.variantId,
            quantity: { gte: item.quantity },
          },
          data: {
            quantity: { decrement: item.quantity },
          },
        });

        if (updated.count === 0) {
          throw new HttpError(
            409,
            `Insufficient stock for ${variant.sku} (${variant.product.name}) at ${location.name}.`
          );
        }

        totalAmount = totalAmount.plus(variant.price.times(item.quantity));
        saleItemsData.push({
          variantId: item.variantId,
          quantity: item.quantity,
          unitPrice: variant.price,
        });
      }

      return tx.sale.create({
        data: {
          invoiceNo: generateInvoiceNo(),
          locationId: targetLocationId,
          cashierId: session.userId,
          paymentMethod,
          totalAmount,
          items: {
            create: saleItemsData,
          },
        },
        include: {
          location: { select: { id: true, name: true } },
          cashier: { select: { id: true, name: true, email: true } },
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

    return NextResponse.json({ sale }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function GET(request: Request) {
  try {
    const session = await requireAuth();
    const { searchParams } = new URL(request.url);
    const requestedLocationId = searchParams.get("locationId");
    const invoiceNo = searchParams.get("invoiceNo")?.trim();

    const where: Prisma.SaleWhereInput = {};

    if (session.role === "MANAGER") {
      if (!session.locationId) {
        throw new HttpError(403, "Manager account is missing an assigned location.");
      }
      if (requestedLocationId && requestedLocationId !== session.locationId) {
        throw new HttpError(403, "Forbidden: cannot access another outlet's sales.");
      }
      where.locationId = session.locationId;
    } else if (requestedLocationId) {
      where.locationId = requestedLocationId;
    }

    if (invoiceNo) {
      where.invoiceNo = invoiceNo;
    }

    const sales = await prisma.sale.findMany({
      where,
      include: {
        location: { select: { id: true, name: true } },
        cashier: { select: { id: true, name: true, email: true } },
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
      take: invoiceNo ? 1 : 50,
    });

    return NextResponse.json({ sales });
  } catch (error) {
    return handleApiError(error);
  }
}
