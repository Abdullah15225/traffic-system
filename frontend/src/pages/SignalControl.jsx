import React, { useState, useEffect } from "react";
import { IconRefresh, IconSliders } from "../components/Icons.jsx";
import DispatchEventReview from "../components/DispatchEventReview.jsx";

export default function SignalControl({
  lanes = [],
  apiUrl,
  session,
  sendControl,
  busyLane,
  onConfirmDispatchEvent,
  isDemo = false,
  demoHandlers,
}) {
  const [lanesConfig, setLanesConfig] = useState([]);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [editingLane, setEditingLane] = useState(null);
  const [editForm, setEditForm] = useState({ capacity: 30, min_green_seconds: 10, max_green_seconds: 60 });
  const [saveStatus, setSaveStatus] = useState("");
  const [dispatchEvents, setDispatchEvents] = useState([]);
  const [controllerStatus, setControllerStatus] = useState({
    provider: "simulator",
    label: "Software simulator",
    status: "active",
    message: "No physical signal controller is connected.",
  });

  const fetchLanesConfig = async () => {
    if (isDemo) {
      setLanesConfig(lanes);
      setLoadingConfig(false);
      return;
    }
    try {
      setLoadingConfig(true);
      const res = await fetch(`${apiUrl}/api/lanes/details`, {
        headers: { Authorization: `Bearer ${session?.access_token}` },
      });
      const data = await res.json();
      if (data.lanes) {
        setLanesConfig(data.lanes);
      }
    } catch (e) {
      console.error("Failed to load lanes config:", e);
    } finally {
      setLoadingConfig(false);
    }
  };

  useEffect(() => {
    fetchLanesConfig();
  }, [isDemo]);

  useEffect(() => {
    if (isDemo || !apiUrl || !session?.access_token) {
      setControllerStatus({
        provider: "simulator",
        label: "Software simulator",
        status: "active",
        message: "Demo mode only; no physical signal controller is connected.",
      });
      return undefined;
    }
    let active = true;
    fetch(`${apiUrl}/api/controller/status`, {
      headers: { Authorization: `Bearer ${session.access_token}` },
    })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Controller status is unavailable.");
        if (active) setControllerStatus(data);
      })
      .catch((error) => {
        if (active) {
          setControllerStatus({
            provider: "unavailable",
            label: "Controller status unavailable",
            status: "error",
            message: error.message,
          });
        }
      });
    return () => {
      active = false;
    };
  }, [apiUrl, isDemo, session?.access_token]);

  useEffect(() => {
    if (isDemo || !apiUrl || !session?.access_token) {
      setDispatchEvents([]);
      return undefined;
    }
    let active = true;
    const loadEvents = async () => {
      try {
        const response = await fetch(`${apiUrl}/api/dispatch/events`, {
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Dispatch events are unavailable.");
        if (active) setDispatchEvents(data.events || []);
      } catch (error) {
        if (active) console.error("Failed to load dispatch events:", error);
      }
    };
    loadEvents();
    const interval = setInterval(loadEvents, 8000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [apiUrl, isDemo, session?.access_token]);

  useEffect(() => {
    if (isDemo && lanes.length > 0 && !editingLane) {
      setLanesConfig(lanes);
    }
  }, [isDemo, lanes, editingLane]);

  const handleEditClick = (lane) => {
    setEditingLane(lane.lane_id);
    setEditForm({
      capacity: lane.capacity,
      min_green_seconds: lane.min_green_seconds,
      max_green_seconds: lane.max_green_seconds,
    });
  };

  const handleSaveClick = async (laneId) => {
    if (isDemo && demoHandlers?.updateLaneConfig) {
      demoHandlers.updateLaneConfig(laneId, editForm);
      setSaveStatus(`Saved ${laneId} timing bounds (Demo Mode).`);
      setEditingLane(null);
      setTimeout(() => setSaveStatus(""), 4000);
      return;
    }
    try {
      setSaveStatus(`Saving ${laneId}...`);
      const res = await fetch(`${apiUrl}/api/lanes/update`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({
          lane_id: laneId,
          capacity: editForm.capacity,
          min_green_seconds: editForm.min_green_seconds,
          max_green_seconds: editForm.max_green_seconds,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setSaveStatus(`Saved ${laneId} successfully to MySQL!`);
      setEditingLane(null);
      fetchLanesConfig();
      setTimeout(() => setSaveStatus(""), 4000);
    } catch (err) {
      setSaveStatus(`Error: ${err.message}`);
    }
  };

  const activeGreen = lanes.find((l) => l.signal_state === "GREEN");

  return (
    <div style={styles.container}>
      {/* PHASE SEQUENCE VISUALIZER */}
      <section style={styles.card}>
        <div style={styles.cardHeader}>
          <div>
            <span style={styles.eyebrow}>TIMING & PHASE ARCHITECTURE</span>
            <h3 style={styles.cardTitle}>Four-Approach Signal Sequence</h3>
            <p style={{ margin: "6px 0 0", color: "var(--text-sub)", fontSize: 11 }}>
              {controllerStatus.label} · {controllerStatus.message}
              {controllerStatus.dispatch_mqtt && ` Dispatch MQTT: ${controllerStatus.dispatch_mqtt.state}.`}
            </p>
          </div>
          <span style={styles.cycleBadge}>SOFTWARE SIGNAL CONTROL</span>
        </div>

        <div className="kpi-equal-grid">
          {["northbound", "eastbound", "southbound", "westbound"].map((id, idx) => {
            const laneData = lanes.find((l) => l.lane_id === id);
            const isGreen = laneData?.signal_state === "GREEN";
            const isYellow = laneData?.signal_state === "YELLOW";

            return (
              <div
                key={id}
                style={{
                  ...styles.phaseNode,
                  borderColor: isGreen ? "var(--green-text)" : isYellow ? "var(--yellow-text)" : "var(--border-tab)",
                  background: isGreen ? "var(--green-bg-phase)" : isYellow ? "var(--yellow-bg-alt)" : "var(--bg-card-inner)",
                  boxShadow: isGreen ? "0 0 16px rgba(85,217,154,0.25)" : "none",
                }}
              >
                <div style={styles.phaseNumber}>PHASE {idx + 1}</div>
                <div style={styles.phaseTitle}>{id.toUpperCase()}</div>
                <div
                  style={{
                    ...styles.phaseStatusPill,
                    color: isGreen ? "var(--green-text)" : isYellow ? "var(--yellow-text)" : "var(--red-text)",
                  }}
                >
                  {laneData?.signal_state || "RED"}
                </div>
                <div style={styles.phaseTimeSub}>
                  {laneData ? `${laneData.green_time_seconds}s target` : "30s"}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {!isDemo && (
        <section style={styles.card}>
          <div style={styles.cardHeader}>
            <div>
              <span style={styles.eyebrow}>REST / MQTT DISPATCH</span>
              <h3 style={styles.cardTitle}>Incoming Priority Requests</h3>
            </div>
            <span style={styles.readOnlyNote}>
              Review only until explicitly confirmed; software simulation, no hardware output.
            </span>
          </div>
          <DispatchEventReview
            events={dispatchEvents}
            onConfirm={onConfirmDispatchEvent}
          />
        </section>
      )}

      {/* LANE CONFIGURATION TABLE (MYSQL BACKED) */}
      <section style={styles.card}>
        <div style={styles.cardHeader}>
          <div>
            <span style={styles.eyebrow}>CONFIGURATION DATABASE (MYSQL)</span>
            <h3 style={styles.cardTitle}>Lane Capacity & Green Timing Bounds</h3>
          </div>
          {saveStatus && <span style={styles.saveAlert}>{saveStatus}</span>}
        </div>

        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr style={styles.thRow}>
                <th style={styles.th}>LANE ID</th>
                <th style={styles.th}>NAME</th>
                <th style={styles.th}>CAPACITY (VEH)</th>
                <th style={styles.th}>MIN GREEN (SEC)</th>
                <th style={styles.th}>MAX GREEN (SEC)</th>
                <th style={styles.th}>ACTIVE SIGNAL</th>
                <th style={styles.th}>ACTIONS</th>
              </tr>
            </thead>
            <tbody>
              {lanesConfig.map((lane) => {
                const liveLane = lanes.find((l) => l.lane_id === lane.lane_id);
                const isEditing = editingLane === lane.lane_id;

                return (
                  <tr key={lane.lane_id} style={styles.tr}>
                    <td style={{ ...styles.td, fontFamily: "monospace", color: "var(--text-accent)", fontWeight: 700 }}>
                      {lane.lane_id}
                    </td>
                    <td style={styles.td}>{lane.name}</td>
                    <td style={styles.td}>
                      {isEditing ? (
                        <input
                          type="number"
                          value={editForm.capacity}
                          onChange={(e) => setEditForm({ ...editForm, capacity: e.target.value })}
                          style={styles.inlineInput}
                        />
                      ) : (
                        lane.capacity
                      )}
                    </td>
                    <td style={styles.td}>
                      {isEditing ? (
                        <input
                          type="number"
                          value={editForm.min_green_seconds}
                          onChange={(e) => setEditForm({ ...editForm, min_green_seconds: e.target.value })}
                          style={styles.inlineInput}
                        />
                      ) : (
                        `${lane.min_green_seconds}s`
                      )}
                    </td>
                    <td style={styles.td}>
                      {isEditing ? (
                        <input
                          type="number"
                          value={editForm.max_green_seconds}
                          onChange={(e) => setEditForm({ ...editForm, max_green_seconds: e.target.value })}
                          style={styles.inlineInput}
                        />
                      ) : (
                        `${lane.max_green_seconds}s`
                      )}
                    </td>
                    <td style={styles.td}>
                      <span
                        style={{
                          padding: "3px 8px",
                          borderRadius: 10,
                          fontSize: 10,
                          fontWeight: 800,
                          background: liveLane?.signal_state === "GREEN" ? "var(--green-bg)" : "var(--red-bg)",
                          color: liveLane?.signal_state === "GREEN" ? "var(--green-text)" : "var(--red-text)",
                        }}
                      >
                        {liveLane?.signal_state || "RED"}
                      </span>
                    </td>
                    <td style={styles.td}>
                      {isEditing ? (
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            onClick={() => handleSaveClick(lane.lane_id)}
                            style={styles.saveBtn}
                          >
                            Save
                          </button>
                          <button
                            onClick={() => setEditingLane(null)}
                            style={styles.cancelBtn}
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => handleEditClick(lane)}
                          style={{ ...styles.editBtn, display: "inline-flex", alignItems: "center", gap: 6 }}
                        >
                          <IconSliders size={13} /> Configure
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* MANUAL OVERRIDE MATRIX */}
      <section style={styles.card}>
        <div style={styles.cardHeader}>
          <div>
            <span style={styles.eyebrow}>SAFETY INTERLOCK CONSOLE</span>
            <h3 style={styles.cardTitle}>Manual Phase Override & System Resumption</h3>
          </div>
          <button
            onClick={() =>
              sendControl("/api/release-override", {
                intersection_id: "demo-junction",
              }, "global")
            }
            style={{ ...styles.resumeGlobalBtn, display: "inline-flex", alignItems: "center", gap: 8 }}
          >
            <IconRefresh size={13} /> Release All Overrides · Resume AI Control
          </button>
        </div>

        <div className="kpi-equal-grid">
          {lanes.map((lane) => {
            const isBusy = busyLane === `demo-junction:${lane.lane_id}`;
            return (
              <div key={lane.lane_id} style={styles.overrideCard}>
                <div style={styles.overrideCardTop}>
                  <h4 style={styles.overrideLaneName}>{lane.lane_id.toUpperCase()}</h4>
                  <span style={{ fontSize: 11, fontWeight: 700, color: "var(--text-secondary-alt)" }}>
                    Mode: {lane.control_mode}
                  </span>
                </div>
                <div style={styles.overrideBtnsRow}>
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
                </div>
              </div>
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
    gap: 24,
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
  readOnlyNote: {
    padding: "8px 12px",
    borderRadius: 8,
    background: "var(--bg-status-box)",
    border: "1px solid var(--border-elevated)",
    color: "var(--text-nav-badge)",
    fontSize: 11,
    fontWeight: 650,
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
  cycleBadge: {
    fontSize: 10,
    fontWeight: 800,
    color: "var(--green-text)",
    background: "var(--bg-cycle-badge)",
    border: "1px solid var(--border-cycle-badge)",
    padding: "5px 12px",
    borderRadius: 16,
  },
  saveAlert: {
    fontSize: 11,
    fontWeight: 800,
    color: "var(--green-text)",
    background: "var(--green-bg)",
    border: "1px solid var(--green-border)",
    padding: "4px 10px",
    borderRadius: 8,
  },
  phaseRingRow: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
    gap: 14,
  },
  phaseNode: {
    borderRadius: 10,
    border: "1px solid",
    padding: "16px",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    textAlign: "center",
    gap: 6,
    transition: "all .2s ease",
  },
  phaseNumber: {
    fontSize: 9,
    fontWeight: 800,
    color: "var(--text-label-alt)",
    letterSpacing: 0.8,
  },
  phaseTitle: {
    fontSize: 14,
    fontWeight: 800,
    color: "var(--text-strong)",
  },
  phaseStatusPill: {
    fontSize: 12,
    fontWeight: 850,
    letterSpacing: 0.5,
  },
  phaseTimeSub: {
    fontSize: 10,
    color: "var(--text-muted-alt)",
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
  inlineInput: {
    width: 60,
    padding: "4px 8px",
    borderRadius: 6,
    border: "1px solid var(--border-inline-input)",
    background: "var(--bg-inline-input)",
    color: "var(--text-strong)",
    fontSize: 12,
    outline: "none",
  },
  editBtn: {
    padding: "5px 10px",
    borderRadius: 6,
    border: "1px solid var(--border-btn)",
    background: "var(--bg-edit-btn)",
    color: "var(--text-link-soft)",
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
  },
  saveBtn: {
    padding: "5px 10px",
    borderRadius: 6,
    border: 0,
    background: "#55d99a",
    color: "#08271e",
    fontSize: 11,
    fontWeight: 800,
    cursor: "pointer",
  },
  cancelBtn: {
    padding: "5px 10px",
    borderRadius: 6,
    border: "1px solid var(--border-cancel-btn)",
    background: "transparent",
    color: "var(--text-cancel-btn)",
    fontSize: 11,
    cursor: "pointer",
  },
  resumeGlobalBtn: {
    padding: "9px 16px",
    borderRadius: 8,
    border: "1px solid var(--green-border-btn)",
    background: "var(--green-bg-btn-alt)",
    color: "var(--green-text)",
    fontWeight: 800,
    fontSize: 12,
    cursor: "pointer",
  },
  overrideGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: 14,
  },
  overrideCard: {
    background: "var(--bg-card-inner)",
    border: "1px solid var(--border-card-inner)",
    borderRadius: 10,
    padding: "14px",
    display: "flex",
    flexDirection: "column",
    gap: 12,
  },
  overrideCardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  overrideLaneName: {
    margin: 0,
    fontSize: 13,
    fontWeight: 800,
    color: "var(--text-strong)",
  },
  overrideBtnsRow: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 8,
  },
  forceGreenBtn: {
    padding: "8px 6px",
    border: 0,
    borderRadius: 6,
    color: "#08271e",
    background: "#55d99a",
    fontWeight: 800,
    fontSize: 11,
    cursor: "pointer",
  },
  forceRedBtn: {
    padding: "8px 6px",
    border: 0,
    borderRadius: 6,
    color: "#3a1016",
    background: "#ff727a",
    fontWeight: 800,
    fontSize: 11,
    cursor: "pointer",
  },
};
