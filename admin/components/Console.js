"use client";
import { createContext, useContext } from "react";
import { allowed } from "../lib/nav";

export const ConsoleCtx = createContext({ me: null, perms: [] });
export const useConsole = () => useContext(ConsoleCtx);
// can("x") or can(["x", "y"]) → any of them
export function useCan() {
  const { perms } = useConsole();
  return (p) => allowed(perms, Array.isArray(p) ? p : [p]);
}

export function Gate({ perms, children }) {
  const can = useCan();
  if (!can(perms)) return (
    <div className="card empty">
      <h2>Bu sayfaya erişiminiz yok</h2>
      <p className="note">Rolünüz bu ekranı kapsamıyor. Gerekirse Owner'dan yetki isteyin.</p>
    </div>
  );
  return children;
}

export function PageHead({ title, sub, actions }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <p className="note">{sub}</p>}</div>
      {actions && <div className="page-actions">{actions}</div>}
    </div>
  );
}

export function Msg({ m }) { return m ? <p className={`pill ${m.t} block`} role="status">{m.m}</p> : null; }

// customers.pii missing → a@example.com becomes a***@example.com
export function usePii() {
  const can = useCan();
  const pii = can("customers.pii");
  return (email) => {
    if (!email || pii) return email;
    const [u, dom] = String(email).split("@");
    return `${u.slice(0, 1)}***@${dom || ""}`;
  };
}
