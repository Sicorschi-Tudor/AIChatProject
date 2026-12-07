import { Payment } from "../payments/types";
import { parseDateFromString, formatDateToOldFormat } from "@/lib/dateUtils";
import { API_BASE } from "../preturi/api";
import type { Calendar } from "@/lib/ongles";

export async function getData(calendar: Calendar): Promise<Payment[]> {
  // Mereu date proaspete (fără cache) — lista e folosită și pentru disponibilități.
  // „esthetique": doar estetica (pagina Réservations); „ongles": doar unghiile.
  const response = await fetch(`${API_BASE}/tasks/get?calendar=${calendar}&_t=${Date.now()}`, {
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Failed to load bookings (${response.status})`);
  const data: Payment[] = await response.json();

  // Obține data de azi
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  // Formatarea datei în "YYYY-MM-DD" pentru comparație
  const yesterdayStr = formatDateToOldFormat(yesterday);

  // Filtrare: doar înregistrările cu data >= ieri
  // Convertește toate datele la format vechi pentru comparație
  return data.filter((payment) => {
    const paymentDate = parseDateFromString(payment.data);
    if (!paymentDate) return false;
    
    const paymentDateStr = formatDateToOldFormat(paymentDate);
    return paymentDateStr >= yesterdayStr;
  });
}
