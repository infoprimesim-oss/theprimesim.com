import { pageMetadata } from "../../lib/i18n-server";

// Localised <title> for this (client) page; texts in web/locales/account/<lang>.json → meta.title.
export const generateMetadata = () => pageMetadata({ ns: "account", path: "/account", index: false });

export default function Layout({ children }) {
  return children;
}
