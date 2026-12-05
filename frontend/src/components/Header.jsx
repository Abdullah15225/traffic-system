import React from "react";

export default function Header({
  pageTitle,
  pageSubtitle,
  visionStatus,
  connection,
  activeAlert,
  onResolveEmergency,
  resolvingEmergency,
}) {
  return (
    <header style={styles.header}>
      {/* EMERGENCY PRIORITY BANNER IF ACTIVE */}
      {activeAlert && (
        <div style={styles.emergencyAlertBanner}>
          <div style={styles.emergencyLeft}>
            <span style={styles.sirenIcon}>🚨</span>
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
            <span style={{ ...styles.pillDot, background: "#55d99a" }} />
            <span style={styles.pillLabel}>DATABASE:</span>
            <span style={styles.pillValue}>MySQL Active</span>
          </div>

          {/* VISION ENGINE PILL */}
          <div
            style={{
              ...styles.statusPill,
              borderColor: visionStatus?.running ? "#235043" : "#572b34",
              background: visionStatus?.running ? "#0d241d" : "#241217",
            }}
          >
            <span
              style={{
                ...styles.pillDot,
                background: visionStatus?.running ? "#55d99a" : "#ff727a",
              }}
            />
            <span style={styles.pillLabel}>PERCEPTION:</span>
            <span
              style={{
                ...styles.pillValue,
                color: visionStatus?.running ? "#55d99a" : "#ff727a",
              }}
            >
              {visionStatus?.running ? "YOLOv8 Active" : "Offline"}
            </span>
          </div>

          {/* CAMERAS PILL */}
          <div style={styles.statusPill}>
            <span style={{ ...styles.pillDot, background: "#71b8fa" }} />
            <span style={styles.pillLabel}>CAMERAS:</span>
            <span style={styles.pillValue}>4 Live Channels</span>
          </div>

          {/* TELEMETRY LINK */}
          <div style={styles.statusPill}>
            <span
              style={{
                ...styles.pillDot,
                background: connection === "live" ? "#55d99a" : "#f0bd61",
              }}
            />
            <span style={styles.pillLabel}>TELEMETRY:</span>
            <span
              style={{
                ...styles.pillValue,
                color: connection === "live" ? "#55d99a" : "#f0bd61",
              }}
            >
              {connection === "live" ? "Real-time" : "Polling"}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}

const styles = {
  header: {
    padding: "20px 32px 18px",
    background: "#0a1120",
    borderBottom: "1px solid #1a2a40",
    display: "flex",
    flexDirection: "column",
    gap: 16,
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
    fontSize: 22,
    animation: "pulse 1s infinite",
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
    color: "#5e7798",
    letterSpacing: 1,
  },
  breadDivider: {
    color: "#354b68",
  },
  breadActive: {
    color: "#71b8fa",
  },
  title: {
    margin: "4px 0 0",
    fontSize: 22,
    fontWeight: 850,
    color: "#ffffff",
    letterSpacing: -0.2,
  },
  subtitle: {
    margin: "4px 0 0",
    fontSize: 12,
    color: "#8399b5",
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
    background: "#101d30",
    border: "1px solid #203550",
    fontSize: 11,
  },
  pillDot: {
    width: 7,
    height: 7,
    borderRadius: "50%",
  },
  pillLabel: {
    fontWeight: 800,
    color: "#6b83a2",
    fontSize: 10,
    letterSpacing: 0.5,
  },
  pillValue: {
    fontWeight: 700,
    color: "#d0deed",
  },
};
