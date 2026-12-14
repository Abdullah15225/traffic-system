import React, { useState, useEffect } from "react";
import { IconAlert, IconShieldCheck } from "../components/Icons.jsx";
import DispatchEventReview from "../components/DispatchEventReview.jsx";

export default function IncidentDispatch({
  apiUrl,
  session,
  activeAlert,
  onResolveEmergency,
  resolvingEmergency,
  onConfirmDispatchEvent,
  isDemo = false,
  demoHandlers,
}) {
  const [alerts, setAlerts] = useState([]);
  const [emergencies, setEmergencies] = useState([]);
  const [dispatchEvents, setDispatchEvents] = useState([]);
  const [selectedLane, setSelectedLane] = useState("northbound");
  const [selectedVehicle, setSelectedVehicle] = useState("ambulance");
  const [etaSeconds, setEtaSeconds] = useState(60);
  const [priorityLevel, setPriorityLevel] = useState(5);
  const [dispatchStatus, setDispatchStatus] = useState("");
  const [filterSeverity, setFilterSeverity] = useState("ALL");

  const fetchAlertsHistory = async () => {
    if (isDemo && demoHandlers?.getAlerts) {
      const data = demoHandlers.getAlerts();
      setAlerts(data.alerts || []);
      setEmergencies(data.emergencies || []);
      return;
    }
    try {
      const res = await fetch(`${apiUrl}/api/alerts/history`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load incident history.");
      if (data.alerts) setAlerts(data.alerts);
      if (data.emergencies) setEmergencies(data.emergencies);
      const eventResponse = await fetch(`${apiUrl}/api/dispatch/events`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      const eventData = await eventResponse.json();
      if (!eventResponse.ok) throw new Error(eventData.error || "Could not load dispatch events.");
      setDispatchEvents(eventData.events || []);
    } catch (e) {
      console.error("Failed to load alerts:", e);
    }
  };

  useEffect(() => {
    fetchAlertsHistory();
    const interval = setInterval(fetchAlertsHistory, isDemo ? 2000 : 8000);
    return () => clearInterval(interval);
  }, [isDemo, activeAlert]);

  const handleSimulateDispatch = () => {
    if (!demoHandlers?.simulateEmergency) return;
    if (!window.confirm("Simulate an emergency dispatch in demo mode? This does not send an external dispatch or control physical signals.")) {
      return;
    }
    demoHandlers.simulateEmergency({
      incident_id: `demo-${Date.now()}`,
      unit_type: selectedVehicle,
      approach_direction: selectedLane,
      eta_seconds: Number(etaSeconds),
      priority_level: Number(priorityLevel),
      clear_event: false,
    });
    setDispatchStatus(`${selectedVehicle.toUpperCase()} arrival simulated on ${selectedLane.toUpperCase()}.`);
  };

  const severityColors = {
    CRITICAL: { text: "var(--red-text-strong)", bg: "var(--red-bg-crit)", border: "var(--red-border-crit)" },
    HIGH: { text: "var(--yellow-text)", bg: "var(--yellow-bg-high)", border: "var(--yellow-border-high)" },
    MEDIUM: { text: "var(--text-accent)", bg: "var(--blue-bg-med)", border: "var(--blue-border-med)" },
    LOW: { text: "var(--green-text)", bg: "var(--green-bg)", border: "var(--green-border)" },
  };

  const filteredAlerts = alerts.filter((a) => {
    if (filterSeverity === "ALL") return true;
    return a.severity === filterSeverity;
  });

  return (
    <div style={styles.container}>
      {isDemo && (
      <section style={styles.dispatchCard}>
        <div style={styles.dispatchHeader}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <span
              style={{
                width: 40,
                height: 40,
                borderRadius: 10,
                background: "var(--red-bg)",
                border: "1px solid var(--red-border)",
                color: "var(--red-text)",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <IconAlert size={20} />
            </span>
            <div>
              <span style={styles.eyebrow}>DEMO MODE ONLY</span>
              <h3 style={styles.cardTitle}>Emergency Arrival Simulation</h3>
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
                <option value="northbound">Northbound Corridor (CAM-01)</option>
                <option value="southbound">Southbound Corridor (CAM-02)</option>
                <option value="eastbound">Eastbound Corridor (CAM-03)</option>
                <option value="westbound">Westbound Corridor (CAM-04)</option>
              </select>
            </div>

            <div style={styles.formCol}>
              <label style={styles.formLabel}>Emergency Vehicle Type:</label>
              <select
                value={selectedVehicle}
                onChange={(e) => setSelectedVehicle(e.target.value)}
                style={styles.selectInput}
              >
                <option value="ambulance">Emergency Medical Ambulance</option>
                <option value="fire_truck">Heavy Fire Engine / Ladder</option>
                <option value="police_car">Police Interceptor / Patrol</option>
              </select>
            </div>
            <div style={styles.formCol}>
              <label style={styles.formLabel}>Estimated arrival (seconds):</label>
              <input
                type="number"
                min="0"
                max="86400"
                value={etaSeconds}
                onChange={(event) => setEtaSeconds(event.target.value)}
                style={styles.selectInput}
              />
            </div>
            <div style={styles.formCol}>
              <label style={styles.formLabel}>Priority level (1–5):</label>
              <select
                value={priorityLevel}
                onChange={(event) => setPriorityLevel(event.target.value)}
                style={styles.selectInput}
              >
                {[1, 2, 3, 4, 5].map((priority) => (
                  <option key={priority} value={priority}>{priority}</option>
                ))}
              </select>
            </div>
          </div>

          <div style={styles.dispatchBtnRow}>
            <button
              onClick={handleSimulateDispatch}
              style={{ ...styles.dispatchBtn, display: "inline-flex", alignItems: "center", gap: 8 }}
            >
              <IconAlert size={15} />
              Simulate Emergency Dispatch
            </button>

            {activeAlert && (
              <button
                disabled={resolvingEmergency}
                onClick={onResolveEmergency}
                style={{ ...styles.clearBtn, display: "inline-flex", alignItems: "center", gap: 8 }}
              >
                <IconShieldCheck size={15} />
                {resolvingEmergency ? "Restoring..." : "Clear Preemption & Restore AI Flow"}
              </button>
            )}
          </div>

          {dispatchStatus && <div style={styles.statusBox}>{dispatchStatus}</div>}
        </div>
      </section>
      )}

      {!isDemo && (
        <section style={styles.card}>
          <div style={styles.cardHeader}>
            <div>
              <span style={styles.eyebrow}>REST / MQTT INGESTION</span>
              <h3 style={styles.cardTitle}>External Dispatch Events</h3>
            </div>
            <span style={styles.statusBox}>Incoming events never trigger preemption automatically.</span>
          </div>
          <DispatchEventReview events={dispatchEvents} onConfirm={onConfirmDispatchEvent} />
        </section>
      )}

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
                      <td style={{ ...styles.td, fontFamily: "monospace", color: "var(--text-accent)" }}>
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
                      <td style={{ ...styles.td, color: "var(--text-body-alt)" }}>{a.message}</td>
                      <td style={{ ...styles.td, color: "var(--text-muted)", fontSize: 11 }}>
                        {a.created_at ? new Date(a.created_at).toLocaleString() : "--"}
                      </td>
                      <td style={styles.td}>
                        <span
                          style={{
                            fontSize: 11,
                            fontWeight: 750,
                            color: a.resolved_at ? "var(--green-text)" : "var(--yellow-text)",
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
                  <td colSpan={6} style={{ ...styles.td, textAlign: "center", color: "var(--text-label)" }}>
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
    background: "var(--bg-card)",
    border: "1px solid var(--border-card)",
    borderRadius: 12,
    padding: "22px 24px",
    display: "flex",
    flexDirection: "column",
    gap: 16,
    boxShadow: "var(--shadow-card)",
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
    color: "var(--text-accent)",
    letterSpacing: 1.2,
  },
  cardTitle: {
    margin: "3px 0 0",
    fontSize: 17,
    fontWeight: 800,
    color: "var(--text-strong)",
  },
  activePreemptBadge: {
    fontSize: 11,
    fontWeight: 800,
    color: "var(--red-text-strong)",
    background: "var(--red-bg)",
    border: "1px solid var(--red-border)",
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
    color: "var(--text-secondary-alt)",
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
    border: "1px solid var(--green-border-btn)",
    background: "var(--green-bg-btn)",
    color: "var(--green-text)",
    fontWeight: 800,
    fontSize: 13,
    cursor: "pointer",
  },
  statusBox: {
    padding: "12px 16px",
    borderRadius: 8,
    background: "var(--bg-status-box)",
    border: "1px solid var(--border-elevated)",
    color: "var(--text-nav-badge)",
    fontSize: 12,
    fontWeight: 650,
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
  filterTabs: {
    display: "flex",
    gap: 6,
  },
  filterBtn: {
    padding: "5px 12px",
    borderRadius: 6,
    border: "1px solid var(--border-tab)",
    background: "var(--bg-tab)",
    color: "var(--text-secondary-alt)",
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
  },
  filterBtnActive: {
    background: "var(--bg-tab-active)",
    color: "var(--text-tab-active)",
    borderColor: "var(--border-tab-active)",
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
