export default function AuthCard({ title, sub, children }) {
  return (
    <div className="auth">
      <div className="auth-card">
        <div className="auth-brand"><img src="/logo.png" alt="PrimeSIM" width={56} height={56} /><div><b>PrimeSIM</b><span>Yönetim Konsolu</span></div></div>
        <h1>{title}</h1>
        {sub && <p className="note">{sub}</p>}
        {children}
      </div>
      <p className="auth-foot">Yalnızca yetkili PrimeSIM personeli. Tüm işlemler kayıt altına alınır.</p>
    </div>
  );
}
