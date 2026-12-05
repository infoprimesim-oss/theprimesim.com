import "flag-icons/css/flag-icons.min.css";
import "./globals.css";
import CallProvider from "../components/calls/CallProvider";

export const metadata = {
  metadataBase: new URL("https://theprimesim.com"),
  title: "PrimeSIM — One eSIM. 200+ destinations. Roaming fees, solved.",
  description: "Instant eSIM data plans for 200+ destinations. Roaming fees, solved. Secure payment by Stripe, instant QR delivery, cashback wallet and 24/7 AI support. Connectivity platform for airlines, banks and travel brands.",
  applicationName: "PrimeSIM",
  keywords: ["eSIM", "travel eSIM", "data plan", "roaming", "PrimeSIM", "Prime Telekom"],
  openGraph: {
    type: "website",
    siteName: "PrimeSIM",
    title: "PrimeSIM — The Future of Connection",
    description: "One eSIM. 200+ destinations. Roaming fees, solved.",
    images: [{ url: "/logo.png", alt: "PrimeSIM" }],
  },
  twitter: { card: "summary", title: "PrimeSIM — The Future of Connection", description: "One eSIM. 200+ destinations. Roaming fees, solved." },
  icons: { icon: "/logo.png" },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><CallProvider>{children}</CallProvider></body>
    </html>
  );
}
