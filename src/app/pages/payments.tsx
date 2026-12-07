"use client";

import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getData } from "../api/payments_list";
import { columns } from "../payments/columns";
import { DataTable } from "../payments/data-table";
import PaymentForm from "../payments/form";
import { Payment } from "../payments/types";
import { normalizeDateString } from "@/lib/dateUtils";
import type { Calendar } from "@/lib/ongles";

/**
 * Normalizează un payment - convertește data în format nou
 */
const normalizePayment = (payment: Payment): Payment => {
  return {
    ...payment,
    data: normalizeDateString(payment.data)
  };
};

// Fiecare pagină arată un singur calendar, fără amestec:
//   calendar="esthetique" → „Réservations" (doar estetica, ca înainte de unghii);
//   calendar="ongles"     → „Ongles" (doar programările și serviciile meșterului de unghii).
// Loginul e comun pentru tot panoul (AuthGate).
const TITLES: Record<Calendar, string> = {
  esthetique: "Réservations – Esthétique",
  ongles: "Ongles – Manucure",
};

export default function PaymentsPage({ calendar }: { calendar: Calendar }) {

  const {
    isLoading,
    data: rawData,
    isError,
    error,
    refetch,
    dataUpdatedAt,
  } = useQuery({
    queryKey: ["payments", calendar],
    queryFn: () => getData(calendar),
    // Lista se reîmprospătează singură cât timp pagina e deschisă: o programare
    // modificată sau ștearsă de pe alt dispozitiv nu mai rămâne afișată greșit.
    refetchInterval: 30000,
  });

  // Normalizează toate datele primite din backend
  const normalizedData = useMemo(() => {
    return ((rawData ?? []) as Payment[]).map(normalizePayment);
  }, [rawData]);

  // Ecran de eroare doar dacă nu avem încă nicio listă. O eroare temporară la o
  // reîmprospătare nu mai șterge pagina (și formularul în curs de completare).
  if (isLoading || (isError && !rawData)) {
    return (
      <div className="flex items-center justify-center h-screen text-4xl font-bold">
        {isLoading
          ? "Loading..."
          : `Error: ${error?.message || "An error occurred"}`}
      </div>
    );
  }

  return (
    <div className="container mx-auto py-5 px-4">
      <h1 className="text-2xl font-bold mb-4 text-center">{TITLES[calendar]}</h1>
      <PaymentForm
        data={normalizedData}
        onSubmitSuccess={() => refetch()}
        onlyCalendar={calendar}
      />
      <p
        role="status"
        className={`mt-4 text-xs ${isError ? "text-amber-700" : "text-gray-500"}`}
      >
        {isError
          ? "⚠ Liste non actualisée (serveur injoignable) — nouvel essai automatique…"
          : `Liste actualisée à ${new Date(dataUpdatedAt).toLocaleTimeString("fr-BE")} (automatiquement toutes les 30 s)`}
      </p>
      <DataTable
        columns={columns.filter((c) => c.id !== "calendar")}
        data={normalizedData}
        onDataChange={() => refetch()}
        onlyCalendar={calendar}
      />
    </div>
  );
}