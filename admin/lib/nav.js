// Console navigation. An item is shown when the admin has ANY of its permissions (empty = everyone).
export const NAV = [
  { group: "Genel", items: [
    { href: "/", label: "Genel bakış", icon: "grid", perms: ["dashboard.view"] },
    { href: "/reports", label: "Raporlar", icon: "chart", perms: ["reports.view"] },
  ] },
  { group: "Satış ve müşteri", items: [
    { href: "/orders", label: "Siparişler", icon: "receipt", perms: ["orders.view"] },
    { href: "/customers", label: "Müşteriler", icon: "person", perms: ["customers.view"] },
    { href: "/esims", label: "eSIM'ler", icon: "sim", perms: ["esims.view"] },
  ] },
  { group: "Operasyon", items: [
    { href: "/support", label: "Destek kuyruğu", icon: "chat", perms: ["support.view"] },
    { href: "/reviews", label: "Müşteri yorumları", icon: "chat", perms: ["reviews.moderate"] },
    { href: "/import", label: "Veri aktar", icon: "upload", perms: ["import.run", "catalog.edit"] },
    { href: "/catalog", label: "Paket kataloğu", icon: "box", perms: ["catalog.view", "catalog.edit", "pricing.edit"] },
    { href: "/destinations", label: "Destinasyonlar ve bölgeler", icon: "globe", perms: ["catalog.view", "catalog.edit", "pricing.edit"] },
    { href: "/suppliers", label: "Tedarikçi API", icon: "plug", perms: ["supplier_api.manage"] },
  ] },
  { group: "Finans", items: [
    { href: "/wallet", label: "Cüzdan ve kampanya", icon: "wallet", perms: ["wallet.view", "wallet.adjust", "refunds.request", "refunds.approve", "promos.manage", "reports.view", "finance.export"] },
    { href: "/partners", label: "Partnerler ve hak ediş", icon: "handshake", perms: ["partners.view", "partners.edit", "settlement.view"] },
  ] },
  { group: "İçerik ve kanal", items: [
    { href: "/content", label: "Web ve uygulama içeriği", icon: "doc", perms: ["content.web.edit", "content.app.edit"] },
    { href: "/reseller", label: "Bayi portalı", icon: "store", perms: ["reseller.portal"] },
  ] },
  { group: "Yönetim", items: [
    { href: "/users", label: "Kullanıcılar", icon: "users", perms: ["users.manage"] },
    { href: "/roles", label: "Roller ve yetkiler", icon: "shield", perms: ["roles.manage", "users.manage"] },
    { href: "/audit", label: "Denetim kaydı", icon: "list", perms: ["audit.view"] },
    { href: "/settings", label: "Ayarlar", icon: "gear", perms: [] },
  ] },
];

export const AREAS = {
  dashboard: "Pano", reports: "Raporlar", orders: "Sipariş ve eSIM", customers: "Müşteriler", support: "Destek",
  finance: "Finans ve cüzdan", partners: "Partner ve bayi", catalog: "Katalog ve fiyat", integrations: "Entegrasyon ve veri",
  content: "İçerik", calling: "Uygulama içi arama", system: "Sistem ve güvenlik",
};

export const allowed = (perms, need) => !need || need.length === 0 || need.some((p) => perms.includes(p));
export const visibleNav = (perms) =>
  NAV.map((g) => ({ ...g, items: g.items.filter((i) => allowed(perms, i.perms)) })).filter((g) => g.items.length);
export const firstAllowed = (perms) => visibleNav(perms)[0]?.items[0]?.href || "/settings";
