import React, { useState, useEffect } from "react";
import ThemeToggle from "./ThemeToggle.jsx";
import {
  IconActivity,
  IconAlert,
  IconCamera,
  IconChart,
  IconDatabase,
  IconMapPin,
  IconPower,
  IconTrafficSignal,
} from "./Icons.jsx";

export default function Sidebar({
  activePage,
  setActivePage,
  session,
  onSignOut,
  alertsCount = 0,
  theme = "dark",
  onToggleTheme,
  connection = "connecting",
  mapEnabled = false,
}) {
  const [currentTime, setCurrentTime] = useState(
    new Date().toLocaleTimeString([], { hour12: false })
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentTime(new Date().toLocaleTimeString([], { hour12: false }));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const navItems = [
    { id: "operations", label: "Live Operations", Icon: IconActivity, badge: null },
    { id: "cctv", label: "CCTV & Perception", Icon: IconCamera, badge: "4 CAMS" },
    ...(mapEnabled ? [{ id: "map", label: "Map & Locations", Icon: IconMapPin, badge: null }] : []),
    { id: "signals", label: "Signal Control", Icon: IconTrafficSignal, badge: null },
    { id: "analytics", label: "Traffic Analytics", Icon: IconChart, badge: "AI" },
    {
      id: "incidents",
      label: session?.isDemo ? "Incident Simulation" : "Incident Alerts",
      Icon: IconAlert,
      badge: alertsCount > 0 ? `${alertsCount} ACTIVE` : null,
      alert: alertsCount > 0,
    },
    { id: "database", label: "System & Database", Icon: IconDatabase, badge: session?.isDemo ? "SIM" : "MySQL" },
  ];

  return (
    <aside style={styles.sidebar}>
      {/* BRAND & HEADER */}
      <div style={styles.brandBox}>
        <div style={styles.topUtilityRow}>
          <ThemeToggle theme={theme} onToggle={onToggleTheme} />
          <div style={styles.systemStatusRow}>
            <span
              style={{
                ...styles.pulseDot,
                background: connection === "live" ? "var(--green-text)" : "var(--yellow-text)",
                boxShadow: connection === "live" ? "0 0 6px var(--green-text)" : "none",
              }}
            />
            <span style={styles.systemStatusText}>
              {session?.isDemo ? "SIMULATION" : connection === "live" ? "API ONLINE" : connection === "offline" ? "API OFFLINE" : "CONNECTING"}
            </span>
          </div>
        </div>
        <div style={styles.logoRow}>
          <div style={styles.logoBadge}>
            <IconTrafficSignal size={20} />
          </div>
          <div>
            <h1 style={styles.brandTitle}>URBANFLOW</h1>
            <p style={styles.brandSubtitle}>TRAFFIC OPERATIONS CENTER</p>
          </div>
        </div>
      </div>

      {/* NAVIGATION MENU */}
      <nav style={styles.navMenu} aria-label="Main navigation">
        <p style={styles.navSectionLabel}>CONTROL MODULES</p>
        {navItems.map((item) => {
          const isActive = activePage === item.id;
          const NavIcon = item.Icon;
          return (
            <button
              key={item.id}
              onClick={() => setActivePage(item.id)}
              style={{
                ...styles.navBtn,
                ...(isActive ? styles.navBtnActive : {}),
              }}
            >
              {isActive && <span style={styles.activeRail} />}
              <span
                style={{
                  ...styles.navIcon,
                  color: item.alert
                    ? "var(--red-text)"
                    : isActive
                      ? "var(--text-accent)"
                      : "var(--text-muted)",
                }}
              >
                <NavIcon size={17} />
              </span>
              <span style={styles.navLabel}>{item.label}</span>
              {item.badge && (
                <span
                  style={{
                    ...styles.navBadge,
                    background: item.alert
                      ? "#ff4d5a"
                      : isActive
                        ? "var(--bg-nav-badge-active)"
                        : "var(--bg-nav-badge)",
                    color: item.alert
                      ? "#ffffff"
                      : isActive
                        ? "var(--text-nav-badge-active)"
                        : "var(--text-nav-badge)",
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
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span style={styles.clockLabel}>LOCAL TIME (24H)</span>
            <span style={styles.shortcutHint} title="Shortcuts: 1–7 switch modules, T toggle theme">
              KEYS 1–7 · T
            </span>
          </div>
          <span className="tabular-nums" style={styles.clockVal}>
            {currentTime}
          </span>
        </div>

        <div style={styles.userProfile}>
          <div style={styles.userAvatar}>
            {session?.user?.username?.charAt(0).toUpperCase() || "A"}
          </div>
          <div style={styles.userInfo}>
            <span style={styles.userName}>{session?.user?.username || "Operator"}</span>
            <span style={styles.userRole}>
              {session?.isDemo ? "SIMULATION ADMIN" : session?.user?.role || "ADMINISTRATOR"}
            </span>
          </div>
          <button
            onClick={onSignOut}
            title="Sign out of control system"
            aria-label="Sign out of control system"
            style={styles.signOutBtn}
          >
            <IconPower size={15} />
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
    background: "var(--bg-sidebar)",
    borderRight: "1px solid var(--border-sidebar)",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    boxSizing: "border-box",
    zIndex: 100,
    transition: "background-color 0.2s ease, border-color 0.2s ease",
  },
  brandBox: {
    padding: "18px 20px 18px",
    borderBottom: "1px solid var(--border-divider)",
  },
  topUtilityRow: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    marginBottom: 14,
  },
  logoRow: {
    display: "flex",
    alignItems: "center",
    gap: 12,
  },
  logoBadge: {
    width: 38,
    height: 38,
    borderRadius: 10,
    background: "var(--bg-logo-badge)",
    border: "1px solid var(--border-logo-badge)",
    color: "var(--text-accent)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  brandTitle: {
    margin: 0,
    fontSize: 15,
    fontWeight: 800,
    letterSpacing: 1.8,
    color: "var(--text-strong)",
    fontFamily: "Inter, system-ui, sans-serif",
  },
  brandSubtitle: {
    margin: "2px 0 0",
    fontSize: 8.5,
    fontWeight: 700,
    letterSpacing: 1.1,
    color: "var(--text-brand-sub)",
  },
  systemStatusRow: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    padding: "4px 10px",
    borderRadius: 999,
    background: "var(--bg-system-status)",
    border: "1px solid var(--border-system-status)",
    width: "fit-content",
  },
  pulseDot: {
    width: 6,
    height: 6,
    borderRadius: "50%",
    background: "var(--green-text)",
    boxShadow: "0 0 6px var(--green-text)",
    animation: "pulseGlow 2.4s ease-in-out infinite",
  },
  systemStatusText: {
    fontSize: 9,
    fontWeight: 700,
    color: "var(--green-text)",
    letterSpacing: 0.7,
  },
  navMenu: {
    padding: "14px 12px",
    display: "flex",
    flexDirection: "column",
    gap: 3,
    flex: 1,
    overflowY: "auto",
  },
  navSectionLabel: {
    margin: "6px 10px 6px",
    fontSize: 9,
    fontWeight: 700,
    letterSpacing: 1.2,
    color: "var(--text-section-label)",
  },
  navBtn: {
    position: "relative",
    width: "100%",
    display: "flex",
    alignItems: "center",
    gap: 11,
    padding: "10px 12px",
    border: "1px solid transparent",
    borderRadius: 8,
    background: "transparent",
    color: "var(--text-secondary)",
    fontSize: 13,
    fontWeight: 600,
    textAlign: "left",
    cursor: "pointer",
  },
  navBtnActive: {
    background: "var(--bg-nav-active)",
    color: "var(--text-nav-active)",
    borderColor: "var(--border-nav-active)",
    boxShadow: "var(--shadow-nav-active)",
    fontWeight: 650,
  },
  activeRail: {
    position: "absolute",
    left: 0,
    top: 7,
    bottom: 7,
    width: 3,
    borderRadius: "0 3px 3px 0",
    background: "var(--text-accent)",
  },
  navIcon: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  },
  navLabel: {
    flex: 1,
  },
  navBadge: {
    padding: "2px 7px",
    borderRadius: 6,
    fontSize: 9,
    fontWeight: 750,
    letterSpacing: 0.5,
  },
  footerBox: {
    padding: 16,
    borderTop: "1px solid var(--border-divider)",
    background: "var(--bg-sidebar-footer)",
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  clockBox: {
    padding: "8px 12px",
    background: "var(--bg-clock)",
    borderRadius: 8,
    border: "1px solid var(--border-clock)",
    display: "flex",
    flexDirection: "column",
    gap: 3,
  },
  clockLabel: {
    fontSize: 8,
    fontWeight: 700,
    color: "var(--text-clock-lbl)",
    letterSpacing: 0.8,
  },
  shortcutHint: {
    fontSize: 8,
    fontWeight: 700,
    color: "var(--text-muted)",
    letterSpacing: 0.4,
  },
  clockVal: {
    fontSize: 13,
    fontWeight: 700,
    color: "var(--text-accent)",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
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
    background: "var(--bg-user-avatar)",
    border: "1px solid var(--border-user-avatar)",
    color: "#ffffff",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 750,
    fontSize: 13,
  },
  userInfo: {
    flex: 1,
    minWidth: 0,
  },
  userName: {
    display: "block",
    fontSize: 12,
    fontWeight: 700,
    color: "var(--text-primary)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  userRole: {
    display: "block",
    fontSize: 9,
    fontWeight: 700,
    color: "var(--green-text)",
    letterSpacing: 0.5,
  },
  signOutBtn: {
    width: 30,
    height: 30,
    borderRadius: 7,
    border: "1px solid var(--border-signout)",
    background: "var(--bg-signout)",
    color: "var(--red-text)",
    cursor: "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
};
