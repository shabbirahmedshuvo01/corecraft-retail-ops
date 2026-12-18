import { redirect } from "next/navigation";
import { Navbar } from "@/components/Navbar";
import { ReconciliationClient } from "@/components/ReconciliationClient";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getTodayDhakaDateStr } from "@/lib/reconciliation";

export const dynamic = "force-dynamic";

export default async function ReconciliationPage() {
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
        <ReconciliationClient
          userRole={session.role}
          assignedLocationId={session.locationId}
          defaultDate={getTodayDhakaDateStr()}
        />
      </main>
    </div>
  );
}
