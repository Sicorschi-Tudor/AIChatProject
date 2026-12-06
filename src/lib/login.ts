// Autentificarea din panou (verificare în browser, ca până acum).
// Administratoarea: aceleași date ca înainte. Meșterul de unghii: datele din variabilele
// de mediu NEXT_PUBLIC_ONGLES_LOGIN / NEXT_PUBLIC_ONGLES_PASSWORD (nu sunt scrise în cod).
export function isAdminLogin(login: string, password: string): boolean {
  return login === "esthetiquebasilix" && password === "Esba1103";
}

export function isNailTechLogin(login: string, password: string): boolean {
  const l = process.env.NEXT_PUBLIC_ONGLES_LOGIN || "";
  const p = process.env.NEXT_PUBLIC_ONGLES_PASSWORD || "";
  return !!l && !!p && login.trim() === l && password === p;
}
