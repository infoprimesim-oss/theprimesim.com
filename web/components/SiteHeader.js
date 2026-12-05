"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

export default function SiteHeader() {
  const [email, setEmail] = useState(null);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setEmail(data.session?.user?.email ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setEmail(s?.user?.email ?? null));
    return () => sub.subscription.unsubscribe();
  }, []);
  return (
    <header className="sitebar">
      <a className="brand dark" href="/"><img src="/logo.png" alt="PrimeSIM" />primesim</a>
      <nav>
        <a href="/">Plans</a>
        {email && <a href="/esims">My eSIMs</a>}
        {email && <a href="/wallet">Wallet</a>}
        <a href="/support">Help</a>
        <a className="btn small" href="/account">{email ? "Account" : "Sign in"}</a>
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="footer">
      © {new Date().getFullYear()} Prime Telekom &amp; Teknoloji A.S. · PrimeSIM — The Future of Connection<br />
      <a href="/support">Help</a> · <a href="/#business">For business</a> · <a href="/terms">Terms</a> ·<a href="/privacy">Privacy</a> · <a href="/refund">Refund policy</a> · <a href="mailto:support@primesimobile.com">support@primesimobile.com</a>
    </footer>
  );
}
