import Link from "next/link";
import { redirect } from "next/navigation";
import {
  ArrowLeftRight,
  Calculator,
  RotateCcw,
  ShoppingBag,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const quickLinks = [
  {
    href: "/pos",
    title: "Point of Sale",
    description: "Process outlet sales and issue invoices.",
    icon: ShoppingBag,
  },
  {
    href: "/transfers",
    title: "Stock Transfers",
    description: "Dispatch and receive inventory between locations.",
    icon: ArrowLeftRight,
  },
  {
    href: "/returns",
    title: "Returns & Exchanges",
    description: "Handle customer returns and condition checks.",
    icon: RotateCcw,
  },
  {
    href: "/reconciliation",
    title: "Cash Reconciliation",
    description: "Submit and review daily cash drawer counts.",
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

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6">
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Active Session
              </p>
              <h1 className="mt-1 text-2xl font-semibold text-slate-900">
                Welcome, {session.name}
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Signed in as{" "}
                <span className="font-mono text-slate-800">{session.email}</span>
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  session.role === "OWNER"
                    ? "bg-indigo-50 text-indigo-700"
                    : "bg-emerald-50 text-emerald-700"
                }`}
              >
                Role: {session.role}
              </span>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                Scope:{" "}
                {session.role === "OWNER"
                  ? "All Locations (Warehouse + 3 Outlets)"
                  : location?.name ?? "Assigned Outlet"}
              </span>
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {quickLinks.map((item) => {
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
      </main>
    </div>
  );
}
