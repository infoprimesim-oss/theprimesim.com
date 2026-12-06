import "./globals.css";
import "./console.css";

export const metadata = {
  title: { default: "PrimeSIM Yönetim Konsolu", template: "%s · PrimeSIM Admin" },
  description: "PrimeSIM internal administration console.",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  icons: { icon: "/logo.png" },
  referrer: "no-referrer",
};

export const viewport = { width: "device-width", initialScale: 1, themeColor: "#262f5e" };

export default function RootLayout({ children }) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
