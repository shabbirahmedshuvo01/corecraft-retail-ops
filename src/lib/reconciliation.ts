import { PaymentMethod, Prisma, PrismaClient } from "@prisma/client";
import { HttpError } from "@/lib/errors";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function getTodayDhakaDateStr(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function parseBusinessDate(dateStr?: string | null): {
  dateStr: string;
  dbDate: Date;
  rangeStart: Date;
  rangeEnd: Date;
} {
  const target = dateStr?.trim() || getTodayDhakaDateStr();
  if (!DATE_REGEX.test(target)) {
    throw new HttpError(400, "Invalid date format. Expected YYYY-MM-DD.");
  }

  const dbDate = new Date(`${target}T00:00:00.000Z`);
  if (Number.isNaN(dbDate.getTime())) {
    throw new HttpError(400, "Invalid calendar date.");
  }

  // Dhaka business day window (UTC+6)
  const rangeStart = new Date(`${target}T00:00:00.000+06:00`);
  const rangeEnd = new Date(rangeStart.getTime() + 24 * 60 * 60 * 1000);

  return { dateStr: target, dbDate, rangeStart, rangeEnd };
}

export async function getOutletDaySalesSummary(
  db: PrismaClient | Prisma.TransactionClient,
  locationId: string,
  rangeStart: Date,
  rangeEnd: Date
) {
  const sales = await db.sale.findMany({
    where: {
      locationId,
      createdAt: {
        gte: rangeStart,
        lt: rangeEnd,
      },
    },
    select: {
      paymentMethod: true,
      totalAmount: true,
    },
  });

  let expectedCash = new Prisma.Decimal(0);
  let cardSales = new Prisma.Decimal(0);
  let bkashSales = new Prisma.Decimal(0);

  for (const sale of sales) {
    if (sale.paymentMethod === PaymentMethod.CASH) {
      expectedCash = expectedCash.plus(sale.totalAmount);
    } else if (sale.paymentMethod === PaymentMethod.CARD) {
      cardSales = cardSales.plus(sale.totalAmount);
    } else if (sale.paymentMethod === PaymentMethod.BKASH) {
      bkashSales = bkashSales.plus(sale.totalAmount);
    }
  }

  const totalSales = expectedCash.plus(cardSales).plus(bkashSales);

  return {
    expectedCash,
    cardSales,
    bkashSales,
    totalSales,
    saleCount: sales.length,
  };
}
