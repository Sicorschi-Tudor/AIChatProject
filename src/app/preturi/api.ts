import axios from "axios";

// Baza API: în producție backend-ul de pe Render; local se poate suprascrie cu
// NEXT_PUBLIC_API_BASE=http://localhost:5000
export const API_BASE =
  process.env.NEXT_PUBLIC_API_BASE ||
  "https://esthetiquebasilixbackend.onrender.com";

export type PriceItem = {
  _id?: string;
  kind?: "price";
  serviceId: string; // id-ul cardului de pe site, ex. "lifting-hifu"
  group: string; // numele serviciului (afișare)
  label: string; // eticheta liniei, ex. "Front"
  basePrice: number | null; // preț normal numeric
  priceText: string; // preț text liber (game, ex. "50 - 100")
  promoPrice: number | null; // preț redus numeric
  promoText: string; // preț redus text liber
  promoActive: boolean;
  note: string; // ex. "(45min)"
  order: number;
};

export type OfferConfig = {
  _id?: string;
  kind?: "offer";
  visible: boolean;
  chipLabel: string;
  text: string;
  imageUrl: string;
  ctaLabel: string;
};

export type ServiceLabel = {
  _id?: string;
  serviceId: string;
  promoLabel: string;
  group?: string;
};

export type PreturiConfig = {
  offer: OfferConfig | null;
  prices: PriceItem[];
  serviceLabels?: ServiceLabel[];
  hiddenServices?: string[]; // serviciile ascunse pe site-ul clienților (id-uri)
};

export async function getConfig(): Promise<PreturiConfig> {
  const res = await axios.get(`${API_BASE}/preturi`);
  return res.data;
}

export async function saveOffer(offer: Partial<OfferConfig>): Promise<OfferConfig> {
  const res = await axios.put(`${API_BASE}/preturi/offer`, offer);
  return res.data;
}

export async function saveLabel(
  serviceId: string,
  promoLabel: string,
  group?: string
): Promise<ServiceLabel> {
  const res = await axios.put(`${API_BASE}/preturi/label`, {
    serviceId,
    promoLabel,
    group,
  });
  return res.data;
}

// Ascunde / reafișează un serviciu pe site-ul clienților (programările rămân în admin).
export async function saveVisibility(
  serviceId: string,
  hidden: boolean,
  group?: string
): Promise<{ serviceId: string; hidden: boolean }> {
  const res = await axios.put(`${API_BASE}/preturi/visibility`, { serviceId, hidden, group });
  return res.data;
}

export async function createPrice(p: Partial<PriceItem>): Promise<PriceItem> {
  const res = await axios.post(`${API_BASE}/preturi/price`, p);
  return res.data;
}

export async function updatePrice(
  id: string,
  p: Partial<PriceItem>
): Promise<PriceItem> {
  const res = await axios.put(`${API_BASE}/preturi/price/${id}`, p);
  return res.data;
}

export async function deletePrice(id: string): Promise<void> {
  await axios.delete(`${API_BASE}/preturi/price/${id}`);
}

export async function seedDefaults(reset = false) {
  const res = await axios.post(
    `${API_BASE}/preturi/seed${reset ? "?reset=1" : ""}`
  );
  return res.data;
}
