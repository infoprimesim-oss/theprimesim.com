import { pageMetadata } from "../../lib/i18n-server";

// Localised <title> for this (client) page; texts in web/locales/buy/<lang>.json → meta.title.
export const generateMetadata = () => pageMetadata({ ns: "buy", path: "/buy", index: false });

export default function Layout({ children }) {
  return children;
}
