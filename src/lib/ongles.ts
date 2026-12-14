// Meșterul de manichiură („Manucure & Onglerie"): serviciile, duratele și calculul orelor
// libere. Numele și duratele trebuie să fie EXACT cele din backend
// (EsthetiquebasilixBackend/utils/calendars.js) și de pe site (src/utils/ongles.ts):
// după nume, backend-ul pune programarea în calendarul de unghii.
// Estetica nu folosește nimic de aici: acolo rămân sloturile fixe de o oră.
export type Calendar = "esthetique" | "ongles";

export const NAIL_SERVICE_LIST: { service: string; duration: number }[] = [
  { service: "Manucure simple", duration: 30 },
  { service: "Pose de vernis semi-permanent", duration: 60 },
  { service: "Pose complète avec capsules (tips)", duration: 60 },
  { service: "Pose complète Pop-it – Taille courte", duration: 120 },
  { service: "Pose complète Pop-it – Taille moyenne", duration: 150 },
  { service: "Pose complète Pop-it – Taille longue", duration: 180 },
  { service: "Retouche / Remplissage (gel)", duration: 60 },
  { service: "Dépose complète (gel) avec soin", duration: 30 },
];
export const NAIL_SERVICES = NAIL_SERVICE_LIST.map((s) => s.service);

// Grupurile de prețuri din „Prix & Offres" (aceleași id-uri ca pe site, cardul „Manucure & Onglerie").
export const NAIL_PRICE_SERVICES = [
  { serviceId: "ongles-manucure", name: "Ongles – Manucure & Vernis Semi-Permanent" },
  { serviceId: "ongles-extensions", name: "Ongles – Extensions – Capsules (Tips) & Pop-it" },
  { serviceId: "ongles-entretien", name: "Ongles – Entretien & Dépose" },
  { serviceId: "ongles-options", name: "Ongles – Options Supplémentaires" },
];

const norm = (s?: string | null) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’`]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
const NAIL_DURATION = new Map(NAIL_SERVICE_LIST.map((s) => [norm(s.service), s.duration]));

export const isNailService = (service?: string | null) => NAIL_DURATION.has(norm(service));
export const calendarOfService = (service?: string | null): Calendar =>
  isNailService(service) ? "ongles" : "esthetique";
export const calendarLabel = (c?: string | null) => (c === "ongles" ? "Ongles" : "Esthétique");
export const nailDuration = (service?: string | null): number | null => NAIL_DURATION.get(norm(service)) ?? null;

// ---- Orele meșterului de manichiură: început din 15 în 15 minute, sfârșit până la 19h00 ----
export const NAIL_DAY_END = 19 * 60;
export const NAIL_STEP = 15;

export const timeToMinutes = (time?: string | null): number | null => {
  const m = /^(\d{1,2})(?:[h:.](\d{2})?)?$/.exec(String(time ?? "").trim().toLowerCase().replace(/\s+/g, ""));
  if (!m) return null;
  const h = Number(m[1]);
  const min = m[2] ? Number(m[2]) : 0;
  return h > 23 || min > 59 ? null : h * 60 + min;
};
export const minutesToTime = (n: number) =>
  `${String(Math.floor(n / 60)).padStart(2, "0")}h${String(n % 60).padStart(2, "0")}`;

type BookingLike = { time?: string | null; service?: string | null; duration?: number | null };
export const nailInterval = (b: BookingLike) => {
  const start = timeToMinutes(b.time);
  if (start == null) return null;
  const d = Number(b.duration) > 0 ? Number(b.duration) : nailDuration(b.service) ?? 60;
  return { start, end: start + d };
};
export const intervalsOverlap = (
  a: { start: number; end: number } | null,
  b: { start: number; end: number } | null
) => !!a && !!b && a.start < b.end && b.start < a.end;

// „14h15 – 15h20" (manichiură) sau ora simplă (estetică)
export const timeLabel = (b: BookingLike) => {
  const i = nailInterval(b);
  const d = Number(b.duration) > 0 ? Number(b.duration) : nailDuration(b.service);
  return i && d ? `${minutesToTime(i.start)} – ${minutesToTime(i.start + d)}` : String(b.time ?? "");
};

export function nailFreeStarts(
  dayBookings: BookingLike[],
  duration: number,
  { dayStart, notBefore = 0 }: { dayStart: number; notBefore?: number }
): string[] {
  const busy = dayBookings.map(nailInterval).filter(Boolean) as { start: number; end: number }[];
  const out: string[] = [];
  for (let t = dayStart; t + duration <= NAIL_DAY_END; t += NAIL_STEP) {
    if (t <= notBefore) continue;
    if (busy.some((b) => t < b.end && b.start < t + duration)) continue;
    out.push(minutesToTime(t));
  }
  return out;
}

// Minutul curent la Bruxelles dacă ziua (dd-MM-yyyy sau yyyy-MM-dd) e azi; 0 pentru o zi
// viitoare; Infinity pentru o zi trecută.
export function brusselsMinuteFor(dateStr: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Brussels",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
    const today = `${get("year")}${get("month")}${get("day")}`;
    const s = String(dateStr);
    const sel = /^\d{4}-\d{2}-\d{2}$/.test(s) ? s.replace(/-/g, "") : s.split("-").reverse().join("");
    if (sel > today) return 0;
    if (sel < today) return Infinity;
    return Number(get("hour")) * 60 + Number(get("minute"));
  } catch {
    return 0;
  }
}

// Perioade în care miercurile SUNT disponibile (excepție de la „miercurea nu lucrează"),
// cerută de salon: decembrie 2026. Din ianuarie 2027 miercurile sunt din nou închise.
// Aceeași listă e în backend (utils/calendars.js) și în cealaltă aplicație.
export const NAIL_OPEN_WEDNESDAYS: [string, string][] = [["2026-12-01", "2026-12-31"]];

// ---- Zilele în care meșterul de manichiură NU lucrează (doar programările la unghii) ----
// În fiecare miercuri + perioadele de mai jos (inclusiv capetele). Estetica nu e afectată.
// Aceeași listă e în backend (utils/calendars.js) și în pe site (src/utils/ongles.ts).
export const NAIL_CLOSED_RANGES: [string, string][] = [
  ["2027-01-15", "2027-01-21"],
  ["2027-02-09", "2027-02-11"],
];
// Acceptă un Date sau un text "dd-MM-yyyy" / "yyyy-MM-dd".
export function isNailClosedDay(date: Date | string | null | undefined): boolean {
  if (!date) return false;
  let iso: string;
  if (date instanceof Date) {
    if (isNaN(date.getTime())) return false;
    iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  } else {
    const s = String(date).trim();
    const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(s);
    iso = m ? `${m[3]}-${m[2]}-${m[1]}` : s;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, mo, d] = iso.split("-").map(Number);
  if (new Date(y, mo - 1, d).getDay() === 3 && !NAIL_OPEN_WEDNESDAYS.some(([from, to]) => iso >= from && iso <= to)) return true; // miercuri (în afară de excepții)
  return NAIL_CLOSED_RANGES.some(([from, to]) => iso >= from && iso <= to);
}
