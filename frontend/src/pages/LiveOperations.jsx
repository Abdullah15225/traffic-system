import React, { useState } from "react";
import IntersectionMap from "../components/IntersectionMap.jsx";

export default function LiveOperations({
  lanes = [],
  apiUrl,
  session,
  sendControl,
  busyLane,
  streamKey,
}) {
  const CAMERAS_META = {
    northbound: { camId: "CAM-01 [NORTH]", color: "#ffb43c", icon: "⬆️" },
    southbound: { camId: "CAM-02 [SOUTH]", color: "#3296ff", icon: "⬇️" },
    eastbound: { camId: "CAM-03 [EAST]", color: "#50f078", icon: "➡️" },
    westbound: { camId: "CAM-04 [WEST]", color: "#f050b4", icon: "⬅️" },
  };

  const signalColors = {
    GREEN: { text: "#55d99a", bg: "#102f27", border: "#1f6e59" },
    YELLOW: { text: "#f0bd61", bg: "#362c16", border: "#755e2d" },
    RED: { text: "#ff727a", bg: "#38171d", border: "#782a36" },
  };

  const densityColors = {
    LOW: "#55d99a",
    MEDIUM: "#65b7ff",
    HIGH: "#f0bd61",
    CRITICAL: "#ff727a",
  };

  const totalVehicles = lanes.reduce((sum, l) => sum + (l.vehicle_count || 0), 0);
  const avgDensity =
    lanes.length > 0
      ? (lanes.reduce((sum, l) => sum + (Number(l.density) || 0), 0) / lanes.length).toFixed(1)
      : "0.0";
  const activeGreenLane = lanes.find((l) => l.signal_state === "GREEN");

  return (
    <div style={styles.container}>
      {/* KPI METRICS STRIP */}
      <section style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <div style={styles.kpiIconWrap}>🚗</div>
          <div>
            <span style={styles.kpiLabel}>TOTAL ACTIVE VEHICLES</span>
            <div style={styles.kpiValueRow}>
              <span style={styles.kpiValue}>{totalVehicles}</span>
              <span style={styles.kpiSub}>across 4 lanes</span>
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiIconWrap}>📊</div>
          <div>
            <span style={styles.kpiLabel}>AVG JUNCTION DENSITY</span>
            <div style={styles.kpiValueRow}>
              <span style={styles.kpiValue}>{avgDensity}%</span>
              <span style={{ ...styles.kpiBadge, color: Number(avgDensity) > 50 ? "#ff727a" : "#55d99a" }}>
                {Number(avgDensity) > 75 ? "CRITICAL" : Number(avgDensity) > 40 ? "MODERATE" : "OPTIMAL"}
              </span>
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiIconWrap}>🚦</div>
          <div>
            <span style={styles.kpiLabel}>ACTIVE GREEN PHASE</span>
            <div style={styles.kpiValueRow}>
              <span style={{ ...styles.kpiValue, fontSize: 16, color: "#55d99a" }}>
                {activeGreenLane ? activeGreenLane.lane_id.toUpperCase() : "CLEARANCE"}
              </span>
              <span style={styles.kpiSub}>
                {activeGreenLane ? `${activeGreenLane.green_time_seconds}s target` : "Transition"}
              </span>
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <div style={styles.kpiIconWrap}>🧠</div>
          <div>
            <span style={styles.kpiLabel}>SIGNAL CONTROL MODE</span>
            <div style={styles.kpiValueRow}>
              <span style={styles.kpiValue}>AI ADAPTIVE</span>
              <span style={{ ...styles.kpiBadge, color: "#71b8fa" }}>YOLOv8</span>
            </div>
          </div>
        </div>
      </section>

      <IntersectionMap lanes={lanes} />

      {/* 4 INDIVIDUAL LANE CARDS WITH DEDICATED LIVE CAMERAS ABOVE EACH */}
      <section style={styles.lanesSection}>
        <div style={styles.sectionHeader}>
          <div>
            <span style={styles.eyebrow}>APPROACH CORRIDORS</span>
            <h3 style={styles.sectionTitle}>Individual Lane Monitoring & Signal Override</h3>
          </div>
          <span style={styles.sectionBadge}>4 ACTIVE LANES · 4 DEDICATED CAMERAS</span>
        </div>

        <div style={styles.lanesGrid}>
          {lanes.map((lane) => {
            const meta = CAMERAS_META[lane.lane_id] || { camId: "CAM", color: "#71b8fa", icon: "🚗" };
            const sig = signalColors[lane.signal_state] || signalColors["RED"];
            const isBusy = busyLane === `demo-junction:${lane.lane_id}`;

            return (
              <article key={lane.lane_id} style={styles.laneCard}>
                {/* LANE HEADER */}
                <div style={styles.laneHeader}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 18 }}>{meta.icon}</span>
                    <div>
                      <span style={{ fontSize: 10, fontWeight: 800, color: meta.color, letterSpacing: 0.8 }}>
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
                      boxShadow: lane.signal_state === "GREEN" ? "0 0 10px rgba(85,217,154,0.3)" : "none",
                    }}
                  >
                    <span style={{ ...styles.signalDot, background: sig.text }} />
                    {lane.signal_state}
                  </span>
                </div>

                {/* DEDICATED LIVE CAMERA FEED EMBEDDED ABOVE THIS LANE */}
                <div style={styles.laneCamWrap}>
                  <img
                    src={`${apiUrl}/api/camera/stream?lane_id=${lane.lane_id}&token=${session?.access_token}&k=${streamKey}`}
                    alt={`Camera Feed ${lane.lane_id}`}
                    style={styles.laneCamImg}
                  />
                  <div style={styles.laneCamOverlayTop}>
                    <span style={styles.laneCamPill}>
                      <span style={styles.pulseDot} /> {meta.camId}
                    </span>
                    <span style={styles.laneCamVehPill}>
                      {lane.vehicle_count} veh
                    </span>
                  </div>
                </div>

                {/* METRICS ROW */}
                <div style={styles.metricRow}>
                  <div>
                    <span style={styles.metricVal}>{lane.vehicle_count}</span>
                    <span style={styles.metricLbl}>vehicles queued</span>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <span style={{ ...styles.metricVal, color: densityColors[lane.density_level] || "#ffffff" }}>
                      {Number(lane.density).toFixed(1)}%
                    </span>
                    <span style={styles.metricLbl}>density ({lane.density_level})</span>
                  </div>
                </div>

                {/* DENSITY PROGRESS BAR */}
                <div style={styles.progressBarBg}>
                  <div
                    style={{
                      ...styles.progressBarFill,
                      width: `${Math.min(100, Math.max(0, lane.density))}%`,
                      background: densityColors[lane.density_level] || "#55d99a",
                    }}
                  />
                </div>

                {/* TIMING INFO */}
                <div style={styles.timingMetaRow}>
                  <span>Target Green: <strong>{lane.green_time_seconds}s</strong></span>
                  <span>Capacity: <strong>{lane.capacity}</strong></span>
                  <span>Mode: <strong>{lane.control_mode}</strong></span>
                </div>

                {/* ACTION OVERRIDE BUTTONS */}
                <div style={styles.overrideActions}>
                  <button
                    disabled={isBusy}
                    onClick={() =>
                      sendControl("/api/manual-override", {
                        intersection_id: "demo-junction",
                        lane_id: lane.lane_id,
                        signal_state: "GREEN",
                      }, `demo-junction:${lane.lane_id}`)
                    }
                    style={styles.forceGreenBtn}
                  >
                    Force GREEN
                  </button>
                  <button
                    disabled={isBusy}
                    onClick={() =>
                      sendControl("/api/manual-override", {
                        intersection_id: "demo-junction",
                        lane_id: lane.lane_id,
                        signal_state: "RED",
                      }, `demo-junction:${lane.lane_id}`)
                    }
                    style={styles.forceRedBtn}
                  >
                    Force RED
                  </button>
                  <button
                    disabled={isBusy}
                    onClick={() =>
                      sendControl("/api/release-override", {
                        intersection_id: "demo-junction",
                      }, `demo-junction:${lane.lane_id}`)
                    }
                    style={styles.resumeAiBtn}
                  >
                    Resume AI Adaptive Mode
                  </button>
                </div>
              </article>
            );
          })}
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
    gap: 28,
  },
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
    gap: 16,
  },
  kpiCard: {
    padding: "16px 18px",
    background: "#0c1728",
    border: "1px solid #1c2e47",
    borderRadius: 10,
    display: "flex",
    alignItems: "center",
    gap: 14,
  },
  kpiIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 10,
    background: "#12233b",
    border: "1px solid #233b5d",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 20,
  },
  kpiLabel: {
    display: "block",
    fontSize: 9,
    fontWeight: 800,
    color: "#6b87aa",
    letterSpacing: 0.8,
  },
  kpiValueRow: {
    display: "flex",
    alignItems: "baseline",
    gap: 8,
    marginTop: 4,
  },
  kpiValue: {
    fontSize: 20,
    fontWeight: 850,
    color: "#ffffff",
  },
  kpiSub: {
    fontSize: 11,
    color: "#8aa0bc",
  },
  kpiBadge: {
    fontSize: 10,
    fontWeight: 800,
  },
  eyebrow: {
    fontSize: 9,
    fontWeight: 800,
    color: "#71b8fa",
    letterSpacing: 1.2,
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: "50%",
    background: "#55d99a",
    boxShadow: "0 0 6px #55d99a",
  },
  lanesSection: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
  },
  sectionTitle: {
    margin: "3px 0 0",
    fontSize: 18,
    fontWeight: 800,
    color: "#ffffff",
  },
  sectionBadge: {
    fontSize: 11,
    fontWeight: 800,
    color: "#65b7ff",
    background: "rgba(101, 183, 255, 0.08)",
    padding: "5px 12px",
    borderRadius: 20,
    border: "1px solid rgba(101, 183, 255, 0.25)",
  },
  lanesGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))",
    gap: 18,
  },
  laneCard: {
    background: "#0c1728",
    border: "1px solid #1c2e47",
    borderRadius: 12,
    padding: "16px",
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  laneHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  laneName: {
    margin: 0,
    fontSize: 15,
    fontWeight: 800,
    color: "#ffffff",
  },
  signalBadge: {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "5px 10px",
    borderRadius: 16,
    fontSize: 11,
    fontWeight: 850,
    border: "1px solid",
  },
  signalDot: {
    width: 7,
    height: 7,
    borderRadius: "50%",
  },
  laneCamWrap: {
    position: "relative",
    width: "100%",
    aspectRatio: "16 / 9",
    borderRadius: 8,
    overflow: "hidden",
    background: "#050b14",
    border: "1px solid #1a293d",
  },
  laneCamImg: {
    width: "100%",
    height: "100%",
    objectFit: "contain",
    display: "block",
  },
  laneCamOverlayTop: {
    position: "absolute",
    top: 6,
    left: 6,
    right: 6,
    display: "flex",
    justifyContent: "space-between",
    pointerEvents: "none",
  },
  laneCamPill: {
    display: "inline-flex",
    alignItems: "center",
    gap: 5,
    padding: "3px 7px",
    borderRadius: 10,
    background: "rgba(18, 58, 50, 0.9)",
    border: "1px solid #287a67",
    color: "#55d99a",
    fontSize: 9,
    fontWeight: 800,
    backdropFilter: "blur(4px)",
  },
  laneCamVehPill: {
    padding: "3px 7px",
    borderRadius: 10,
    background: "rgba(10, 18, 32, 0.9)",
    border: "1px solid #25364e",
    color: "#b6c5d8",
    fontSize: 9,
    fontWeight: 700,
    backdropFilter: "blur(4px)",
  },
  metricRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  metricVal: {
    display: "block",
    fontSize: 22,
    fontWeight: 850,
    color: "#ffffff",
  },
  metricLbl: {
    display: "block",
    marginTop: 2,
    fontSize: 10,
    color: "#7e97b8",
  },
  progressBarBg: {
    height: 6,
    background: "#16253b",
    borderRadius: 10,
    overflow: "hidden",
  },
  progressBarFill: {
    height: "100%",
    borderRadius: 10,
    transition: "width .3s ease",
  },
  timingMetaRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 10,
    color: "#7e97b8",
    padding: "4px 0",
    borderTop: "1px solid #142338",
    borderBottom: "1px solid #142338",
  },
  overrideActions: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 8,
    marginTop: 4,
  },
  forceGreenBtn: {
    padding: "8px 6px",
    border: 0,
    borderRadius: 7,
    color: "#08271e",
    background: "#55d99a",
    fontWeight: 800,
    fontSize: 11,
    cursor: "pointer",
  },
  forceRedBtn: {
    padding: "8px 6px",
    border: 0,
    borderRadius: 7,
    color: "#3a1016",
    background: "#ff727a",
    fontWeight: 800,
    fontSize: 11,
    cursor: "pointer",
  },
  resumeAiBtn: {
    gridColumn: "1 / -1",
    padding: "8px 6px",
    border: "1px solid #2a3e5c",
    borderRadius: 7,
    color: "#9cbcdb",
    background: "transparent",
    fontWeight: 700,
    fontSize: 11,
    cursor: "pointer",
  },
};
