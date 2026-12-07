// Autentificarea panoului (verificare în browser, ca până acum — backend-ul nu are încă login).
// Două conturi:
//   • administratoarea  → vede toate paginile (Réservations, Prix & Offres, Ongles);
//   • meșterul de unghii → vede DOAR pagina „Ongles" (programările de manichiură).
// Parolele nu sunt scrise în clar (repo-ul e public): păstrăm doar amprenta SHA-256 a
// „utilizator\nparolă". Utilizatorul se compară fără majuscule/spații (telefoanele pun
// des majusculă la început). Opțional, NEXT_PUBLIC_ONGLES_LOGIN / NEXT_PUBLIC_ONGLES_PASSWORD
// pe server adaugă încă un cont de unghii.
export type Role = "admin" | "ongles";

const ACCOUNTS: { role: Role; hash: string }[] = [
  // administratoarea (aceleași date ca înainte)
  { role: "admin", hash: "479f318ef8f8152a95a680790884b08c5712c1caae09469ecf8b4c082e2cb3d8" },
  // meșterul de unghii (utilizator manucure.basilix)
  { role: "ongles", hash: "15a81d3722ec11eb5f1b52c0fc6a754f287c94023c71e124ecd5ebe3c5f0da5a" },
];

function credentialHash(login: string, password: string): string {
  return sha256Hex(`${login.trim().toLowerCase()}\n${password}`);
}

function envNailHash(): string | null {
  const l = process.env.NEXT_PUBLIC_ONGLES_LOGIN || "";
  const p = process.env.NEXT_PUBLIC_ONGLES_PASSWORD || "";
  return l && p ? credentialHash(l, p) : null;
}

function roleForHash(hash: string | null): Role | null {
  if (!hash) return null;
  const acc = ACCOUNTS.find((a) => a.hash === hash);
  if (acc) return acc.role;
  return hash === envNailHash() ? "ongles" : null;
}

export function checkLogin(login: string, password: string): Role | null {
  return roleForHash(credentialHash(login, password));
}

// Ce pagini poate deschide fiecare rol și unde ajunge după login.
export function homeFor(role: Role): string {
  return role === "ongles" ? "/ongles" : "/";
}

export function canOpen(role: Role, pathname: string): boolean {
  if (role === "admin") return true;
  return pathname === "/ongles" || pathname.startsWith("/ongles/");
}

// Sesiunea ține cât e deschis tabul (sessionStorage): nu se mai cere login la fiecare
// pagină/reîncărcare, dar la închiderea browserului trebuie din nou login.
const SESSION_KEY = "basilix-admin-session";

export function saveSession(login: string, password: string): Role | null {
  const hash = credentialHash(login, password);
  const role = roleForHash(hash);
  if (role) {
    try {
      sessionStorage.setItem(SESSION_KEY, hash);
    } catch {}
  }
  return role;
}

export function restoreSession(): Role | null {
  try {
    return roleForHash(sessionStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {}
}

// SHA-256 în JS simplu (merge și pe http, unde crypto.subtle lipsește).
function sha256Hex(text: string): string {
  const bytes = Array.from(new TextEncoder().encode(text));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 0xff);

  const primes: number[] = [];
  for (let n = 2; primes.length < 64; n++) {
    if (primes.every((p) => n % p !== 0)) primes.push(n);
  }
  const frac = (x: number) => ((x - Math.floor(x)) * 0x100000000) >>> 0;
  const K = primes.map((p) => frac(Math.cbrt(p)));
  const H = primes.slice(0, 8).map((p) => frac(Math.sqrt(p)));

  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  const W = new Array<number>(64);
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4;
      W[i] = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }
  return H.map((x) => x.toString(16).padStart(8, "0")).join("");
}
