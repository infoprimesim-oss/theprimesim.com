import { SUPABASE_URL } from "../lib/supabase";

// Runs in <head> before first paint: if a Supabase session is stored in this browser, mark <html>
// with data-ps-auth and expose the user's initials / label as CSS variables. The header CSS
// (.hdr-guest / .hdr-user in globals.css) then shows the profile button instead of "Sign in"
// immediately — no flash of the signed-out header on reload. React takes over after hydration
// (components/SiteHeader.js keeps the attribute in sync with supabase.auth.onAuthStateChange).
let ref = "";
try { ref = new URL(SUPABASE_URL).hostname.split(".")[0]; } catch {}
export const AUTH_STORAGE_KEY = `sb-${ref}-auth-token`;

const code = `(function(){try{var k=${JSON.stringify(AUTH_STORAGE_KEY)},s=JSON.parse(localStorage.getItem(k)||"null");if(!s)return;var u=s.user;if(!u){var x=JSON.parse(localStorage.getItem(k+"-user")||"null");u=x&&x.user}if(!u||!u.email)return;var m=u.user_metadata||{},n=String(m.full_name||m.name||"").trim(),l=n||u.email,c=function(v){return'"'+String(v).replace(/["\\\\\\n\\r<>]/g,"").slice(0,60)+'"'},w=(n||u.email.split("@")[0]).split(/[\\s._-]+/).filter(Boolean),i=((w[0]||"?").charAt(0)+(w.length>1?w[1].charAt(0):(w[0]||"").charAt(1))).toUpperCase(),d=document.documentElement;d.setAttribute("data-ps-auth","1");d.style.setProperty("--ps-initials",c(i));d.style.setProperty("--ps-user",c(l))}catch(e){}})();`;

export default function AuthScript() {
  // Static, self-authored script (no user input is interpolated).
  return <script id="ps-auth-hint" dangerouslySetInnerHTML={{ __html: code }} />;
}
