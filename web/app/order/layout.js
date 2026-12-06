import { pageMetadata } from "../../lib/i18n-server";

// Localised <title> for this (client) page; texts in web/locales/order/<lang>.json → meta.title.
export const generateMetadata = () => pageMetadata({ ns: "order", path: "/order", index: false });

export default function Layout({ children }) {
  return children;
}
