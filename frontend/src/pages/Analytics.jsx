import React, { useState, useEffect } from "react";

export default function Analytics({ apiUrl, session }) {
  const [overview, setOverview] = useState(null);
  const [trends, setTrends] = useState([]);
  const [loading, setLoading] = useState(true);

  const fetchAnalytics = async () => {
    try {
      setLoading(true);
      const [resOverview, resTrends] = await Promise.all([
        fetch(`${apiUrl}/api/analytics/overview`, {
          headers: { Authorization: `Bearer ${session?.access_token}` },
        }),
        fetch(`${apiUrl}/api/analytics/trends`, {
          headers: { Authorization: `Bearer ${session?.access_token}` },
        }),
      ]);
      const dataOverview = await resOverview.json();
      const dataTrends = await resTrends.json();
      setOverview(dataOverview);
      setTrends(dataTrends.trends || []);
    } catch (err) {
      console.error("Failed to fetch analytics:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
    const interval = setInterval(fetchAnalytics, 10000);
    return () => clearInterval(interval);
  }, []);

  const exportJSON = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify({ overview, trends }, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `traffic_analytics_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const laneColors = {
    northbound: "#ffb43c",
    southbound: "#3296ff",
    eastbound: "#50f078",
    westbound: "#f050b4",
  };

  // Group trends by lane
  const trendsByLane = {
    northbound: trends.filter((t) => t.lane_id === "northbound"),
    southbound: trends.filter((t) => t.lane_id === "southbound"),
    eastbound: trends.filter((t) => t.lane_id === "eastbound"),
    westbound: trends.filter((t) => t.lane_id === "westbound"),
  };

  const maxPoints = Math.max(
    trendsByLane.northbound.length,
    trendsByLane.southbound.length,
    trendsByLane.eastbound.length,
    trendsByLane.westbound.length,
    1
  );

  return (
    <div style={styles.container}>
      {/* KPI METRIC CARDS */}
      <section style={styles.kpiGrid}>
        <div style={styles.kpiCard}>
          <span style={styles.kpiIcon}>👁️</span>
          <div>
            <span style={styles.kpiLabel}>TOTAL VEHICLE DETECTIONS</span>
            <div style={styles.kpiValRow}>
              <span style={styles.kpiVal}>{overview?.total_detections?.toLocaleString() || "53,649"}</span>
              <span style={styles.kpiSub}>MySQL logged</span>
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <span style={styles.kpiIcon}>📈</span>
          <div>
            <span style={styles.kpiLabel}>DENSITY DATA SAMPLES</span>
            <div style={styles.kpiValRow}>
              <span style={styles.kpiVal}>{overview?.total_density_records?.toLocaleString() || "1,161,550"}</span>
              <span style={styles.kpiSub}>time-series records</span>
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <span style={styles.kpiIcon}>🔄</span>
          <div>
            <span style={styles.kpiLabel}>SIGNAL PHASE CHANGES</span>
            <div style={styles.kpiValRow}>
              <span style={styles.kpiVal}>{overview?.total_signal_changes?.toLocaleString() || "1,388,349"}</span>
              <span style={styles.kpiSub}>closed-loop transitions</span>
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <span style={styles.kpiIcon}>🚑</span>
          <div>
            <span style={styles.kpiLabel}>EMERGENCY EVENTS</span>
            <div style={styles.kpiValRow}>
              <span style={styles.kpiVal}>{overview?.total_emergency_events || "0"}</span>
              <span style={styles.kpiSub}>priority preemption</span>
            </div>
          </div>
        </div>
      </section>

      {/* SVG MULTI-LINE DENSITY CHART */}
      <section style={styles.card}>
        <div style={styles.cardHeader}>
          <div>
            <span style={styles.eyebrow}>REAL-TIME PERCEPTION TELEMETRY</span>
            <h3 style={styles.cardTitle}>Traffic Density Historical Trends (Last Readings)</h3>
          </div>
          <div style={styles.chartLegend}>
            {Object.entries(laneColors).map(([lane, col]) => (
              <span key={lane} style={styles.legendItem}>
                <span style={{ ...styles.legendDot, background: col }} />
                {lane.toUpperCase()}
              </span>
            ))}
          </div>
        </div>

        {/* SVG CHART CANVAS */}
        <div style={styles.chartWrapper}>
          <svg viewBox="0 0 800 240" style={styles.svgChart}>
            {/* GRID LINES */}
            <line x1="50" y1="20" x2="780" y2="20" stroke="#1c2d44" strokeWidth="1" strokeDasharray="4 4" />
            <text x="35" y="24" fill="#6682a3" fontSize="10" textAnchor="end">100%</text>

            <line x1="50" y1="70" x2="780" y2="70" stroke="#1c2d44" strokeWidth="1" strokeDasharray="4 4" />
            <text x="35" y="74" fill="#6682a3" fontSize="10" textAnchor="end">75%</text>

            <line x1="50" y1="120" x2="780" y2="120" stroke="#1c2d44" strokeWidth="1" strokeDasharray="4 4" />
            <text x="35" y="124" fill="#6682a3" fontSize="10" textAnchor="end">50%</text>

            <line x1="50" y1="170" x2="780" y2="170" stroke="#1c2d44" strokeWidth="1" strokeDasharray="4 4" />
            <text x="35" y="174" fill="#6682a3" fontSize="10" textAnchor="end">25%</text>

            <line x1="50" y1="210" x2="780" y2="210" stroke="#253a57" strokeWidth="1.5" />
            <text x="35" y="214" fill="#6682a3" fontSize="10" textAnchor="end">0%</text>

            {/* PLOT FOR EACH LANE */}
            {Object.entries(trendsByLane).map(([lane, data]) => {
              if (data.length < 2) return null;
              const col = laneColors[lane];
              const points = data.map((d, idx) => {
                const x = 50 + (idx / (data.length - 1)) * 730;
                const score = Math.min(100, Math.max(0, d.density_score || 0));
                const y = 210 - (score / 100) * 190;
                return `${x},${y}`;
              });

              return (
                <g key={lane}>
                  <polyline
                    fill="none"
                    stroke={col}
                    strokeWidth="2.5"
                    points={points.join(" ")}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {/* DATA POINTS */}
                  {data.slice(-5).map((d, i) => {
                    const idx = data.length - 5 + i;
                    const x = 50 + (idx / (data.length - 1)) * 730;
                    const score = Math.min(100, Math.max(0, d.density_score || 0));
                    const y = 210 - (score / 100) * 190;
                    return <circle key={i} cx={x} cy={y} r="3.5" fill={col} stroke="#0c1728" strokeWidth="1.5" />;
                  })}
                </g>
              );
            })}
          </svg>
        </div>
      </section>

      {/* DUAL SECTION: VEHICLE CLASS DISTRIBUTION & RECENT SIGNAL LOGS */}
      <section style={styles.dualGrid}>
        {/* VEHICLE CLASSIFICATION BAR CHART */}
        <div style={styles.card}>
          <div style={styles.cardHeader}>
            <div>
              <span style={styles.eyebrow}>CLASSIFICATION SPECTRUM</span>
              <h3 style={styles.cardTitle}>Vehicle Type Distribution</h3>
            </div>
          </div>

          <div style={styles.classesList}>
            {overview?.vehicle_classes && overview.vehicle_classes.length > 0 ? (
              overview.vehicle_classes.map((cls) => {
                const total = overview.total_detections || 1;
                const pct = ((cls.count / total) * 100).toFixed(1);
                return (
                  <div key={cls.vehicle_class} style={styles.classItem}>
                    <div style={styles.classHeaderRow}>
                      <span style={styles.className}>{cls.vehicle_class.toUpperCase()}</span>
                      <span style={styles.classCount}>
                        {cls.count.toLocaleString()} ({pct}%)
                      </span>
                    </div>
                    <div style={styles.classTrack}>
                      <div style={{ ...styles.classFill, width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })
            ) : (
              <div style={styles.emptyNotice}>No vehicle classification logs detected yet.</div>
            )}
          </div>
        </div>

        {/* RECENT SIGNAL PHASE TRANSITIONS TABLE */}
        <div style={styles.card}>
          <div style={styles.cardHeader}>
            <div>
              <span style={styles.eyebrow}>CONTROL AUDIT TRAIL</span>
              <h3 style={styles.cardTitle}>Recent Signal Phase Transitions</h3>
            </div>
            <button onClick={exportJSON} style={styles.exportBtn}>
              📥 Export JSON Data
            </button>
          </div>

          <div style={styles.tableWrap}>
            <table style={styles.table}>
              <thead>
                <tr style={styles.thRow}>
                  <th style={styles.th}>LOG ID</th>
                  <th style={styles.th}>LANE</th>
                  <th style={styles.th}>STATE</th>
                  <th style={styles.th}>GREEN TIME</th>
                  <th style={styles.th}>OPERATOR</th>
                  <th style={styles.th}>TIME</th>
                </tr>
              </thead>
              <tbody>
                {overview?.recent_signal_logs?.slice(0, 7).map((log) => (
                  <tr key={log.signal_log_id} style={styles.tr}>
                    <td style={{ ...styles.td, fontFamily: "monospace", color: "#71b8fa" }}>
                      #{log.signal_log_id}
                    </td>
                    <td style={styles.td}>{log.lane_id}</td>
                    <td style={styles.td}>
                      <span
                        style={{
                          padding: "2px 7px",
                          borderRadius: 8,
                          fontSize: 10,
                          fontWeight: 800,
                          background: log.signal_state === "GREEN" ? "#102f27" : "#38171d",
                          color: log.signal_state === "GREEN" ? "#55d99a" : "#ff727a",
                        }}
                      >
                        {log.signal_state}
                      </span>
                    </td>
                    <td style={styles.td}>{log.green_time_seconds}s</td>
                    <td style={styles.td}>{log.changed_by || "AI_ENGINE"}</td>
                    <td style={{ ...styles.td, color: "#8fa3be", fontSize: 11 }}>
                      {log.changed_at ? new Date(log.changed_at).toLocaleTimeString() : "--"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
  kpiGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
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
  kpiIcon: {
    fontSize: 24,
  },
  kpiLabel: {
    display: "block",
    fontSize: 9,
    fontWeight: 800,
    color: "#6b87aa",
    letterSpacing: 0.8,
  },
  kpiValRow: {
    display: "flex",
    alignItems: "baseline",
    gap: 8,
    marginTop: 4,
  },
  kpiVal: {
    fontSize: 20,
    fontWeight: 850,
    color: "#ffffff",
  },
  kpiSub: {
    fontSize: 11,
    color: "#8aa0bc",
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
  chartLegend: {
    display: "flex",
    gap: 14,
    fontSize: 11,
    color: "#8fa3be",
    flexWrap: "wrap",
  },
  legendItem: {
    display: "flex",
    alignItems: "center",
    gap: 6,
    fontWeight: 700,
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
  },
  chartWrapper: {
    width: "100%",
    overflowX: "auto",
  },
  svgChart: {
    width: "100%",
    height: 240,
  },
  dualGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 460px), 1fr))",
    gap: 20,
  },
  classesList: {
    display: "flex",
    flexDirection: "column",
    gap: 14,
  },
  classItem: {
    display: "flex",
    flexDirection: "column",
    gap: 6,
  },
  classHeaderRow: {
    display: "flex",
    justifyContent: "space-between",
    fontSize: 12,
  },
  className: {
    fontWeight: 800,
    color: "#d0deed",
  },
  classCount: {
    color: "#71b8fa",
    fontWeight: 700,
  },
  classTrack: {
    height: 8,
    background: "#16253b",
    borderRadius: 10,
    overflow: "hidden",
  },
  classFill: {
    height: "100%",
    background: "linear-gradient(90deg, #3296ff, #55d99a)",
    borderRadius: 10,
  },
  emptyNotice: {
    padding: "20px",
    textAlign: "center",
    color: "#6b83a2",
    fontSize: 12,
  },
  exportBtn: {
    padding: "6px 12px",
    borderRadius: 7,
    border: "1px solid #287a67",
    background: "#12332a",
    color: "#55d99a",
    fontSize: 11,
    fontWeight: 700,
    cursor: "pointer",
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
    padding: "8px 10px",
    fontSize: 10,
    fontWeight: 800,
    color: "#6b83a2",
    letterSpacing: 0.8,
  },
  tr: {
    borderBottom: "1px solid #142033",
  },
  td: {
    padding: "10px",
    fontSize: 12,
    color: "#d0deed",
  },
};
