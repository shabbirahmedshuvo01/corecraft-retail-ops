import { redirect } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { TransfersClient } from "@/components/TransfersClient";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function TransfersPage() {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const location = session.locationId
    ? await prisma.location.findUnique({
        where: { id: session.locationId },
        select: { name: true },
      })
    : null;

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar
        user={{
          name: session.name,
          role: session.role,
          locationName: location?.name ?? null,
        }}
      />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <TransfersClient
          userRole={session.role}
          assignedLocationId={session.locationId}
        />
      </main>
    </div>
  );
}
