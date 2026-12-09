"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Navbar from "@/components/ui/navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useLang, type Lang } from "./i18n";
import {
  getConfig,
  saveOffer,
  saveLabel,
  saveVisibility,
  createPrice,
  updatePrice,
  deletePrice,
  seedDefaults,
  type OfferConfig,
  type PriceItem,
} from "./api";
import { NAIL_PRICE_SERVICES } from "@/lib/ongles";

const EMPTY_OFFER: OfferConfig = {
  visible: false,
  chipLabel: "",
  text: "",
  imageUrl: "",
  ctaLabel: "Prendre rendez-vous",
};

// Toate serviciile de pe site (id-ul cardului + nume). Numele serviciilor sunt
// aceleași în ambele limbi (nume proprii de tratamente).
const SERVICES: { serviceId: string; name: string }[] = [
  { serviceId: "lifting-hifu", name: "Lifting HIFU" },
  { serviceId: "soin-rADiaNce", name: "RADIANCE - Traitement à l'ADN de saumon" },
  { serviceId: "peeling-acide", name: "Peeling acide" },
  { serviceId: "peeling-laser", name: "Peeling au Laser" },
  { serviceId: "essentiel-visage", name: "ESSENTIEL - Soin du Visage" },
  { serviceId: "gold-hydrafacial", name: "GOLD - Hydrafacial Diamant" },
  { serviceId: "diamond-hydrafacial", name: "DIAMOND - Hydrafacial Diamant" },
  { serviceId: "platinum-hydrafacial", name: "PLATINUM - Hydrafacial Diamant" },
  { serviceId: "mesotherapie", name: "Mésothérapie" },
  { serviceId: "depigmentation-sourcils", name: "Dépigmentation sourcils/tatouages (Pico-Laser)" },
  { serviceId: "depigmentation-taches", name: "Dépigmentation des taches (Pico-Laser)" },
  { serviceId: "epilation-definitive", name: "Épilation définitive" },
  { serviceId: "epilation-cire", name: "Épilation à la cire" },
  { serviceId: "elimination-varices", name: "Élimination varices / couperose" },
  { serviceId: "cryotherapie", name: "Cryothérapie" },
  { serviceId: "raffermissement-corporel", name: "Remodelage Corporel" },
  { serviceId: "hifu-raffermissement", name: "Raffermissement Corporel par HIFU" },
  { serviceId: "nos-produits", name: "Nos produits" },
  // Serviciile meșterului de unghii (secțiunea „Ongles" de pe site).
  ...NAIL_PRICE_SERVICES,
];

// Layout responsive al unei linii de preț: pe ecrane mari (lg+) = grid tip tabel
// (Libellé | Prix | Promo | Réduc | Note | Ordre | Actions); pe mobil/tabletă mică
// se stivuiește (grid pe o coloană), fiecare câmp cu eticheta lui.
const ROW_GRID =
  "lg:grid-cols-[1.6fr_1fr_1fr_56px_0.9fr_56px_130px]";

type Row = PriceItem & { _dirty?: boolean; _saving?: boolean };

export default function PreturiPage() {
  const { lang, setLang, t } = useLang();

  const serviceName = (id: string) =>
    SERVICES.find((s) => s.serviceId === id)?.name || id || t("without_service");

  const emptyRow = (serviceId: string, order: number): Row => ({
    serviceId,
    group: serviceName(serviceId),
    label: "",
    basePrice: null,
    priceText: "",
    promoPrice: null,
    promoText: "",
    promoActive: false,
    note: "",
    order,
    _dirty: true,
  });

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["preturi"],
    queryFn: getConfig,
  });

  // ---- State local editabil ----
  const [offer, setOffer] = useState<OfferConfig>(EMPTY_OFFER);
  const [offerDirty, setOfferDirty] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [labels, setLabels] = useState<
    Record<string, { promoLabel: string; _dirty?: boolean }>
  >({});
  const [msg, setMsg] = useState<string>("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!data) return;
    setOffer({ ...EMPTY_OFFER, ...(data.offer || {}) });
    setOfferDirty(false);
    setRows((data.prices || []).map((p) => ({ ...p })));
    const lmap: Record<string, { promoLabel: string }> = {};
    (data.serviceLabels || []).forEach((s) => {
      lmap[s.serviceId] = { promoLabel: s.promoLabel || "" };
    });
    setLabels(lmap);
  }, [data]);

  const flash = (m: string) => {
    setMsg(m);
    window.setTimeout(() => setMsg(""), 3500);
  };

  const setOfferField = <K extends keyof OfferConfig>(k: K, v: OfferConfig[K]) => {
    setOffer((o) => ({ ...o, [k]: v }));
    setOfferDirty(true);
  };

  const setRowField = <K extends keyof PriceItem>(
    idx: number,
    k: K,
    v: PriceItem[K]
  ) => {
    setRows((rs) =>
      rs.map((r, i) => (i === idx ? { ...r, [k]: v, _dirty: true } : r))
    );
  };

  // Un singur câmp per preț: dacă e un număr (ex. 130 sau 112,50) -> basePrice/
  // promoPrice; altfel (o gamă gen „50 - 100") -> priceText/promoText.
  const parsePrice = (str: string): { num: number | null; text: string } => {
    const s = str.trim().replace(",", ".");
    if (s === "") return { num: null, text: "" };
    if (/^[0-9]+(\.[0-9]+)?$/.test(s)) return { num: Number(s), text: "" };
    return { num: null, text: str.trim() };
  };
  const setRowPrice = (idx: number, which: "base" | "promo", str: string) => {
    const { num, text } = parsePrice(str);
    setRows((rs) =>
      rs.map((r, i) =>
        i === idx
          ? which === "base"
            ? { ...r, basePrice: num, priceText: text, _dirty: true }
            : { ...r, promoPrice: num, promoText: text, _dirty: true }
          : r
      )
    );
  };

  const groups = useMemo(() => {
    const map = new Map<string, { serviceId: string; items: { row: Row; idx: number }[] }>();
    rows.forEach((row, idx) => {
      const key = row.serviceId || "";
      if (!map.has(key)) map.set(key, { serviceId: key, items: [] });
      map.get(key)!.items.push({ row, idx });
    });
    // Toate serviciile site-ului apar (și fără prețuri), ca să li se poată adăuga rânduri
    // sau ca să poată fi ascunse pe site.
    SERVICES.forEach((s) => {
      if (!map.has(s.serviceId)) map.set(s.serviceId, { serviceId: s.serviceId, items: [] });
    });
    return Array.from(map.values()).sort(
      (a, b) =>
        SERVICES.findIndex((s) => s.serviceId === a.serviceId) -
        SERVICES.findIndex((s) => s.serviceId === b.serviceId)
    );
  }, [rows]);

  // ---- Actions ----
  const onSaveOffer = async () => {
    try {
      setBusy(true);
      await saveOffer(offer);
      await refetch();
      flash(t("flash_offer_saved"));
    } catch {
      flash(t("flash_offer_error"));
    } finally {
      setBusy(false);
    }
  };

  const onSaveRow = async (idx: number) => {
    const row = rows[idx];
    try {
      setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, _saving: true } : r)));
      const payload = {
        serviceId: row.serviceId,
        group: row.group || serviceName(row.serviceId),
        label: row.label,
        basePrice: row.basePrice,
        priceText: row.priceText,
        promoPrice: row.promoPrice,
        promoText: row.promoText,
        promoActive: row.promoActive,
        note: row.note,
        order: row.order,
      };
      if (row._id) await updatePrice(row._id, payload);
      else await createPrice(payload);
      await refetch();
      flash(t("flash_price_saved"));
    } catch {
      flash(t("flash_price_error"));
      setRows((rs) => rs.map((r, i) => (i === idx ? { ...r, _saving: false } : r)));
    }
  };

  const onDeleteRow = async (idx: number) => {
    const row = rows[idx];
    if (!row._id) {
      setRows((rs) => rs.filter((_, i) => i !== idx));
      return;
    }
    if (!confirm(t("confirm_delete", { label: row.label || t("delete_fallback") })))
      return;
    try {
      await deletePrice(row._id);
      await refetch();
      flash(t("flash_price_deleted"));
    } catch {
      flash(t("flash_delete_error"));
    }
  };

  const onAddRowToService = (serviceId: string) => {
    const count = rows.filter((r) => r.serviceId === serviceId).length;
    setRows((rs) => [...rs, emptyRow(serviceId, count + 1)]);
  };

  const setLabelField = (serviceId: string, v: string) => {
    setLabels((m) => ({ ...m, [serviceId]: { promoLabel: v, _dirty: true } }));
  };
  const onSaveLabel = async (serviceId: string) => {
    try {
      await saveLabel(
        serviceId,
        labels[serviceId]?.promoLabel || "",
        serviceName(serviceId)
      );
      await refetch();
      flash(t("flash_label_saved"));
    } catch {
      flash(t("flash_label_error"));
    }
  };

  // ---- Vizibilitate pe site (ascunde / reafișează un serviciu) ----
  const hiddenSet = useMemo(() => new Set(data?.hiddenServices || []), [data]);
  const [visBusy, setVisBusy] = useState<string | null>(null);
  const onToggleHidden = async (serviceId: string, hide: boolean) => {
    const name = serviceName(serviceId);
    if (hide && !confirm(t("confirm_hide", { name }))) return;
    try {
      setVisBusy(serviceId);
      await saveVisibility(serviceId, hide, name);
      await refetch();
      flash(t(hide ? "flash_hidden" : "flash_shown", { name }));
    } catch {
      flash(t("flash_visibility_error"));
    } finally {
      setVisBusy(null);
    }
  };

  const onSeedReset = async () => {
    if (!confirm(t("confirm_reset"))) return;
    try {
      setBusy(true);
      await seedDefaults(true);
      await refetch();
      flash(t("flash_reset_done"));
    } catch {
      flash(t("flash_reset_error"));
    } finally {
      setBusy(false);
    }
  };

  const LangSwitcher = () => (
    <div className="flex gap-1">
      {(["fr", "ro"] as Lang[]).map((l) => (
        <button
          key={l}
          onClick={() => setLang(l)}
          className={`px-2.5 py-1 text-xs font-semibold rounded border transition ${
            lang === l
              ? "bg-gray-800 text-white border-gray-800"
              : "bg-white text-gray-600 border-gray-300 hover:bg-gray-100"
          }`}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );

  // ---- Render ----
  return (
    <>
      <Navbar />
      <div className="container mx-auto py-6 px-4 max-w-6xl">
        <div className="flex items-center justify-between mb-6 gap-3 flex-wrap">
          <div className="flex items-center gap-4">
            <h1 className="text-2xl font-bold">{t("page_title")}</h1>
            <LangSwitcher />
          </div>
          {/* Ascunse pe mobil — rămân doar pe tabletă și desktop (md+) */}
          <div className="hidden md:flex gap-2">
            <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
              {isFetching ? "…" : t("refresh")}
            </Button>
            <Button variant="secondary" onClick={onSeedReset} disabled={busy}>
              {t("reset_defaults")}
            </Button>
          </div>
        </div>

        {msg && (
          <div className="mb-4 rounded-md border px-4 py-2 text-sm bg-gray-50">{msg}</div>
        )}

        {isLoading && <div className="text-lg">{t("loading")}</div>}
        {isError && (
          <div className="text-red-600">
            {t("error_prefix")}
            {(error as Error)?.message || "?"}
          </div>
        )}

        {!isLoading && !isError && (
          <>
            {/* ---------------- Section Offres ---------------- */}
            <section className="mb-10 rounded-lg border p-3 sm:p-5 bg-white shadow-sm">
              <h2 className="text-xl font-semibold mb-4">{t("offer_section_title")}</h2>

              <label className="flex items-center gap-3 mb-4 cursor-pointer">
                <input
                  type="checkbox"
                  checked={offer.visible}
                  onChange={(e) => setOfferField("visible", e.target.checked)}
                  className="h-5 w-5"
                />
                <span className="font-medium">{t("offer_show")}</span>
                <span
                  className={`text-xs px-2 py-0.5 rounded-full ${
                    offer.visible
                      ? "bg-green-100 text-green-700"
                      : "bg-gray-200 text-gray-600"
                  }`}
                >
                  {offer.visible ? t("visible") : t("hidden")}
                </span>
              </label>

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="block text-sm font-medium mb-1">{t("offer_chip")}</label>
                  <Input
                    value={offer.chipLabel}
                    onChange={(e) => setOfferField("chipLabel", e.target.value)}
                    placeholder="OFFRE SEPTEMBRE"
                  />
                  <label className="block text-sm font-medium mb-1 mt-4">
                    {t("offer_text")}
                  </label>
                  <textarea
                    value={offer.text}
                    onChange={(e) => setOfferField("text", e.target.value)}
                    rows={4}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    placeholder={t("ph_offer_text")}
                  />
                  <label className="block text-sm font-medium mb-1 mt-4">
                    {t("offer_cta")}
                  </label>
                  <Input
                    value={offer.ctaLabel}
                    onChange={(e) => setOfferField("ctaLabel", e.target.value)}
                    placeholder="Prendre rendez-vous"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-1">
                    {t("offer_image_url")}
                  </label>
                  <Input
                    value={offer.imageUrl}
                    onChange={(e) => setOfferField("imageUrl", e.target.value)}
                    placeholder="https://…"
                  />
                  <div className="mt-3 border rounded-md p-2 bg-gray-50 flex items-center justify-center min-h-[180px]">
                    {offer.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={offer.imageUrl}
                        alt="preview"
                        className="max-h-[220px] w-auto rounded"
                      />
                    ) : (
                      <span className="text-gray-400 text-sm">
                        {t("offer_image_preview")}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-4">
                <Button onClick={onSaveOffer} disabled={busy || !offerDirty}>
                  {busy ? "…" : t("offer_save")}
                </Button>
              </div>
            </section>

            {/* ---------------- Prix par service ---------------- */}
            <section className="rounded-lg border p-3 sm:p-5 bg-white shadow-sm">
              <h2 className="text-xl font-semibold mb-4">{t("prices_title")}</h2>

              {rows.length === 0 && (
                <p className="text-gray-500 text-sm">{t("no_prices")}</p>
              )}

              {groups.map((g) => (
                <div key={g.serviceId} className="mb-8">
                  <h3 className="font-semibold text-gray-800 border-b pb-1 mb-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className={hiddenSet.has(g.serviceId) ? "text-gray-400 line-through" : ""}>
                      {serviceName(g.serviceId)}
                    </span>
                    <span className="text-xs font-normal text-gray-400">({g.serviceId})</span>
                    {hiddenSet.has(g.serviceId) && (
                      <span className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded px-1.5 py-0.5">
                        {t("hidden_badge")}
                      </span>
                    )}
                    {g.serviceId && (
                      <label
                        className="ml-auto flex items-center gap-1.5 text-sm font-normal text-gray-700 cursor-pointer"
                        title={t("hide_hint")}
                      >
                        <input
                          type="checkbox"
                          className="h-4 w-4"
                          checked={hiddenSet.has(g.serviceId)}
                          disabled={visBusy === g.serviceId}
                          onChange={(e) => onToggleHidden(g.serviceId, e.target.checked)}
                        />
                        {t("hide_on_site")}
                      </label>
                    )}
                  </h3>
                  <div className="flex items-center gap-2 mb-3 flex-wrap">
                    <label className="text-sm text-gray-600 whitespace-nowrap">
                      {t("promo_label")}
                    </label>
                    <Input
                      value={labels[g.serviceId]?.promoLabel ?? ""}
                      onChange={(e) => setLabelField(g.serviceId, e.target.value)}
                      className="h-9 max-w-xs"
                      placeholder={t("promo_label_ph")}
                    />
                    {labels[g.serviceId]?._dirty && (
                      <Button size="sm" onClick={() => onSaveLabel(g.serviceId)}>
                        {t("save_row")}
                      </Button>
                    )}
                  </div>
                  {/* Antet coloane — doar pe ecrane mari (lg+) */}
                  <div
                    className={`hidden lg:grid ${ROW_GRID} gap-2 text-xs font-medium text-gray-500 px-1 mb-1`}
                  >
                    <div>{t("col_label")}</div>
                    <div>{t("col_price")}</div>
                    <div>{t("col_promo")}</div>
                    <div className="text-center">{t("col_reduc")}</div>
                    <div>{t("col_note")}</div>
                    <div>{t("col_order")}</div>
                    <div>{t("col_actions")}</div>
                  </div>

                  {g.items.map(({ row, idx }) => (
                    <div
                      key={row._id || `new-${idx}`}
                      className={`grid ${ROW_GRID} gap-2 items-start lg:items-center border rounded-md lg:border-0 lg:border-b lg:rounded-none p-3 lg:px-1 lg:py-2 mb-3 lg:mb-0`}
                    >
                      <div>
                        <span className="lg:hidden block text-[11px] text-gray-500 mb-0.5">
                          {t("col_label")}
                        </span>
                        <Input
                          value={row.label}
                          onChange={(e) => setRowField(idx, "label", e.target.value)}
                          className="h-9"
                          placeholder={t("ph_label")}
                        />
                      </div>
                      <div>
                        <span className="lg:hidden block text-[11px] text-gray-500 mb-0.5">
                          {t("col_price")}
                        </span>
                        <Input
                          value={
                            row.basePrice != null ? String(row.basePrice) : row.priceText
                          }
                          onChange={(e) => setRowPrice(idx, "base", e.target.value)}
                          className="h-9"
                          placeholder={t("ph_price")}
                        />
                      </div>
                      <div>
                        <span className="lg:hidden block text-[11px] text-gray-500 mb-0.5">
                          {t("col_promo")}
                        </span>
                        <Input
                          value={
                            row.promoPrice != null
                              ? String(row.promoPrice)
                              : row.promoText
                          }
                          onChange={(e) => setRowPrice(idx, "promo", e.target.value)}
                          className="h-9"
                          placeholder={t("ph_promo")}
                        />
                      </div>
                      <div className="flex items-center gap-2 lg:justify-center">
                        <span className="lg:hidden text-[11px] text-gray-500">
                          {t("col_reduc")}
                        </span>
                        <input
                          type="checkbox"
                          checked={row.promoActive}
                          onChange={(e) => setRowField(idx, "promoActive", e.target.checked)}
                          className="h-5 w-5"
                        />
                      </div>
                      <div>
                        <span className="lg:hidden block text-[11px] text-gray-500 mb-0.5">
                          {t("col_note")}
                        </span>
                        <Input
                          value={row.note}
                          onChange={(e) => setRowField(idx, "note", e.target.value)}
                          className="h-9"
                          placeholder="(45min)"
                        />
                      </div>
                      <div>
                        <span className="lg:hidden block text-[11px] text-gray-500 mb-0.5">
                          {t("col_order")}
                        </span>
                        <Input
                          type="number"
                          value={row.order}
                          onChange={(e) =>
                            setRowField(idx, "order", Number(e.target.value) || 0)
                          }
                          className="h-9"
                        />
                      </div>
                      <div className="flex gap-1">
                        {/* Butonul de salvare apare DOAR când rândul a fost modificat;
                            după salvare rândul e re-sincronizat și butonul dispare. */}
                        {row._dirty && (
                          <Button
                            size="sm"
                            onClick={() => onSaveRow(idx)}
                            disabled={row._saving}
                          >
                            {row._saving ? "…" : row._id ? t("save_row") : t("create_row")}
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => onDeleteRow(idx)}
                        >
                          {t("delete_row")}
                        </Button>
                      </div>
                    </div>
                  ))}
                  <button
                    onClick={() => onAddRowToService(g.serviceId)}
                    className="mt-2 text-sm text-blue-600 hover:underline"
                  >
                    {t("add_line_to", { name: serviceName(g.serviceId) })}
                  </button>
                </div>
              ))}

              <p className="text-xs text-gray-400 mt-2">{t("tip")}</p>
            </section>
          </>
        )}
      </div>
    </>
  );
}
