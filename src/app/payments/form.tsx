import React, { useEffect, useCallback, useMemo, useRef, useState } from "react";
import DatePicker, { registerLocale } from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { addMonths } from "date-fns";
import { fr } from "date-fns/locale";
registerLocale("fr", fr);
import "../styles/form.css";
import axios, { AxiosError } from "axios";
import { Payment } from "./types";
import { Button } from "@/components/ui/button";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { parseDateFromString, formatDateToNewFormat, formatDateToOldFormat, brusselsNow } from "@/lib/dateUtils";
import { API_BASE } from "../preturi/api";
import {
  NAIL_SERVICE_LIST,
  calendarOfService,
  Calendar,
  nailDuration,
  nailInterval,
  intervalsOverlap,
  nailFreeStarts,
  timeLabel,
  brusselsMinuteFor,
  isNailClosedDay,
} from "@/lib/ongles";

const ADMIN_EMAIL = "voicugeorgiana88@gmail.com";
// Cât de des se reîmprospătează disponibilitățile cât timp formularul e deschis.
const POLL_MS = 15000;
// Pauza după ultima modificare înainte de reîmprospătare (nu la fiecare literă).
const DEBOUNCE_MS = 600;

const services = [
  "Lifting HIFU",
  "RADIANCE - Traitement à l'ADN de saumon",
  "Peeling acide",
  "ESSENTIEL - Soin du Visage",
  "GOLD - Soin du Visage par Hydrafacial Diamant",
  "DIAMOND - Soin du Visage par Hydrafacial Diamant",
  "PLATINUM - Soin du Visage par Hydrafacial Diamant",
  "Mésothérapie",
  "Peeling Laser",
  "Dépigmentation des sourcils et tatouages avec Pico-Laser",
  "Dépigmentation des taches avec Pico-Laser",
  "Épilation définitive",
  "Épilation à la cire",
  "Élimination au laser des varices fines et de la cupérose",
  "Massage thérapeutique",
  "Cryothérapie",
  "Remodelage Corporel",
  "Raffermissement Corporel par HIFU",
];

const times = ["10h00", "11h00", "12h00", "13h00", "14h00", "15h00", "16h00", "17h00", "18h00"];

// Aceleași reguli ca pe server (spații eliminate, lungimi maxime), ca o eroare să fie
// arătată direct lângă câmp, nu abia după trimitere.
const formSchema = z.object({
  name: z.string().trim().min(1, "Nom est requis").max(200, "Nom trop long"),
  surname: z.string().trim().min(1, "Prénom est requis").max(200, "Prénom trop long"),
  tel: z.string().trim().min(1, "Numéro de téléphone est requis").max(50, "Numéro trop long"),
  email: z.string().trim().min(1, "Email est requis").email("Email invalide").max(254, "Email trop long"),
  service: z.string().min(1, "Service est requis"),
  data: z.string().min(1, "Date est requise"),
  time: z.string().min(1, "Heure est requise"),
});

type FormData = z.infer<typeof formSchema>;

const EMPTY: FormData = { name: "", surname: "", tel: "", email: "", service: "", data: "", time: "" };

type EmailResult = { sent: boolean; status?: string; reason?: string };
// Clienta care avea programarea înainte de o editare care a dat-o altei persoane.
export type ReplacedClient = {
  name?: string;
  surname?: string;
  email?: string;
  data?: string;
  time?: string;
  cancellation?: EmailResult;
};
export type BookingResult = Omit<Partial<Payment>, "email"> & {
  email?: EmailResult;
  alreadyBooked?: boolean;
  replacedClient?: ReplacedClient;
};

// Răspuns de la backend-ul NOU? (el trimite emailul după verificarea în DB și întoarce
// `email` ca obiect de stare). Backend-ul vechi — posibil câteva minute în timpul unui
// deploy, sau la un rollback — întoarce doar rezervarea (`email` = adresa clientei).
export const isNewApi = (d: unknown): boolean => {
  const e = (d as { email?: unknown } | null)?.email;
  return !!e && typeof e === "object";
};

const FIELD_FR: Record<string, string> = {
  name: "Nom",
  surname: "Prénom",
  tel: "GSM",
  email: "E-mail",
  service: "Service",
  data: "Date",
  time: "Heure",
};

// Mesaj clar pentru o cerere refuzată de server (400), în loc de „réessayez".
function badRequestMessage(msg = ""): string {
  if (/past/i.test(msg)) return "Cette heure est déjà passée.";
  if (/invalid email/i.test(msg)) return "Adresse e-mail invalide.";
  const m = /(Missing field|Field too long|Invalid field): (\w+)/.exec(msg);
  if (m) {
    const f = FIELD_FR[m[2]] ?? m[2];
    if (m[1] === "Missing field") return `Champ obligatoire vide : ${f}.`;
    if (m[1] === "Field too long") return `Texte trop long : ${f}.`;
    return `Valeur invalide : ${f}.`;
  }
  if (/invalid (date|time)/i.test(msg)) return "Date ou heure invalide.";
  if (/another calendar/i.test(msg))
    return "Ce service est chez un autre spécialiste : supprimez ce rendez-vous et créez-en un nouveau.";
  return "Certaines informations sont invalides.";
}

type SubmitStatus =
  | { kind: "idle" }
  | { kind: "success"; edited: boolean; verified: boolean; email?: EmailResult; alreadyBooked?: boolean }
  | { kind: "taken"; slot: string; holder: Payment | null }
  | { kind: "invalid"; message: string }
  | { kind: "gone" }
  | { kind: "noResponse" }
  | { kind: "confirmReplace"; prev: Payment; next: FormData }
  | { kind: "error"; message?: string };

const sameDay = (a?: string | null, b?: string | null) =>
  !!a && !!b && formatDateToNewFormat(a) === formatDateToNewFormat(b);
const sameId = (a: unknown, b: unknown) => a != null && b != null && String(a) === String(b);
const personName = (p: Payment) => `${p.name ?? ""} ${p.surname ?? ""}`.trim();
const lc = (s?: string | null) => (s ?? "").trim().toLowerCase();
const digits = (s?: string | null) => (s ?? "").replace(/\D/g, "");
// Cuvintele din nume + prenume, fără diacritice și în orice ordine: „Varriale Celia"
// și „Celia Varriale" sunt aceeași persoană; „,," / „.." sunt ignorate.
const nameTokens = (name?: string | null, surname?: string | null) =>
  new Set(
    `${name ?? ""} ${surname ?? ""}`
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter((t) => t.length >= 2)
  );
const sameTokens = (a: Set<string>, b: Set<string>) =>
  a.size > 0 && a.size === b.size && Array.from(a).every((t) => b.has(t));
// Exact aceeași rezervare (aceeași clientă, același serviciu) — ex. o reîncercare după
// un răspuns pierdut: nu e „ocupată de altcineva" (serverul răspunde „deja înregistrat").
const CLIENT_FIELDS = ["email", "name", "surname", "service", "tel"] as const;
const isSameClient = (a: Pick<Payment, (typeof CLIENT_FIELDS)[number]>, b: Pick<FormData, (typeof CLIENT_FIELDS)[number]>) =>
  CLIENT_FIELDS.every((k) => lc(a[k]) === lc(b[k]));

// După editare, programarea e tot a ACELEIAȘI persoane? (aceeași regulă ca serverul):
// același email propriu, același nume, sau o rezervare telefonică (emailul salonului)
// completată cu datele aceleiași cliente. Altfel programarea e dată ALTEI persoane.
type Person = { name?: string | null; surname?: string | null; email?: string | null };
const isSamePersonAfterEdit = (before: Person, after: Person) => {
  const eb = lc(before.email);
  const ea = lc(after.email);
  if (eb && eb === ea && eb !== ADMIN_EMAIL) return true;
  const tb = nameTokens(before.name, before.surname);
  const ta = nameTokens(after.name, after.surname);
  if (!tb.size || !ta.size) return false;
  if (sameTokens(tb, ta)) return true;
  return eb === ADMIN_EMAIL && Array.from(tb).every((t) => ta.has(t));
};

// Programarea n-a început încă? (după ora de la Bruxelles, ca pe server)
const isUpcomingSlot = (dateStr?: string | null, time?: string | null) => {
  const d = parseDateFromString(dateStr);
  const now = brusselsNow();
  const today = parseDateFromString(now.date);
  if (!d || !today) return false;
  d.setHours(0, 0, 0, 0);
  today.setHours(0, 0, 0, 0);
  if (d.getTime() !== today.getTime()) return d.getTime() > today.getTime();
  return parseInt(String(time), 10) > now.hour;
};

function emailNote(e?: EmailResult): string {
  if (!e) return "";
  if (e.sent) return "Un e-mail a été envoyé à la cliente.";
  // Gmail lent: emailul pleacă în fundal (serverul n-a mai așteptat după el).
  if (e.reason === "still sending") return "L'e-mail à la cliente est en cours d'envoi.";
  if (e.status === "skipped" && /started|past/i.test(e.reason ?? "")) {
    return "Aucun e-mail (rendez-vous déjà passé).";
  }
  if (e.status === "skipped") return "Aucun e-mail envoyé.";
  return "⚠ L'e-mail n'a pas pu partir tout de suite — il sera renvoyé automatiquement.";
}

interface PaymentFormProps {
  data?: Payment[];
  initialData?: Payment;
  onSubmitSuccess?: (result?: BookingResult) => void;
  // Pagina „Ongles": doar serviciile meșterului de unghii.
  onlyCalendar?: Calendar;
}

export default function PaymentForm({
  data = [],
  initialData,
  onSubmitSuccess,
  onlyCalendar,
}: PaymentFormProps) {
  const [reservedDates, setReservedDates] = useState<Payment[]>(data);
  // Calendarul (meșterul) pentru care sunt orele din `reservedDates`: estetică sau unghii.
  const [reservedFor, setReservedFor] = useState<Calendar | null>(null);
  const reservedForRef = useRef<Calendar | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitStatus, setSubmitStatus] = useState<SubmitStatus>({ kind: "idle" });
  // Starea backend-ului: "unknown" = se verifică, "loading" = nu răspunde (cold-start Render), "ready" = ok.
  const [serverStatus, setServerStatus] = useState<"unknown" | "loading" | "ready">("unknown");
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [syncError, setSyncError] = useState(false);

  const editingId = initialData?._id;
  const reqSeq = useRef(0);
  const appliedSeq = useRef(0);
  const submittingRef = useRef(false);
  // Confirmarea explicită „Oui, remplacer" (programarea e dată altei persoane).
  const replaceConfirmedRef = useRef(false);
  const statusRef = useRef<HTMLDivElement | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const getValuesRef = useRef<() => Partial<FormData>>(() => ({}));

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    getValues,
    watch,
    reset,
  } = useForm<FormData>({
    resolver: zodResolver(formSchema),
    defaultValues: initialData
      ? {
          name: initialData.name ?? "",
          surname: initialData.surname ?? "",
          tel: initialData.tel ?? "",
          email: initialData.email ?? "",
          service: initialData.service ?? "",
          data: initialData.data ?? "",
          time: initialData.time ?? "",
        }
      : EMPTY,
  });

  // Valorile curente ale formularului, pentru cererile pornite din efecte.
  getValuesRef.current = getValues;

  // Populează forma când se deschide modal-ul de editare
  useEffect(() => {
    if (initialData) {
      (Object.keys(EMPTY) as (keyof FormData)[]).forEach((key) => {
        setValue(key, String(initialData[key] ?? ""));
      });
    }
  }, [initialData, setValue]);

  // Rezervările vin MEREU direct din backend (nu din props), fără cache, iar un
  // răspuns vechi care sosește după unul mai nou e ignorat (nu suprascrie datele).
  const fetchReservations = useCallback(async (): Promise<Payment[] | null> => {
    const seq = ++reqSeq.current;
    // Orele sunt ale meșterului serviciului ales (unghii sau estetică). Fără serviciu
    // ales, pe pagina „Ongles" cerem tot calendarul de unghii (nu și estetica).
    const service = getValuesRef.current().service;
    const calendar = !service && onlyCalendar ? onlyCalendar : calendarOfService(service);
    try {
      const res = await axios.get<Payment[]>(`${API_BASE}/tasks/get`, {
        timeout: 12000,
        params: calendar === "ongles" ? { calendar, _t: Date.now() } : { _t: Date.now() },
      });
      if (seq > appliedSeq.current) {
        appliedSeq.current = seq;
        reservedForRef.current = calendar;
        setReservedFor(calendar);
        setReservedDates(res.data);
        setLastSync(new Date());
        setSyncError(false);
        setServerStatus("ready");
      }
      return res.data;
    } catch (err) {
      console.error("Error fetching reserved dates:", err);
      if (seq > appliedSeq.current) {
        // Fără date încă (cold-start Render) → blocăm alegerea; altfel formularul
        // rămâne utilizabil, dar arătăm că datele nu au putut fi reîmprospătate.
        setServerStatus((s) => (s === "ready" ? s : "loading"));
        setSyncError(true);
      }
      return null;
    }
  }, [onlyCalendar]);

  const selectedDate = watch("data");
  const selectedService = watch("service");
  const selectedEmail = watch("email");
  const selectedName = watch("name");
  const selectedSurname = watch("surname");
  const selectedTel = watch("tel");

  // 1) La deschiderea formularului
  useEffect(() => {
    fetchReservations();
  }, [fetchReservations]);

  // 2) Imediat când se schimbă serviciul sau data (înainte de alegerea orei)
  useEffect(() => {
    if (selectedDate || selectedService) fetchReservations();
  }, [selectedDate, selectedService, fetchReservations]);

  // 3) La orice modificare în formular (după o scurtă pauză, nu la fiecare literă)
  useEffect(() => {
    const sub = watch(() => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        fetchReservations();
      }, DEBOUNCE_MS);
    });
    return () => {
      sub.unsubscribe();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [watch, fetchReservations]);

  // 4) Periodic cât timp formularul e deschis (la 4s cât serverul pornește, apoi la 15s)
  useEffect(() => {
    const ms = serverStatus === "ready" ? POLL_MS : 4000;
    const interval = setInterval(() => {
      if (!document.hidden) fetchReservations();
    }, ms);
    return () => clearInterval(interval);
  }, [serverStatus, fetchReservations]);

  // 5) Când se revine în fereastră / pe tab
  useEffect(() => {
    const refresh = () => {
      if (!document.hidden) fetchReservations();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [fetchReservations]);

  // Cine ocupă un slot (exceptând chiar rezervarea care se editează)
  // Manichiură: cine ocupă o parte din intervalul [ora, ora + durata serviciului).
  const findHolder = useCallback(
    (list: Payment[], dateStr: string, time: string, service?: string): Payment | null => {
      if (nailDuration(service)) {
        const mine = nailInterval({ time, service });
        return (
          list.find(
            (r) => sameDay(r.data, dateStr) && !sameId(r._id, editingId) && intervalsOverlap(nailInterval(r), mine)
          ) ?? null
        );
      }
      return list.find((r) => sameDay(r.data, dateStr) && r.time === time && !sameId(r._id, editingId)) ?? null;
    },
    [editingId]
  );

  // Dacă ora aleasă tocmai a fost ocupată de altcineva (date noi), o golim și spunem de cine.
  useEffect(() => {
    // În timpul trimiterii, propria rezervare (abia salvată) apare deja în listă — nu e
    // „ocupată de altcineva"; rezultatul trimiterii decide ce se afișează.
    if (submittingRef.current) return;
    const values = getValues();
    const { time, data: d } = values;
    if (!time || !d) return;
    // Lista sosită e a altui meșter (serviciul tocmai s-a schimbat) → nu tragem concluzii.
    if (reservedForRef.current !== calendarOfService(values.service)) return;
    const holder = findHolder(reservedDates, d, time, values.service);
    if (holder && !isSameClient(holder, values)) {
      setValue("time", "");
      setSubmitStatus({ kind: "taken", slot: `${formatDateToNewFormat(d)} à ${timeLabel(values)}`, holder });
    }
  }, [reservedDates, findHolder, getValues, setValue]);

  // Orice mesaj nou (succes, oră ocupată, confirmare de înlocuire…) e adus în ecran:
  // butonul de trimitere e jos, mesajele apar sus — în fereastra de editare, pe un
  // ecran mic, altfel ar putea rămâne nevăzute.
  useEffect(() => {
    if (submitStatus.kind !== "idle") {
      statusRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [submitStatus.kind]);

  // Alte programări viitoare ale ACELEIAȘI cliente (informativ, nu blochează): după
  // email (dacă nu e cel al administratoarei), telefon, sau nume + prenume în orice ordine.
  const otherBookings = useMemo(() => {
    const email = lc(selectedEmail);
    const useEmail = !!email && email !== ADMIN_EMAIL;
    const tel = digits(selectedTel);
    const tokens = nameTokens(selectedName, selectedSurname);
    if (!useEmail && tel.length < 8 && tokens.size === 0) return [];
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return reservedDates
      .filter((r) => !sameId(r._id, editingId))
      .filter((r) => {
        const d = parseDateFromString(r.data);
        return !!d && d >= today;
      })
      .filter(
        (r) =>
          (useEmail && lc(r.email) === email) ||
          (tel.length >= 8 && digits(r.tel) === tel) ||
          sameTokens(tokens, nameTokens(r.name, r.surname))
      )
      .sort(
        (a, b) =>
          (parseDateFromString(a.data)?.getTime() ?? 0) - (parseDateFromString(b.data)?.getTime() ?? 0) ||
          a.time.localeCompare(b.time)
      )
      .slice(0, 4);
  }, [reservedDates, selectedEmail, selectedName, selectedSurname, selectedTel, editingId]);

  // ---- Helper functions ----

  const isWeekday = (date: Date) => date.getDay() !== 0;

  // „Passé" după ora de la Bruxelles (ca pe site și pe server).
  const isTimePast = (time: string, selectedDateStr: string): boolean => {
    if (!selectedDateStr || !time) return false;
    const [hours] = time.split("h").map(Number);
    if (isNaN(hours)) return false;
    const selectedDate = parseDateFromString(selectedDateStr);
    const now = brusselsNow();
    const today = parseDateFromString(now.date);
    if (!selectedDate || !today) return false;
    selectedDate.setHours(0, 0, 0, 0);
    today.setHours(0, 0, 0, 0);
    if (selectedDate.getTime() > today.getTime()) return false;
    if (selectedDate.getTime() < today.getTime()) return true;
    return hours <= now.hour;
  };

  const BLOCKED_FROM = new Date(2026, 5, 1); // 1 iunie 2026 — toate miercurile din iunie+ sunt blocate

  // Miercuri deblocate manual (exceptii de la regula de blocare)
  const ALLOWED_WEDNESDAYS = [
    new Date(2026, 7, 5).setHours(0, 0, 0, 0),
    new Date(2026, 7, 12).setHours(0, 0, 0, 0),
  ];

  const isWednesdayBlocked = (dateStr: string): boolean => {
    const d = parseDateFromString(dateStr);
    if (!d) return false;
    d.setHours(0, 0, 0, 0);
    if (ALLOWED_WEDNESDAYS.includes(d.getTime())) return false;
    return d.getDay() === 3 && d >= BLOCKED_FROM;
  };

  // Ca pe site: de la 6 ianuarie 2026, orele 10h00 și 11h00 nu mai sunt disponibile.
  const isOnOrAfterJanuary6_2026 = (dateStr: string): boolean => {
    const d = parseDateFromString(dateStr);
    if (!d) return false;
    const jan6 = new Date(2026, 0, 6);
    d.setHours(0, 0, 0, 0);
    jan6.setHours(0, 0, 0, 0);
    return d.getTime() >= jan6.getTime();
  };

  // Orele afișate sunt ale meșterului serviciului ales (după ce au sosit de la server).
  const hoursReady = reservedFor === calendarOfService(selectedService);
  // La editare: calendarul programării (nu poate fi mutată la alt meșter).
  const editingCalendar: Calendar | null = initialData ? calendarOfService(initialData.service) : null;

  // MANICHIURĂ: începuturile libere pentru serviciul ales (durata lui încape fără
  // suprapunere, sfârșit până la 19h00) și programările meșterului din ziua aleasă.
  const selectedNailDuration = nailDuration(selectedService);
  const nailDay =
    selectedNailDuration && selectedDate && hoursReady
      ? reservedDates
          .filter((r) => sameDay(r.data, selectedDate) && !sameId(r._id, editingId))
          .sort((a, b) => (nailInterval(a)?.start ?? 0) - (nailInterval(b)?.start ?? 0))
      : [];
  const nailStarts =
    selectedNailDuration && selectedDate && hoursReady && !isNailClosedDay(selectedDate)
      ? nailFreeStarts(nailDay, selectedNailDuration, {
          dayStart: isOnOrAfterJanuary6_2026(selectedDate) ? 12 * 60 : 10 * 60,
          notBefore: brusselsMinuteFor(selectedDate),
        })
      : [];
  // La editare, ora actuală a programării rămâne în listă (ca valoarea să nu dispară),
  // dacă tot încape fără suprapunere.
  const currentTime = watch("time");
  if (
    selectedNailDuration &&
    hoursReady &&
    initialData &&
    currentTime &&
    sameDay(initialData.data, selectedDate) &&
    !nailStarts.includes(currentTime) &&
    !findHolder(reservedDates, selectedDate, currentTime, selectedService)
  ) {
    nailStarts.push(currentTime);
    nailStarts.sort();
  }
  // Opțiunile de manichiură apar abia după ce sosesc programările; selectul (necontrolat)
  // pierde între timp ora deja aleasă (ex. la editare) → o readucem când apare în listă.
  const nailStartsKey = nailStarts.join(",");
  useEffect(() => {
    if (!selectedNailDuration) return;
    const t = getValues("time");
    if (t && nailStartsKey.split(",").includes(t)) setValue("time", t);
  }, [selectedNailDuration, nailStartsKey, getValues, setValue]);

  // ---- Submit ----
  const onSubmit = async (formData: FormData) => {
    if (submittingRef.current) return; // protecție la dublu-click
    // Editarea dă o programare VIITOARE altei persoane (ex. „Update" pe rândul greșit,
    // sau o programare refolosită pentru altă clientă) → cerem confirmare explicită.
    const replacing =
      !!initialData &&
      !isSamePersonAfterEdit(initialData, formData) &&
      isUpcomingSlot(initialData.data, initialData.time);
    if (replacing && !replaceConfirmedRef.current) {
      setSubmitStatus({ kind: "confirmReplace", prev: initialData, next: formData });
      return;
    }
    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitStatus({ kind: "idle" });
    const slot = `${formatDateToNewFormat(formData.data)} à ${timeLabel(formData)}`;

    try {
      // Verificare finală cu date proaspete, chiar înainte de salvare.
      const fresh = await fetchReservations();
      const freshHolder = fresh ? findHolder(fresh, formData.data, formData.time, formData.service) : null;
      // Ocupat de ALTĂ clientă → oprim. Aceeași rezervare (reîncercare) merge mai
      // departe: serverul răspunde „deja înregistrat", fără dublură și fără email nou.
      if (freshHolder && !isSameClient(freshHolder, formData)) {
        setValue("time", "");
        setSubmitStatus({ kind: "taken", slot, holder: freshHolder });
        return;
      }

      // Backend-ul validează, blochează slotul, scrie, RECITEȘTE din DB și abia
      // apoi trimite emailul — atât la creare cât și la editare.
      const payload = {
        ...formData,
        data: formatDateToOldFormat(formData.data),
        calendar: calendarOfService(formData.service), // backend-ul verifică potrivirea cu serviciul
      };
      const config = { params: { source: "admin-panel" }, timeout: 45000 };
      const res = editingId
        ? await axios.put<BookingResult>(`${API_BASE}/tasks/${String(editingId)}`, payload, config)
        : await axios.post<BookingResult>(`${API_BASE}/tasks/save`, payload, config);

      const verified = isNewApi(res.data);
      // Backend vechi (deploy în curs / rollback): la editare emailul pleca prin ruta
      // veche — o apelăm ca înainte (pe backend-ul nou e oricum fără efect).
      if (editingId && !verified) {
        await axios
          .get(`${API_BASE}/sentemail`, { params: payload, timeout: 45000 })
          .catch((e) => console.error("Legacy confirmation email failed:", e));
        // Tot pe backend-ul vechi: clienta înlocuită își primește anularea prin ruta veche.
        if (replacing && initialData) {
          await axios
            .get(`${API_BASE}/sentemailDelete`, {
              timeout: 45000,
              params: {
                data: formatDateToOldFormat(initialData.data),
                email: initialData.email,
                name: initialData.name,
                service: initialData.service,
                surname: initialData.surname,
                tel: initialData.tel,
                time: initialData.time,
              },
            })
            .catch((e) => console.error("Legacy cancellation email failed:", e));
        }
      }
      const result: BookingResult = verified ? res.data : { ...res.data, email: undefined };

      // Formularul de creare se golește ÎNAINTE de reîmprospătare: propria rezervare,
      // care apare acum în listă, nu mai poate fi luată drept „ocupată de altcineva".
      if (!editingId) reset(EMPTY);
      setSubmitStatus({
        kind: "success",
        edited: !!editingId,
        verified,
        email: result.email,
        alreadyBooked: !!result.alreadyBooked,
      });
      await fetchReservations();
      onSubmitSuccess?.(result);
    } catch (error) {
      const err = error as AxiosError<{ error?: string }>;
      const status = err.response?.status;
      if (status === 409) {
        // Backend-ul (autoritatea finală) a refuzat: slot deja ocupat. Arătăm de cine.
        const fresh = await fetchReservations();
        setValue("time", "");
        setSubmitStatus({
          kind: "taken",
          slot,
          holder: fresh ? findHolder(fresh, formData.data, formData.time, formData.service) : null,
        });
      } else if (status === 400) {
        setSubmitStatus({ kind: "invalid", message: badRequestMessage(err.response?.data?.error) });
      } else if (status === 404 && editingId) {
        // Rezervarea a fost ștearsă între timp (alt tab / alt dispozitiv).
        setSubmitStatus({ kind: "gone" });
        fetchReservations();
      } else if (!err.response) {
        // Niciun răspuns: salvarea POATE să fi reușit — verificăm înainte de a reîncerca.
        console.error("Submit error (no response):", error);
        setSubmitStatus({ kind: "noResponse" });
        fetchReservations();
      } else {
        console.error("Submit error:", error);
        setSubmitStatus({ kind: "error", message: err.response?.data?.error });
      }
    } finally {
      submittingRef.current = false;
      replaceConfirmedRef.current = false;
      setIsSubmitting(false);
    }
  };

  const box = (bg: string, color: string, border: string): React.CSSProperties => ({
    background: bg,
    color,
    padding: "10px 14px",
    borderRadius: "6px",
    marginBottom: "12px",
    border: `1px solid ${border}`,
    lineHeight: 1.45,
  });

  return (
    <section id="form" className="form">
      {/* Status messages (aduse automat în ecran: butonul e jos, mesajul e sus) */}
      <div ref={statusRef} style={{ scrollMarginTop: "16px" }}>
      {submitStatus.kind === "success" && (
        <div style={box("#d4edda", "#155724", "#c3e6cb")}>
          {submitStatus.alreadyBooked
            ? "✓ Ce rendez-vous existait déjà — aucun doublon n'a été créé."
            : `✓ ${submitStatus.edited ? "Modification enregistrée" : "Rendez-vous enregistré"}${
                submitStatus.verified ? " et vérifié dans la base de données." : "."
              } ${emailNote(submitStatus.email)}`}
        </div>
      )}
      {submitStatus.kind === "invalid" && (
        <div style={box("#f8d7da", "#721c24", "#f5c6cb")}>
          ✕ {submitStatus.message} Corrigez le formulaire puis enregistrez à nouveau.
        </div>
      )}
      {submitStatus.kind === "gone" && (
        <div style={box("#fff3cd", "#856404", "#ffc107")}>
          ⚠ Ce rendez-vous n&apos;existe plus (il a été supprimé entre-temps). Fermez cette fenêtre :
          la liste sera actualisée.
        </div>
      )}
      {submitStatus.kind === "confirmReplace" && (
        <div style={box("#fff3cd", "#856404", "#ffc107")} role="alertdialog" aria-label="Remplacer la cliente">
          ⚠ <strong>Attention :</strong> ce rendez-vous appartient à{" "}
          <strong>{personName(submitStatus.prev)}</strong> ({formatDateToNewFormat(submitStatus.prev.data)} à{" "}
          {submitStatus.prev.time}). Vous allez le donner à{" "}
          <strong>
            {`${submitStatus.next.name} ${submitStatus.next.surname}`.trim()}
          </strong>
          .
          <br />
          {lc(submitStatus.prev.email) === ADMIN_EMAIL
            ? `${personName(submitStatus.prev)} n'a pas d'e-mail (réservation par téléphone) : prévenez-la par téléphone.`
            : `${personName(submitStatus.prev)} recevra automatiquement un e-mail d'annulation (${submitStatus.prev.email}).`}{" "}
          La nouvelle cliente recevra une confirmation.
          <br />
          <small>
            Pour une nouvelle cliente, utilisez plutôt le formulaire « Prendre rendez-vous », sans modifier ce
            rendez-vous.
          </small>
          <div style={{ marginTop: "8px", display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <Button
              type="button"
              onClick={() => {
                replaceConfirmedRef.current = true;
                handleSubmit(onSubmit)();
              }}
            >
              Oui, remplacer
            </Button>
            <Button type="button" variant="outline" onClick={() => setSubmitStatus({ kind: "idle" })}>
              Annuler
            </Button>
          </div>
        </div>
      )}
      {submitStatus.kind === "noResponse" && (
        <div style={box("#fff3cd", "#856404", "#ffc107")}>
          ⚠ Pas de réponse du serveur. Le rendez-vous a peut-être été enregistré : vérifiez la liste
          avant de réessayer.
        </div>
      )}
      {submitStatus.kind === "taken" && (
        <div style={box("#fff3cd", "#856404", "#ffc107")}>
          ⚠ Le créneau <strong>{submitStatus.slot}</strong> est déjà réservé
          {submitStatus.holder ? (
            <>
              {" "}par <strong>{personName(submitStatus.holder)}</strong> ({submitStatus.holder.service})
            </>
          ) : null}
          . Choisissez une autre heure.
          <br />
          <small>
            Pour donner ce créneau à une autre cliente, supprimez d&apos;abord l&apos;autre rendez-vous :
            elle recevra automatiquement un e-mail d&apos;annulation.
          </small>
        </div>
      )}
      {submitStatus.kind === "error" && (
        <div style={box("#f8d7da", "#721c24", "#f5c6cb")}>
          ✕ Une erreur s&apos;est produite. Veuillez réessayer.
          {submitStatus.message ? <small> ({submitStatus.message})</small> : null}
        </div>
      )}
      </div>

      <form
        onSubmit={handleSubmit(onSubmit)}
        className="flex flex-col"
        onChange={() => {
          setSubmitStatus({ kind: "idle" });
          replaceConfirmedRef.current = false; // orice schimbare cere o nouă confirmare
        }}
      >
        <input {...register("name")} className="form-control" placeholder="Nom" />
        {errors.name && <span className="text-red-500">{errors.name.message}</span>}

        <input {...register("surname")} className="form-control" placeholder="Prénom" />
        {errors.surname && <span className="text-red-500">{errors.surname.message}</span>}

        <input {...register("tel")} type="tel" className="form-control" placeholder="GSM" />
        {errors.tel && <span className="text-red-500">{errors.tel.message}</span>}

        <input {...register("email")} type="email" className="form-control" placeholder="E-mail" />
        {errors.email && <span className="text-red-500">{errors.email.message}</span>}

        {otherBookings.length > 0 && (
          <div style={box("#e8f4fd", "#0c5460", "#bee5eb")}>
            ℹ Cette cliente a déjà {otherBookings.length > 1 ? "des rendez-vous" : "un rendez-vous"} :
            <ul style={{ margin: "4px 0 0 18px", listStyle: "disc" }}>
              {otherBookings.map((b) => (
                <li key={String(b._id)}>
                  {formatDateToNewFormat(b.data)} à {b.time} — {b.service}
                </li>
              ))}
            </ul>
          </div>
        )}

        <select
          {...register("service")}
          className="form-control"
          onChange={(e) => {
            setValue("service", e.target.value, { shouldValidate: true });
            setValue("time", "");
            setSubmitStatus({ kind: "idle" });
          }}
        >
          <option value="">Sélectionner le service</option>
          {/* La editare, programarea rămâne la meșterul ei (celălalt grup e dezactivat). */}
          {onlyCalendar !== "ongles" && (
            <optgroup label="Soins esthétiques">
              {services.map((service) => (
                <option key={service} value={service} disabled={editingCalendar === "ongles"}>
                  {service}
                </option>
              ))}
            </optgroup>
          )}
          {onlyCalendar !== "esthetique" && (
            <optgroup label="Manucure & Onglerie">
              {NAIL_SERVICE_LIST.map(({ service, duration }) => (
                <option key={service} value={service} disabled={editingCalendar === "esthetique"}>
                  {service} ({duration} min)
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {errors.service && <span className="text-red-500">{errors.service.message}</span>}

        {selectedService && serverStatus !== "ready" && (
          <div style={{ color: "#8a6d3b", fontSize: "14px", margin: "4px 0 12px", padding: "10px 12px", background: "#fcf8e3", borderRadius: "6px", border: "1px solid #faebcc", lineHeight: 1.45 }}>
            ⏳ Nous nous excusons, le serveur est en cours de démarrage. Le chargement des disponibilités peut prendre jusqu&apos;à une minute. Merci de patienter, les créneaux s&apos;afficheront automatiquement…
          </div>
        )}

        <DatePicker
          locale="fr"
          selected={parseDateFromString(selectedDate)}
          // Manichiura: fără zilele în care meșterul nu lucrează (miercuri + concedii).
          filterDate={(d: Date) => isWeekday(d) && !(nailDuration(selectedService) && isNailClosedDay(d))}
          minDate={new Date()}
          maxDate={addMonths(new Date(), 2)}
          excludeDates={[
            // Concediu 21-30 juillet 2026
            new Date("2026-07-21"), new Date("2026-07-22"), new Date("2026-07-23"),
            new Date("2026-07-24"), new Date("2026-07-25"), new Date("2026-07-26"),
            new Date("2026-07-27"), new Date("2026-07-28"), new Date("2026-07-29"),
            new Date("2026-07-30"),
            // Concediu 15-25 août 2026
            new Date("2026-08-15"), new Date("2026-08-16"), new Date("2026-08-17"),
            new Date("2026-08-18"), new Date("2026-08-19"), new Date("2026-08-20"),
            new Date("2026-08-21"), new Date("2026-08-22"), new Date("2026-08-23"),
            new Date("2026-08-24"), new Date("2026-08-25"),
          ]}
          onChange={(date) => {
            setValue("data", formatDateToNewFormat(date), { shouldValidate: true });
            setValue("time", "");
            setSubmitStatus({ kind: "idle" });
          }}
          className="form-control"
          placeholderText={
            !selectedService
              ? "Sélectionnez d'abord un service"
              : serverStatus !== "ready"
              ? "Chargement… veuillez patienter"
              : "Date"
          }
          dateFormat="dd-MM-yyyy"
          disabled={!selectedService || serverStatus !== "ready"}
        />
        {errors.data && <span className="text-red-500">{errors.data.message}</span>}

        <select
          {...register("time")}
          className="form-control"
          disabled={serverStatus !== "ready" || !selectedDate || !selectedService || !hoursReady}
          // Ouvrir la liste des heures → rafraîchir tout de suite les réservations.
          onFocus={() => fetchReservations()}
          onMouseDown={() => fetchReservations()}
          onChange={(e) => {
            setValue("time", e.target.value, { shouldValidate: true });
            setSubmitStatus({ kind: "idle" });
            // Re-vérifie immédiatement l'heure choisie avec des données fraîches.
            fetchReservations();
          }}
        >
          <option value="">{selectedService && (serverStatus !== "ready" || !hoursReady) ? "Chargement…" : "Heure"}</option>
          {selectedNailDuration ? (
            nailStarts.length > 0 ? (
              nailStarts.map((t) => (
                <option key={t} value={t}>
                  {timeLabel({ time: t, service: selectedService })}
                </option>
              ))
            ) : selectedDate && hoursReady ? (
              <option value="" disabled>
                {isNailClosedDay(selectedDate) ? "Fermé (manucure)" : "Aucun créneau disponible ce jour"}
              </option>
            ) : null
          ) : times
            .filter((time) => {
              // Ca pe site: de la 6 ianuarie 2026 ascundem complet orele 10h00 și 11h00
              if (isOnOrAfterJanuary6_2026(selectedDate)) {
                const [hours] = time.split("h").map(Number);
                return hours >= 12;
              }
              return true;
            })
            .map((time) => {
              const holder = selectedDate ? findHolder(reservedDates, selectedDate, time) : null;
              const timeHasPassed = isTimePast(time, selectedDate);
              const closed = isWednesdayBlocked(selectedDate);
              const isDisabled = !!holder || timeHasPassed || closed;
              return (
                <option key={time} value={time} disabled={isDisabled}>
                  {time}
                  {holder ? ` — Réservé (${personName(holder)})` : closed ? " (Fermé)" : ""}
                  {timeHasPassed ? " (Passé)" : ""}
                </option>
              );
            })}
        </select>
        {errors.time && <span className="text-red-500">{errors.time.message}</span>}
        {selectedNailDuration && nailDay.length > 0 && (
          <small style={{ color: "#6b7280", margin: "-4px 0 10px" }}>
            Déjà réservé ce jour (manucure) :{" "}
            {nailDay.map((r) => `${timeLabel(r)} (${personName(r)})`).join(", ")}
          </small>
        )}

        {serverStatus === "ready" && (
          <small style={{ color: syncError ? "#b45309" : "#6b7280", margin: "-4px 0 10px" }}>
            {syncError
              ? "⚠ Impossible de rafraîchir les disponibilités — nouvel essai automatique…"
              : lastSync
              ? `Disponibilités vérifiées à ${lastSync.toLocaleTimeString("fr-BE")}`
              : ""}
          </small>
        )}

        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting
            ? "En cours..."
            : initialData?._id
            ? "Mettre à jour"
            : "Prendre rendez-vous"}
        </Button>
      </form>
    </section>
  );
}
