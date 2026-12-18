import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { ItemCondition, Prisma, ReturnType } from "@prisma/client";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { HttpError, handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const createReturnSchema = z.object({
  invoiceNo: z.string().trim().min(1, "Invoice number is required."),
  type: z.enum(["RETURN", "EXCHANGE"]),
  reason: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        saleItemId: z.string().min(1, "Sale item ID is required."),
        quantity: z.number().int().min(1, "Return quantity must be at least 1."),
        condition: z.enum(["RESTOCKABLE", "DAMAGED"]),
      })
    )
    .min(1, "At least one returned item is required."),
  exchangeItems: z
    .array(
      z.object({
        variantId: z.string().min(1, "Variant ID is required."),
        quantity: z.number().int().min(1, "Exchange quantity must be at least 1."),
      })
    )
    .optional(),
  exchangePaymentMethod: z.enum(["CASH", "CARD", "BKASH"]).optional(),
});

function generateInvoiceNo(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const suffix = randomBytes(2).toString("hex").toUpperCase();
  return `INV-${y}${m}${d}-${suffix}`;
}

export async function GET() {
  try {
    const session = await requireAuth();

    const where: Prisma.ReturnRecordWhereInput = {};
    if (session.role === "MANAGER") {
      if (!session.locationId) {
        throw new HttpError(403, "Manager account is missing an assigned location.");
      }
      where.sale = { locationId: session.locationId };
    }

    const returns = await prisma.returnRecord.findMany({
      where,
      include: {
        sale: {
          select: {
            id: true,
            invoiceNo: true,
            createdAt: true,
            location: { select: { id: true, name: true } },
          },
        },
        exchangeSale: {
          select: {
            id: true,
            invoiceNo: true,
            totalAmount: true,
            paymentMethod: true,
          },
        },
        processedBy: { select: { id: true, name: true } },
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

    return NextResponse.json({ returns });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth();
    const body = await request.json().catch(() => null);
    const parsed = createReturnSchema.safeParse(body);

    if (!parsed.success) {
      throw new HttpError(
        400,
        parsed.error.issues[0]?.message ?? "Invalid return payload."
      );
    }

    const {
      invoiceNo,
      type,
      reason,
      items,
      exchangeItems,
      exchangePaymentMethod,
    } = parsed.data;

    const returnRecord = await prisma.$transaction(async (tx) => {
      const originalSale = await tx.sale.findUnique({
        where: { invoiceNo },
        include: {
          items: {
            include: {
              variant: {
                include: { product: { select: { name: true } } },
              },
            },
          },
        },
      });

      if (!originalSale) {
        throw new HttpError(404, `Sale with invoice ${invoiceNo} not found.`);
      }

      if (session.role === "MANAGER") {
        if (
          !session.locationId ||
          originalSale.locationId !== session.locationId
        ) {
          throw new HttpError(
            403,
            "Forbidden: managers can only process returns for their assigned outlet."
          );
        }
      }

      const elapsedMs = Date.now() - originalSale.createdAt.getTime();
      if (elapsedMs > SEVEN_DAYS_MS) {
        throw new HttpError(
          400,
          "Return window expired (must be within 7 days of sale)."
        );
      }

      const saleItemById = new Map(
        originalSale.items.map((si) => [si.id, si])
      );
      const seenSaleItemIds = new Set<string>();

      let refundAmount = new Prisma.Decimal(0);
      const returnItemsData: {
        variantId: string;
        quantity: number;
        condition: ItemCondition;
      }[] = [];

      for (const item of items) {
        if (seenSaleItemIds.has(item.saleItemId)) {
          throw new HttpError(400, "Duplicate saleItemId in return request.");
        }
        seenSaleItemIds.add(item.saleItemId);

        const saleItem = saleItemById.get(item.saleItemId);
        if (!saleItem) {
          throw new HttpError(
            400,
            `Sale item ${item.saleItemId} does not belong to invoice ${invoiceNo}.`
          );
        }

        const remainingReturnable = saleItem.quantity - saleItem.returnedQty;
        if (item.quantity > remainingReturnable) {
          throw new HttpError(
            409,
            `Cannot return ${item.quantity} of ${saleItem.variant.sku}; only ${remainingReturnable} returnable.`
          );
        }

        await tx.saleItem.update({
          where: { id: saleItem.id },
          data: { returnedQty: { increment: item.quantity } },
        });

        // Restock only if RESTOCKABLE; DAMAGED items are recorded without restocking
        if (item.condition === "RESTOCKABLE") {
          await tx.stock.upsert({
            where: {
              locationId_variantId: {
                locationId: originalSale.locationId,
                variantId: saleItem.variantId,
              },
            },
            update: { quantity: { increment: item.quantity } },
            create: {
              locationId: originalSale.locationId,
              variantId: saleItem.variantId,
              quantity: item.quantity,
            },
          });
        }

        refundAmount = refundAmount.plus(
          saleItem.unitPrice.times(item.quantity)
        );
        returnItemsData.push({
          variantId: saleItem.variantId,
          quantity: item.quantity,
          condition: item.condition as ItemCondition,
        });
      }

      let exchangeSaleId: string | null = null;

      if (type === "EXCHANGE" && exchangeItems && exchangeItems.length > 0) {
        const aggregatedExchange = new Map<string, number>();
        for (const ex of exchangeItems) {
          aggregatedExchange.set(
            ex.variantId,
            (aggregatedExchange.get(ex.variantId) ?? 0) + ex.quantity
          );
        }
        const normalizedExchange = Array.from(aggregatedExchange.entries()).map(
          ([variantId, quantity]) => ({ variantId, quantity })
        );

        const variants = await tx.productVariant.findMany({
          where: { id: { in: normalizedExchange.map((i) => i.variantId) } },
          include: { product: { select: { name: true } } },
        });
        const variantById = new Map(variants.map((v) => [v.id, v]));

        if (variantById.size !== normalizedExchange.length) {
          throw new HttpError(
            404,
            "One or more replacement variants were not found."
          );
        }

        let exchangeTotal = new Prisma.Decimal(0);
        const exchangeSaleItems: {
          variantId: string;
          quantity: number;
          unitPrice: Prisma.Decimal;
        }[] = [];

        for (const ex of normalizedExchange) {
          const variant = variantById.get(ex.variantId)!;

          const updated = await tx.stock.updateMany({
            where: {
              locationId: originalSale.locationId,
              variantId: ex.variantId,
              quantity: { gte: ex.quantity },
            },
            data: { quantity: { decrement: ex.quantity } },
          });

          if (updated.count === 0) {
            throw new HttpError(
              409,
              `Insufficient outlet stock for exchange variant ${variant.sku} (${variant.product.name}).`
            );
          }

          exchangeTotal = exchangeTotal.plus(
            variant.price.times(ex.quantity)
          );
          exchangeSaleItems.push({
            variantId: ex.variantId,
            quantity: ex.quantity,
            unitPrice: variant.price,
          });
        }

        const exchangeSale = await tx.sale.create({
          data: {
            invoiceNo: generateInvoiceNo(),
            locationId: originalSale.locationId,
            cashierId: session.userId,
            paymentMethod: exchangePaymentMethod ?? originalSale.paymentMethod,
            totalAmount: exchangeTotal,
            items: { create: exchangeSaleItems },
          },
        });

        exchangeSaleId = exchangeSale.id;
      }

      return tx.returnRecord.create({
        data: {
          saleId: originalSale.id,
          locationId: originalSale.locationId,
          processedById: session.userId,
          type: type as ReturnType,
          reason: reason || null,
          refundAmount,
          exchangeSaleId,
          items: { create: returnItemsData },
        },
        include: {
          sale: {
            select: {
              id: true,
              invoiceNo: true,
              createdAt: true,
              location: { select: { id: true, name: true } },
            },
          },
          exchangeSale: {
            select: {
              id: true,
              invoiceNo: true,
              totalAmount: true,
              paymentMethod: true,
            },
          },
          processedBy: { select: { id: true, name: true } },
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

    return NextResponse.json({ returnRecord }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
