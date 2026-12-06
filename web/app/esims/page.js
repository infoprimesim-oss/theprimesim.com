"use client";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import { requireSession, callFn } from "../../lib/session";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";
import EsimCard from "../../components/EsimCard";
import ReviewPrompt from "../../components/ReviewPrompt";
import { useLang, useT } from "../../lib/i18n";

export default function MyEsims() {
  const { href } = useLang();
  const t = useT("esims");
  const tc = useT("common");
  const [list, setList] = useState(null);
  useEffect(() => {
    (async () => {
      const s = await requireSession(); if (!s) return;
      try { await callFn("payments", { action: "reconcile" }); } catch {}   // delivers any paid-but-unconfirmed order
      const { data } = await supabase.from("esims")
        .select("iccid,status,activation_code,ios_install_url,smdp_address,matching_id,created_at,data_total_mb,data_used_mb,products(name),order_items!inner(orders!inner(customers!inner(auth_user_id)))")
        .eq("order_items.orders.customers.auth_user_id", s.user.id)
        .order("created_at", { ascending: false });
      setList(data || []);
    })();
  }, []);
  return (
    <>
      <SiteHeader />
      <main className="page">
        <h1>{t("page.title")}</h1>
        {list && list.length > 0 && <ReviewPrompt />}
        {list === null ? <p className="note">{tc("ui.loading")}</p> : list.length === 0 ? (
          <div className="card"><p className="note">{t("page.empty")}</p><a className="btn" href={href("/plans")}>{t("page.browse")}</a></div>
        ) : list.map((e) => <EsimCard key={e.iccid} esim={e} />)}
      </main>
      <SiteFooter />
    </>
  );
}
