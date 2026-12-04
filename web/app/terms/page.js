import html from "./content";
import SiteHeader, { SiteFooter } from "../../components/SiteHeader";

export const metadata = { title: "Terms & Conditions — PrimeSIM" };

export default function Terms() {
  return (
    <>
      <SiteHeader />
      <main className="page legal">
        <h1>Terms &amp; Conditions</h1>
        <div dangerouslySetInnerHTML={{ __html: html }} />
      </main>
      <SiteFooter />
    </>
  );
}
