import { pageMetadata } from "../../lib/i18n-server";

// Localised <title> for this (client) page; texts in web/locales/wallet/<lang>.json → meta.title.
export const generateMetadata = () => pageMetadata({ ns: "wallet", path: "/wallet", index: false });

export default function Layout({ children }) {
  return children;
}
