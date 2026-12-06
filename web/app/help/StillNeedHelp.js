// Shared by the help index (client) and the article page (server): plain props only.
export default function StillNeedHelp({ ui, supportHref }) {
  return (
    <aside className="help-cta" aria-labelledby="help-cta-h">
      <div>
        <h2 id="help-cta-h">{ui.stillNeed}</h2>
        <p>{ui.stillNeedText}</p>
      </div>
      <div className="help-cta-actions">
        <a className="btn" href={supportHref}>{ui.contact}</a>
        <a className="btn secondary" href="mailto:support@primesimobile.com">{ui.emailUs}</a>
      </div>
    </aside>
  );
}
