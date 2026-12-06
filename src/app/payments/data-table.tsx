"use client";

import {
  ColumnFiltersState,
  SortingState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { DataTableProps, Payment } from "./types";
import { useState, useEffect } from "react";
import PaymentForm, { BookingResult, ReplacedClient, isNewApi } from "./form";
import type { Calendar } from "@/lib/ongles";
import axios, { AxiosError } from "axios";
import DatePicker from "react-datepicker";
import { addMonths } from "date-fns";
import { parseDateFromString, formatDateToNewFormat, formatDateToOldFormat } from "@/lib/dateUtils";
import { API_BASE } from "../preturi/api";

type EmailStatus = { sent?: boolean; status?: string; reason?: string };
type Notice = { tone: "ok" | "warn"; text: string };

// Programarea e încă în viitor? (doar atunci clienta primește email de anulare)
const isUpcoming = (p: Payment) => {
  const d = parseDateFromString(p.data);
  if (!d) return false;
  const h = parseInt(String(p.time), 10);
  d.setHours(isNaN(h) ? 0 : h, 0, 0, 0);
  return d.getTime() > Date.now();
};

// Gmail lent: emailul e încă pe drum (pleacă în fundal), nu a eșuat.
const emailInProgress = (e?: EmailStatus) => !!e && e.reason === "still sending";

// Emailul n-a plecat acum (dar nu pentru că programarea e trecută) → va fi retrimis automat.
const emailDelayed = (e?: EmailStatus) =>
  !!e && !e.sent && e.status !== "skipped" && !emailInProgress(e);

// Ce s-a întâmplat cu emailul, în cuvinte simple (pentru mesajul de deasupra tabelului).
const emailLine = (e: EmailStatus | undefined, what: string): string => {
  if (!e) return "";
  if (e.sent) return ` Clienta a primit ${what}.`;
  if (emailInProgress(e)) return ` E-mailul către clientă (${what}) e în curs de trimitere.`;
  if (e.status === "skipped") return " Niciun e-mail (programare trecută sau fără schimbări de trimis).";
  return ` ⚠ E-mailul nu a putut pleca acum — se retrimite automat.`;
};

// Clienta care avea programarea înainte ca ea să fie dată altei persoane.
const replacedLine = (rc?: ReplacedClient): string => {
  if (!rc) return "";
  const who = `${rc.name ?? ""} ${rc.surname ?? ""}`.trim();
  const c = rc.cancellation;
  if (String(rc.email ?? "").trim().toLowerCase() === "voicugeorgiana88@gmail.com") {
    return ` ${who} (rezervare telefonică, fără e-mail) trebuie anunțată telefonic.`;
  }
  if (c?.sent) return ` ${who} a primit e-mailul de anulare.`;
  if (c?.status === "skipped") return ` ${who}: programarea ei era deja trecută — fără e-mail.`;
  if (c?.reason === "still sending") return ` E-mailul de anulare către ${who} e în curs de trimitere.`;
  return ` ⚠ E-mailul de anulare către ${who} nu a putut pleca acum — se retrimite automat.`;
};

// Filtru global
const globalFilterFn = (row: { getValue: (columnId: string) => unknown }, columnId: string, filterValue: string): boolean => {
  const value = row.getValue(columnId);
  return value?.toString().toLowerCase().includes(filterValue.toLowerCase()) ?? false;
};

interface ExtendedDataTableProps<TData, TValue> extends DataTableProps<TData, TValue> {
  onDataChange: () => void;
  onlyCalendar?: Calendar; // pagina „Ongles": la editare, doar serviciile de unghii
}

export function DataTable<TData, TValue>({
  columns,
  data = [],
  onDataChange,
  onlyCalendar,
}: ExtendedDataTableProps<TData, TValue>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>([]);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(10);
  const [globalFilter, setGlobalFilter] = useState("");
  const [showUpdateModal, setShowUpdateModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteStatus, setDeleteStatus] = useState<
    "idle" | "success" | "error" | "gone" | "noResponse"
  >("idle");
  // Rezultatul ultimei editări/ștergeri (modal-ul se închide imediat, deci îl arătăm aici).
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 10000);
    return () => clearTimeout(t);
  }, [notice]);

  // --- React Table ---
  const table = useReactTable({
    data,
    columns,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    globalFilterFn,
    onColumnFiltersChange: setColumnFilters,
    state: {
      sorting,
      columnFilters: selectedDate
        ? [
            ...columnFilters.filter((f) => f.id !== "data"),
            { id: "data", value: selectedDate },
          ]
        : columnFilters,
      globalFilter,
      pagination: { pageIndex, pageSize },
    },
    onPaginationChange: (updater) => {
      const newState = typeof updater === "function" ? updater({ pageIndex, pageSize }) : updater;
      setPageIndex(newState.pageIndex);
      setPageSize(newState.pageSize);
    },
    onGlobalFilterChange: setGlobalFilter,
    filterFns: {
      dateFilter: (row, columnId, filterValue) => {
        const rowDate = parseDateFromString(row.getValue(columnId) as string);
        const filterDate = parseDateFromString(filterValue as string);
        if (!rowDate || !filterDate) return false;
        rowDate.setHours(0, 0, 0, 0);
        filterDate.setHours(0, 0, 0, 0);
        return rowDate.getTime() === filterDate.getTime();
      },
    },
  });

  // --- Listenere pentru update/delete ---
  useEffect(() => {
    const handleUpdate = (e: CustomEvent) => {
      setSelectedPayment(e.detail);
      setShowUpdateModal(true);
    };
    const handleDelete = (e: CustomEvent) => {
      setSelectedPayment(e.detail);
      setDeleteStatus("idle");
      setShowDeleteModal(true);
    };
    window.addEventListener("updatePayment", handleUpdate as EventListener);
    window.addEventListener("deletePayment", handleDelete as EventListener);
    return () => {
      window.removeEventListener("updatePayment", handleUpdate as EventListener);
      window.removeEventListener("deletePayment", handleDelete as EventListener);
    };
  }, []);

  // --- Handlere ---
  const handleUpdateSuccess = (result?: BookingResult) => {
    setShowUpdateModal(false);
    onDataChange();
    const e = result?.email;
    const rc = result?.replacedClient;
    const newName = `${result?.name ?? ""} ${result?.surname ?? ""}`.trim();
    setNotice({
      tone: emailDelayed(e) || (rc?.cancellation && emailDelayed(rc.cancellation)) ? "warn" : "ok",
      text: rc
        ? `✓ Programarea a fost dată clientei ${newName}.` +
          emailLine(e, "confirmarea") +
          replacedLine(rc)
        : (result?.alreadyBooked ? "✓ Programarea exista deja — nicio dublură." : "✓ Modificarea a fost salvată.") +
          emailLine(e, "un e-mail cu programarea actualizată"),
    });
    if (emailDelayed(e)) {
      alert(
        "Modificarea a fost salvată și verificată în baza de date. Emailul către clientă " +
          "nu a putut pleca acum — sistemul îl retrimite automat."
      );
    }
  };

  const handleDeleteConfirm = async () => {
    if (!selectedPayment?._id) return;
    const p = selectedPayment;
    setIsDeleting(true);
    setDeleteStatus("idle");
    try {
      // Un SINGUR apel: backend-ul pune anularea în coadă, șterge, VERIFICĂ în DB că
      // rezervarea nu mai există și abia apoi trimite emailul (cu reîncercări automate).
      const res = await axios.delete<{ email?: EmailStatus }>(`${API_BASE}/tasks/${String(p._id)}`, {
        params: { source: "admin-panel" },
        timeout: 45000,
      });

      const verified = isNewApi(res.data);
      if (!verified) {
        // Backend vechi (deploy în curs / rollback): anularea pleca prin ruta veche —
        // o apelăm ca înainte (pe backend-ul nou ea e oricum fără efect).
        await axios
          .get(`${API_BASE}/sentemailDelete`, {
            timeout: 45000,
            params: {
              data: formatDateToOldFormat(p.data),
              email: p.email,
              name: p.name,
              service: p.service,
              surname: p.surname,
              tel: p.tel,
              time: p.time,
            },
          })
          .catch((e) => console.error("Legacy cancellation email failed:", e));
      }
      const e = verified ? res.data.email : undefined;

      setNotice({
        tone: emailDelayed(e) ? "warn" : "ok",
        text: `✓ Programarea ${p.name} ${p.surname} (${formatDateToNewFormat(p.data)} à ${p.time}) a fost ștearsă.${emailLine(e, "e-mailul de anulare")}`,
      });
      if (emailDelayed(e)) {
        alert(
          "Rezervarea a fost ștearsă. Emailul de anulare nu a putut pleca acum — sistemul îl " +
            "retrimite automat. Dacă e urgent, contactați clienta: " +
            [p.email, p.tel].filter(Boolean).join(" / ")
        );
      }

      setDeleteStatus("success");
      setShowDeleteModal(false);
      onDataChange();
    } catch (error) {
      const err = error as AxiosError;
      if (err.response?.status === 404) {
        // Rezervarea fusese deja ștearsă (ex. din alt tab) — reîmprospătăm lista.
        setDeleteStatus("gone");
      } else if (!err.response) {
        // Niciun răspuns: ștergerea POATE să fi avut loc — atunci clienta primește
        // oricum anularea (o trimite serverul). Lista reîncărcată arată starea reală.
        console.error("Delete: no response from server:", error);
        setDeleteStatus("noResponse");
      } else {
        console.error("Delete failed:", error);
        setDeleteStatus("error");
      }
      // În orice caz lista se reîncarcă din DB: nu mai rămâne afișată o programare
      // care nu mai există (sau invers).
      onDataChange();
    } finally {
      setIsDeleting(false);
    }
  };

  const isWeekday = (date: Date) => date.getDay() !== 0;

  return (
    <div>
      {notice && (
        <div
          role="status"
          className={`mt-4 rounded-md border px-4 py-2 text-sm ${
            notice.tone === "ok"
              ? "border-green-300 bg-green-50 text-green-800"
              : "border-amber-300 bg-amber-50 text-amber-800"
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* Search */}
      <div className="flex items-center py-4">
        <Input
          placeholder="Search ..."
          value={globalFilter}
          onChange={(e) => setGlobalFilter(e.target.value)}
          className="max-w-full"
        />
      </div>

      {/* Filter by date */}
      <div className="flex items-center pb-4 gap-2">
        <DatePicker
          selected={selectedDate ? parseDateFromString(selectedDate) : null}
          onChange={(date: Date | null) => setSelectedDate(formatDateToNewFormat(date))}
          filterDate={isWeekday}
          minDate={new Date()}
          maxDate={addMonths(new Date(), 2)}
          className="form-control border rounded-md !w-full h-10 !m-0"
          placeholderText="Select Date"
          dateFormat="dd-MM-yyyy"
        />
        <Button onClick={() => setSelectedDate(null)}>Toutes</Button>
      </div>

      {/* Table */}
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>

          <TableBody>
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {cell.column.id === "data"
                        ? formatDateToNewFormat(cell.getValue() as string)
                        : flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center">
                  No results.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Pagination */}
      <div className="flex items-center justify-between py-4">
        <div className="text-sm text-muted-foreground">
          Page {pageIndex + 1} of {table.getPageCount()}
        </div>
        <div className="flex items-center space-x-2">
          <Button variant="outline" size="sm" onClick={() => table.setPageIndex(0)} disabled={!table.getCanPreviousPage()}>First</Button>
          <Button variant="outline" size="sm" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>Previous</Button>
          <Button variant="outline" size="sm" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>Next</Button>
          <Button variant="outline" size="sm" onClick={() => table.setPageIndex(table.getPageCount() - 1)} disabled={!table.getCanNextPage()}>Last</Button>
        </div>
      </div>

      {/* Update Modal */}
      {showUpdateModal && selectedPayment && (
        // Fereastra se poate derula: pe ecrane mici partea de sus (unde apar mesajele și
        // avertismentele) nu mai e tăiată.
        <div className="fixed inset-0 z-40 overflow-y-auto bg-black bg-opacity-50">
          <div className="flex min-h-full items-center justify-center p-4">
            <div className="bg-white p-6 rounded-lg max-w-2xl w-full">
              <PaymentForm
                data={data as Payment[]}
                initialData={selectedPayment}
                onSubmitSuccess={handleUpdateSuccess}
                onlyCalendar={onlyCalendar}
              />
              <Button
                onClick={() => {
                  setShowUpdateModal(false);
                  onDataChange(); // lista proaspătă (ex. programare ștearsă între timp)
                }}
                className="mt-4"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Modal */}
      {showDeleteModal && selectedPayment && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white p-6 rounded-lg max-w-md w-full">
            <p className="font-medium mb-1">Sigur doriți să ștergeți această înregistrare?</p>
            <p className="text-sm text-gray-500 mb-2">
              {selectedPayment.name} {selectedPayment.surname} — {selectedPayment.service} —{" "}
              {formatDateToNewFormat(selectedPayment.data)} à {selectedPayment.time}
            </p>
            <p className="text-sm mb-4">
              {isUpcoming(selectedPayment)
                ? `Clienta (${selectedPayment.email}) va primi automat un e-mail de anulare, trimis doar după ce ștergerea e confirmată în baza de date.`
                : "Programare trecută — nu se trimite niciun e-mail."}
            </p>
            {deleteStatus === "error" && (
              <p className="text-red-600 text-sm mb-3">
                ✕ Eroare la ștergere. Verificați conexiunea și încercați din nou.
              </p>
            )}
            {deleteStatus === "gone" && (
              <p className="text-amber-700 text-sm mb-3">
                Această programare nu mai există (a fost deja ștearsă). Lista a fost reîmprospătată.
              </p>
            )}
            {deleteStatus === "noResponse" && (
              <p className="text-amber-700 text-sm mb-3">
                Serverul nu a răspuns. Lista a fost reîncărcată: dacă programarea nu mai apare în
                tabel, ștergerea a reușit și clienta primește automat e-mailul de anulare; dacă
                apare încă, încercați din nou.
              </p>
            )}
            <div className="flex justify-end space-x-2">
              <Button
                variant="outline"
                onClick={() => { setShowDeleteModal(false); setDeleteStatus("idle"); }}
                disabled={isDeleting}
              >
                Annuler
              </Button>
              <Button
                variant="destructive"
                onClick={handleDeleteConfirm}
                disabled={isDeleting}
              >
                {isDeleting ? "Suppression..." : "Supprimer"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
