import React, { useEffect, useState } from "react";

export default function CCTVWall({
  lanes = [],
  apiUrl,
  session,
  visionStatus,
  handleStartVisionEngine,
  handleStopVisionEngine,
  visionLoading,
}) {
  const [viewMode, setViewMode] = useState("quad"); // quad, master, northbound, southbound, eastbound, westbound
  const [streamKey, setStreamKey] = useState(Date.now());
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

  useEffect(() => {
    if (!apiUrl || !session?.access_token) return;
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

    handleStartVisionEngine(sources);
  };

  return (
    <div style={styles.container}>
      {/* CCTV TOP BAR WITH VIEW MODE CONTROLS */}
      <section style={styles.topControlCard}>
        <div style={styles.topControlHeader}>
          <div>
            <span style={styles.eyebrow}>SURVEILLANCE & MULTI-VIEW</span>
            <h3 style={styles.pageTitle}>Multi-Camera CCTV Operations Wall</h3>
          </div>
          <div style={{ display: "flex", gap: 10 }}>
            <button
              onClick={() => setStreamKey(Date.now())}
              style={styles.actionBtn}
              title="Refresh all video streams"
            >
              🔄 Refresh Streams
            </button>
            <a
              href={`${apiUrl}/api/camera/frame?lane_id=${viewMode === "quad" ? "master" : viewMode}&token=${session?.access_token}`}
              target="_blank"
              rel="noreferrer"
              style={{ ...styles.actionBtn, textDecoration: "none" }}
            >
              📸 High-Res Snapshot
            </a>
          </div>
        </div>

        {/* VIEW TABS */}
        <div style={styles.viewTabsRow}>
          <button
            onClick={() => setViewMode("quad")}
            style={{
              ...styles.tabBtn,
              ...(viewMode === "quad" ? styles.tabBtnActive : {}),
            }}
          >
            🔲 4-Camera Quad Grid
          </button>
          <button
            onClick={() => setViewMode("master")}
            style={{
              ...styles.tabBtn,
              ...(viewMode === "master" ? styles.tabBtnActive : {}),
            }}
          >
            🌐 Master Junction View
          </button>
          {CAMERAS_LIST.map((c) => (
            <button
              key={c.id}
              onClick={() => setViewMode(c.lane)}
              style={{
                ...styles.tabBtn,
                ...(viewMode === c.lane ? styles.tabBtnActive : {}),
              }}
            >
              📷 {c.name}
            </button>
          ))}
        </div>
      </section>

      {/* VIDEO STREAMS VIEWPORT */}
      {viewMode === "quad" ? (
        /* 4-CAMERA QUAD GRID */
        <section style={styles.quadGrid}>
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
                      background: laneData?.signal_state === "GREEN" ? "#102f27" : "#38171d",
                      color: laneData?.signal_state === "GREEN" ? "#55d99a" : "#ff727a",
                      borderColor: laneData?.signal_state === "GREEN" ? "#1f6e59" : "#782a36",
                    }}
                  >
                    {laneData?.signal_state || "RED"}
                  </span>
                </div>

                {/* VIDEO WRAPPER */}
                <div style={styles.videoWrap}>
                  <img
                    src={`${apiUrl}/api/camera/stream?lane_id=${c.lane}&token=${session?.access_token}&k=${streamKey}`}
                    alt={c.name}
                    style={styles.streamImg}
                  />
                  <div style={styles.streamOverlayTop}>
                    <span style={styles.liveBadge}>
                      <span style={styles.pulseDot} /> 20 FPS
                    </span>
                    <span style={styles.vehCountBadge}>
                      {laneData ? `${laneData.vehicle_count} veh` : "0 veh"}
                    </span>
                  </div>
                </div>

                {/* TILE FOOTER */}
                <div style={styles.quadTileFooter}>
                  <span style={{ color: "#7790b0", fontSize: 11 }}>ROI: {c.roi}</span>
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
            <img
              src={`${apiUrl}/api/camera/stream?${viewMode === "master" ? "camera_id=master" : `lane_id=${viewMode}`}&token=${session?.access_token}&k=${streamKey}`}
              alt="Focused Camera Feed"
              style={styles.streamImg}
            />
            <div style={styles.streamOverlayTop}>
              <span style={styles.liveBadge}>
                <span style={styles.pulseDot} /> LIVE STREAMING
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
            <span style={styles.engineIcon}>🧠</span>
            <div>
              <h3 style={styles.engineTitle}>AI Vision & Perception Engine</h3>
              <p style={styles.engineSubtitle}>YOLOv8 deep learning perception pipeline for multi-lane detection</p>
            </div>
          </div>

          <span
            style={{
              ...styles.engineStatusPill,
              background: visionStatus?.running ? "#0d241d" : "#241217",
              color: visionStatus?.running ? "#55d99a" : "#ff727a",
              borderColor: visionStatus?.running ? "#1e5244" : "#592b34",
            }}
          >
            {visionStatus?.running ? `ONLINE (PID ${visionStatus.pid})` : "ENGINE STOPPED"}
          </span>
        </div>

        <div style={styles.laneSourceGrid}>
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
            <button disabled={visionLoading} onClick={handleApplySources} style={styles.startBtn}>
              {visionLoading ? "Starting Engines…" : "▶ Start All Lane Cameras"}
            </button>
          ) : (
            <>
              <button disabled={visionLoading} onClick={handleStopVisionEngine} style={styles.stopBtn}>
                {visionLoading ? "Stopping…" : "⏹ Stop Vision Engine"}
              </button>
              <button disabled={visionLoading} onClick={handleApplySources} style={styles.switchBtn}>
                {visionLoading ? "Applying…" : "🔄 Apply & Restart Lane Sources"}
              </button>
            </>
          )}
        </div>

        <div style={styles.classesBadgeRow}>
          <span style={styles.classBadge}>🚗 Cars</span>
          <span style={styles.classBadge}>🚌 Buses</span>
          <span style={styles.classBadge}>🚚 Trucks</span>
          <span style={styles.classBadge}>🏍️ Motorcycles</span>
          <span style={{ ...styles.classBadge, borderColor: "#ff727a", color: "#ff9ea5" }}>
            🚑 Emergency (Priority)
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
    background: "#0c1728",
    border: "1px solid #1c2e47",
    borderRadius: 12,
    padding: "18px 22px",
    display: "flex",
    flexDirection: "column",
    gap: 16,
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
    color: "#71b8fa",
    letterSpacing: 1.2,
  },
  pageTitle: {
    margin: "3px 0 0",
    fontSize: 18,
    fontWeight: 800,
    color: "#ffffff",
  },
  actionBtn: {
    padding: "7px 14px",
    borderRadius: 7,
    border: "1px solid #2d415e",
    background: "#162842",
    color: "#d0e1f7",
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
    border: "1px solid #22344d",
    background: "#101d30",
    color: "#8fa8c9",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
    transition: "all .15s ease",
  },
  tabBtnActive: {
    background: "#223d66",
    color: "#ffffff",
    borderColor: "#4a7ab8",
    boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
  },
  quadGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 460px), 1fr))",
    gap: 18,
  },
  quadTile: {
    background: "#0c1728",
    border: "1px solid #1c2e47",
    borderRadius: 12,
    padding: "14px",
    display: "flex",
    flexDirection: "column",
    gap: 10,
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
    background: "#050b14",
    border: "1px solid #1a2a40",
  },
  singleStreamCard: {
    background: "#0c1728",
    border: "1px solid #1c2e47",
    borderRadius: 12,
    padding: "16px",
  },
  videoWrapLarge: {
    position: "relative",
    width: "100%",
    aspectRatio: "16 / 9",
    maxHeight: 560,
    borderRadius: 10,
    overflow: "hidden",
    background: "#050b14",
    border: "1px solid #1a2a40",
  },
  streamImg: {
    width: "100%",
    height: "100%",
    objectFit: "contain",
    display: "block",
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
    background: "#0c1728",
    border: "1px solid #1c2e47",
    borderRadius: 12,
    padding: "20px 24px",
    display: "flex",
    flexDirection: "column",
    gap: 18,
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
    color: "#ffffff",
  },
  engineSubtitle: {
    margin: "3px 0 0",
    fontSize: 11,
    color: "#7790b0",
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
    color: "#7e97b8",
  },
  selectInput: {
    padding: "10px 14px",
    borderRadius: 8,
    border: "1px solid #283d5a",
    background: "#121f33",
    color: "#ffffff",
    fontSize: 13,
    outline: "none",
  },
  textInput: {
    boxSizing: "border-box",
    width: "100%",
    padding: "10px 14px",
    borderRadius: 8,
    border: "1px solid #283d5a",
    background: "#121f33",
    color: "#ffffff",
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
    background: "#101d30",
  },
  laneSourceHeader: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  laneSourceSub: {
    marginTop: 2,
    fontSize: 9,
    color: "#7790b0",
  },
  fileInput: {
    width: "100%",
    color: "#a4c2e6",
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
    border: "1px solid #334e73",
    background: "#182c47",
    color: "#d9e7f7",
    fontWeight: 750,
    fontSize: 11,
    cursor: "pointer",
  },
  sourceStatus: {
    minHeight: 14,
    color: "#55d99a",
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
    border: "1px solid #334e73",
    background: "#182c47",
    color: "#e2ecf8",
    fontWeight: 700,
    fontSize: 13,
    cursor: "pointer",
  },
  metaBox: {
    background: "#101d30",
    border: "1px solid #1e314d",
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
    color: "#6b83a2",
    fontWeight: 700,
  },
  metaVal: {
    color: "#d0deed",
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
    background: "#101d30",
    border: "1px solid #203550",
    fontSize: 11,
    color: "#9ab2d0",
    fontWeight: 650,
  },
};
