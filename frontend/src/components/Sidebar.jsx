import React, { useState, useEffect } from "react";

export default function Sidebar({ activePage, setActivePage, session, onSignOut, alertsCount = 0 }) {
  const [currentTime, setCurrentTime] = useState(new Date().toLocaleTimeString());

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date().toLocaleTimeString());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const navItems = [
    { id: "operations", label: "Live Operations", icon: "📊", badge: null },
    { id: "cctv", label: "CCTV & Perception", icon: "📹", badge: "4 CAMS" },
    { id: "signals", label: "Lane & Signal Control", icon: "🚦", badge: null },
    { id: "analytics", label: "Traffic Analytics", icon: "📈", badge: "AI" },
    { id: "incidents", label: "Incident & Dispatch", icon: "🚨", badge: alertsCount > 0 ? `${alertsCount} NEW` : null, alert: alertsCount > 0 },
    { id: "database", label: "Database & Health", icon: "🗄️", badge: "MySQL" },
  ];

  return (
    <aside style={styles.sidebar}>
      {/* BRAND & HEADER */}
      <div style={styles.brandBox}>
        <div style={styles.logoRow}>
          <div style={styles.logoBadge}>🚦</div>
          <div>
            <h1 style={styles.brandTitle}>URBANFLOW</h1>
            <p style={styles.brandSubtitle}>INTELLIGENT TRAFFIC SYSTEM</p>
          </div>
        </div>
        <div style={styles.systemStatusRow}>
          <span style={styles.pulseDot} />
          <span style={styles.systemStatusText}>TOC CENTRAL ONLINE</span>
        </div>
      </div>

      {/* NAVIGATION MENU */}
      <nav style={styles.navMenu}>
        <p style={styles.navSectionLabel}>NAVIGATION & CONTROLS</p>
        {navItems.map((item) => {
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActivePage(item.id)}
              style={{
                ...styles.navBtn,
                ...(isActive ? styles.navBtnActive : {}),
              }}
            >
              <span style={styles.navIcon}>{item.icon}</span>
              <span style={styles.navLabel}>{item.label}</span>
              {item.badge && (
                <span
                  style={{
                    ...styles.navBadge,
                    background: item.alert ? "#ff4d5a" : isActive ? "#3a68a5" : "#1e314b",
                    color: item.alert ? "#ffffff" : "#a6c7f5",
                  }}
                >
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* FOOTER & OPERATOR PROFILE */}
      <div style={styles.footerBox}>
        <div style={styles.clockBox}>
          <span style={styles.clockLabel}>OPERATIONS TIME (LOCAL)</span>
          <span style={styles.clockVal}>{currentTime}</span>
        </div>

        <div style={styles.userProfile}>
          <div style={styles.userAvatar}>
            {session?.user?.username?.charAt(0).toUpperCase() || "A"}
          </div>
          <div style={styles.userInfo}>
            <span style={styles.userName}>{session?.user?.username || "Admin"}</span>
            <span style={styles.userRole}>{session?.user?.role || "ADMINISTRATOR"}</span>
          </div>
          <button
            onClick={onSignOut}
            title="Sign out of control system"
            style={styles.signOutBtn}
          >
            ⏻
          </button>
        </div>
      </div>
    </aside>
  );
}

const styles = {
  sidebar: {
    width: 260,
    minWidth: 260,
    height: "100vh",
    position: "sticky",
    top: 0,
    background: "#080e1b",
    borderRight: "1px solid #19263a",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    boxSizing: "border-box",
    zIndex: 100,
  },
  brandBox: {
    padding: "24px 20px 20px",
    borderBottom: "1px solid #162438",
  },
  logoRow: {
    display: "flex",
    alignItems: "center",
    gap: 12,
  },
  logoBadge: {
    width: 40,
    height: 40,
    borderRadius: 10,
    background: "linear-gradient(135deg, #1c3252, #102137)",
    border: "1px solid #2d4c78",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 20,
    boxShadow: "0 0 16px rgba(85, 217, 154, 0.15)",
  },
  brandTitle: {
    margin: 0,
    fontSize: 16,
    fontWeight: 900,
    letterSpacing: 2,
    color: "#ffffff",
    fontFamily: "Inter, system-ui, sans-serif",
  },
  brandSubtitle: {
    margin: "3px 0 0",
    fontSize: 9,
    fontWeight: 750,
    letterSpacing: 1.2,
    color: "#6b8ab0",
  },
  systemStatusRow: {
    display: "flex",
    alignItems: "center",
    gap: 7,
    marginTop: 14,
    padding: "5px 10px",
    borderRadius: 20,
    background: "rgba(85, 217, 154, 0.08)",
    border: "1px solid rgba(85, 217, 154, 0.25)",
    width: "fit-content",
  },
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: "50%",
    background: "#55d99a",
    boxShadow: "0 0 8px #55d99a",
  },
  systemStatusText: {
    fontSize: 9,
    fontWeight: 800,
    color: "#55d99a",
    letterSpacing: 0.8,
  },
  navMenu: {
    padding: "16px 12px",
    display: "flex",
    flexDirection: "column",
    gap: 4,
    flex: 1,
    overflowY: "auto",
  },
  navSectionLabel: {
    margin: "8px 8px 6px",
    fontSize: 9,
    fontWeight: 800,
    letterSpacing: 1.2,
    color: "#4e6788",
  },
  navBtn: {
    width: "100%",
    display: "flex",
    alignItems: "center",
    gap: 12,
    padding: "11px 14px",
    border: "1px solid transparent",
    borderRadius: 9,
    background: "transparent",
    color: "#9ab2d0",
    fontSize: 13,
    fontWeight: 650,
    textAlign: "left",
    cursor: "pointer",
    transition: "all .15s ease",
  },
  navBtnActive: {
    background: "#162842",
    color: "#ffffff",
    borderColor: "#294670",
    boxShadow: "0 2px 10px rgba(0, 0, 0, 0.25)",
  },
  navIcon: {
    fontSize: 16,
  },
  navLabel: {
    flex: 1,
  },
  navBadge: {
    padding: "2px 7px",
    borderRadius: 12,
    fontSize: 9,
    fontWeight: 800,
    letterSpacing: 0.6,
  },
  footerBox: {
    padding: 16,
    borderTop: "1px solid #162438",
    background: "#060b14",
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  clockBox: {
    padding: "8px 12px",
    background: "#0c1524",
    borderRadius: 8,
    border: "1px solid #1a283e",
    display: "flex",
    flexDirection: "column",
    gap: 3,
  },
  clockLabel: {
    fontSize: 8,
    fontWeight: 800,
    color: "#5b7596",
    letterSpacing: 0.8,
  },
  clockVal: {
    fontSize: 13,
    fontWeight: 700,
    color: "#71b8fa",
    fontFamily: "monospace",
  },
  userProfile: {
    display: "flex",
    alignItems: "center",
    gap: 10,
  },
  userAvatar: {
    width: 32,
    height: 32,
    borderRadius: "50%",
    background: "linear-gradient(135deg, #2b4870, #172a44)",
    border: "1px solid #41689e",
    color: "#ffffff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 800,
    fontSize: 13,
  },
  userInfo: {
    flex: 1,
    minWidth: 0,
  },
  userName: {
    display: "block",
    fontSize: 12,
    fontWeight: 750,
    color: "#e2ecf8",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  userRole: {
    display: "block",
    fontSize: 9,
    fontWeight: 800,
    color: "#55d99a",
    letterSpacing: 0.6,
  },
  signOutBtn: {
    width: 30,
    height: 30,
    borderRadius: 7,
    border: "1px solid #2e3e57",
    background: "#121d2d",
    color: "#ff727a",
    cursor: "pointer",
    fontSize: 14,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    transition: "all .15s ease",
  },
};
