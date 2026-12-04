import SiteHeader, { SiteFooter } from "../../components/SiteHeader";

export const metadata = { title: "Privacy Policy — PrimeSIM" };

export default function Privacy() {
  return (
    <>
      <SiteHeader />
      <main className="page legal">
        <h1>Privacy Policy</h1>
        <p className="note">Last updated: 5 December 2026</p>
        <p>This policy explains how Prime Telekom &amp; Teknoloji A.S. (“PrimeSIM”, “we”), established in Türkiye, processes personal data when you use theprimesim.com, primesimobile.com and the PrimeSIM apps. We act as data controller under the Turkish Personal Data Protection Law No. 6698 (KVKK) and, where it applies, the EU General Data Protection Regulation (GDPR).</p>
        <h2>Data we collect</h2>
        <ul>
          <li><b>Account data:</b> e-mail address and, if you provide it, your name.</li>
          <li><b>Order data:</b> plans purchased, eSIM identifiers (ICCID), activation status and data usage, wallet, cashback and referral records.</li>
          <li><b>Payment data:</b> processed by Stripe. We receive the payment status and a reference, never your full card number.</li>
          <li><b>Support data:</b> messages you send to our support team or AI assistant.</li>
          <li><b>Technical data:</b> IP address, device and browser information and security logs.</li>
        </ul>
        <h2>Why we use it</h2>
        <ul>
          <li>To create your account, deliver and support your eSIM and manage your wallet (performance of the contract).</li>
          <li>To prevent fraud and abuse and keep the service secure (legitimate interest).</li>
          <li>To meet accounting, tax and telecommunications obligations (legal obligation).</li>
          <li>To send marketing messages only if you have agreed to receive them (consent, which you can withdraw at any time).</li>
        </ul>
        <h2>AI-assisted support</h2>
        <p>Our support assistant uses an AI model to answer your questions. It sees your message and the account information needed to help (for example your eSIM status). It cannot approve refunds or change your account; those requests go to a person.</p>
        <h2>Who we share data with</h2>
        <p>Only service providers that help us run PrimeSIM, under data processing agreements: our mobile network partners (to issue and operate your eSIM), Stripe (payments), Supabase (database, hosted in the EU – Frankfurt), Vercel (website hosting and AI gateway) and the AI model provider used by our support assistant. Some providers process data outside Türkiye; where required we rely on appropriate safeguards and, under KVKK, your explicit consent or the applicable transfer mechanisms. We do not sell personal data.</p>
        <h2>How long we keep it</h2>
        <p>Account and order data for as long as your account is active and afterwards for the periods required by law (generally up to 10 years for accounting records). Support messages for up to 3 years.</p>
        <h2>Your rights</h2>
        <p>You may request access to, correction or deletion of your data, object to processing, request restriction or data portability, and withdraw consent, as provided by KVKK Article 11 and the GDPR. Write to <a href="mailto:support@primesimobile.com">support@primesimobile.com</a>. You may also complain to the Turkish Personal Data Protection Authority (KVKK) or your local EU supervisory authority.</p>
        <h2>Contact</h2>
        <p>Prime Telekom &amp; Teknoloji A.S., Türkiye · <a href="mailto:support@primesimobile.com">support@primesimobile.com</a> · <a href="mailto:infoprimesim@gmail.com">infoprimesim@gmail.com</a></p>
      </main>
      <SiteFooter />
    </>
  );
}
