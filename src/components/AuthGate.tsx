"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  canOpen,
  clearSession,
  homeFor,
  restoreSession,
  saveSession,
  type Role,
} from "@/lib/login";

// Un singur login pentru tot panoul. După login:
//   • administratoarea rămâne pe pagina deschisă și vede toate paginile;
//   • meșterul de unghii e dus pe „Ongles" și nu poate deschide altă pagină.
type Auth = { role: Role; logout: () => void };
const AuthContext = createContext<Auth | null>(null);

export function useAuth(): Auth | null {
  return useContext(AuthContext);
}

export default function AuthGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const queryClient = useQueryClient();
  const [role, setRole] = useState<Role | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setRole(restoreSession());
    setReady(true);
  }, []);

  const allowed = role !== null && canOpen(role, pathname);

  useEffect(() => {
    if (role && !canOpen(role, pathname)) router.replace(homeFor(role));
  }, [role, pathname, router]);

  const logout = () => {
    clearSession();
    queryClient.clear(); // datele încărcate nu rămân pentru următorul utilizator
    setRole(null);
    router.replace("/");
  };

  if (!ready) return null;
  if (!role) return <LoginForm onLogin={setRole} />;
  if (!allowed) return null; // redirecționare în curs
  return <AuthContext.Provider value={{ role, logout }}>{children}</AuthContext.Provider>;
}

function LoginForm({ onLogin }: { onLogin: (role: Role) => void }) {
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(false);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const role = saveSession(login, password);
    if (role) onLogin(role);
    else setError(true);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4">
      <form onSubmit={submit} className="bg-white p-6 rounded-lg shadow-lg w-full max-w-md">
        <h2 className="text-2xl font-bold mb-4 text-center">Connexion</h2>
        <input
          type="text"
          name="username"
          placeholder="Identifiant"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          value={login}
          onChange={(e) => {
            setLogin(e.target.value);
            setError(false);
          }}
          className="w-full p-2 mb-4 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <input
          type="password"
          name="password"
          placeholder="Mot de passe"
          autoComplete="current-password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setError(false);
          }}
          className="w-full p-2 mb-4 border rounded focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        {error && (
          <p role="alert" className="mb-4 text-sm text-red-600 text-center">
            Identifiant ou mot de passe incorrect
          </p>
        )}
        <button
          type="submit"
          className="w-full bg-blue-500 text-white p-2 rounded hover:bg-blue-600 transition"
        >
          Entrer
        </button>
      </form>
    </div>
  );
}
