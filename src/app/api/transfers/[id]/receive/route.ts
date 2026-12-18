import { NextResponse } from "next/server";
import { TransferStatus } from "@prisma/client";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { HttpError, handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

const receiveTransferSchema = z.object({
  notes: z.string().trim().max(500).optional(),
  items: z
    .array(
      z.object({
        transferItemId: z.string().min(1, "Transfer item ID is required."),
        receivedQty: z
          .number()
          .int()
          .min(0, "Received quantity cannot be negative."),
      })
    )
    .min(1, "At least one item is required."),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth();
    const { id } = await params;

    const body = await request.json().catch(() => null);
    const parsed = receiveTransferSchema.safeParse(body);

    if (!parsed.success) {
      throw new HttpError(
        400,
        parsed.error.issues[0]?.message ?? "Invalid receive payload."
      );
    }

    const { items: submittedItems, notes } = parsed.data;

    const updatedTransfer = await prisma.$transaction(async (tx) => {
      const transfer = await tx.transfer.findUnique({
        where: { id },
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

      if (!transfer) {
        throw new HttpError(404, "Transfer not found.");
      }

      if (session.role === "MANAGER") {
        if (!session.locationId || transfer.toLocationId !== session.locationId) {
          throw new HttpError(
            403,
            "Forbidden: managers can only receive transfers destined for their outlet."
          );
        }
      }

      if (transfer.status !== TransferStatus.IN_TRANSIT) {
        throw new HttpError(409, "Transfer has already been received.");
      }

      const submittedById = new Map<string, number>();
      for (const item of submittedItems) {
        if (submittedById.has(item.transferItemId)) {
          throw new HttpError(400, "Duplicate transferItemId in request.");
        }
        submittedById.set(item.transferItemId, item.receivedQty);
      }

      for (const transferItemId of submittedById.keys()) {
        if (!transfer.items.some((ti) => ti.id === transferItemId)) {
          throw new HttpError(
            400,
            `Transfer item ${transferItemId} does not belong to this transfer.`
          );
        }
      }

      if (submittedById.size !== transfer.items.length) {
        throw new HttpError(
          400,
          "All transfer items must be accounted for when receiving a shipment."
        );
      }

      let hasDiscrepancy = false;

      for (const transferItem of transfer.items) {
        const receivedQty = submittedById.get(transferItem.id)!;

        if (receivedQty > transferItem.sentQty) {
          throw new HttpError(
            400,
            `Received quantity (${receivedQty}) cannot exceed sent quantity (${transferItem.sentQty}) for ${transferItem.variant.sku}.`
          );
        }

        const missingQty = transferItem.sentQty - receivedQty;
        if (missingQty > 0) {
          hasDiscrepancy = true;
        }

        await tx.transferItem.update({
          where: { id: transferItem.id },
          data: { receivedQty, missingQty },
        });

        // Increment destination outlet stock ONLY by receivedQty (never sentQty)
        if (receivedQty > 0) {
          await tx.stock.upsert({
            where: {
              locationId_variantId: {
                locationId: transfer.toLocationId,
                variantId: transferItem.variantId,
              },
            },
            update: {
              quantity: { increment: receivedQty },
            },
            create: {
              locationId: transfer.toLocationId,
              variantId: transferItem.variantId,
              quantity: receivedQty,
            },
          });
        }
      }

      const combinedNotes = notes
        ? transfer.notes
          ? `${transfer.notes} | Receive note: ${notes}`
          : notes
        : transfer.notes;

      return tx.transfer.update({
        where: { id: transfer.id },
        data: {
          status: hasDiscrepancy
            ? TransferStatus.RECEIVED_WITH_DISCREPANCY
            : TransferStatus.RECEIVED,
          receivedById: session.userId,
          receivedAt: new Date(),
          notes: combinedNotes,
        },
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
      });
    });

    return NextResponse.json({ transfer: updatedTransfer });
  } catch (error) {
    return handleApiError(error);
  }
}
