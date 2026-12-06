import { pageMetadata } from "../../lib/i18n-server";

// Localised <title> for this (client) page; texts in web/locales/calls/<lang>.json → meta.title.
export const generateMetadata = () => pageMetadata({ ns: "calls", path: "/calls", index: false });

export default function Layout({ children }) {
  return children;
}
