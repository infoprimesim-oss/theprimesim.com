import "flag-icons/css/flag-icons.min.css";
import "./globals.css";

export const metadata = {
  metadataBase: new URL("https://theprimesim.com"),
  title: "PrimeSIM — The Future of Connection | eSIM data in 190+ destinations",
  description: "Instant eSIM data plans for 190+ destinations. No roaming, no contracts. Secure payment by Stripe, instant QR delivery, cashback wallet and 24/7 AI support. Connectivity platform for airlines, banks and travel brands.",
  applicationName: "PrimeSIM",
  keywords: ["eSIM", "travel eSIM", "data plan", "roaming", "PrimeSIM", "Prime Telekom"],
  openGraph: {
    type: "website",
    siteName: "PrimeSIM",
    title: "PrimeSIM — The Future of Connection",
    description: "Stay connected in 190+ destinations. No roaming, no contracts. Instant eSIM data plans.",
    images: [{ url: "/logo.png", alt: "PrimeSIM" }],
  },
  twitter: { card: "summary", title: "PrimeSIM — The Future of Connection", description: "Instant eSIM data plans for 190+ destinations. No roaming, no contracts." },
  icons: { icon: "/logo.png" },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
