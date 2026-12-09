"use client";

import { useEffect, useState } from "react";

export type Lang = "fr" | "ro";

// Traduceri pentru pagina „Prix & Offres". Franceză = implicit.
export const translations: Record<Lang, Record<string, string>> = {
  fr: {
    // Login
    login_title: "Connexion",
    login_ph: "Identifiant",
    password_ph: "Mot de passe",
    login_button: "Entrer",
    login_error: "Identifiant ou mot de passe incorrect",
    // Header
    page_title: "Prix & Offres",
    refresh: "Rafraîchir",
    reset_defaults: "Réinitialiser aux valeurs du site",
    loading: "Chargement…",
    error_prefix: "Erreur : ",
    // Offer section
    offer_section_title: "Section « Offres » du site",
    offer_show: "Afficher la section sur le site",
    visible: "Visible",
    hidden: "Masquée",
    offer_chip: "Badge (chip)",
    offer_text: "Texte de l'offre",
    offer_cta: "Texte du bouton",
    offer_image_url: "URL de l'image",
    offer_image_preview: "Aperçu de l'image",
    offer_save: "Enregistrer l'offre",
    ph_offer_text: "En septembre, profitez de…",
    // Prices section
    prices_title: "Prix & réductions par service",
    add_line: "+ Ajouter une ligne",
    add_line_to: "+ Ajouter une ligne à « {name} »",
    no_prices:
      "Aucun prix. Cliquez sur « Réinitialiser aux valeurs du site » pour charger tous les prix actuels.",
    col_label: "Libellé",
    col_price: "Prix",
    col_promo: "Promo",
    ph_price: "ex. : 130  ou  50 - 100",
    ph_promo: "ex. : 90  ou  40 - 80",
    col_reduc: "Réduc.",
    col_note: "Note",
    col_order: "Ordre",
    col_actions: "Actions",
    ph_label: "(vide = prix unique)",
    save_row: "Enreg.",
    create_row: "Créer",
    delete_row: "Suppr.",
    promo_label: "Label promo (texte rouge sur le site)",
    promo_label_ph: "ex. OFFRE SEPTEMBRE",
    flash_label_saved: "✓ Label enregistré",
    flash_label_error: "✕ Erreur lors de l'enregistrement du label",
    hide_on_site: "Masquer sur le site",
    hidden_badge: "Masqué sur le site",
    hide_hint: "Le service n'apparaît plus pour les clientes (carte, catégories, formulaire). Les rendez-vous existants restent dans l'admin.",
    confirm_hide: "Masquer « {name} » sur le site ? Les clientes ne le verront plus (carte, catégories, liste du formulaire). Les rendez-vous existants restent dans l'admin.",
    flash_hidden: "✓ « {name} » est masqué sur le site",
    flash_shown: "✓ « {name} » est de nouveau visible sur le site",
    flash_visibility_error: "✕ Erreur lors de la modification de la visibilité",
    without_service: "(sans service)",
    tip: "Le prix « € » (ou « texte » pour une fourchette) est barré et le prix « Promo » affiché en rouge quand « Réduc. » est coché. Chaque service du site affiche automatiquement ses lignes.",
    // Flash / confirm
    flash_offer_saved: "✓ Section Offres enregistrée",
    flash_offer_error: "✕ Erreur lors de l'enregistrement de l'offre",
    flash_price_saved: "✓ Prix enregistré",
    flash_price_error: "✕ Erreur lors de l'enregistrement du prix",
    flash_price_deleted: "✓ Prix supprimé",
    flash_delete_error: "✕ Erreur lors de la suppression",
    flash_reset_done: "✓ Tous les prix réinitialisés",
    flash_reset_error: "✕ Erreur lors de la réinitialisation",
    confirm_reset:
      "Réinitialiser TOUS les prix aux valeurs par défaut du site ? Les modifications manuelles seront remplacées.",
    confirm_delete: "Supprimer « {label} » ?",
    delete_fallback: "cette ligne",
  },
  ro: {
    // Login
    login_title: "Autentificare",
    login_ph: "Utilizator",
    password_ph: "Parolă",
    login_button: "Intră",
    login_error: "Utilizator sau parolă incorect(ă)",
    // Header
    page_title: "Prețuri & Oferte",
    refresh: "Reîmprospătează",
    reset_defaults: "Resetează la valorile site-ului",
    loading: "Se încarcă…",
    error_prefix: "Eroare: ",
    // Offer section
    offer_section_title: "Secțiunea « Oferte » a site-ului",
    offer_show: "Afișează secțiunea pe site",
    visible: "Vizibilă",
    hidden: "Ascunsă",
    offer_chip: "Etichetă (badge)",
    offer_text: "Textul ofertei",
    offer_cta: "Textul butonului",
    offer_image_url: "URL-ul imaginii",
    offer_image_preview: "Previzualizare imagine",
    offer_save: "Salvează oferta",
    ph_offer_text: "În septembrie, profită de…",
    // Prices section
    prices_title: "Prețuri & reduceri pe serviciu",
    add_line: "+ Adaugă o linie",
    add_line_to: "+ Adaugă o linie la « {name} »",
    no_prices:
      "Niciun preț. Apasă « Resetează la valorile site-ului » pentru a încărca toate prețurile actuale.",
    col_label: "Etichetă",
    col_price: "Preț",
    col_promo: "Redus",
    ph_price: "ex.: 130  sau  50 - 100",
    ph_promo: "ex.: 90  sau  40 - 80",
    col_reduc: "Reduc.",
    col_note: "Notă",
    col_order: "Ordine",
    col_actions: "Acțiuni",
    ph_label: "(gol = preț unic)",
    save_row: "Salv.",
    create_row: "Creează",
    delete_row: "Șterge",
    promo_label: "Etichetă promo (text roșu pe site)",
    promo_label_ph: "ex. OFFRE SEPTEMBRE",
    flash_label_saved: "✓ Etichetă salvată",
    flash_label_error: "✕ Eroare la salvarea etichetei",
    hide_on_site: "Ascunde pe site",
    hidden_badge: "Ascuns pe site",
    hide_hint: "Serviciul nu mai apare pentru clienți (card, categorii, formular). Programările existente rămân în admin.",
    confirm_hide: "Ascunzi „{name}” pe site? Clienții nu-l vor mai vedea (card, categorii, lista din formular). Programările existente rămân în admin.",
    flash_hidden: "✓ „{name}” e ascuns pe site",
    flash_shown: "✓ „{name}” e din nou vizibil pe site",
    flash_visibility_error: "✕ Eroare la schimbarea vizibilității",
    without_service: "(fără serviciu)",
    tip: "Prețul « € » (sau « text » pentru o gamă) apare tăiat, iar prețul « Redus » în roșu când « Reduc. » e bifat. Fiecare serviciu de pe site își afișează automat liniile.",
    // Flash / confirm
    flash_offer_saved: "✓ Secțiunea Oferte salvată",
    flash_offer_error: "✕ Eroare la salvarea ofertei",
    flash_price_saved: "✓ Preț salvat",
    flash_price_error: "✕ Eroare la salvarea prețului",
    flash_price_deleted: "✓ Preț șters",
    flash_delete_error: "✕ Eroare la ștergere",
    flash_reset_done: "✓ Toate prețurile resetate",
    flash_reset_error: "✕ Eroare la resetare",
    confirm_reset:
      "Resetezi TOATE prețurile la valorile implicite ale site-ului? Modificările manuale vor fi înlocuite.",
    confirm_delete: "Ștergi « {label} »?",
    delete_fallback: "această linie",
  },
};

const STORAGE_KEY = "preturi_lang";

// Hook: gestionează limba (implicit „fr"), persistă în localStorage și oferă t().
export function useLang() {
  const [lang, setLangState] = useState<Lang>("fr");

  useEffect(() => {
    try {
      const s = localStorage.getItem(STORAGE_KEY);
      if (s === "fr" || s === "ro") setLangState(s);
    } catch {
      /* ignore */
    }
  }, []);

  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem(STORAGE_KEY, l);
    } catch {
      /* ignore */
    }
  };

  const t = (key: string, vars?: Record<string, string>) => {
    let s = translations[lang][key] ?? translations.fr[key] ?? key;
    if (vars) {
      for (const k of Object.keys(vars)) {
        s = s.replace(new RegExp("\\{" + k + "\\}", "g"), vars[k]);
      }
    }
    return s;
  };

  return { lang, setLang, t };
}
