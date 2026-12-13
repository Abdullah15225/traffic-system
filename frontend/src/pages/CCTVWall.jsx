import React, { useEffect, useState } from "react";
import SimulatedCameraCanvas from "../components/SimulatedCameraCanvas.jsx";
import CameraRelayPlayer from "../components/CameraRelayPlayer.jsx";
import {
  IconCamera,
  IconCpu,
  IconGlobe,
  IconGrid,
  IconPlay,
  IconRefresh,
  IconStop,
} from "../components/Icons.jsx";

export default function CCTVWall({
  lanes = [],
  apiUrl,
  session,
  visionStatus,
  handleStartVisionEngine,
  handleStopVisionEngine,
  visionLoading,
  isDemo = false,
  onToast,
}) {
  const [viewMode, setViewMode] = useState("quad"); // quad, master, northbound, southbound, eastbound, westbound
  const [streamKey, setStreamKey] = useState(Date.now());
  const [failedStreams, setFailedStreams] = useState({});
  const [laneSources, setLaneSources] = useState({
    northbound: { mode: "laptop", value: "0", status: "" },
    southbound: { mode: "laptop", value: "0", status: "" },
    eastbound: { mode: "laptop", value: "0", status: "" },
    westbound: { mode: "laptop", value: "0", status: "" },
  });

  const CAMERAS_LIST = [
    { id: "cam-north", lane: "northbound", name: "CAM-01 [NORTH]", color: "#ffb43c", roi: "Top Quadrant Approach" },
    { id: "cam-south", lane: "southbound", name: "CAM-02 [SOUTH]", color: "#3296ff", roi: "Bottom Quadrant Approach" },
    { id: "cam-east", lane: "eastbound", name: "CAM-03 [EAST]", color: "#50f078", roi: "Right Quadrant Approach" },
    { id: "cam-west", lane: "westbound", name: "CAM-04 [WEST]", color: "#f050b4", roi: "Left Quadrant Approach" },
  ];

  const hasLiveFeed = (laneId) => (
    Array.isArray(visionStatus?.streaming_lanes)
      ? visionStatus.streaming_lanes.includes(laneId)
      : Boolean(visionStatus?.streaming)
  );
  const feedLabel = (laneId) => {
    if (!hasLiveFeed(laneId)) return "NO FEED";
    return visionStatus?.source_types?.[laneId] === "replay" ? "VIDEO REPLAY" : "LIVE FEED";
  };

  useEffect(() => {
    if (isDemo || !apiUrl || !session?.access_token) return;
    fetch(`${apiUrl}/api/cameras`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then((response) => response.json())
      .then((data) => {
        if (!Array.isArray(data.cameras)) return;
        setLaneSources((current) => {
          const next = { ...current };
          for (const camera of data.cameras) {
            const laneId = camera.lane_id;
            if (!laneId || !next[laneId]) continue;
            const source = String(camera.source_uri || "0");
            if (/^\d+$/.test(source)) {
              next[laneId] = { mode: "laptop", value: source, status: "Loaded from database" };
            } else if (/^https?:\/\//i.test(source) || /^rtsps?:\/\//i.test(source)) {
              next[laneId] = { mode: "network", value: source, status: "Loaded from database" };
            } else {
              next[laneId] = { mode: "local", value: source, status: "Loaded from database" };
            }
          }
          return next;
        });
      })
      .catch((error) => console.error("Failed to load camera sources:", error));
  }, [apiUrl, session?.access_token]);

  const setLaneSourceField = (laneId, field, value) => {
    setLaneSources((current) => ({
      ...current,
      [laneId]: { ...current[laneId], [field]: value, status: "" },
    }));
  };

  const saveLaneSource = async (laneId) => {
    const laneSource = laneSources[laneId];
    if (!laneSource?.value?.trim()) {
      setLaneSources((current) => ({
        ...current,
        [laneId]: { ...laneSource, status: "Source is required" },
      }));
      return;
    }
    if (isDemo) {
      setLaneSources((current) => ({
        ...current,
        [laneId]: { ...current[laneId], status: "Saved in demo session" },
      }));
      setFailedStreams((current) => ({ ...current, [laneId]: false }));
      setStreamKey(Date.now());
      onToast?.(`Saved source for ${laneId} in demo session.`, "success", "Camera Source");
      return;
    }
    try {
      const response = await fetch(`${apiUrl}/api/cameras/update`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ lane_id: laneId, source_uri: laneSource.value.trim(), is_active: true }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save camera source.");
      setLaneSources((current) => ({
        ...current,
        [laneId]: { ...laneSource, status: "Saved to database" },
      }));
      setFailedStreams((current) => ({ ...current, [laneId]: false }));
      setStreamKey(Date.now());
    } catch (error) {
      setLaneSources((current) => ({
        ...current,
        [laneId]: { ...laneSource, status: error.message },
      }));
    }
  };

  const uploadLaneVideo = async (laneId, file) => {
    if (!file) return;
    const form = new FormData();
    form.append("lane_id", laneId);
    form.append("file", file);
    setLaneSources((current) => ({
      ...current,
      [laneId]: { ...current[laneId], status: "Uploading video…" },
    }));
    if (isDemo) {
      setLaneSources((current) => ({
        ...current,
        [laneId]: { ...current[laneId], status: "Saved in demo session" },
      }));
      setFailedStreams((current) => ({ ...current, [laneId]: false }));
      setStreamKey(Date.now());
      onToast?.(`Saved video for ${laneId} in demo session.`, "success", "Camera Source");
      return;
    }
    try {
      const response = await fetch(`${apiUrl}/api/cameras/upload`, {
        method: "POST",
        headers: { Authorization: `Bearer ${session.access_token}` },
        body: form,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not upload video.");
      setLaneSources((current) => ({
        ...current,
        [laneId]: { mode: "local", value: data.source_uri, status: "Uploaded and saved" },
      }));
      setFailedStreams((current) => ({ ...current, [laneId]: false }));
      setStreamKey(Date.now());
    } catch (error) {
      setLaneSources((current) => ({
        ...current,
        [laneId]: { ...current[laneId], status: error.message },
      }));
    }
  };

  const handleApplySources = () => {
    const sources = {};
    for (const laneId of ["northbound", "southbound", "eastbound", "westbound"]) {
      const laneSource = laneSources[laneId];
      if (laneSource?.value?.trim()) sources[laneId] = laneSource.value.trim();
    }

    const sourceOwners = new Map();
    const duplicateLanes = new Set();
    for (const [laneId, source] of Object.entries(sources)) {
      const sourceKey = /^\d+$/.test(source)
        ? `camera-index:${Number(source)}`
        : /^https?:\/\//i.test(source) || /^rtsps?:\/\//i.test(source)
          ? `network:${source}`
          : `file:${source}`;
      const existingLane = sourceOwners.get(sourceKey);
      if (existingLane) {
        duplicateLanes.add(laneId);
        duplicateLanes.add(existingLane);
      } else {
        sourceOwners.set(sourceKey, laneId);
      }
    }

    if (duplicateLanes.size > 0) {
      setLaneSources((current) => {
        const next = { ...current };
        for (const laneId of duplicateLanes) {
          next[laneId] = {
            ...current[laneId],
            status: "This source is already assigned to another lane. Choose a different camera or video.",
          };
        }
        return next;
      });
      return;
    }

    setFailedStreams({});
    setStreamKey(Date.now());
    handleStartVisionEngine(sources);
  };

  return (
    <div style={styles.container}>
      <CameraRelayPlayer />

      {/* CCTV TOP BAR WITH VIEW MODE CONTROLS */}
      <section style={styles.topControlCard}>
        <div style={styles.topControlHeader}>
          <div>
            <span style={styles.eyebrow}>SURVEILLANCE & MULTI-VIEW</span>
            <h3 style={styles.pageTitle}>Multi-Camera CCTV Operations Wall</h3>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button
              onClick={() => {
                setFailedStreams({});
                setStreamKey(Date.now());
              }}
              style={{ ...styles.actionBtn, display: "inline-flex", alignItems: "center", gap: 6 }}
              title="Refresh all video streams"
            >
              <IconRefresh size={13} /> Refresh Streams
            </button>
            {!isDemo && visionStatus?.streaming && (
              <a
                href={`${apiUrl}/api/camera/frame?lane_id=${viewMode === "quad" ? "master" : viewMode}&token=${session?.access_token}`}
                target="_blank"
                rel="noreferrer"
                style={{ ...styles.actionBtn, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 6 }}
              >
                <IconCamera size={13} /> High-Res Snapshot
              </a>
            )}
          </div>
        </div>

        {/* VIEW TABS */}
        <div style={styles.viewTabsRow}>
          <button
            onClick={() => setViewMode("quad")}
            style={{
              ...styles.tabBtn,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              ...(viewMode === "quad" ? styles.tabBtnActive : {}),
            }}
          >
            <IconGrid size={13} /> 4-Camera Quad Grid
          </button>
          <button
            onClick={() => setViewMode("master")}
            style={{
              ...styles.tabBtn,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              ...(viewMode === "master" ? styles.tabBtnActive : {}),
            }}
          >
            <IconGlobe size={13} /> Master Junction View
          </button>
          {CAMERAS_LIST.map((c) => (
            <button
              key={c.id}
              onClick={() => setViewMode(c.lane)}
              style={{
                ...styles.tabBtn,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                ...(viewMode === c.lane ? styles.tabBtnActive : {}),
              }}
            >
              <IconCamera size={13} /> {c.name}
            </button>
          ))}
        </div>
      </section>

      {/* VIDEO STREAMS VIEWPORT */}
      {viewMode === "quad" ? (
        /* 4-CAMERA QUAD GRID */
        <section className="cockpit-lanes-grid" style={{ gap: 16 }}>
          {CAMERAS_LIST.map((c) => {
            const laneData = lanes.find((l) => l.lane_id === c.lane);
            return (
              <div key={c.id} style={styles.quadTile}>
                {/* TILE HEADER */}
                <div style={styles.quadTileHeader}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ ...styles.camDot, background: c.color }} />
                    <span style={{ fontSize: 12, fontWeight: 800, color: c.color }}>
                      {c.name}
                    </span>
                  </div>
                  <span
                    style={{
                      ...styles.quadSignal,
                      background: laneData?.signal_state === "GREEN" ? "var(--green-bg)" : "var(--red-bg)",
                      color: laneData?.signal_state === "GREEN" ? "var(--green-text)" : "var(--red-text)",
                      borderColor: laneData?.signal_state === "GREEN" ? "var(--green-border)" : "var(--red-border)",
                    }}
                  >
                    {laneData?.signal_state || "RED"}
                  </span>
                </div>

                {/* VIDEO WRAPPER */}
                <div style={styles.videoWrap}>
                  {isDemo ? (
                    <SimulatedCameraCanvas
                      laneId={c.lane}
                      camLabel={c.name}
                      vehicleCount={laneData?.vehicle_count ?? 8}
                      signalState={laneData?.signal_state || "RED"}
                      emergencyDetected={Boolean(laneData?.emergency_detected)}
                      accentColor={c.color}
                    />
                  ) : failedStreams[c.lane] ? (
                    <div style={styles.cameraUnavailable}>Camera stream unavailable</div>
                  ) : (
                    <img
                      src={`${apiUrl}/api/camera/stream?lane_id=${c.lane}&token=${session?.access_token}&k=${streamKey}`}
                      alt={c.name}
                      style={styles.streamImg}
                      onError={() => setFailedStreams((prev) => ({ ...prev, [c.lane]: true }))}
                    />
                  )}
                  <div style={styles.streamOverlayTop}>
                    <span style={{
                      ...styles.liveBadge,
                      color: isDemo ? "var(--text-accent)" : hasLiveFeed(c.lane) ? "var(--green-text)" : "var(--red-text)",
                      borderColor: isDemo ? "var(--border-tab)" : hasLiveFeed(c.lane) ? "var(--green-border)" : "var(--red-border)",
                      background: isDemo ? "var(--bg-pill)" : hasLiveFeed(c.lane) ? "var(--green-bg-alt)" : "var(--red-bg-alt)",
                    }}>
                      {!isDemo && <span style={{
                        ...styles.pulseDot,
                        background: hasLiveFeed(c.lane) ? "var(--green-text)" : "var(--red-text)",
                        boxShadow: "none",
                      }} />}
                      {isDemo ? "SIMULATION" : feedLabel(c.lane)}
                    </span>
                    <span style={styles.vehCountBadge}>
                      {laneData ? `${laneData.vehicle_count} veh` : "0 veh"}
                    </span>
                  </div>
                </div>

                {/* TILE FOOTER */}
                <div style={styles.quadTileFooter}>
                  <span style={{ color: "var(--text-muted-alt)", fontSize: 11 }}>ROI: {c.roi}</span>
                  <span style={{ fontWeight: 800, fontSize: 11, color: c.color }}>
                    Density: {laneData ? `${Number(laneData.density).toFixed(1)}%` : "0.0%"}
                  </span>
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        /* SINGLE FOCUS STREAM (MASTER OVERVIEW OR SELECTED LANE) */
        <section style={styles.singleStreamCard}>
          <div style={styles.videoWrapLarge}>
            {(() => {
              const focusCam = CAMERAS_LIST.find((c) => c.lane === viewMode);
              const focusLane = lanes.find((l) => l.lane_id === viewMode);
              if (isDemo) {
                return (
                  <SimulatedCameraCanvas
                    laneId={viewMode === "master" ? "northbound" : viewMode}
                    camLabel={focusCam?.name || "MASTER JUNCTION"}
                    vehicleCount={focusLane?.vehicle_count ?? 14}
                    signalState={focusLane?.signal_state || "GREEN"}
                    emergencyDetected={Boolean(focusLane?.emergency_detected)}
                    accentColor={focusCam?.color || "#71b8fa"}
                    isMaster={viewMode === "master"}
                  />
                );
              }
              if (failedStreams[viewMode]) {
                return <div style={styles.cameraUnavailable}>Camera stream unavailable</div>;
              }
              return (
                <img
                  src={`${apiUrl}/api/camera/stream?${viewMode === "master" ? "camera_id=master" : `lane_id=${viewMode}`}&token=${session?.access_token}&k=${streamKey}`}
                  alt="Focused Camera Feed"
                  style={styles.streamImg}
                  onError={() => setFailedStreams((prev) => ({ ...prev, [viewMode]: true }))}
                />
              );
            })()}
            <div style={styles.streamOverlayTop}>
              <span style={{
                ...styles.liveBadge,
                color: isDemo ? "var(--text-accent)" : (viewMode === "master" ? visionStatus?.streaming : hasLiveFeed(viewMode)) ? "var(--green-text)" : "var(--red-text)",
                borderColor: isDemo ? "var(--border-tab)" : (viewMode === "master" ? visionStatus?.streaming : hasLiveFeed(viewMode)) ? "var(--green-border)" : "var(--red-border)",
                background: isDemo ? "var(--bg-pill)" : (viewMode === "master" ? visionStatus?.streaming : hasLiveFeed(viewMode)) ? "var(--green-bg-alt)" : "var(--red-bg-alt)",
              }}>
                {!isDemo && <span style={{
                  ...styles.pulseDot,
                  background: (viewMode === "master" ? visionStatus?.streaming : hasLiveFeed(viewMode)) ? "var(--green-text)" : "var(--red-text)",
                  boxShadow: "none",
                }} />}
                {isDemo
                  ? "SIMULATION"
                  : viewMode === "master"
                    ? visionStatus?.streaming
                      ? Object.values(visionStatus?.source_types || {}).every((type) => type === "replay")
                        ? "VIDEO REPLAY"
                        : "CAMERA FEEDS"
                      : "NO FEEDS"
                    : feedLabel(viewMode)}
              </span>
              <span style={styles.vehCountBadge}>
                {viewMode === "master" ? "Master Junction Overview" : CAMERAS_LIST.find((c) => c.lane === viewMode)?.name}
              </span>
            </div>
          </div>
        </section>
      )}

      {/* VISION ENGINE CONTROLS & AI PERCEPTION CONFIGURATION */}
      <section style={styles.engineCard}>
        <div style={styles.engineHeader}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span
              style={{
                width: 40,
                height: 40,
                borderRadius: 10,
                background: "var(--bg-card-elevated)",
                border: "1px solid var(--border-elevated)",
                color: "var(--text-accent)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <IconCpu size={20} />
            </span>
            <div>
              <h3 style={styles.engineTitle}>AI Vision & Perception Engine</h3>
              <p style={styles.engineSubtitle}>YOLOv8 deep learning perception pipeline for multi-lane detection</p>
            </div>
          </div>

          <span
            style={{
              ...styles.engineStatusPill,
              background: visionStatus?.running ? "var(--green-bg-alt)" : "var(--red-bg-alt)",
              color: visionStatus?.running ? "var(--green-text)" : "var(--red-text)",
              borderColor: visionStatus?.running ? "var(--green-border-engine)" : "var(--red-border-engine)",
            }}
          >
            {visionStatus?.running ? `ONLINE (PID ${visionStatus.pid})` : "ENGINE STOPPED"}
          </span>
        </div>

        <div className="kpi-equal-grid">
          {CAMERAS_LIST.map((camera) => {
            const laneSource = laneSources[camera.lane];
            return (
              <div key={camera.id} style={{ ...styles.laneSourceCard, borderColor: `${camera.color}55` }}>
                <div style={styles.laneSourceHeader}>
                  <span style={{ ...styles.camDot, background: camera.color }} />
                  <div>
                    <strong style={{ color: camera.color, fontSize: 12 }}>{camera.name}</strong>
                    <div style={styles.laneSourceSub}>{camera.lane.toUpperCase()}</div>
                  </div>
                </div>

                <label style={styles.inputLabel}>Choose input for this camera</label>
                <select
                  value={laneSource.mode}
                  onChange={(event) => setLaneSourceField(camera.lane, "mode", event.target.value)}
                  style={styles.selectInput}
                  disabled={visionLoading}
                >
                  <option value="laptop">Connect computer / USB camera</option>
                  <option value="network">Connect mobile / IP camera (HTTP or RTSP)</option>
                  <option value="local">Add a video file</option>
                </select>

                {laneSource.mode === "laptop" && (
                  <select
                    value={laneSource.value}
                    onChange={(event) => setLaneSourceField(camera.lane, "value", event.target.value)}
                    style={styles.selectInput}
                    disabled={visionLoading}
                  >
                    <option value="0">Camera index 0</option>
                    <option value="1">Camera index 1</option>
                  </select>
                )}

                {laneSource.mode === "network" && (
                  <input
                    type="text"
                    placeholder="http://PHONE_IP:8080/video or rtsp://PHONE_IP:8554/live"
                    value={laneSource.value}
                    onChange={(event) => setLaneSourceField(camera.lane, "value", event.target.value)}
                    style={styles.textInput}
                    disabled={visionLoading}
                  />
                )}

                {laneSource.mode === "local" && (
                  <>
                    <label style={styles.inputLabel}>Video path already on this computer (optional)</label>
                    <input
                      type="text"
                      placeholder="/absolute/path/to/video.mp4"
                      value={laneSource.value}
                      onChange={(event) => setLaneSourceField(camera.lane, "value", event.target.value)}
                      style={styles.textInput}
                      disabled={visionLoading}
                    />
                    <label style={styles.inputLabel}>Or upload a video file for this camera</label>
                    <input
                      type="file"
                      accept="video/mp4,video/quicktime,video/x-msvideo,video/x-matroska,video/webm,.mkv,.m4v"
                      onChange={(event) => uploadLaneVideo(camera.lane, event.target.files?.[0])}
                      style={styles.fileInput}
                      disabled={visionLoading}
                    />
                  </>
                )}

                <div style={styles.laneSourceActions}>
                  <button
                    type="button"
                    onClick={() => saveLaneSource(camera.lane)}
                    style={styles.saveSourceBtn}
                    disabled={visionLoading}
                  >
                    Save Source
                  </button>
                  {laneSource.status && <span style={styles.sourceStatus}>{laneSource.status}</span>}
                </div>
              </div>
            );
          })}
        </div>

        <div style={styles.btnRow}>
          {!visionStatus?.running ? (
            <button
              disabled={visionLoading}
              onClick={handleApplySources}
              style={{ ...styles.startBtn, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}
            >
              <IconPlay size={13} /> {visionLoading ? "Starting Engines…" : "Start All Lane Cameras"}
            </button>
          ) : (
            <>
              <button
                disabled={visionLoading}
                onClick={handleStopVisionEngine}
                style={{ ...styles.stopBtn, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}
              >
                <IconStop size={13} /> {visionLoading ? "Stopping…" : "Stop Vision Engine"}
              </button>
              <button
                disabled={visionLoading}
                onClick={handleApplySources}
                style={{ ...styles.switchBtn, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8 }}
              >
                <IconRefresh size={13} /> {visionLoading ? "Applying…" : "Apply & Restart Lane Sources"}
              </button>
            </>
          )}
        </div>

        <div style={styles.classesBadgeRow}>
          <span style={styles.classBadge}>Class: Cars</span>
          <span style={styles.classBadge}>Class: Buses</span>
          <span style={styles.classBadge}>Class: Trucks</span>
          <span style={styles.classBadge}>Class: Motorcycles</span>
          <span style={{ ...styles.classBadge, borderColor: "var(--red-border)", color: "var(--red-text)", background: "var(--red-bg)" }}>
            Priority: Emergency Vehicles
          </span>
        </div>
      </section>
    </div>
  );
}

const styles = {
  container: {
    padding: "24px 32px 40px",
    display: "flex",
    flexDirection: "column",
    gap: 24,
  },
  topControlCard: {
    background: "var(--bg-card)",
    border: "1px solid var(--border-card)",
    borderRadius: 12,
    padding: "18px 22px",
    display: "flex",
    flexDirection: "column",
    gap: 16,
    boxShadow: "var(--shadow-card)",
  },
  topControlHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
  },
  eyebrow: {
    fontSize: 9,
    fontWeight: 800,
    color: "var(--text-accent)",
    letterSpacing: 1.2,
  },
  pageTitle: {
    margin: "3px 0 0",
    fontSize: 18,
    fontWeight: 800,
    color: "var(--text-strong)",
  },
  actionBtn: {
    padding: "7px 14px",
    borderRadius: 7,
    border: "1px solid var(--border-btn)",
    background: "var(--bg-action-btn)",
    color: "var(--text-btn-action)",
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
  },
  viewTabsRow: {
    display: "flex",
    gap: 8,
    flexWrap: "wrap",
  },
  tabBtn: {
    padding: "8px 14px",
    borderRadius: 8,
    border: "1px solid var(--border-tab)",
    background: "var(--bg-tab)",
    color: "var(--text-secondary-alt)",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
    transition: "all .15s ease",
  },
  tabBtnActive: {
    background: "var(--bg-tab-active)",
    color: "var(--text-tab-active)",
    borderColor: "var(--border-tab-active)",
    boxShadow: "var(--shadow-tab-active)",
  },
  quadGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 460px), 1fr))",
    gap: 18,
  },
  quadTile: {
    background: "var(--bg-card)",
    border: "1px solid var(--border-card)",
    borderRadius: 12,
    padding: "14px",
    display: "flex",
    flexDirection: "column",
    gap: 10,
    boxShadow: "var(--shadow-card)",
  },
  quadTileHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  camDot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
  },
  quadSignal: {
    padding: "3px 9px",
    borderRadius: 12,
    fontSize: 10,
    fontWeight: 800,
    border: "1px solid",
  },
  videoWrap: {
    position: "relative",
    width: "100%",
    aspectRatio: "16 / 9",
    borderRadius: 8,
    overflow: "hidden",
    background: "var(--bg-camera-frame)",
    border: "1px solid var(--border-subtle)",
  },
  singleStreamCard: {
    background: "var(--bg-card)",
    border: "1px solid var(--border-card)",
    borderRadius: 12,
    padding: "16px",
    boxShadow: "var(--shadow-card)",
  },
  videoWrapLarge: {
    position: "relative",
    width: "100%",
    aspectRatio: "16 / 9",
    maxHeight: 560,
    borderRadius: 10,
    overflow: "hidden",
    background: "var(--bg-camera-frame)",
    border: "1px solid var(--border-subtle)",
  },
  streamImg: {
    width: "100%",
    height: "100%",
    objectFit: "contain",
    display: "block",
  },
  cameraUnavailable: {
    display: "grid",
    placeItems: "center",
    width: "100%",
    height: "100%",
    color: "var(--text-muted)",
    fontSize: 13,
    background: "var(--bg-camera-frame)",
  },
  streamOverlayTop: {
    position: "absolute",
    top: 8,
    left: 8,
    right: 8,
    display: "flex",
    justifyContent: "space-between",
    pointerEvents: "none",
  },
  liveBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "4px 9px",
    borderRadius: 12,
    background: "rgba(18, 58, 50, 0.9)",
    border: "1px solid #287a67",
    color: "#55d99a",
    fontSize: 10,
    fontWeight: 800,
    backdropFilter: "blur(4px)",
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: "50%",
    background: "#55d99a",
    boxShadow: "0 0 6px #55d99a",
  },
  vehCountBadge: {
    padding: "4px 9px",
    borderRadius: 12,
    background: "rgba(10, 18, 32, 0.9)",
    border: "1px solid #25364e",
    color: "#b6c5d8",
    fontSize: 10,
    fontWeight: 700,
    backdropFilter: "blur(4px)",
  },
  quadTileFooter: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 4,
  },
  engineCard: {
    background: "var(--bg-card)",
    border: "1px solid var(--border-card)",
    borderRadius: 12,
    padding: "20px 24px",
    display: "flex",
    flexDirection: "column",
    gap: 18,
    boxShadow: "var(--shadow-card)",
  },
  engineHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
  },
  engineIcon: {
    fontSize: 26,
  },
  engineTitle: {
    margin: 0,
    fontSize: 17,
    fontWeight: 800,
    color: "var(--text-strong)",
  },
  engineSubtitle: {
    margin: "3px 0 0",
    fontSize: 11,
    color: "var(--text-muted-alt)",
  },
  engineStatusPill: {
    padding: "5px 12px",
    borderRadius: 16,
    fontSize: 11,
    fontWeight: 800,
    border: "1px solid",
  },
  engineGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 360px), 1fr))",
    gap: 20,
  },
  engineCol: {
    display: "flex",
    flexDirection: "column",
    gap: 10,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: 800,
    color: "var(--text-muted)",
  },
  selectInput: {
    padding: "10px 14px",
    borderRadius: 8,
    border: "1px solid var(--border-input)",
    background: "var(--bg-input)",
    color: "var(--text-strong)",
    fontSize: 13,
    outline: "none",
  },
  textInput: {
    boxSizing: "border-box",
    width: "100%",
    padding: "10px 14px",
    borderRadius: 8,
    border: "1px solid var(--border-input)",
    background: "var(--bg-input)",
    color: "var(--text-strong)",
    fontSize: 13,
    outline: "none",
  },
  laneSourceGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))",
    gap: 12,
  },
  laneSourceCard: {
    boxSizing: "border-box",
    display: "flex",
    flexDirection: "column",
    gap: 8,
    padding: 12,
    borderRadius: 10,
    border: "1px solid",
    background: "var(--bg-card-inner)",
  },
  laneSourceHeader: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  laneSourceSub: {
    marginTop: 2,
    fontSize: 9,
    color: "var(--text-muted-alt)",
  },
  fileInput: {
    width: "100%",
    color: "var(--text-link-soft)",
    fontSize: 11,
  },
  laneSourceActions: {
    display: "flex",
    flexDirection: "column",
    gap: 5,
  },
  saveSourceBtn: {
    width: "100%",
    padding: "8px",
    borderRadius: 7,
    border: "1px solid var(--border-btn-alt)",
    background: "var(--bg-save-source-btn)",
    color: "var(--text-btn-save)",
    fontWeight: 750,
    fontSize: 11,
    cursor: "pointer",
  },
  sourceStatus: {
    minHeight: 14,
    color: "var(--green-text)",
    fontSize: 10,
  },
  btnRow: {
    display: "flex",
    gap: 10,
    marginTop: 4,
  },
  startBtn: {
    flex: 1,
    padding: "12px",
    borderRadius: 8,
    border: 0,
    background: "#55d99a",
    color: "#08271e",
    fontWeight: 800,
    fontSize: 13,
    cursor: "pointer",
  },
  stopBtn: {
    flex: 1,
    padding: "12px",
    borderRadius: 8,
    border: 0,
    background: "#ff727a",
    color: "#3a1016",
    fontWeight: 800,
    fontSize: 13,
    cursor: "pointer",
  },
  switchBtn: {
    flex: 1,
    padding: "12px",
    borderRadius: 8,
    border: "1px solid var(--border-btn-alt)",
    background: "var(--bg-save-source-btn)",
    color: "var(--text-primary)",
    fontWeight: 700,
    fontSize: 13,
    cursor: "pointer",
  },
  metaBox: {
    background: "var(--bg-card-inner)",
    border: "1px solid var(--border-card-inner)",
    borderRadius: 8,
    padding: "12px 14px",
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  metaRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 11,
  },
  metaKey: {
    color: "var(--text-label)",
    fontWeight: 700,
  },
  metaVal: {
    color: "var(--text-body)",
    fontWeight: 700,
  },
  classesBadgeRow: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 4,
  },
  classBadge: {
    padding: "5px 10px",
    borderRadius: 14,
    background: "var(--bg-pill)",
    border: "1px solid var(--border-pill)",
    fontSize: 11,
    color: "var(--text-secondary)",
    fontWeight: 650,
  },
};
