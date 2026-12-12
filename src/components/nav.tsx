"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { MediaRole } from "@/lib/config";

type NavItem = { href: string; label: string; roles: MediaRole[] };

const ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", roles: ["super_admin", "team_member", "client"] },
  { href: "/library", label: "Library", roles: ["super_admin", "team_member", "client"] },
  { href: "/upload", label: "Upload", roles: ["super_admin", "team_member", "client"] },
  { href: "/review", label: "Review", roles: ["super_admin", "team_member"] },
  { href: "/folders", label: "Folders", roles: ["super_admin", "team_member"] },
  { href: "/tags", label: "Tags", roles: ["super_admin", "team_member"] },
  { href: "/reports", label: "Reports", roles: ["super_admin", "team_member"] },
  { href: "/clients", label: "Clients", roles: ["super_admin", "team_member"] },
  { href: "/team", label: "Team", roles: ["super_admin"] },
  { href: "/users", label: "Users", roles: ["super_admin"] },
  { href: "/settings", label: "Settings", roles: ["super_admin", "team_member", "client"] },
];

export function Nav({ role }: { role: MediaRole }) {
  const pathname = usePathname();
  const items = ITEMS.filter((item) => item.roles.includes(role));
  return (
    <nav aria-label="Main" className="flex gap-1 overflow-x-auto md:flex-col">
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium ${
              active ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
