import React from "react";
import { IconAlert } from "./Icons.jsx";

export default function Header({
  pageTitle,
  pageSubtitle,
  visionStatus,
  connection,
  activeAlert,
  onResolveEmergency,
  resolvingEmergency,
  isDemo = false,
  databaseStatus = "checking",
}) {
  const databaseLabel = isDemo
    ? "Simulation"
    : databaseStatus === "ok"
      ? "MySQL Active"
      : databaseStatus === "unavailable"
        ? "Unavailable"
        : "Checking";
  const databaseColor = isDemo
    ? "var(--text-accent)"
    : databaseStatus === "ok"
      ? "var(--green-text)"
      : databaseStatus === "unavailable"
        ? "var(--red-text)"
        : "var(--yellow-text)";
  const sourceTypes = Object.values(visionStatus?.source_types || {});
  const hasReplay = sourceTypes.includes("replay");
  const hasDirectCamera = sourceTypes.includes("camera") || sourceTypes.includes("live");
  const cameraLabel = isDemo
    ? "Simulated"
    : visionStatus?.streaming
      ? hasReplay && hasDirectCamera
        ? "Mixed camera feeds"
        : hasReplay
          ? "Video replay"
          : "Camera feed"
      : "No camera feed";
  return (
    <header style={styles.header}>
      {/* EMERGENCY PRIORITY BANNER IF ACTIVE */}
      {activeAlert && (
        <div style={styles.emergencyAlertBanner}>
          <div style={styles.emergencyLeft}>
            <span style={styles.sirenIcon}>
              <IconAlert size={20} />
            </span>
            <div>
              <span style={styles.emergencyTitle}>EMERGENCY VEHICLE PREEMPTION ACTIVE</span>
              <p style={styles.emergencyMsg}>{activeAlert.message}</p>
            </div>
          </div>
          <button
            onClick={onResolveEmergency}
            disabled={resolvingEmergency}
            style={styles.clearEmergencyBtn}
          >
            {resolvingEmergency ? "Clearing..." : "Clear Priority Preemption"}
          </button>
        </div>
      )}

      {/* TOP HEADER BAR */}
      <div style={styles.topRow}>
        <div>
          <div style={styles.breadcrumb}>
            <span>OPERATIONS CENTER</span>
            <span style={styles.breadDivider}>/</span>
            <span style={styles.breadActive}>{pageTitle.toUpperCase()}</span>
          </div>
          <h2 style={styles.title}>{pageTitle}</h2>
          {pageSubtitle && <p style={styles.subtitle}>{pageSubtitle}</p>}
        </div>

        {/* SYSTEM STATUS PILLS */}
        <div style={styles.statusPillsRow}>
          {/* DATABASE PILL */}
          <div style={styles.statusPill}>
            <span style={{ ...styles.pillDot, background: databaseColor }} />
            <span style={styles.pillLabel}>{isDemo ? "ENVIRONMENT:" : "DATABASE:"}</span>
            <span style={{ ...styles.pillValue, color: databaseColor }}>
              {databaseLabel}
            </span>
          </div>

          {/* VISION ENGINE PILL */}
          <div
            style={{
              ...styles.statusPill,
              borderColor: visionStatus?.running ? "var(--green-border-alt)" : "var(--red-border-alt)",
              background: visionStatus?.running ? "var(--green-bg-alt)" : "var(--red-bg-alt)",
            }}
          >
            <span
              style={{
                ...styles.pillDot,
                background: visionStatus?.running ? "var(--green-text)" : "var(--red-text)",
              }}
            />
            <span style={styles.pillLabel}>PERCEPTION:</span>
            <span
              style={{
                ...styles.pillValue,
                color: visionStatus?.running ? "var(--green-text)" : "var(--red-text)",
              }}
            >
              {visionStatus?.running ? "YOLOv8 Active" : "Offline"}
            </span>
          </div>

          {/* CAMERAS PILL */}
          <div style={styles.statusPill}>
            <span
              style={{
                ...styles.pillDot,
                background: isDemo
                  ? "var(--text-accent)"
                  : visionStatus?.streaming
                    ? "var(--green-text)"
                    : "var(--red-text)",
              }}
            />
            <span style={styles.pillLabel}>CAMERAS:</span>
            <span style={{ ...styles.pillValue, color: isDemo ? "var(--text-accent)" : visionStatus?.streaming ? "var(--green-text)" : "var(--red-text)" }}>
              {cameraLabel}
            </span>
          </div>

          {/* TELEMETRY LINK */}
          <div style={styles.statusPill}>
            <span
              style={{
                ...styles.pillDot,
                background: connection === "live" ? "var(--green-text)" : "var(--yellow-text)",
              }}
            />
            <span style={styles.pillLabel}>TELEMETRY:</span>
            <span
              style={{
                ...styles.pillValue,
                color: connection === "live" ? "var(--green-text)" : "var(--yellow-text)",
              }}
            >
              {connection === "live" ? (isDemo ? "Simulated Stream" : "Real-time") : "Polling"}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}

const styles = {
  header: {
    padding: "14px 24px 12px",
    background: "var(--bg-header)",
    borderBottom: "1px solid var(--border-subtle)",
    display: "flex",
    flexDirection: "column",
    gap: 12,
    transition: "background-color 0.2s ease, border-color 0.2s ease",
  },
  emergencyAlertBanner: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    padding: "12px 18px",
    borderRadius: 9,
    background: "linear-gradient(90deg, #62141c, #481219)",
    border: "1px solid #9e2b37",
    color: "#ffffff",
    boxShadow: "0 0 20px rgba(255, 77, 90, 0.25)",
  },
  emergencyLeft: {
    display: "flex",
    alignItems: "center",
    gap: 12,
  },
  sirenIcon: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: 34,
    height: 34,
    borderRadius: 8,
    background: "rgba(255, 77, 90, 0.22)",
    color: "#ffd6d9",
    animation: "pulseGlow 1.4s infinite",
  },
  emergencyTitle: {
    fontSize: 12,
    fontWeight: 900,
    letterSpacing: 1,
    color: "#ffc2c6",
  },
  emergencyMsg: {
    margin: "2px 0 0",
    fontSize: 12,
    color: "#ffffff",
    fontWeight: 600,
  },
  clearEmergencyBtn: {
    padding: "8px 14px",
    borderRadius: 7,
    border: "1px solid #ff9ea5",
    background: "#ff4d5a",
    color: "#ffffff",
    fontWeight: 800,
    fontSize: 11,
    cursor: "pointer",
    boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
  },
  topRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 16,
  },
  breadcrumb: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontSize: 10,
    fontWeight: 800,
    color: "var(--text-faint)",
    letterSpacing: 1,
  },
  breadDivider: {
    color: "var(--text-divider)",
  },
  breadActive: {
    color: "var(--text-accent)",
  },
  title: {
    margin: "4px 0 0",
    fontSize: 22,
    fontWeight: 850,
    color: "var(--text-strong)",
    letterSpacing: -0.2,
  },
  subtitle: {
    margin: "4px 0 0",
    fontSize: 12,
    color: "var(--text-subtitle)",
  },
  statusPillsRow: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  statusPill: {
    display: "flex",
    alignItems: "center",
    gap: 7,
    padding: "6px 12px",
    borderRadius: 8,
    background: "var(--bg-pill)",
    border: "1px solid var(--border-pill)",
    fontSize: 11,
  },
  pillDot: {
    width: 7,
    height: 7,
    borderRadius: "50%",
  },
  pillLabel: {
    fontWeight: 800,
    color: "var(--text-label)",
    fontSize: 10,
    letterSpacing: 0.5,
  },
  pillValue: {
    fontWeight: 700,
    color: "var(--text-body)",
  },
};
