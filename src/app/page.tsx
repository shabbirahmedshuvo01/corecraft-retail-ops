import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeftRight,
  Calculator,
  RotateCcw,
  ShoppingBag,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { OwnerDashboardClient } from "@/components/OwnerDashboardClient";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getTodayDhakaDateStr } from "@/lib/reconciliation";

export const dynamic = "force-dynamic";

const managerQuickLinks = [
  {
    href: "/pos",
    title: "POS & Outlet Stock",
    description: "Process outlet sales and inspect variant stock levels.",
    icon: ShoppingBag,
  },
  {
    href: "/transfers",
    title: "Incoming Transfers",
    description: "Receive warehouse shipments and record discrepancies.",
    icon: ArrowLeftRight,
  },
  {
    href: "/returns",
    title: "Returns & Exchanges",
    description: "Handle 7-day customer returns and condition checks.",
    icon: RotateCcw,
  },
  {
    href: "/reconciliation",
    title: "EOD Cash Reconciliation",
    description: "Submit daily physical cash counts against CASH sales.",
    icon: Calculator,
  },
];

export default async function HomePage() {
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
        {session.role === "OWNER" ? (
          <OwnerDashboardClient defaultDate={getTodayDhakaDateStr()} />
        ) : (
          <div className="space-y-6">
            <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                    Outlet Manager Workspace
                  </p>
                  <h1 className="mt-1 text-2xl font-semibold text-slate-900">
                    {location?.name ?? "Assigned Outlet"}
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    Signed in as {session.name} (
                    <span className="font-mono text-slate-800">
                      {session.email}
                    </span>
                    )
                  </p>
                </div>

                <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  Role: MANAGER · Scoped to {location?.name ?? "Outlet"}
                </span>
              </div>
            </section>

            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {managerQuickLinks.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition-colors hover:border-slate-300 hover:bg-slate-50/50"
                  >
                    <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-700 group-hover:bg-slate-900 group-hover:text-white">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h2 className="text-sm font-semibold text-slate-900">
                      {item.title}
                    </h2>
                    <p className="mt-1 text-xs text-slate-500">
                      {item.description}
                    </p>
                  </Link>
                );
              })}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
