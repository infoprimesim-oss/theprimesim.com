import { pageMetadata } from "../../lib/i18n-server";

// Localised <title> for this (client) page; texts in web/locales/support/<lang>.json → meta.title.
export const generateMetadata = () => pageMetadata({ ns: "support", path: "/support" });

export default function Layout({ children }) {
  return children;
}
