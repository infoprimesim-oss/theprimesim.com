import "flag-icons/css/flag-icons.min.css";
import "./globals.css";
import CallProvider from "../components/calls/CallProvider";

export const metadata = {
  title: "PrimeSIM — The Future of Connection",
  description: "Global eSIM data plans for travellers, partners and businesses. Instant activation in 190+ destinations.",
  icons: { icon: "/logo.png" },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><CallProvider>{children}</CallProvider></body>
    </html>
  );
}
