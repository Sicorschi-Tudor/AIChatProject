"use client";

import Navbar from "@/components/ui/navbar";
import PaymentsPage from "../pages/payments";

// Pagina „Ongles": la fel ca „Réservations" (programare, căutare, dată, update, delete),
// dar doar cu calendarul meșterului de unghii.
export default function OnglesPage() {
  return (
    <>
      <Navbar />
      <PaymentsPage calendar="ongles" />
    </>
  );
}
