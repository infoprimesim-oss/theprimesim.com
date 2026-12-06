// Visible note on legal pages shown in a language other than English.
// `translated` = the body below is a translation (Turkish); otherwise the body is the English original.
export default function LegalNote({ t, lang, translated, englishHref }) {
  if (lang === "en") return null;
  return (
    <aside className="i18n-legal-note" role="note">
      <strong>{t("note.binding")}</strong>
      <span>{translated ? t("note.translated") : t("note.bindingText")}</span>
      {translated && englishHref && <a href={englishHref} hrefLang="en" lang="en">{t("note.viewEnglish")}</a>}
    </aside>
  );
}
