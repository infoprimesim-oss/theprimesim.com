"use client";
// Global in-app calling layer: listens on the signed-in user's private inbox ('user:<uid>') for
// incoming calls, shows the incoming-call overlay and the in-call screen on every page.
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";
import {
  CallEngine, Tone, callError, clientCountry, endCallBeacon, END_KEY, fmtDuration, getCallConfig, getMedia, rpc,
} from "../../lib/calls";
import { useT } from "../../lib/i18n";

const CallCtx = createContext(null);
export const useCalls = () => useContext(CallCtx);

export default function CallProvider({ children }) {
  const t = useT("calls");
  const tRef = useRef(t);
  tRef.current = t;
  const [uid, setUid] = useState(null);
  const [incoming, setIncoming] = useState(null);   // payload of 'incoming_call'
  const [call, setCall] = useState(null);           // engine snapshot
  const [ended, setEnded] = useState(null);         // { text, duration, peer }
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const engineRef = useRef(null);
  const incomingRef = useRef(null);
  const ringRef = useRef(null);
  const ringbackRef = useRef(null);
  const tokenRef = useRef(null);
  const expireRef = useRef(null);

  const stopRing = () => { ringRef.current?.stop(); ringRef.current = null; clearTimeout(expireRef.current); };
  const stopRingback = () => { ringbackRef.current?.stop(); ringbackRef.current = null; };
  const clearIncoming = useCallback(() => { stopRing(); incomingRef.current = null; setIncoming(null); }, []);

  // session tracking
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setUid(data.session?.user?.id ?? null); tokenRef.current = data.session?.access_token ?? null; });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { setUid(s?.user?.id ?? null); tokenRef.current = s?.access_token ?? null; });
    return () => sub.subscription.unsubscribe();
  }, []);

  // inbox subscription
  useEffect(() => {
    if (!uid) return;
    let ch; let cancelled = false;
    (async () => {
      try { await supabase.realtime.setAuth(); } catch {}
      if (cancelled) return;
      ch = supabase.channel(`user:${uid}`, { config: { private: true } })
        .on("broadcast", { event: "incoming_call" }, ({ payload }) => onIncoming(payload))
        .on("broadcast", { event: "call_cancelled" }, ({ payload }) => {
          if (incomingRef.current?.session_id === payload?.session_id) clearIncoming();
        })
        .subscribe();
    })();
    return () => { cancelled = true; if (ch) supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);

  // hang up if the tab is closed during a call
  useEffect(() => {
    const onHide = () => {
      const e = engineRef.current;
      if (e && !e.done) { e.send({ type: "bye", reason: "hangup" }); endCallBeacon(e.id, tokenRef.current, "hangup"); }
      const inc = incomingRef.current;
      if (inc) endCallBeacon(inc.session_id, tokenRef.current, "declined");
    };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);

  function onIncoming(p) {
    if (!p?.session_id) return;
    const msLeft = p.expires_at ? new Date(p.expires_at).getTime() - Date.now() : 45000;
    if (msLeft <= 0) return;
    if (engineRef.current || incomingRef.current) {
      // already on a call: decline the new one
      rpc("end_call", { p_session: p.session_id, p_reason: "busy" }).catch(() => {});
      return;
    }
    incomingRef.current = p; setIncoming(p); setEnded(null); setError(null);
    ringRef.current = new Tone("incoming"); ringRef.current.start();
    expireRef.current = setTimeout(() => { if (incomingRef.current?.session_id === p.session_id) clearIncoming(); }, Math.min(msLeft, 60000));
  }

  function runEngine(session, iceServers, stream) {
    const engine = new CallEngine({
      session, iceServers, localStream: stream,
      onUpdate: (snap) => {
        if (snap.state !== "ringing") stopRingback();
        setCall(snap);
      },
      onEnd: ({ reason, message, duration, peer }) => {
        stopRingback();
        engineRef.current = null; setCall(null);
        setEnded({ text: message ? callError(message, tRef.current) : tRef.current(`end.${END_KEY[reason] || "ended"}`), duration, peer });
        setTimeout(() => setEnded((x) => (x && x.peer === peer ? null : x)), 4000);
      },
    });
    engineRef.current = engine;
    setCall(engine.snapshot());
    return engine;
  }

  // ── public API ──
  const startCall = useCallback(async (handle, kind = "audio") => {
    setError(null); setEnded(null);
    if (engineRef.current) throw new Error(tRef.current("errors.already_on_call"));
    setBusy(true);
    let stream;
    try {
      const cfg = await getCallConfig(true);
      if (cfg?.calling?.blocked) throw new Error("calling_unavailable_region");
      if (cfg?.calling && cfg.calling.enabled === false) throw new Error("calling_disabled");
      stream = await getMedia(kind === "video");
      const res = await rpc("start_call", { p_handle: handle, p_kind: kind, p_client_country: await clientCountry() });
      if (!res?.ok) throw new Error(res?.error || "unavailable");
      ringbackRef.current = new Tone("ringback"); ringbackRef.current.start();
      const engine = runEngine(res, cfg.iceServers, stream);
      await engine.start();
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      stopRingback();
      const msg = callError(e, tRef.current);
      setError(msg);
      throw new Error(msg);
    } finally { setBusy(false); }
  }, []);

  async function accept() {
    const p = incomingRef.current; if (!p) return;
    stopRing(); setBusy(true); setError(null);
    let stream;
    try {
      const cfg = await getCallConfig(true);
      if (cfg?.calling?.blocked) {
        await rpc("answer_call", { p_session: p.session_id, p_accept: true, p_client_country: await clientCountry() }).catch(() => {});
        throw new Error("calling_unavailable_region");
      }
      stream = await getMedia(p.kind === "video");
      const res = await rpc("answer_call", { p_session: p.session_id, p_accept: true, p_client_country: await clientCountry() });
      if (!res?.ok) throw new Error(res?.error || (res?.status === "missed" ? "call_ended" : "call_not_found"));
      incomingRef.current = null; setIncoming(null);
      const engine = runEngine(res, cfg.iceServers, stream);
      await engine.start();
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      clearIncoming();
      setError(callError(e, tRef.current));
    } finally { setBusy(false); }
  }

  async function decline() {
    const p = incomingRef.current; clearIncoming();
    if (p) rpc("answer_call", { p_session: p.session_id, p_accept: false }).catch(() => {});
  }

  return (
    <CallCtx.Provider value={{ startCall, call, busy, signedIn: !!uid }}>
      {children}
      {incoming && !call && <IncomingOverlay p={incoming} busy={busy} onAccept={accept} onDecline={decline} t={t} />}
      {call && <InCallScreen call={call} engine={engineRef.current} t={t} />}
      {!call && !incoming && (ended || error) && (
        <div className={`call-toast ${error ? "bad" : ""}`} role="status" onClick={() => { setEnded(null); setError(null); }}>
          {error || <>{ended.text}{ended.duration ? ` · ${fmtDuration(ended.duration)}` : ""}</>}
        </div>
      )}
    </CallCtx.Provider>
  );
}

function initials(peer) {
  const n = peer?.display_name || peer?.handle || "?";
  return n.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

function IncomingOverlay({ p, busy, onAccept, onDecline, t }) {
  return (
    <div className="call-incoming" role="alertdialog" aria-label={t("live.incoming")}>
      <div className="call-avatar pulse">{initials(p.from)}</div>
      <div className="call-incoming-text">
        <div className="call-kicker">{t(p.kind === "video" ? "live.incomingVideo" : "live.incomingVoice")}</div>
        <div className="call-name">{p.from?.display_name || p.from?.handle}</div>
        <div className="call-handle" dir="ltr">@{p.from?.handle}</div>
      </div>
      <div className="call-incoming-actions">
        <button className="call-btn decline" onClick={onDecline} disabled={busy} aria-label={t("live.decline")} title={t("live.decline")}>✕</button>
        <button className="call-btn accept" onClick={onAccept} disabled={busy} aria-label={t("live.accept")} title={t("live.accept")}>{busy ? "…" : "✓"}</button>
      </div>
    </div>
  );
}

const STATE_KEY = { ringing: "live.ringing", connecting: "live.connecting", reconnecting: "live.reconnecting" };

function InCallScreen({ call, engine, t }) {
  const remoteVideo = useRef(null);
  const remoteAudio = useRef(null);
  const localVideo = useRef(null);
  const [, tick] = useState(0);
  const [err, setErr] = useState(null);

  useEffect(() => {
    if (remoteVideo.current && remoteVideo.current.srcObject !== call.remoteStream) remoteVideo.current.srcObject = call.remoteStream;
    if (remoteAudio.current && remoteAudio.current.srcObject !== call.remoteStream) {
      remoteAudio.current.srcObject = call.remoteStream;
      remoteAudio.current.play?.().catch(() => {});
    }
    if (localVideo.current && localVideo.current.srcObject !== call.localStream) localVideo.current.srcObject = call.localStream;
  });
  useEffect(() => { const t = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(t); }, []);

  const hasRemoteVideo = call.remoteCam && call.remoteStream?.getVideoTracks().some((t) => t.readyState === "live" && !t.muted);
  const elapsed = call.connectedAt ? (Date.now() - call.connectedAt) / 1000 : null;

  async function cam() {
    setErr(null);
    try { await engine?.toggleCamera(); } catch (e) { setErr(callError(e, t)); }
  }

  return (
    <div className="call-screen" role="dialog" aria-label={t("live.call")}>
      <audio ref={remoteAudio} autoPlay />
      <video ref={remoteVideo} className={`call-remote ${hasRemoteVideo ? "" : "hidden"}`} autoPlay playsInline muted />
      {!hasRemoteVideo && (
        <div className="call-center">
          <div className={`call-avatar big ${call.state === "ringing" ? "pulse" : ""}`}>{initials(call.peer)}</div>
        </div>
      )}
      <div className="call-top">
        <div className="call-name">{call.peer?.display_name || call.peer?.handle}</div>
        <div className="call-status">
          {STATE_KEY[call.state] ? t(STATE_KEY[call.state]) : ""}{call.state === "connected" && elapsed != null ? fmtDuration(elapsed) : ""}
          {call.state === "reconnecting" && elapsed != null ? ` · ${fmtDuration(elapsed)}` : ""}
        </div>
        <div className="call-handle"><span dir="ltr">@{call.peer?.handle}</span> · {t(call.kind === "video" ? "live.video" : "live.voice")} · {t("live.encrypted")}</div>
      </div>
      {call.camOn && <video ref={localVideo} className="call-local" autoPlay playsInline muted />}
      {err && <div className="call-err">{err}</div>}
      <div className="call-controls">
        <button className={`call-btn ${call.muted ? "on" : ""}`} onClick={() => engine?.toggleMute()} aria-pressed={call.muted} title={t(call.muted ? "live.unmute" : "live.mute")}>
          {t(call.muted ? "live.unmute" : "live.mute")}
        </button>
        <button className={`call-btn ${call.camOn ? "on" : ""}`} onClick={cam} aria-pressed={call.camOn} title={t("live.camera")}>
          {t(call.camOn ? "live.cameraOff" : "live.cameraOn")}
        </button>
        <button className="call-btn decline wide" onClick={() => engine?.hangup("hangup")} title={t("live.hangup")}>{t("live.hangup")}</button>
      </div>
    </div>
  );
}
