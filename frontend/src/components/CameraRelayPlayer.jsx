import React, { useEffect, useRef, useState } from "react";
import Hls from "hls.js";

const STORAGE_KEY = "traffic-camera-relay-settings";
const DEFAULT_WHEP_URL = import.meta.env.VITE_CAMERA_WHEP_URL
  || "http://localhost:8889/junction-cam/whep";
const DEFAULT_HLS_URL = import.meta.env.VITE_CAMERA_HLS_URL
  || "http://localhost:8888/junction-cam/index.m3u8";

function readSettings() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return {
      whepUrl: stored.whepUrl || DEFAULT_WHEP_URL,
      hlsUrl: stored.hlsUrl || DEFAULT_HLS_URL,
    };
  } catch {
    return { whepUrl: DEFAULT_WHEP_URL, hlsUrl: DEFAULT_HLS_URL };
  }
}

function validateRelayUrl(value, label) {
  if (!value.trim()) return "";
  let url;
  try {
    url = new URL(value.trim());
  } catch {
    throw new Error(`${label} must be a valid absolute URL.`);
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error(`${label} must use HTTP(S) and must not contain credentials.`);
  }
  return url.href;
}

export default function CameraRelayPlayer() {
  const videoRef = useRef(null);
  const [settings, setSettings] = useState(readSettings);
  const [draft, setDraft] = useState(settings);
  const [transport, setTransport] = useState("whep");
  const [status, setStatus] = useState("Ready");
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let peer = null;
    let hls = null;
    let sessionUrl = null;
    const video = videoRef.current;
    if (!video) return undefined;
    video.muted = true;
    video.playsInline = true;
    video.onloadeddata = () => {
      setError("");
      setActiveStatus(transport === "hls" ? "Receiving HLS video" : "Receiving WebRTC video");
    };
    video.onerror = () => {
      if (!cancelled) setError("The relay returned an unreadable video stream.");
    };

    const setActiveStatus = (nextStatus) => {
      if (!cancelled) setStatus(nextStatus);
    };

    const connectWhep = async () => {
      if (!settings.whepUrl) throw new Error("Set a WHEP URL in local relay settings.");
      setActiveStatus("Connecting to WebRTC relay…");
      peer = new RTCPeerConnection();
      peer.addTransceiver("video", { direction: "recvonly" });
      peer.ontrack = (event) => {
        if (cancelled) return;
        video.srcObject = event.streams[0] || new MediaStream([event.track]);
        video.play().catch(() => {});
        setActiveStatus("Receiving WebRTC video");
      };

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await new Promise((resolve, reject) => {
        if (peer.iceGatheringState === "complete") {
          resolve();
          return;
        }
        const timeout = window.setTimeout(
          () => reject(new Error("Timed out gathering WebRTC connection details.")),
          10000
        );
        peer.addEventListener("icegatheringstatechange", () => {
          if (peer.iceGatheringState === "complete") {
            window.clearTimeout(timeout);
            resolve();
          }
        });
      });

      const response = await fetch(settings.whepUrl, {
        method: "POST",
        headers: { "Content-Type": "application/sdp", Accept: "application/sdp" },
        body: peer.localDescription.sdp,
      });
      if (!response.ok) throw new Error(`WebRTC relay returned HTTP ${response.status}.`);
      const answer = await response.text();
      const location = response.headers.get("Location");
      if (location) sessionUrl = new URL(location, settings.whepUrl).href;
      await peer.setRemoteDescription({ type: "answer", sdp: answer });
      setActiveStatus("WebRTC session established; waiting for video…");
    };

    const connectHls = () => {
      if (!settings.hlsUrl) throw new Error("Set an HLS fallback URL in local relay settings.");
      setActiveStatus("Connecting to HLS fallback…");
      if (video.canPlayType("application/vnd.apple.mpegurl")) {
        video.src = settings.hlsUrl;
        video.play().catch(() => {});
        setActiveStatus("HLS fallback connected; waiting for video…");
        return;
      }
      if (!Hls.isSupported()) throw new Error("This browser does not support HLS playback.");
      hls = new Hls({ lowLatencyMode: true });
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        setError("");
        video.play().catch(() => {});
        setActiveStatus("Receiving HLS video");
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal && !cancelled) {
          setError("HLS playback failed. Check the relay URL, network, and CORS settings.");
          setActiveStatus("HLS unavailable");
        }
      });
      hls.loadSource(settings.hlsUrl);
      hls.attachMedia(video);
    };

    if (transport === "whep") {
      connectWhep().catch((connectError) => {
        if (cancelled) return;
        if (settings.hlsUrl) {
          setError(`${connectError.message} Switching to HLS fallback.`);
          setTransport("hls");
        } else {
          setError(connectError.message || "WebRTC connection failed.");
          setActiveStatus("WebRTC unavailable");
        }
      });
    } else {
      try {
        connectHls();
      } catch (connectError) {
        setError(connectError.message || "HLS connection failed.");
        setActiveStatus("HLS unavailable");
      }
    }

    return () => {
      cancelled = true;
      hls?.destroy();
      peer?.close();
      video.pause();
      video.removeAttribute("src");
      video.srcObject = null;
      if (sessionUrl) {
        fetch(sessionUrl, { method: "DELETE" }).catch(() => {});
      }
    };
  }, [attempt, settings.hlsUrl, settings.whepUrl, transport]);

  const saveSettings = (event) => {
    event.preventDefault();
    setError("");
    try {
      const updated = {
        whepUrl: validateRelayUrl(draft.whepUrl, "WHEP URL"),
        hlsUrl: validateRelayUrl(draft.hlsUrl, "HLS URL"),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated));
      setSettings(updated);
      setTransport("whep");
      setStatus("Settings saved locally");
      setAttempt((current) => current + 1);
    } catch (saveError) {
      setError(saveError.message || "Relay settings could not be saved.");
    }
  };

  return (
    <section style={styles.card}>
      <div style={styles.header}>
        <div>
          <span style={styles.eyebrow}>OPTIONAL MEDIA RELAY</span>
          <h3 style={styles.title}>Junction Camera · WebRTC / HLS</h3>
          <p style={styles.help}>
            Browser playback only; keep private camera IPs and credentials in the local relay configuration.
          </p>
        </div>
        <div style={styles.controls}>
          <button type="button" onClick={() => { setError(""); setTransport("whep"); setAttempt((value) => value + 1); }} style={styles.button}>
            Retry WebRTC
          </button>
          <button type="button" onClick={() => { setError(""); setTransport("hls"); setAttempt((value) => value + 1); }} style={styles.button}>
            Use HLS
          </button>
        </div>
      </div>
      <video ref={videoRef} controls autoPlay muted playsInline style={styles.video} />
      <div role={error ? "alert" : "status"} style={error ? styles.error : styles.status}>
        {error || status}
      </div>
      <form onSubmit={saveSettings} style={styles.settings}>
        <label style={styles.label}>
          WebRTC WHEP URL
          <input
            type="url"
            value={draft.whepUrl}
            onChange={(event) => setDraft((current) => ({ ...current, whepUrl: event.target.value }))}
            placeholder="http://localhost:8889/junction-cam/whep"
            style={styles.input}
          />
        </label>
        <label style={styles.label}>
          HLS fallback URL
          <input
            type="url"
            value={draft.hlsUrl}
            onChange={(event) => setDraft((current) => ({ ...current, hlsUrl: event.target.value }))}
            placeholder="http://localhost:8888/junction-cam/index.m3u8"
            style={styles.input}
          />
        </label>
        <button type="submit" style={styles.saveButton}>Save relay URLs on this device</button>
      </form>
      <p style={styles.note}>
        A reachable MediaMTX/go2rtc relay and browser CORS permissions are required. WebRTC is primary; HLS is the fallback.
      </p>
    </section>
  );
}

const styles = {
  card: { padding: 18, borderRadius: 12, border: "1px solid var(--border-card)", background: "var(--bg-card)", display: "grid", gap: 12, boxShadow: "var(--shadow-card)" },
  header: { display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" },
  eyebrow: { color: "var(--text-accent)", fontSize: 10, fontWeight: 800, letterSpacing: 1 },
  title: { margin: "4px 0", color: "var(--text-strong)", fontSize: 16 },
  help: { margin: 0, color: "var(--text-sub)", fontSize: 11 },
  controls: { display: "flex", gap: 8, flexWrap: "wrap" },
  button: { padding: "7px 10px", borderRadius: 7, border: "1px solid var(--border-btn)", background: "var(--bg-action-btn)", color: "var(--text-btn-action)", cursor: "pointer", fontSize: 11, fontWeight: 700 },
  video: { width: "100%", maxHeight: 520, minHeight: 220, background: "#050b14", borderRadius: 8 },
  status: { color: "var(--text-sub)", fontSize: 11 },
  error: { padding: "8px 10px", borderRadius: 7, background: "var(--red-bg)", color: "var(--red-text)", fontSize: 11 },
  settings: { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10, alignItems: "end" },
  label: { display: "grid", gap: 5, color: "var(--text-sub)", fontSize: 10, fontWeight: 700 },
  input: { minWidth: 0, padding: "8px 9px", borderRadius: 7, border: "1px solid var(--border-input)", background: "var(--bg-input)", color: "var(--text-strong)", fontSize: 11 },
  saveButton: { padding: "8px 10px", borderRadius: 7, border: "1px solid var(--border-btn-alt)", background: "var(--bg-action-btn)", color: "var(--text-btn-action)", cursor: "pointer", fontSize: 11, fontWeight: 700 },
  note: { margin: 0, color: "var(--text-muted)", fontSize: 10, lineHeight: 1.5 },
};
