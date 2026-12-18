import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { HttpError, handleApiError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const session = await requireAuth();

    if (session.role === "MANAGER") {
      if (!session.locationId) {
        throw new HttpError(403, "Manager account is missing an assigned location.");
      }

      const locations = await prisma.location.findMany({
        where: { id: session.locationId },
        orderBy: { name: "asc" },
      });
      return NextResponse.json({ locations });
    }

    const locations = await prisma.location.findMany({
      orderBy: [{ type: "asc" }, { name: "asc" }],
    });

    return NextResponse.json({ locations });
  } catch (error) {
    return handleApiError(error);
  }
}
