// PrimeSIM in-app calling (Phase 1): 1:1 WebRTC between PrimeSIM accounts.
// Signalling: Supabase Realtime private Broadcast channel 'call:<session_id>' (RLS-protected).
// Rings: the database pushes 'incoming_call' to the callee's private inbox 'user:<auth_uid>'.
// ICE: turn-credentials edge function (Cloudflare TURN when configured, otherwise STUN only).
import { supabase, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from "./supabase";
import { callFn } from "./session";

export const STUN_FALLBACK = [{ urls: ["stun:stun.cloudflare.com:3478"] }];
const TERMINAL = ["declined", "missed", "ended", "failed", "blocked"];

// ───────── friendly errors ─────────
const ERRORS = {
  calling_unavailable_region: "Calling is not available in your current country because of local regulations (for example, the United Arab Emirates).",
  calling_disabled: "Calling is temporarily unavailable. Please try again later.",
  rate_limited: "You have started too many calls in the last hour. Please wait a while and try again.",
  busy: "This person is on another call. Try again in a moment.",
  unavailable: "This person can't be called right now.",
  user_not_found: "No PrimeSIM user with that handle.",
  handle_required: "Choose your PrimeSIM handle first.",
  handle_taken: "That handle is already taken.",
  handle_reserved: "That handle is reserved. Please choose another.",
  invalid_handle: "Handles are 3–20 characters: lowercase letters, numbers, dot and underscore.",
  cannot_call_self: "You can't call yourself.",
  cannot_add_self: "That's your own handle.",
  not_authenticated: "Please sign in again.",
  call_not_found: "This call is no longer available.",
};
export function callError(e) {
  const m = typeof e === "string" ? e : e?.message || String(e);
  const key = Object.keys(ERRORS).find((k) => m.includes(k));
  return key ? ERRORS[key] : m;
}

export async function rpc(name, args) {
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}

// ───────── handles & invite links ─────────
export const normHandle = (h) => String(h || "").trim().replace(/^@+/, "").toLowerCase();
export const HANDLE_RE = /^[a-z0-9_.]{3,20}$/;
export const inviteLink = (handle) => `https://theprimesim.com/calls?add=${encodeURIComponent(handle)}`;

// ───────── country (best effort; the database decides) ─────────
const TZ_COUNTRY = { "Asia/Dubai": "AE", "Europe/Istanbul": "TR", "Asia/Istanbul": "TR" };
let countryPromise = null;
export function clientCountry() {
  if (!countryPromise) {
    countryPromise = (async () => {
      try {
        const r = await fetch("/api/geo", { cache: "no-store" });
        const j = await r.json();
        if (j?.country) return j.country;
      } catch {}
      try { return TZ_COUNTRY[Intl.DateTimeFormat().resolvedOptions().timeZone] || null; } catch { return null; }
    })();
  }
  return countryPromise;
}

// ───────── ICE servers + server-side region check ─────────
let cfgCache = null; // { at, value }
export async function getCallConfig(force = false) {
  if (!force && cfgCache && Date.now() - cfgCache.at < 20 * 60 * 1000) return cfgCache.value;
  let value;
  try {
    value = await callFn("turn-credentials", {});
  } catch (e) {
    // edge function not deployed / unreachable: keep calling usable with public STUN
    value = { iceServers: STUN_FALLBACK, turn: false, calling: { enabled: true, blocked: false }, degraded: String(e?.message || e) };
  }
  if (!value?.iceServers?.length && !value?.calling?.blocked) value.iceServers = STUN_FALLBACK;
  cfgCache = { at: Date.now(), value };
  return value;
}

// ───────── media ─────────
export async function getMedia(video) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser does not support calls. Try a recent Chrome, Safari, Edge or Firefox over HTTPS.");
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: video ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" } : false,
    });
  } catch (e) {
    if (video) {
      // camera busy/denied: fall back to voice
      try { return await navigator.mediaDevices.getUserMedia({ audio: true, video: false }); } catch {}
    }
    throw new Error(e?.name === "NotAllowedError" ? "Microphone access was blocked. Allow it in your browser's site settings and try again." : `Could not access microphone: ${e?.message || e}`);
  }
}

// ───────── ring tones (WebAudio; no audio files) ─────────
export class Tone {
  constructor(type = "incoming") { this.type = type; this.ctx = null; this.timer = null; }
  start() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC || this.ctx) return;
      this.ctx = new AC();
      this.ctx.resume?.().catch(() => {});
      const play = () => {
        if (!this.ctx) return;
        const t = this.ctx.currentTime;
        const beeps = this.type === "incoming" ? [[0, 0.4], [0.6, 0.4]] : [[0, 1.0]];
        const freqs = this.type === "incoming" ? [523.25, 659.25] : [425];
        const vol = this.type === "incoming" ? 0.14 : 0.05;
        for (const [off, dur] of beeps) {
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0, t + off);
          g.gain.linearRampToValueAtTime(vol, t + off + 0.02);
          g.gain.setValueAtTime(vol, t + off + dur - 0.05);
          g.gain.linearRampToValueAtTime(0, t + off + dur);
          g.connect(this.ctx.destination);
          for (const f of freqs) {
            const o = this.ctx.createOscillator();
            o.type = "sine"; o.frequency.value = f;
            o.connect(g); o.start(t + off); o.stop(t + off + dur);
          }
        }
      };
      play();
      this.timer = setInterval(play, this.type === "incoming" ? 2500 : 4000);
    } catch {}
  }
  stop() {
    clearInterval(this.timer); this.timer = null;
    try { this.ctx?.close(); } catch {}
    this.ctx = null;
  }
}

// end_call that survives page unload
export function endCallBeacon(sessionId, accessToken, reason = "hangup") {
  if (!sessionId || !accessToken) return;
  try {
    fetch(`${SUPABASE_URL}/rest/v1/rpc/end_call`, {
      method: "POST", keepalive: true,
      headers: { "Content-Type": "application/json", apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ p_session: sessionId, p_reason: reason }),
    });
  } catch {}
}

// ───────── the call engine (perfect negotiation) ─────────
// session: { session_id, topic, kind, role: 'caller'|'callee', peer, ring_seconds }
export class CallEngine {
  constructor({ session, iceServers, localStream, onUpdate, onEnd }) {
    this.s = session;
    this.id = session.session_id;
    this.polite = session.role === "callee";
    this.iceServers = iceServers?.length ? iceServers : STUN_FALLBACK;
    this.local = localStream;
    this.remote = new MediaStream();
    this.onUpdate = onUpdate || (() => {});
    this.onEnd = onEnd || (() => {});
    this.pc = null; this.ch = null;
    this.makingOffer = false; this.ignoreOffer = false;
    this.accepted = session.role === "callee";
    this.state = session.role === "caller" ? "ringing" : "connecting";
    this.connectedAt = null;
    this.muted = false;
    this.camOn = !!localStream?.getVideoTracks().length;
    this.remoteCam = session.kind === "video";
    this.timers = new Set();
    this.restarted = false;
    this.done = false;
    this.pendingCandidates = [];
  }

  snapshot() {
    return {
      id: this.id, state: this.state, role: this.s.role, kind: this.s.kind, peer: this.s.peer,
      muted: this.muted, camOn: this.camOn, remoteCam: this.remoteCam, connectedAt: this.connectedAt,
      localStream: this.local, remoteStream: this.remote,
    };
  }
  emit() { if (!this.done) this.onUpdate(this.snapshot()); }
  later(fn, ms) { const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms); this.timers.add(t); return t; }
  every(fn, ms) { const t = setInterval(fn, ms); this.timers.add(t); return t; }

  send(msg) {
    if (!this.ch || this.done) return;
    this.ch.send({ type: "broadcast", event: "sig", payload: msg }).catch(() => {});
  }

  async start() {
    await supabase.realtime.setAuth();
    this.ch = supabase.channel(this.s.topic, { config: { private: true, broadcast: { self: false, ack: false } } });
    this.ch
      .on("broadcast", { event: "sig" }, ({ payload }) => this.onSignal(payload).catch((e) => console.warn("signal", e)))
      .on("broadcast", { event: "call_state" }, ({ payload }) => this.onState(payload))
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          this.send({ type: "hello", ack: false });
          // keep greeting until the peer answers (covers a late subscriber)
          const hello = this.every(() => { if (this.pc) { clearInterval(hello); this.timers.delete(hello); } else this.send({ type: "hello", ack: false }); }, 2000);
          rpc("call_status", { p_session: this.id }).then((st) => this.onState(st)).catch(() => {});
        } else if ((status === "CHANNEL_ERROR" || status === "TIMED_OUT") && !this.pc) {
          this.hangup("failed", "Could not open the call channel.");
        }
      });
    if (this.s.role === "caller") {
      const ring = (this.s.ring_seconds || 45) * 1000;
      this.later(() => { if (!this.accepted) this.hangup("no_answer"); }, ring);
    }
    this.emit();
  }

  onState(st) {
    if (!st || this.done) return;
    if (st.status === "accepted" && !this.accepted) {
      this.accepted = true;
      if (this.state === "ringing") this.state = "connecting";
      this.emit();
    } else if (TERMINAL.includes(st.status)) {
      this.finish(st.reason || st.status);
    }
  }

  createPc() {
    if (this.pc) return;
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;
    for (const t of this.local.getTracks()) pc.addTrack(t, this.local);
    pc.ontrack = ({ track }) => {
      if (!this.remote.getTracks().includes(track)) this.remote.addTrack(track);
      track.onunmute = () => this.emit();
      track.onended = () => { this.remote.removeTrack(track); this.emit(); };
      this.emit();
    };
    pc.onicecandidate = ({ candidate }) => { if (candidate) this.send({ type: "ice", candidate: candidate.toJSON() }); };
    pc.onnegotiationneeded = async () => {
      try {
        this.makingOffer = true;
        await pc.setLocalDescription();
        this.send({ type: "sdp", description: pc.localDescription.toJSON() });
      } catch (e) { console.warn("negotiation", e); }
      finally { this.makingOffer = false; }
    };
    pc.onconnectionstatechange = () => {
      const cs = pc.connectionState;
      if (cs === "connected") {
        if (!this.connectedAt) this.connectedAt = Date.now();
        this.state = "connected"; this.restarted = false;
      } else if (cs === "disconnected") {
        this.state = "reconnecting";
        this.later(() => { if (this.pc?.connectionState === "disconnected") this.tryRestart(); }, 4000);
      } else if (cs === "failed") {
        this.tryRestart();
      }
      this.emit();
    };
    this.emit();
  }

  tryRestart() {
    if (this.done) return;
    if (this.restarted) { this.hangup("failed", "Connection lost."); return; }
    this.restarted = true;
    this.state = "reconnecting"; this.emit();
    try { this.pc.restartIce(); } catch {}
    this.later(() => { if (!this.done && this.pc?.connectionState !== "connected") this.hangup("failed", "Connection lost."); }, 15000);
  }

  async onSignal(msg) {
    if (!msg || this.done) return;
    if (msg.type === "hello") {
      if (!msg.ack) this.send({ type: "hello", ack: true });
      if (!this.accepted) { this.accepted = true; if (this.state === "ringing") this.state = "connecting"; }
      this.createPc();
      return;
    }
    if (msg.type === "bye") { this.finish(msg.reason || "remote_hangup"); return; }
    if (msg.type === "cam") { this.remoteCam = !!msg.on; this.emit(); return; }
    if (!this.pc) this.createPc();
    const pc = this.pc;
    if (msg.type === "sdp" && msg.description) {
      const d = msg.description;
      const collision = d.type === "offer" && (this.makingOffer || pc.signalingState !== "stable");
      this.ignoreOffer = !this.polite && collision;
      if (this.ignoreOffer) return;
      await pc.setRemoteDescription(d);
      for (const c of this.pendingCandidates.splice(0)) { try { await pc.addIceCandidate(c); } catch {} }
      if (d.type === "offer") {
        await pc.setLocalDescription();
        this.send({ type: "sdp", description: pc.localDescription.toJSON() });
      }
    } else if (msg.type === "ice" && msg.candidate) {
      if (!pc.remoteDescription) { this.pendingCandidates.push(msg.candidate); return; }
      try { await pc.addIceCandidate(msg.candidate); } catch (e) { if (!this.ignoreOffer) console.warn("ice", e); }
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    for (const t of this.local.getAudioTracks()) t.enabled = !this.muted;
    this.emit();
  }

  async toggleCamera() {
    if (this.done) return;
    const cur = this.local.getVideoTracks()[0];
    if (cur) {
      const sender = this.pc?.getSenders().find((s) => s.track === cur);
      cur.stop(); this.local.removeTrack(cur);
      if (sender) { await sender.replaceTrack(null).catch(() => {}); this.videoSender = sender; }
      this.camOn = false; this.send({ type: "cam", on: false }); this.emit();
      return;
    }
    let track;
    try {
      const v = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" } });
      track = v.getVideoTracks()[0];
    } catch (e) { throw new Error("Camera unavailable: " + (e?.message || e)); }
    this.local.addTrack(track);
    const idle = this.videoSender || this.pc?.getTransceivers().find((t) => t.receiver.track?.kind === "video" && !t.sender.track && t.currentDirection !== "stopped")?.sender;
    if (idle) {
      await idle.replaceTrack(track);
      this.videoSender = idle;
      const tr = this.pc.getTransceivers().find((t) => t.sender === idle);
      if (tr && (tr.direction === "recvonly" || tr.direction === "inactive")) tr.direction = "sendrecv"; // renegotiates
    } else if (this.pc) {
      this.videoSender = this.pc.addTrack(track, this.local); // triggers negotiationneeded
    }
    this.camOn = true; this.send({ type: "cam", on: true }); this.emit();
  }

  async hangup(reason = "hangup", message) {
    if (this.done) return;
    this.send({ type: "bye", reason });
    try { await rpc("end_call", { p_session: this.id, p_reason: reason }); } catch {}
    this.finish(reason, message);
  }

  finish(reason, message) {
    if (this.done) return;
    this.done = true;
    for (const t of this.timers) { clearTimeout(t); clearInterval(t); }
    this.timers.clear();
    try { this.local?.getTracks().forEach((t) => t.stop()); } catch {}
    try { this.pc?.close(); } catch {}
    if (this.ch) supabase.removeChannel(this.ch);
    const duration = this.connectedAt ? Math.round((Date.now() - this.connectedAt) / 1000) : 0;
    this.onEnd({ reason, message, duration, peer: this.s.peer });
  }
}

export const fmtDuration = (s) => {
  if (s == null) return "";
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(r).padStart(2, "0");
};

export const END_TEXT = {
  hangup: "Call ended", remote_hangup: "Call ended", ended: "Call ended", declined: "Call declined",
  no_answer: "No answer", missed: "No answer", cancelled: "Call cancelled", failed: "Call failed",
  busy: "Busy", blocked: "Call ended", superseded: "Call ended", timeout: "Call ended",
  callee_region_blocked: "Calling isn't available in the other person's country",
};
