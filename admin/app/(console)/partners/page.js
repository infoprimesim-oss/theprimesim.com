"use client";
import { useEffect, useState } from "react";
import { supabase, money, num, errText } from "../../../lib/supabase";
import { Gate, PageHead, Msg, useCan } from "../../../components/Console";

const EMPTY = { name: "", slug: "", type: "reseller", market: "balkans", country: "", share: 25, email: "" };

export default function Page() { return <Gate perms={["partners.view", "partners.edit", "settlement.view"]}><Partners /></Gate>; }

function Partners() {
  const can = useCan();
  const [list, setList] = useState([]);
  const [totals, setTotals] = useState({});
  const [f, setF] = useState(EMPTY);
  const [msg, setMsg] = useState(null);

  async function load() {
    const [t, s] = await Promise.all([
      supabase.from("tenants").select("*").order("created_at"),
      supabase.from("v_partner_settlement_monthly").select("tenant_id,units,net_profit_usd,partner_payout_usd"),
    ]);
    setList(t.data || []);
    setTotals((s.data || []).reduce((a, r) => {
      const x = (a[r.tenant_id] ||= { units: 0, net: 0, payout: 0 });
      x.units += Number(r.units); x.net += Number(r.net_profit_usd); x.payout += Number(r.partner_payout_usd); return a;
    }, {}));
  }
  useEffect(() => { load(); }, []);

  async function save(e) {
    e.preventDefault(); setMsg(null);
    const { error } = await supabase.rpc("admin_upsert_partner", {
      p_name: f.name, p_slug: f.slug || f.name.toLowerCase().replace(/[^a-z0-9]+/g, "-"), p_type: f.type,
      p_market: f.market, p_country: f.country || null, p_share: Number(f.share), p_email: f.email || null,
    });
    if (error) return setMsg({ t: "bad", m: errText(error) });
    setMsg({ t: "good", m: "Partner kaydedildi." }); setF(EMPTY); load();
  }
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <>
      <PageHead title="Partnerler ve hak ediş" sub="Varsayılan anlaşma: net kârın %75'i PrimeSIM, %25'i partner. Oran partner bazında değiştirilebilir." />
      <div className={can("partners.edit") ? "row2" : ""}>
        <div className="card table-wrap">
          <table><thead><tr><th>Partner</th><th>Kod</th><th>Pazar</th><th className="r">Pay</th><th className="r">Adet</th><th className="r">Net kâr</th><th className="r">Hak ediş</th></tr></thead>
            <tbody>{list.map((t) => {
              const x = totals[t.id] || {};
              return (<tr key={t.id}><td>{t.name} {t.type === "house" && <span className="pill">PrimeSIM</span>}</td><td><code>{t.slug}</code></td><td>{t.market}</td>
                <td className="r">%{Number(t.partner_share_pct)}</td><td className="r">{num(x.units || 0)}</td><td className="r">{money(x.net || 0)}</td><td className="r">{money(x.payout || 0)}</td></tr>);
            })}</tbody></table>
        </div>
        {can("partners.edit") && <form className="card" onSubmit={save}>
          <h3>Partner ekle / güncelle</h3>
          <label>Firma adı</label><input className="input" required value={f.name} onChange={set("name")} />
          <label>Kod (toplu satış dosyasındaki partner_slug)</label><input className="input" value={f.slug} onChange={set("slug")} placeholder="ör. balkan-telecom" />
          <label>Tür</label>
          <select className="input" value={f.type} onChange={set("type")}>
            <option value="reseller">Bayi / distribütör</option><option value="white_label">White-label</option>
            <option value="api">API partneri</option><option value="affiliate">Affiliate</option><option value="enterprise">Kurumsal</option>
          </select>
          <label>Pazar</label>
          <select className="input" value={f.market} onChange={set("market")}>
            <option value="balkans">Balkanlar</option><option value="uae">Dubai / BAE</option><option value="turkey">Türkiye</option><option value="mena">MENA</option><option value="global">Global</option>
          </select>
          <label>Ülke kodu (ISO, ör. RS, AE)</label><input className="input" maxLength={2} value={f.country} onChange={set("country")} />
          <label>Partner payı (net kârın %'si)</label><input className="input" type="number" min="0" max="100" step="0.5" value={f.share} onChange={set("share")} />
          <label>İletişim e-postası</label><input className="input" type="email" value={f.email} onChange={set("email")} />
          <button className="btn" style={{ marginTop: 14 }}>Kaydet</button>
          <Msg m={msg} />
        </form>}
      </div>
    </>
  );
}
