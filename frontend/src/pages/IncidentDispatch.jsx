import React, { useState, useEffect } from "react";

export default function IncidentDispatch({
  apiUrl,
  session,
  activeAlert,
  onResolveEmergency,
  resolvingEmergency,
}) {
  const [alerts, setAlerts] = useState([]);
  const [emergencies, setEmergencies] = useState([]);
  const [selectedLane, setSelectedLane] = useState("northbound");
  const [selectedVehicle, setSelectedVehicle] = useState("ambulance");
  const [dispatchStatus, setDispatchStatus] = useState("");
  const [dispatchLoading, setDispatchLoading] = useState(false);
  const [filterSeverity, setFilterSeverity] = useState("ALL");

  const fetchAlertsHistory = async () => {
    try {
      const res = await fetch(`${apiUrl}/api/alerts/history`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      const data = await res.json();
      if (data.alerts) setAlerts(data.alerts);
      if (data.emergencies) setEmergencies(data.emergencies);
    } catch (e) {
      console.error("Failed to load alerts:", e);
    }
  };

  useEffect(() => {
    fetchAlertsHistory();
    const interval = setInterval(fetchAlertsHistory, 8000);
    return () => clearInterval(interval);
  }, []);

  const handleSimulateDispatch = async () => {
    try {
      setDispatchLoading(true);
      setDispatchStatus("Dispatching emergency vehicle...");
      const res = await fetch(`${apiUrl}/api/emergency/simulate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({
          lane_id: selectedLane,
          vehicle_class: selectedVehicle,
          intersection_id: "demo-junction",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Dispatch failed");
      setDispatchStatus(`🚨 ${selectedVehicle.toUpperCase()} dispatched to ${selectedLane.toUpperCase()}! Priority preemption triggered.`);
      fetchAlertsHistory();
    } catch (err) {
      setDispatchStatus(`Error: ${err.message}`);
    } finally {
      setDispatchLoading(false);
    }
  };

  const severityColors = {
    CRITICAL: { text: "#ff4d5a", bg: "#361318", border: "#7a242d" },
    HIGH: { text: "#f0bd61", bg: "#362a15", border: "#73582a" },
    MEDIUM: { text: "#71b8fa", bg: "#132742", border: "#2a4c78" },
    LOW: { text: "#55d99a", bg: "#102f27", border: "#1f6e59" },
  };

  const filteredAlerts = alerts.filter((a) => {
    if (filterSeverity === "ALL") return true;
    return a.severity === filterSeverity;
  });

  return (
    <div style={styles.container}>
      {/* EMERGENCY DISPATCH SIMULATION CONSOLE */}
      <section style={styles.dispatchCard}>
        <div style={styles.dispatchHeader}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span style={{ fontSize: 28 }}>🚨</span>
            <div>
              <span style={styles.eyebrow}>PRIORITY PREEMPTION DISPATCH</span>
              <h3 style={styles.cardTitle}>Emergency Vehicle Corridor Dispatcher</h3>
            </div>
          </div>
          {activeAlert && (
            <span style={styles.activePreemptBadge}>
              PREEMPTION ACTIVE: {activeAlert.message}
            </span>
          )}
        </div>

        <div style={styles.dispatchBody}>
          <div style={styles.dispatchFormRow}>
            <div style={styles.formCol}>
              <label style={styles.formLabel}>Target Approach Lane:</label>
              <select
                value={selectedLane}
                onChange={(e) => setSelectedLane(e.target.value)}
                style={styles.selectInput}
              >
                <option value="northbound">⬆️ Northbound Corridor (CAM-01)</option>
                <option value="southbound">⬇️ Southbound Corridor (CAM-02)</option>
                <option value="eastbound">➡️ Eastbound Corridor (CAM-03)</option>
                <option value="westbound">⬅️ Westbound Corridor (CAM-04)</option>
              </select>
            </div>

            <div style={styles.formCol}>
              <label style={styles.formLabel}>Emergency Vehicle Type:</label>
              <select
                value={selectedVehicle}
                onChange={(e) => setSelectedVehicle(e.target.value)}
                style={styles.selectInput}
              >
                <option value="ambulance">🚑 Emergency Medical Ambulance</option>
                <option value="fire_truck">🚒 Heavy Fire Engine / Ladder</option>
                <option value="police_car">🚓 Police Interceptor / Patrol</option>
              </select>
            </div>
          </div>

          <div style={styles.dispatchBtnRow}>
            <button
              disabled={dispatchLoading}
              onClick={handleSimulateDispatch}
              style={styles.dispatchBtn}
            >
              {dispatchLoading ? "Transmitting Signal Preemption..." : "🚨 Dispatch Vehicle & Force Immediate Green"}
            </button>

            {activeAlert && (
              <button
                disabled={resolvingEmergency}
                onClick={onResolveEmergency}
                style={styles.clearBtn}
              >
                {resolvingEmergency ? "Restoring..." : "✅ Clear Preemption & Restore AI Flow"}
              </button>
            )}
          </div>

          {dispatchStatus && <div style={styles.statusBox}>{dispatchStatus}</div>}
        </div>
      </section>

      {/* SYSTEM INCIDENT LOG TABLE */}
      <section style={styles.card}>
        <div style={styles.cardHeader}>
          <div>
            <span style={styles.eyebrow}>AUDIT TRAILS & DISPATCH LOG</span>
            <h3 style={styles.cardTitle}>System Incident & Alert History</h3>
          </div>

          <div style={styles.filterTabs}>
            {["ALL", "CRITICAL", "HIGH", "MEDIUM"].map((sev) => (
              <button
                key={sev}
                onClick={() => setFilterSeverity(sev)}
                style={{
                  ...styles.filterBtn,
                  ...(filterSeverity === sev ? styles.filterBtnActive : {}),
                }}
              >
                {sev}
              </button>
            ))}
          </div>
        </div>

        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr style={styles.thRow}>
                <th style={styles.th}>ALERT ID</th>
                <th style={styles.th}>SEVERITY</th>
                <th style={styles.th}>INCIDENT TYPE</th>
                <th style={styles.th}>DETAILS / MESSAGE</th>
                <th style={styles.th}>DETECTED AT</th>
                <th style={styles.th}>STATUS</th>
              </tr>
            </thead>
            <tbody>
              {filteredAlerts.length > 0 ? (
                filteredAlerts.slice(0, 15).map((a) => {
                  const sColor = severityColors[a.severity] || severityColors["LOW"];
                  return (
                    <tr key={a.alert_id} style={styles.tr}>
                      <td style={{ ...styles.td, fontFamily: "monospace", color: "#71b8fa" }}>
                        #{a.alert_id}
                      </td>
                      <td style={styles.td}>
                        <span
                          style={{
                            padding: "3px 8px",
                            borderRadius: 10,
                            fontSize: 10,
                            fontWeight: 800,
                            background: sColor.bg,
                            color: sColor.text,
                            border: `1px solid ${sColor.border}`,
                          }}
                        >
                          {a.severity}
                        </span>
                      </td>
                      <td style={{ ...styles.td, fontWeight: 700 }}>{a.alert_type}</td>
                      <td style={{ ...styles.td, color: "#d2dfea" }}>{a.message}</td>
                      <td style={{ ...styles.td, color: "#7e97b8", fontSize: 11 }}>
                        {a.created_at ? new Date(a.created_at).toLocaleString() : "--"}
                      </td>
                      <td style={styles.td}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 750,
                            color: a.resolved_at ? "#55d99a" : "#f0bd61",
                          }}
                        >
                          {a.resolved_at ? "RESOLVED" : "ACTIVE"}
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} style={{ ...styles.td, textAlign: "center", color: "#6b83a2" }}>
                    No alerts match the selected severity filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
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
  dispatchCard: {
    background: "#0c1728",
    border: "1px solid #1c2e47",
    borderRadius: 12,
    padding: "22px 24px",
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  dispatchHeader: {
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
  cardTitle: {
    margin: "3px 0 0",
    fontSize: 17,
    fontWeight: 800,
    color: "#ffffff",
  },
  activePreemptBadge: {
    fontSize: 11,
    fontWeight: 800,
    color: "#ff4d5a",
    background: "#38171d",
    border: "1px solid #782a36",
    padding: "6px 12px",
    borderRadius: 8,
  },
  dispatchBody: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  dispatchFormRow: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
    gap: 16,
  },
  formCol: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  formLabel: {
    fontSize: 11,
    fontWeight: 750,
    color: "#8fa8c9",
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
  dispatchBtnRow: {
    display: "flex",
    gap: 12,
    flexWrap: "wrap",
  },
  dispatchBtn: {
    padding: "12px 20px",
    borderRadius: 8,
    border: 0,
    background: "linear-gradient(135deg, #ff4d5a, #c72c38)",
    color: "#ffffff",
    fontWeight: 800,
    fontSize: 13,
    cursor: "pointer",
    boxShadow: "0 2px 10px rgba(255, 77, 90, 0.3)",
  },
  clearBtn: {
    padding: "12px 20px",
    borderRadius: 8,
    border: "1px solid #287a67",
    background: "#12332a",
    color: "#55d99a",
    fontWeight: 800,
    fontSize: 13,
    cursor: "pointer",
  },
  statusBox: {
    padding: "12px 16px",
    borderRadius: 8,
    background: "#14243b",
    border: "1px solid #233b5d",
    color: "#a6c7f5",
    fontSize: 12,
    fontWeight: 650,
  },
  card: {
    background: "#0c1728",
    border: "1px solid #1c2e47",
    borderRadius: 12,
    padding: "20px 24px",
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
  },
  filterTabs: {
    display: "flex",
    gap: 6,
  },
  filterBtn: {
    padding: "5px 12px",
    borderRadius: 6,
    border: "1px solid #22344d",
    background: "#101d30",
    color: "#8fa8c9",
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
  },
  filterBtnActive: {
    background: "#223d66",
    color: "#ffffff",
    borderColor: "#4a7ab8",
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
    borderBottom: "1px solid #1a2a40",
  },
  th: {
    padding: "10px 12px",
    fontSize: 10,
    fontWeight: 800,
    color: "#6b83a2",
    letterSpacing: 0.8,
  },
  tr: {
    borderBottom: "1px solid #142033",
  },
  td: {
    padding: "12px",
    fontSize: 12,
    color: "#d0deed",
  },
};
