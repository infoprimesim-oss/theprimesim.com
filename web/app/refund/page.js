import SiteHeader, { SiteFooter } from "../../components/SiteHeader";

export const metadata = { title: "Refund Policy — PrimeSIM" };

export default function Refund() {
  return (
    <>
      <SiteHeader />
      <main className="page legal">
        <h1>Refund Policy</h1>
        <p className="note">Last updated: 5 December 2026 · Part of the <a href="/terms">Terms &amp; Conditions</a> (article 5.4)</p>
        <p>eSIM plans are digital services delivered instantly. As set out in our Terms, payments are non-refundable once the eSIM has been issued, except in the cases below.</p>
        <h2>When you are entitled to a remedy</h2>
        <ul>
          <li><b>We could not deliver the service through our fault</b> — for example the eSIM could not be installed on a compatible, unlocked device, or there is no network service in a covered destination, and our support team could not fix it. You receive credit to your PrimeSIM wallet for the affected plan, or a replacement eSIM.</li>
          <li><b>Duplicate or erroneous charge</b> — refunded to the original payment method.</li>
          <li><b>Contract terminated by you for cause</b> (Terms, article 7.5) — refund in proportion to the part of the service you could not use.</li>
        </ul>
        <h2>Not covered</h2>
        <ul>
          <li>Devices that are not eSIM-compatible or are carrier-locked.</li>
          <li>Plans not installed or not activated before they expire.</li>
          <li>Deleting or removing an installed eSIM.</li>
          <li>Speed reduction after the fair-use limit on unlimited plans (full speed up to 50 GB).</li>
        </ul>
        <h2>How to ask</h2>
        <p>Open a conversation on our <a href="/support">help page</a> or write to <a href="mailto:support@primesimobile.com">support@primesimobile.com</a> within 30 days of purchase, with your order number. We answer within 2 business days. Cashback earned on a refunded order is deducted from the amount credited.</p>
      </main>
      <SiteFooter />
    </>
  );
}
