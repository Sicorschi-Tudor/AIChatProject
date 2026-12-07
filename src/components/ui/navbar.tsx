"use client";

import Link from "next/link";
import { useAuth } from "@/components/AuthGate";

// Meniul arată doar paginile pe care le poate deschide contul logat:
// administratoarea vede tot, meșterul de unghii doar „Ongles".
const LINKS = [
  { href: "/", label: "Réservations", nails: false },
  { href: "/preturi", label: "Prix & Offres", nails: false },
  { href: "/ongles", label: "Ongles", nails: true },
];

export default function Navbar() {
  const auth = useAuth();
  const nailsOnly = auth?.role === "ongles";
  const links = LINKS.filter((l) => !nailsOnly || l.nails);

  return (
    <nav className="bg-gray-800 p-4">
      <ul className="flex flex-wrap items-center justify-center gap-x-8 gap-y-2 text-white">
        <li className="font-semibold mr-4">
          {nailsOnly ? "Esthetiquebasilix – Manucure" : "Esthetiquebasilix Admin"}
        </li>
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="hover:underline">
              {l.label}
            </Link>
          </li>
        ))}
        {auth && (
          <li>
            <button
              type="button"
              onClick={auth.logout}
              className="rounded border border-white/40 px-3 py-1 text-sm hover:bg-white/10"
            >
              Déconnexion
            </button>
          </li>
        )}
      </ul>
    </nav>
  );
}
