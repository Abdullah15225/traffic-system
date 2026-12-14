import React, { useState } from "react";
import IntersectionMap from "../components/IntersectionMap.jsx";
import SimulatedCameraCanvas from "../components/SimulatedCameraCanvas.jsx";
import {
  IconActivity,
  IconCar,
  IconCompass,
  IconCpu,
  IconRefresh,
  IconTrafficSignal,
} from "../components/Icons.jsx";

export default function LiveOperations({
  lanes = [],
  apiUrl,
  session,
  sendControl,
  busyLane,
  streamKey,
  isDemo = false,
  phaseRemaining,
  visionStatus,
}) {
  const [failedCams, setFailedCams] = useState({});

  const CAMERAS_META = {
    northbound: { camId: "CAM-01 · NORTH", color: "#ffb43c" },
    southbound: { camId: "CAM-02 · SOUTH", color: "#3296ff" },
    eastbound: { camId: "CAM-03 · EAST", color: "#50f078" },
    westbound: { camId: "CAM-04 · WEST", color: "#f050b4" },
  };

  const signalColors = {
    GREEN: { text: "var(--green-text)", bg: "var(--green-bg)", border: "var(--green-border)" },
    YELLOW: { text: "var(--yellow-text)", bg: "var(--yellow-bg)", border: "var(--yellow-border)" },
    RED: { text: "var(--red-text)", bg: "var(--red-bg)", border: "var(--red-border)" },
  };

  const densityColors = {
    LOW: "var(--green-text)",
    MEDIUM: "var(--text-accent-alt)",
    HIGH: "var(--yellow-text)",
    CRITICAL: "var(--red-text)",
  };

  const totalVehicles = lanes.reduce((sum, l) => sum + (l.vehicle_count || 0), 0);
  const avgDensity =
    lanes.length > 0
      ? (lanes.reduce((sum, l) => sum + (Number(l.density) || 0), 0) / lanes.length).toFixed(1)
      : "0.0";
  const activeGreenLane = lanes.find((l) => l.signal_state === "GREEN");
  const hasManualOverride = lanes.some((l) => l.control_mode === "MANUAL_OVERRIDE");
  const hasLiveFeed = (laneId) => (
    Array.isArray(visionStatus?.streaming_lanes)
      ? visionStatus.streaming_lanes.includes(laneId)
      : Boolean(visionStatus?.streaming)
  );
  const feedLabel = (laneId) => {
    if (!hasLiveFeed(laneId)) return "NO FEED";
    return visionStatus?.source_types?.[laneId] === "replay" ? "VIDEO REPLAY" : "LIVE FEED";
  };

  return (
    <div style={styles.container}>
      {/* COMPACT KPI METRICS STRIP */}
      <section className="kpi-equal-grid">
        <div style={styles.kpiCard}>
          <div style={styles.kpiIconWrap}>
            <IconCar size={18} />
          </div>
          <div style={styles.kpiMeta}>
            <span style={styles.kpiLabel}>ACTIVE VEHICLES</span>
            <div style={styles.kpiValueRow}>
              <span className="tabular-nums" style={styles.kpiValue}>{totalVehicles}</span>
              <span style={styles.kpiSub}>4 lanes</span>
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiIconWrap}>
            <IconActivity size={18} />
          </div>
          <div style={styles.kpiMeta}>
            <span style={styles.kpiLabel}>AVG JUNCTION DENSITY</span>
            <div style={styles.kpiValueRow}>
              <span className="tabular-nums" style={styles.kpiValue}>{avgDensity}%</span>
              <span style={{ ...styles.kpiBadge, color: Number(avgDensity) > 50 ? "var(--red-text)" : "var(--green-text)" }}>
                {Number(avgDensity) > 75 ? "CRITICAL" : Number(avgDensity) > 40 ? "MODERATE" : "OPTIMAL"}
              </span>
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiIconWrap}>
            <IconTrafficSignal size={18} />
          </div>
          <div style={styles.kpiMeta}>
            <span style={styles.kpiLabel}>ACTIVE GREEN PHASE</span>
            <div style={styles.kpiValueRow}>
              <span style={{ ...styles.kpiValue, fontSize: 15, color: "var(--green-text)" }}>
                {activeGreenLane ? activeGreenLane.lane_id.toUpperCase() : "CLEARANCE"}
              </span>
              <span className="tabular-nums" style={styles.kpiSub}>
                {activeGreenLane ? `${activeGreenLane.green_time_seconds}s` : "Transition"}
              </span>
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiIconWrap}>
            <IconCpu size={18} />
          </div>
          <div style={styles.kpiMeta}>
            <span style={styles.kpiLabel}>CONTROL MODE</span>
            <div style={styles.kpiValueRow}>
              <span style={{ ...styles.kpiValue, fontSize: 15 }}>
                {hasManualOverride ? "MANUAL OVERRIDE" : "AI ADAPTIVE"}
              </span>
              <span style={{ ...styles.kpiBadge, color: "var(--text-accent)" }}>YOLOv8</span>
            </div>
          </div>
        </div>
      </section>

      {/* ZERO-SCROLL TACTICAL COCKPIT: RADAR LEFT + 2x2 APPROACH CAMERAS RIGHT */}
      <div className="tactical-cockpit-grid">
        {/* LEFT COCKPIT COLUMN: RADAR + PHASE SUMMARY STRIP */}
        <div style={styles.cockpitLeft}>
          <IntersectionMap
            lanes={lanes}
            phaseRemaining={phaseRemaining}
            onQuickOverride={(laneId, nextState) =>
              sendControl(
                "/api/manual-override",
                {
                  intersection_id: "demo-junction",
                  lane_id: laneId,
                  signal_state: nextState,
                },
                `demo-junction:${laneId}`
              )
            }
          />

          <div style={styles.phaseSummaryCard}>
            <div style={styles.phaseSummaryHead}>
              <div>
                <span style={styles.eyebrow}>CORRIDOR PHASE MATRIX</span>
                <div style={styles.phaseSummaryTitle}>Real-Time Signal Interlock</div>
              </div>
              <button
                onClick={() =>
                  sendControl(
                    "/api/release-override",
                    { intersection_id: "demo-junction" },
                    "global"
                  )
                }
                style={styles.globalAiBtn}
              >
                <IconRefresh size={12} /> Resume AI Control
              </button>
            </div>
            <div style={styles.phaseMiniGrid}>
              {lanes.map((lane) => {
                const sig = signalColors[lane.signal_state] || signalColors.RED;
                return (
                  <div key={lane.lane_id} style={styles.phaseMiniTile}>
                    <span style={styles.phaseMiniName}>{lane.lane_id.slice(0, 5).toUpperCase()}</span>
                    <span
                      style={{
                        ...styles.phaseMiniState,
                        color: sig.text,
                        background: sig.bg,
                        borderColor: sig.border,
                      }}
                    >
                      {lane.signal_state}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* RIGHT COCKPIT COLUMN: 2x2 APPROACH CAMERA & OVERRIDE GRID */}
        <section style={styles.cockpitRight}>
          <div style={styles.sectionHeader}>
            <div>
              <span style={styles.eyebrow}>APPROACH CORRIDORS</span>
              <h3 style={styles.sectionTitle}>Live Feeds & Signal Override</h3>
            </div>
            <span style={styles.sectionBadge}>4 CAMERAS · 2×2 GRID</span>
          </div>

          <div className="cockpit-lanes-grid">
            {lanes.map((lane) => {
              const meta = CAMERAS_META[lane.lane_id] || { camId: "CAM", color: "#71b8fa" };
              const sig = signalColors[lane.signal_state] || signalColors.RED;
              const isBusy = busyLane === `demo-junction:${lane.lane_id}`;

              return (
                <article key={lane.lane_id} style={styles.laneCard}>
                  {/* COMPACT LANE HEADER */}
                  <div style={styles.laneHeader}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <span
                        style={{
                          width: 26,
                          height: 26,
                          borderRadius: 7,
                          background: "var(--bg-card-elevated)",
                          border: "1px solid var(--border-elevated)",
                          color: meta.color,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                        }}
                      >
                        <IconCompass direction={lane.lane_id} size={13} />
                      </span>
                      <div style={{ minWidth: 0 }}>
                        <span style={{ fontSize: 9, fontWeight: 750, color: meta.color, letterSpacing: 0.7, display: "block" }}>
                          {meta.camId}
                        </span>
                        <h4 style={styles.laneName}>{lane.lane_id.toUpperCase()}</h4>
                      </div>
                    </div>

                    <span
                      style={{
                        ...styles.signalBadge,
                        color: sig.text,
                        background: sig.bg,
                        borderColor: sig.border,
                        boxShadow: lane.signal_state === "GREEN" ? "0 0 8px rgba(85,217,154,0.25)" : "none",
                      }}
                    >
                      <span style={{ ...styles.signalDot, background: sig.text }} />
                      {lane.signal_state}
                    </span>
                  </div>

                  {/* DEDICATED LIVE CAMERA FEED */}
                  <div style={styles.laneCamWrap}>
                    {isDemo ? (
                      <SimulatedCameraCanvas
                        laneId={lane.lane_id}
                        camLabel={meta.camId}
                        vehicleCount={lane.vehicle_count}
                        signalState={lane.signal_state}
                        emergencyDetected={Boolean(lane.emergency_detected)}
                        accentColor={meta.color}
                      />
                    ) : failedCams[lane.lane_id] ? (
                      <div style={styles.cameraUnavailable}>Camera stream unavailable</div>
                    ) : (
                      <img
                        src={`${apiUrl}/api/camera/stream?lane_id=${lane.lane_id}&token=${session?.access_token}&k=${streamKey}`}
                        alt={`Camera Feed ${lane.lane_id}`}
                        style={styles.laneCamImg}
                        onError={() => setFailedCams((prev) => ({ ...prev, [lane.lane_id]: true }))}
                      />
                    )}
                    <div style={styles.laneCamOverlayTop}>
                      <span style={{
                        ...styles.laneCamPill,
                        color: isDemo ? "var(--text-accent)" : hasLiveFeed(lane.lane_id) ? "var(--green-text)" : "var(--red-text)",
                        borderColor: isDemo ? "var(--border-tab)" : hasLiveFeed(lane.lane_id) ? "var(--green-border)" : "var(--red-border)",
                        background: isDemo ? "var(--bg-pill)" : hasLiveFeed(lane.lane_id) ? "var(--green-bg-alt)" : "var(--red-bg-alt)",
                      }}>
                        {!isDemo && <span style={{
                          ...styles.pulseDot,
                          background: hasLiveFeed(lane.lane_id) ? "var(--green-text)" : "var(--red-text)",
                          boxShadow: "none",
                        }} />}
                        {isDemo ? "SIMULATION" : feedLabel(lane.lane_id)}
                      </span>
                      <span className="tabular-nums" style={styles.laneCamVehPill}>
                        {lane.vehicle_count} veh · {Number(lane.density).toFixed(0)}%
                      </span>
                    </div>
                  </div>

                  {/* COMPACT METRICS + PROGRESS BAR */}
                  <div style={styles.compactMetricRow}>
                    <span className="tabular-nums" style={styles.compactMetricLeft}>
                      <strong>{lane.vehicle_count}</strong> queued ·{" "}
                      <strong style={{ color: densityColors[lane.density_level] || "var(--text-strong)" }}>
                        {Number(lane.density).toFixed(1)}%
                      </strong>{" "}
                      ({lane.density_level})
                    </span>
                    <span className="tabular-nums" style={styles.compactMetricRight}>
                      {lane.green_time_seconds}s · {lane.control_mode === "MANUAL_OVERRIDE" ? "MANUAL" : "AI"}
                    </span>
                  </div>

                  <div style={styles.progressBarBg}>
                    <div
                      style={{
                        ...styles.progressBarFill,
                        width: `${Math.min(100, Math.max(0, lane.density))}%`,
                        background: densityColors[lane.density_level] || "#55d99a",
                      }}
                    />
                  </div>

                  {/* SINGLE-ROW ACTION OVERRIDE BUTTONS */}
                  <div style={styles.overrideActions}>
                    <button
                      disabled={isBusy}
                      onClick={() =>
                        sendControl(
                          "/api/manual-override",
                          {
                            intersection_id: "demo-junction",
                            lane_id: lane.lane_id,
                            signal_state: "GREEN",
                          },
                          `demo-junction:${lane.lane_id}`
                        )
                      }
                      style={styles.forceGreenBtn}
                    >
                      Force GREEN
                    </button>
                    <button
                      disabled={isBusy}
                      onClick={() =>
                        sendControl(
                          "/api/manual-override",
                          {
                            intersection_id: "demo-junction",
                            lane_id: lane.lane_id,
                            signal_state: "RED",
                          },
                          `demo-junction:${lane.lane_id}`
                        )
                      }
                      style={styles.forceRedBtn}
                    >
                      Force RED
                    </button>
                    <button
                      disabled={isBusy}
                      onClick={() =>
                        sendControl(
                          "/api/release-override",
                          { intersection_id: "demo-junction" },
                          `demo-junction:${lane.lane_id}`
                        )
                      }
                      title="Resume AI Adaptive Mode"
                      style={styles.resumeAiBtn}
                    >
                      AI
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}

const styles = {
  container: {
    flex: 1,
    boxSizing: "border-box",
    padding: "16px 24px 20px",
    display: "flex",
    flexDirection: "column",
    gap: 14,
    minHeight: 0,
  },
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
    gap: 12,
  },
  kpiCard: {
    padding: "11px 14px",
    background: "var(--bg-card)",
    border: "1px solid var(--border-card)",
    borderRadius: 10,
    display: "flex",
    alignItems: "center",
    gap: 12,
    boxShadow: "var(--shadow-card)",
  },
  kpiIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 9,
    background: "var(--bg-card-elevated)",
    border: "1px solid var(--border-elevated)",
    color: "var(--text-accent)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  kpiMeta: {
    minWidth: 0,
  },
  kpiLabel: {
    display: "block",
    fontSize: 9,
    fontWeight: 750,
    color: "var(--text-label-alt)",
    letterSpacing: 0.7,
  },
  kpiValueRow: {
    display: "flex",
    alignItems: "baseline",
    gap: 7,
    marginTop: 2,
    flexWrap: "wrap",
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: 800,
    color: "var(--text-strong)",
  },
  kpiSub: {
    fontSize: 11,
    color: "var(--text-sub)",
  },
  kpiBadge: {
    fontSize: 9.5,
    fontWeight: 800,
  },
  cockpitLeft: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    minWidth: 0,
    height: "100%",
  },
  cockpitRight: {
    display: "flex",
    flexDirection: "column",
    gap: 12,
    minWidth: 0,
    height: "100%",
  },
  phaseSummaryCard: {
    background: "var(--bg-card)",
    border: "1px solid var(--border-card)",
    borderRadius: 12,
    padding: "12px 16px",
    display: "flex",
    flexDirection: "column",
    gap: 10,
    boxShadow: "var(--shadow-card)",
  },
  phaseSummaryHead: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  phaseSummaryTitle: {
    fontSize: 13,
    fontWeight: 750,
    color: "var(--text-strong)",
    marginTop: 2,
  },
  globalAiBtn: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "6px 11px",
    borderRadius: 7,
    border: "1px solid var(--green-border-btn)",
    background: "var(--green-bg-btn)",
    color: "var(--green-text)",
    fontSize: 11,
    fontWeight: 750,
    cursor: "pointer",
  },
  phaseMiniGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
    gap: 8,
  },
  phaseMiniTile: {
    background: "var(--bg-card-inner)",
    border: "1px solid var(--border-card-inner)",
    borderRadius: 8,
    padding: "7px 8px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 4,
  },
  phaseMiniName: {
    fontSize: 9,
    fontWeight: 750,
    color: "var(--text-muted)",
    letterSpacing: 0.6,
  },
  phaseMiniState: {
    padding: "2px 7px",
    borderRadius: 999,
    border: "1px solid",
    fontSize: 9.5,
    fontWeight: 800,
  },
  eyebrow: {
    fontSize: 9,
    fontWeight: 800,
    color: "var(--text-accent)",
    letterSpacing: 1.1,
    display: "block",
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: "50%",
    background: "#55d99a",
    boxShadow: "0 0 6px #55d99a",
  },
  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  sectionTitle: {
    margin: "2px 0 0",
    fontSize: 15,
    fontWeight: 800,
    color: "var(--text-strong)",
  },
  sectionBadge: {
    fontSize: 10,
    fontWeight: 750,
    color: "var(--text-accent-alt)",
    background: "var(--bg-section-badge)",
    padding: "4px 10px",
    borderRadius: 999,
    border: "1px solid var(--border-section-badge)",
  },
  laneCard: {
    background: "var(--bg-card)",
    border: "1px solid var(--border-card)",
    borderRadius: 11,
    padding: "11px 12px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    gap: 8,
    boxShadow: "var(--shadow-card)",
    minWidth: 0,
    height: "100%",
    boxSizing: "border-box",
  },
  laneHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  laneName: {
    margin: 0,
    fontSize: 13,
    fontWeight: 800,
    color: "var(--text-strong)",
    lineHeight: 1.2,
  },
  signalBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    padding: "3px 8px",
    borderRadius: 999,
    fontSize: 10,
    fontWeight: 800,
    border: "1px solid",
    flexShrink: 0,
  },
  signalDot: {
    width: 6,
    height: 6,
    borderRadius: "50%",
  },
  laneCamWrap: {
    position: "relative",
    width: "100%",
    aspectRatio: "16 / 9",
    borderRadius: 7,
    overflow: "hidden",
    background: "var(--bg-camera-frame)",
    border: "1px solid var(--border-subtle)",
  },
  laneCamImg: {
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
    fontSize: 12,
    background: "var(--bg-camera-frame)",
  },
  laneCamOverlayTop: {
    position: "absolute",
    top: 5,
    left: 5,
    right: 5,
    display: "flex",
    justifyContent: "space-between",
    pointerEvents: "none",
  },
  laneCamPill: {
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    padding: "2px 6px",
    borderRadius: 8,
    background: "rgba(18, 58, 50, 0.9)",
    border: "1px solid #287a67",
    color: "#55d99a",
    fontSize: 8.5,
    fontWeight: 800,
    backdropFilter: "blur(4px)",
  },
  laneCamVehPill: {
    padding: "2px 6px",
    borderRadius: 8,
    background: "rgba(10, 18, 32, 0.9)",
    border: "1px solid #25364e",
    color: "#b6c5d8",
    fontSize: 9,
    fontWeight: 700,
    backdropFilter: "blur(4px)",
  },
  compactMetricRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 6,
    fontSize: 10.5,
    color: "var(--text-muted)",
  },
  compactMetricLeft: {
    color: "var(--text-body)",
  },
  compactMetricRight: {
    color: "var(--text-muted)",
    fontSize: 10,
    fontWeight: 650,
  },
  progressBarBg: {
    height: 5,
    background: "var(--bg-track)",
    borderRadius: 999,
    overflow: "hidden",
  },
  progressBarFill: {
    height: "100%",
    borderRadius: 999,
    transition: "width .3s ease",
  },
  overrideActions: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr auto",
    gap: 6,
    marginTop: 2,
  },
  forceGreenBtn: {
    padding: "6px 6px",
    border: "1px solid var(--green-border-btn)",
    borderRadius: 6,
    color: "var(--green-text)",
    background: "var(--green-bg-btn)",
    fontWeight: 750,
    fontSize: 10.5,
    cursor: "pointer",
  },
  forceRedBtn: {
    padding: "6px 6px",
    border: "1px solid var(--red-border)",
    borderRadius: 6,
    color: "var(--red-text)",
    background: "var(--red-bg)",
    fontWeight: 750,
    fontSize: 10.5,
    cursor: "pointer",
  },
  resumeAiBtn: {
    padding: "6px 10px",
    border: "1px solid var(--border-resume-ai)",
    borderRadius: 6,
    color: "var(--text-resume-ai)",
    background: "transparent",
    fontWeight: 750,
    fontSize: 10.5,
    cursor: "pointer",
  },
};
