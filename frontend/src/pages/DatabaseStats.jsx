import React, { useState, useEffect } from "react";
import { IconDatabase, IconRefresh } from "../components/Icons.jsx";

export default function DatabaseStats({ apiUrl, session, isDemo = false, demoHandlers }) {
  const [dbData, setDbData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [resetUsername, setResetUsername] = useState("");
  const [resetPasswordValue, setResetPasswordValue] = useState("");
  const [resetStatus, setResetStatus] = useState("");
  const [resetLoading, setResetLoading] = useState(false);

  const fetchDbStats = async () => {
    if (isDemo && demoHandlers?.getDbStats) {
      setDbData(demoHandlers.getDbStats());
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const res = await fetch(`${apiUrl}/api/database/stats`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      const data = await res.json();
      setDbData(data);
    } catch (e) {
      console.error("Failed to load DB stats:", e);
    } finally {
      setLoading(false);
    }
  };

  const resetPassword = async (event) => {
    event.preventDefault();
    setResetStatus("");
    if (isDemo) {
      setResetStatus(`Password reset simulated for ${resetUsername} (Demo Mode).`);
      setResetPasswordValue("");
      return;
    }
    setResetLoading(true);
    try {
      const response = await fetch(`${apiUrl}/api/reset-password`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ username: resetUsername, password: resetPasswordValue }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Password reset failed.");
      setResetStatus(data.message || "Password reset successfully.");
      setResetPasswordValue("");
    } catch (error) {
      setResetStatus(error.message);
    } finally {
      setResetLoading(false);
    }
  };

  useEffect(() => {
    fetchDbStats();
  }, [isDemo]);

  return (
    <div style={styles.container}>
      {/* DB CONNECTION BANNER */}
      <section style={styles.bannerCard}>
        <div style={styles.bannerLeft}>
          <div style={{ ...styles.dbIconBadge, color: "var(--text-accent)" }}>
            <IconDatabase size={22} />
          </div>
          <div>
            <span style={styles.eyebrow}>RELATIONAL DATA INFRASTRUCTURE</span>
            <h3 style={styles.cardTitle}>MySQL Enterprise Storage Cluster</h3>
            <p style={styles.bannerSub}>
              Database: <code style={styles.codeText}>{dbData?.database || "traffic_control_db"}</code> · Host: <code style={styles.codeText}>{dbData?.host || "127.0.0.1:3306"}</code> · Total Tables: <strong>{dbData?.total_tables || 11}</strong>
            </p>
          </div>
        </div>
        <div style={styles.healthBadge}>
          <span style={styles.pulseDot} />
          <span>STATUS: ONLINE & LOGGING</span>
        </div>
      </section>

      {/* 11 TABLES OVERVIEW GRID */}
      <section style={styles.card}>
        <div style={styles.cardHeader}>
          <div>
            <span style={styles.eyebrow}>SCHEMA & STORAGE TELEMETRY</span>
            <h3 style={styles.cardTitle}>Live Table Partitioning & Record Volume</h3>
          </div>
          <button
            onClick={fetchDbStats}
            style={{ ...styles.refreshBtn, display: "inline-flex", alignItems: "center", gap: 6 }}
          >
            <IconRefresh size={13} /> Refresh Counts
          </button>
        </div>

        <div style={styles.tableGrid}>
          {dbData?.tables &&
            Object.entries(dbData.tables).map(([tbl, cnt]) => {
              const isHeavy = cnt > 10000;
              return (
                <div key={tbl} style={styles.tableTile}>
                  <div style={styles.tileTop}>
                    <span style={styles.tableTag}>TABLE</span>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 800,
                        color: isHeavy ? "var(--green-text)" : "var(--text-accent)",
                      }}
                    >
                      {isHeavy ? "HIGH VELOCITY" : "CONFIG"}
                    </span>
                  </div>
                  <h4 style={styles.tblName}>{tbl}</h4>
                  <div style={styles.tileCountRow}>
                    <span style={styles.tblCount}>{cnt.toLocaleString()}</span>
                    <span style={styles.tblCountSub}>records</span>
                  </div>
                </div>
              );
            })}
        </div>
      </section>

      {/* USER ACCOUNTS & SECURITY PERMISSIONS */}
      <section style={styles.card}>
        <div style={styles.cardHeader}>
          <div>
            <span style={styles.eyebrow}>ACCESS CONTROL & RBAC</span>
            <h3 style={styles.cardTitle}>Registered Control Operators & Wardens</h3>
          </div>
          <span style={styles.securityPill}>JWT HMAC-SHA256 ENCRYPTED</span>
        </div>

        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr style={styles.thRow}>
                <th style={styles.th}>USER ID</th>
                <th style={styles.th}>USERNAME</th>
                <th style={styles.th}>SECURITY ROLE</th>
                <th style={styles.th}>ACCOUNT STATUS</th>
                <th style={styles.th}>CREATED AT</th>
              </tr>
            </thead>
            <tbody>
              {dbData?.users && dbData.users.length > 0 ? (
                dbData.users.map((u) => (
                  <tr key={u.user_id} style={styles.tr}>
                    <td style={{ ...styles.td, fontFamily: "monospace", color: "var(--text-accent)" }}>
                      USR-{u.user_id}
                    </td>
                    <td style={{ ...styles.td, fontWeight: 750 }}>{u.username}</td>
                    <td style={styles.td}>
                      <span
                        style={{
                          padding: "3px 9px",
                          borderRadius: 12,
                          fontSize: 10,
                          fontWeight: 800,
                          background: u.role === "ADMIN" ? "var(--admin-badge-bg)" : "var(--warden-badge-bg)",
                          color: u.role === "ADMIN" ? "var(--text-accent)" : "var(--green-text)",
                        }}
                      >
                        {u.role}
                      </span>
                    </td>
                    <td style={styles.td}>
                      <span style={{ color: "var(--green-text)", fontWeight: 700, fontSize: 11 }}>
                        ● Active
                      </span>
                    </td>
                    <td style={{ ...styles.td, color: "var(--text-sub-alt)", fontSize: 11 }}>
                      {u.created_at ? new Date(u.created_at).toLocaleString() : "--"}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={5} style={{ ...styles.td, textAlign: "center" }}>
                    Loading user credentials...
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {session?.user?.role === "ADMIN" && (
        <section style={styles.card}>
          <div style={styles.cardHeader}>
            <div>
              <span style={styles.eyebrow}>ADMINISTRATOR PASSWORD RECOVERY</span>
              <h3 style={styles.cardTitle}>Reset an Active Operator Password</h3>
            </div>
            <span style={styles.securityPill}>ADMIN AUTHORIZATION REQUIRED</span>
          </div>
          <form onSubmit={resetPassword} style={styles.resetForm}>
            <div style={styles.resetField}>
              <label style={styles.resetLabel} htmlFor="resetUsername">Username</label>
              <input
                id="resetUsername"
                value={resetUsername}
                onChange={(event) => setResetUsername(event.target.value)}
                required
                style={styles.resetInput}
              />
            </div>
            <div style={styles.resetField}>
              <label style={styles.resetLabel} htmlFor="resetPassword">New password</label>
              <input
                id="resetPassword"
                type="password"
                value={resetPasswordValue}
                onChange={(event) => setResetPasswordValue(event.target.value)}
                required
                minLength={12}
                autoComplete="new-password"
                style={styles.resetInput}
              />
            </div>
            <button disabled={resetLoading} type="submit" style={styles.resetButton}>
              {resetLoading ? "Resetting…" : "Reset Password"}
            </button>
          </form>
          {resetStatus && <p role="status" style={styles.resetStatus}>{resetStatus}</p>}
        </section>
      )}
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
  bannerCard: {
    background: "var(--bg-card)",
    border: "1px solid var(--border-card)",
    borderRadius: 12,
    padding: "20px 24px",
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 16,
    boxShadow: "var(--shadow-card)",
  },
  bannerLeft: {
    display: "flex",
    alignItems: "center",
    gap: 16,
  },
  dbIconBadge: {
    width: 48,
    height: 48,
    borderRadius: 12,
    background: "var(--bg-card-elevated)",
    border: "1px solid var(--border-elevated)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 24,
  },
  eyebrow: {
    fontSize: 9,
    fontWeight: 800,
    color: "var(--text-accent)",
    letterSpacing: 1.2,
  },
  cardTitle: {
    margin: "3px 0 0",
    fontSize: 17,
    fontWeight: 800,
    color: "var(--text-strong)",
  },
  bannerSub: {
    margin: "5px 0 0",
    fontSize: 12,
    color: "var(--text-sub-alt)",
  },
  codeText: {
    background: "var(--bg-code)",
    padding: "2px 6px",
    borderRadius: 4,
    color: "var(--text-code)",
    fontFamily: "monospace",
  },
  healthBadge: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    padding: "8px 14px",
    borderRadius: 20,
    background: "var(--green-bg)",
    border: "1px solid var(--green-border)",
    color: "var(--green-text)",
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: 0.6,
  },
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: "50%",
    background: "var(--green-text)",
    boxShadow: "0 0 6px var(--green-text)",
  },
  card: {
    background: "var(--bg-card)",
    border: "1px solid var(--border-card)",
    borderRadius: 12,
    padding: "20px 24px",
    display: "flex",
    flexDirection: "column",
    gap: 16,
    boxShadow: "var(--shadow-card)",
  },
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
  },
  refreshBtn: {
    padding: "6px 12px",
    borderRadius: 6,
    border: "1px solid var(--border-btn)",
    background: "var(--bg-edit-btn)",
    color: "var(--text-link-soft)",
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
  },
  tableGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
    gap: 14,
  },
  tableTile: {
    background: "var(--bg-card-inner)",
    border: "1px solid var(--border-card-inner)",
    borderRadius: 10,
    padding: "14px",
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  tileTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  tableTag: {
    fontSize: 9,
    fontWeight: 800,
    color: "var(--text-label)",
    letterSpacing: 0.8,
  },
  tblName: {
    margin: "2px 0 0",
    fontSize: 13,
    fontWeight: 750,
    color: "var(--text-strong)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
  },
  tileCountRow: {
    display: "flex",
    alignItems: "baseline",
    gap: 6,
    marginTop: 4,
  },
  tblCount: {
    fontSize: 18,
    fontWeight: 850,
    color: "var(--green-text)",
    fontFamily: "monospace",
  },
  tblCountSub: {
    fontSize: 10,
    color: "var(--text-muted-alt)",
  },
  securityPill: {
    fontSize: 10,
    fontWeight: 800,
    color: "var(--text-accent)",
    background: "var(--bg-security-pill)",
    border: "1px solid var(--border-security-pill)",
    padding: "5px 12px",
    borderRadius: 16,
  },
  resetForm: {
    display: "grid",
    gridTemplateColumns: "minmax(180px, 1fr) minmax(180px, 1fr) auto",
    alignItems: "end",
    gap: 12,
  },
  resetField: {
    display: "flex",
    flexDirection: "column",
    gap: 7,
  },
  resetLabel: {
    fontSize: 12,
    color: "var(--text-reset-label)",
  },
  resetInput: {
    boxSizing: "border-box",
    width: "100%",
    height: 42,
    border: "1px solid var(--border-input-alt)",
    borderRadius: 8,
    padding: "0 12px",
    color: "var(--text-reset-input)",
    background: "var(--bg-input-alt)",
  },
  resetButton: {
    height: 42,
    border: 0,
    borderRadius: 8,
    padding: "0 16px",
    background: "#1676ca",
    color: "white",
    fontWeight: 800,
    cursor: "pointer",
  },
  resetStatus: {
    margin: 0,
    color: "var(--green-text)",
    fontSize: 12,
  },
  tableWrap: {
    overflowX: "auto",
  },
  table: {
    width: "100%",
    borderCollapse: "collapse",
    textAlign: "left",
  },
  thRow: {
    borderBottom: "1px solid var(--border-subtle)",
  },
  th: {
    padding: "10px 12px",
    fontSize: 10,
    fontWeight: 800,
    color: "var(--text-label)",
    letterSpacing: 0.8,
  },
  tr: {
    borderBottom: "1px solid var(--border-row)",
  },
  td: {
    padding: "12px",
    fontSize: 12,
    color: "var(--text-body)",
  },
};
