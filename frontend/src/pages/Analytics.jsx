import React, { useState, useEffect } from "react";
import {
  IconActivity,
  IconAlert,
  IconCar,
  IconChart,
  IconDownload,
} from "../components/Icons.jsx";

export default function Analytics({ apiUrl, session, isDemo = false, demoHandlers }) {
  const [overview, setOverview] = useState(null);
  const [trends, setTrends] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hoverIdx, setHoverIdx] = useState(null);

  const fetchAnalytics = async () => {
    if (isDemo && demoHandlers?.getAnalytics) {
      const data = demoHandlers.getAnalytics();
      setOverview(data.overview);
      setTrends(data.trends || []);
      setLoading(false);
      return;
    }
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
    const interval = setInterval(fetchAnalytics, isDemo ? 2000 : 10000);
    return () => clearInterval(interval);
  }, [isDemo]);

  const exportJSON = () => {
    const dataStr =
      "data:text/json;charset=utf-8," +
      encodeURIComponent(JSON.stringify({ overview, trends }, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `traffic_analytics_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const exportCSV = () => {
    const header = "density_id,lane_id,vehicle_count,density_score,density_level,observed_at\n";
    const rows = trends
      .map(
        (t) =>
          `${t.density_id ?? ""},${t.lane_id},${t.vehicle_count},${t.density_score},${t.density_level},${t.observed_at ?? ""}`
      )
      .join("\n");
    const dataStr = "data:text/csv;charset=utf-8," + encodeURIComponent(header + rows);
    const a = document.createElement("a");
    a.setAttribute("href", dataStr);
    a.setAttribute("download", `traffic_trends_${Date.now()}.csv`);
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const laneColors = {
    northbound: "#ffb43c",
    southbound: "#3296ff",
    eastbound: "#50f078",
    westbound: "#f050b4",
  };

  const trendsByLane = {
    northbound: trends.filter((t) => t.lane_id === "northbound"),
    southbound: trends.filter((t) => t.lane_id === "southbound"),
    eastbound: trends.filter((t) => t.lane_id === "eastbound"),
    westbound: trends.filter((t) => t.lane_id === "westbound"),
  };

  const seriesLen = Math.max(
    trendsByLane.northbound.length,
    trendsByLane.southbound.length,
    trendsByLane.eastbound.length,
    trendsByLane.westbound.length,
    2
  );

  const handleSvgMouseMove = (event) => {
    const svg = event.currentTarget;
    const rect = svg.getBoundingClientRect();
    const relX = ((event.clientX - rect.left) / rect.width) * 800;
    const clamped = Math.max(50, Math.min(780, relX));
    const idx = Math.round(((clamped - 50) / 730) * (seriesLen - 1));
    setHoverIdx(idx);
  };

  return (
    <div style={styles.container}>
      {/* KPI METRIC CARDS */}
      <section className="kpi-equal-grid">
        <div style={styles.kpiCard}>
          <span style={styles.kpiIconWrap}><IconCar size={20} /></span>
          <div>
            <span style={styles.kpiLabel}>TOTAL VEHICLE DETECTIONS</span>
            <div style={styles.kpiValRow}>
              <span className="tabular-nums" style={styles.kpiVal}>{overview?.total_detections?.toLocaleString() || "0"}</span>
              <span style={styles.kpiSub}>{isDemo ? "Demo logged" : "MySQL logged"}</span>
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <span style={styles.kpiIconWrap}><IconChart size={20} /></span>
          <div>
            <span style={styles.kpiLabel}>DENSITY DATA SAMPLES</span>
            <div style={styles.kpiValRow}>
              <span className="tabular-nums" style={styles.kpiVal}>{overview?.total_density_records?.toLocaleString() || "0"}</span>
              <span style={styles.kpiSub}>time-series records</span>
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <span style={styles.kpiIconWrap}><IconActivity size={20} /></span>
          <div>
            <span style={styles.kpiLabel}>SIGNAL PHASE CHANGES</span>
            <div style={styles.kpiValRow}>
              <span className="tabular-nums" style={styles.kpiVal}>{overview?.total_signal_changes?.toLocaleString() || "0"}</span>
              <span style={styles.kpiSub}>closed-loop transitions</span>
            </div>
          </div>
        </div>

        <div style={styles.kpiCard}>
          <span style={{ ...styles.kpiIconWrap, color: "var(--red-text)" }}><IconAlert size={20} /></span>
          <div>
            <span style={styles.kpiLabel}>EMERGENCY EVENTS</span>
            <div style={styles.kpiValRow}>
              <span className="tabular-nums" style={styles.kpiVal}>{overview?.total_emergency_events ?? "0"}</span>
              <span style={styles.kpiSub}>priority preemption</span>
            </div>
          </div>
        </div>
      </section>

      {/* PER-LANE PERFORMANCE SUMMARY (from lane_stats) */}
      {overview?.lane_stats && overview.lane_stats.length > 0 && (
        <section className="kpi-equal-grid">
          {overview.lane_stats.map((ls) => {
            const col = laneColors[ls.lane_id] || "#71b8fa";
            return (
              <div key={ls.lane_id} style={{ ...styles.laneStatCard, borderTop: `3px solid ${col}` }}>
                <div style={styles.laneStatHead}>
                  <span style={{ fontSize: 12, fontWeight: 800, color: col }}>
                    {ls.lane_id.toUpperCase()}
                  </span>
                  <span style={styles.laneStatSamples}>{ls.samples} samples</span>
                </div>
                <div style={styles.laneStatMetrics}>
                  <div>
                    <div style={styles.laneStatVal}>{Number(ls.avg_density ?? 0).toFixed(1)}%</div>
                    <div style={styles.laneStatLbl}>Avg Density</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={styles.laneStatVal}>{ls.peak_vehicles ?? 0}</div>
                    <div style={styles.laneStatLbl}>Peak Vehicles</div>
                  </div>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* SVG MULTI-LINE DENSITY CHART */}
      <section style={styles.card}>
        <div style={styles.cardHeader}>
          <div>
            <span style={styles.eyebrow}>REAL-TIME PERCEPTION TELEMETRY</span>
            <h3 style={styles.cardTitle}>Traffic Density Historical Trends (Hover to Inspect)</h3>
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
          <svg
            viewBox="0 0 800 240"
            style={styles.svgChart}
            onMouseMove={handleSvgMouseMove}
            onMouseLeave={() => setHoverIdx(null)}
          >
            <defs>
              {Object.entries(laneColors).map(([lane, col]) => (
                <linearGradient key={lane} id={`grad-${lane}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={col} stopOpacity="0.22" />
                  <stop offset="100%" stopColor={col} stopOpacity="0.0" />
                </linearGradient>
              ))}
            </defs>

            {/* GRID LINES */}
            <line x1="50" y1="20" x2="780" y2="20" stroke="var(--chart-grid)" strokeWidth="1" strokeDasharray="4 4" />
            <text x="35" y="24" fill="var(--text-muted)" fontSize="10" textAnchor="end">100%</text>

            <line x1="50" y1="70" x2="780" y2="70" stroke="var(--chart-grid)" strokeWidth="1" strokeDasharray="4 4" />
            <text x="35" y="74" fill="var(--text-muted)" fontSize="10" textAnchor="end">75%</text>

            <line x1="50" y1="120" x2="780" y2="120" stroke="var(--chart-grid)" strokeWidth="1" strokeDasharray="4 4" />
            <text x="35" y="124" fill="var(--text-muted)" fontSize="10" textAnchor="end">50%</text>

            <line x1="50" y1="170" x2="780" y2="170" stroke="var(--chart-grid)" strokeWidth="1" strokeDasharray="4 4" />
            <text x="35" y="174" fill="var(--text-muted)" fontSize="10" textAnchor="end">25%</text>

            <line x1="50" y1="210" x2="780" y2="210" stroke="var(--chart-axis)" strokeWidth="1.5" />
            <text x="35" y="214" fill="var(--text-muted)" fontSize="10" textAnchor="end">0%</text>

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

              const areaPoints = `50,210 ${points.join(" ")} 780,210`;

              return (
                <g key={lane}>
                  <polygon points={areaPoints} fill={`url(#grad-${lane})`} />
                  <polyline
                    fill="none"
                    stroke={col}
                    strokeWidth="2.5"
                    points={points.join(" ")}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {data.slice(-5).map((d, i) => {
                    const idx = data.length - 5 + i;
                    const x = 50 + (idx / (data.length - 1)) * 730;
                    const score = Math.min(100, Math.max(0, d.density_score || 0));
                    const y = 210 - (score / 100) * 190;
                    return <circle key={i} cx={x} cy={y} r="3.5" fill={col} stroke="var(--chart-point-stroke)" strokeWidth="1.5" />;
                  })}
                </g>
              );
            })}

            {/* INTERACTIVE HOVER CROSSHAIR */}
            {hoverIdx !== null && (
              <line
                x1={50 + (hoverIdx / (seriesLen - 1)) * 730}
                y1="20"
                x2={50 + (hoverIdx / (seriesLen - 1)) * 730}
                y2="210"
                stroke="var(--text-accent)"
                strokeWidth="1"
                strokeDasharray="3 3"
              />
            )}
          </svg>
        </div>

        {/* HOVER READOUT STRIP */}
        {hoverIdx !== null && (
          <div style={styles.hoverReadout}>
            <span style={{ color: "var(--text-muted)", fontWeight: 700 }}>Sample #{hoverIdx + 1}:</span>
            {Object.entries(trendsByLane).map(([lane, data]) => {
              const pt = data[Math.min(hoverIdx, Math.max(0, data.length - 1))];
              if (!pt) return null;
              return (
                <span key={lane} style={{ color: laneColors[lane], fontWeight: 800 }}>
                  {lane.toUpperCase()}: {Number(pt.density_score).toFixed(1)}% ({pt.vehicle_count} veh)
                </span>
              );
            })}
          </div>
        )}
      </section>

      {/* DUAL SECTION: VEHICLE CLASS DISTRIBUTION & RECENT SIGNAL LOGS */}
      <section className="equal-dual-grid">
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
              <div style={styles.emptyNotice}>
                {loading ? "Loading vehicle classification logs..." : "No vehicle classification logs detected yet."}
              </div>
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
            <div style={{ display: "flex", gap: 8 }}>
              <button onClick={exportCSV} style={{ ...styles.exportBtn, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <IconDownload size={13} /> Export CSV
              </button>
              <button onClick={exportJSON} style={{ ...styles.exportBtn, display: "inline-flex", alignItems: "center", gap: 6 }}>
                <IconDownload size={13} /> Export JSON
              </button>
            </div>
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
                    <td style={{ ...styles.td, fontFamily: "monospace", color: "var(--text-accent)" }}>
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
                          background: log.signal_state === "GREEN" ? "var(--green-bg)" : "var(--red-bg)",
                          color: log.signal_state === "GREEN" ? "var(--green-text)" : "var(--red-text)",
                        }}
                      >
                        {log.signal_state}
                      </span>
                    </td>
                    <td style={styles.td}>{log.green_time_seconds}s</td>
                    <td style={styles.td}>{log.changed_by || "AI_ENGINE"}</td>
                    <td style={{ ...styles.td, color: "var(--text-sub-alt)", fontSize: 11 }}>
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
    background: "var(--bg-card)",
    border: "1px solid var(--border-card)",
    borderRadius: 10,
    display: "flex",
    alignItems: "center",
    gap: 14,
    boxShadow: "var(--shadow-card)",
  },
  kpiIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 10,
    background: "var(--bg-card-elevated)",
    border: "1px solid var(--border-elevated)",
    color: "var(--text-accent)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  kpiLabel: {
    display: "block",
    fontSize: 9,
    fontWeight: 800,
    color: "var(--text-label-alt)",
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
    color: "var(--text-strong)",
  },
  kpiSub: {
    fontSize: 11,
    color: "var(--text-sub)",
  },
  laneStatsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
    gap: 14,
  },
  laneStatCard: {
    padding: "14px 16px",
    background: "var(--bg-card)",
    border: "1px solid var(--border-card)",
    borderRadius: 10,
    display: "flex",
    flexDirection: "column",
    gap: 10,
    boxShadow: "var(--shadow-card)",
  },
  laneStatHead: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
  },
  laneStatSamples: {
    fontSize: 10,
    color: "var(--text-muted)",
    fontWeight: 650,
  },
  laneStatMetrics: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  laneStatVal: {
    fontSize: 18,
    fontWeight: 850,
    color: "var(--text-strong)",
  },
  laneStatLbl: {
    fontSize: 10,
    color: "var(--text-muted)",
    marginTop: 2,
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
  chartLegend: {
    display: "flex",
    gap: 14,
    fontSize: 11,
    color: "var(--text-sub-alt)",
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
    cursor: "crosshair",
  },
  hoverReadout: {
    display: "flex",
    flexWrap: "wrap",
    gap: 16,
    padding: "8px 12px",
    borderRadius: 8,
    background: "var(--bg-card-inner)",
    border: "1px solid var(--border-card-inner)",
    fontSize: 11,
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
    color: "var(--text-body)",
  },
  classCount: {
    color: "var(--text-accent)",
    fontWeight: 700,
  },
  classTrack: {
    height: 8,
    background: "var(--bg-track)",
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
    color: "var(--text-label)",
    fontSize: 12,
  },
  exportBtn: {
    padding: "6px 12px",
    borderRadius: 7,
    border: "1px solid var(--green-border-btn)",
    background: "var(--green-bg-btn)",
    color: "var(--green-text)",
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
    borderBottom: "1px solid var(--border-subtle)",
  },
  th: {
    padding: "8px 10px",
    fontSize: 10,
    fontWeight: 800,
    color: "var(--text-label)",
    letterSpacing: 0.8,
  },
  tr: {
    borderBottom: "1px solid var(--border-row)",
  },
  td: {
    padding: "10px",
    fontSize: 12,
    color: "var(--text-body)",
  },
};
