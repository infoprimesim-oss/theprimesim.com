import { PageHead } from "./Console";

// Screens whose permissions exist already but whose tooling ships in a later phase.
export default function Planned({ title, sub, items }) {
  return (
    <>
      <PageHead title={title} sub={sub} />
      <div className="card">
        <span className="pill warn">Planlandı</span>
        <ul className="note" style={{ marginTop: 12, lineHeight: 1.8 }}>{items.map((x) => <li key={x}>{x}</li>)}</ul>
      </div>
    </>
  );
}
