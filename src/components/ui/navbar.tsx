"use client";

import Link from "next/link";

export default function Navbar() {
  return (
    <nav className="bg-gray-800 p-4">
      <ul className="flex items-center justify-center gap-8 text-white">
        <li className="font-semibold mr-4">Esthetiquebasilix Admin</li>
        <li>
          <Link href="/" className="hover:underline">
            Réservations
          </Link>
        </li>
        <li>
          <Link href="/preturi" className="hover:underline">
            Prix &amp; Offres
          </Link>
        </li>
        <li>
          <Link href="/ongles" className="hover:underline">
            Ongles
          </Link>
        </li>
      </ul>
    </nav>
  );
}
