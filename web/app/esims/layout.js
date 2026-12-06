import { pageMetadata } from "../../lib/i18n-server";

// Localised <title> for this (client) page; texts in web/locales/esims/<lang>.json → meta.title.
export const generateMetadata = () => pageMetadata({ ns: "esims", path: "/esims", index: false });

export default function Layout({ children }) {
  return children;
}
