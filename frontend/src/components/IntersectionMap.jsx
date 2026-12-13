import React, { useEffect, useState } from "react";

export default function IntersectionMap({ lanes = [], onQuickOverride, phaseRemaining }) {
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let frameId;
    let last = performance.now();
    const loop = (now) => {
      if (now - last > 40) {
        setTick((t) => (t + 1) % 10000);
        last = now;
      }
      frameId = requestAnimationFrame(loop);
    };
    frameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frameId);
  }, []);

  const laneMap = {};
  lanes.forEach((l) => {
    laneMap[l.lane_id] = l;
  });

  const getSignalColor = (state) => {
    if (state === "GREEN") return "#55d99a";
    if (state === "YELLOW") return "#f0bd61";
    return "#ff727a";
  };

  const getSignalGlow = (state) => {
    if (state === "GREEN") return "0 0 12px #55d99a";
    if (state === "YELLOW") return "0 0 12px #f0bd61";
    return "0 0 12px #ff727a";
  };

  const north = laneMap["northbound"] || { lane_id: "northbound", signal_state: "RED", vehicle_count: 0, density: 0, green_time_seconds: 30 };
  const south = laneMap["southbound"] || { lane_id: "southbound", signal_state: "RED", vehicle_count: 0, density: 0, green_time_seconds: 30 };
  const east = laneMap["eastbound"] || { lane_id: "eastbound", signal_state: "RED", vehicle_count: 0, density: 0, green_time_seconds: 30 };
  const west = laneMap["westbound"] || { lane_id: "westbound", signal_state: "RED", vehicle_count: 0, density: 0, green_time_seconds: 30 };

  const activeGreen = lanes.find((l) => l.signal_state === "GREEN") || lanes.find((l) => l.signal_state === "YELLOW");
  const centerColor = activeGreen ? getSignalColor(activeGreen.signal_state) : "#71b8fa";
  const countdown = phaseRemaining ?? activeGreen?.phase_remaining ?? activeGreen?.green_time_seconds ?? "--";

  // Helper to render moving or queued vehicles on an approach
  const renderApproachVehicles = (lane, direction) => {
    const count = Math.min(6, Math.max(1, Math.round((lane.vehicle_count || 0) / 4)));
    const isGreen = lane.signal_state === "GREEN";
    const isEmergency = Boolean(lane.emergency_detected);

    return Array.from({ length: count }, (_, i) => {
      const color = isEmergency && i === 0
        ? (Math.floor(tick / 4) % 2 === 0 ? "#ff4d5a" : "#38bdf8")
        : isGreen
          ? "#55d99a"
          : "#60a5fa";

      let x = 250;
      let y = 250;
      let w = 10;
      let h = 16;

      if (isGreen) {
        // Flowing smoothly through the intersection
        const offset = ((tick * 3.5 + i * 75) % 480);
        if (direction === "north") {
          x = 218 + (i % 2) * 18;
          y = 10 + offset;
        } else if (direction === "south") {
          x = 264 + (i % 2) * 18;
          y = 490 - offset;
        } else if (direction === "west") {
          w = 16;
          h = 10;
          x = 10 + offset;
          y = 264 + (i % 2) * 18;
        } else if (direction === "east") {
          w = 16;
          h = 10;
          x = 490 - offset;
          y = 218 + (i % 2) * 18;
        }
      } else {
        // Queued cleanly behind stop line
        const slot = i * 24;
        if (direction === "north") {
          x = 218 + (i % 2) * 18;
          y = 152 - Math.floor(i / 2) * 26;
        } else if (direction === "south") {
          x = 264 + (i % 2) * 18;
          y = 334 + Math.floor(i / 2) * 26;
        } else if (direction === "west") {
          w = 16;
          h = 10;
          x = 152 - Math.floor(i / 2) * 26;
          y = 264 + (i % 2) * 18;
        } else if (direction === "east") {
          w = 16;
          h = 10;
          x = 334 + Math.floor(i / 2) * 26;
          y = 218 + (i % 2) * 18;
        }
        void slot;
      }

      return (
        <rect
          key={`${direction}-${i}`}
          x={x - w / 2}
          y={y - h / 2}
          width={w}
          height={h}
          rx={3}
          fill={color}
          opacity={isGreen ? 0.95 : 0.8}
        />
      );
    });
  };

  return (
    <div style={styles.card}>
      <div style={styles.cardHeader}>
        <div>
          <span style={styles.cardEyebrow}>SCHEMATIC RADAR · INTERACTIVE</span>
          <h3 style={styles.cardTitle}>Live Junction Topology & Flow Map</h3>
        </div>
        <div style={styles.legendRow}>
          <span style={styles.legendItem}>
            <span style={{ ...styles.legendDot, background: "#55d99a" }} /> Flow Active (GREEN)
          </span>
          <span style={styles.legendItem}>
            <span style={{ ...styles.legendDot, background: "#f0bd61" }} /> Clearance (YELLOW)
          </span>
          <span style={styles.legendItem}>
            <span style={{ ...styles.legendDot, background: "#ff727a" }} /> Stopped (RED)
          </span>
        </div>
      </div>

      <div style={styles.mapContainer}>
        <svg viewBox="0 0 500 500" style={styles.svg}>
          {/* BACKGROUND ROADS */}
          <rect x="190" y="0" width="120" height="500" fill="var(--map-road)" />
          <rect x="0" y="190" width="500" height="120" fill="var(--map-road)" />

          {/* EMERGENCY CORRIDOR HIGHLIGHT */}
          {north.emergency_detected && <rect x="192" y="0" width="116" height="500" fill="rgba(255,77,90,0.16)" />}
          {south.emergency_detected && <rect x="192" y="0" width="116" height="500" fill="rgba(255,77,90,0.16)" />}
          {east.emergency_detected && <rect x="0" y="192" width="500" height="116" fill="rgba(255,77,90,0.16)" />}
          {west.emergency_detected && <rect x="0" y="192" width="500" height="116" fill="rgba(255,77,90,0.16)" />}

          {/* ROAD BORDERS */}
          <line x1="190" y1="0" x2="190" y2="190" stroke="var(--map-road-border)" strokeWidth="2" />
          <line x1="310" y1="0" x2="310" y2="190" stroke="var(--map-road-border)" strokeWidth="2" />
          <line x1="190" y1="310" x2="190" y2="500" stroke="var(--map-road-border)" strokeWidth="2" />
          <line x1="310" y1="310" x2="310" y2="500" stroke="var(--map-road-border)" strokeWidth="2" />
          <line x1="0" y1="190" x2="190" y2="190" stroke="var(--map-road-border)" strokeWidth="2" />
          <line x1="310" y1="190" x2="500" y2="190" stroke="var(--map-road-border)" strokeWidth="2" />
          <line x1="0" y1="310" x2="190" y2="310" stroke="var(--map-road-border)" strokeWidth="2" />
          <line x1="310" y1="310" x2="500" y2="310" stroke="var(--map-road-border)" strokeWidth="2" />

          {/* DASHED CENTER LANES */}
          <line x1="250" y1="0" x2="250" y2="175" stroke="var(--map-lane-dash)" strokeWidth="2" strokeDasharray="8 8" />
          <line x1="250" y1="325" x2="250" y2="500" stroke="var(--map-lane-dash)" strokeWidth="2" strokeDasharray="8 8" />
          <line x1="0" y1="250" x2="175" y2="250" stroke="var(--map-lane-dash)" strokeWidth="2" strokeDasharray="8 8" />
          <line x1="325" y1="250" x2="500" y2="250" stroke="var(--map-lane-dash)" strokeWidth="2" strokeDasharray="8 8" />

          {/* CROSSWALK STRIPES */}
          <line x1="192" y1="180" x2="308" y2="180" stroke="var(--map-crosswalk)" strokeWidth="4" strokeDasharray="6 4" />
          <line x1="192" y1="320" x2="308" y2="320" stroke="var(--map-crosswalk)" strokeWidth="4" strokeDasharray="6 4" />
          <line x1="180" y1="192" x2="180" y2="308" stroke="var(--map-crosswalk)" strokeWidth="4" strokeDasharray="6 4" />
          <line x1="320" y1="192" x2="320" y2="308" stroke="var(--map-crosswalk)" strokeWidth="4" strokeDasharray="6 4" />

          {/* JUNCTION BOX */}
          <rect x="190" y="190" width="120" height="120" fill="var(--map-junction-bg)" stroke="var(--map-junction-stroke)" strokeWidth="1" strokeDasharray="4 4" />

          {/* LIVE ANIMATED VEHICLES */}
          {renderApproachVehicles(north, "north")}
          {renderApproachVehicles(south, "south")}
          {renderApproachVehicles(west, "west")}
          {renderApproachVehicles(east, "east")}

          {/* CENTRAL PHASE RING */}
          <circle cx="250" cy="250" r="28" fill="var(--map-center-bg)" stroke={centerColor} strokeWidth="2.5" />
          <text x="250" y="247" fill="var(--map-center-text)" fontSize="9" fontWeight="800" textAnchor="middle">
            {activeGreen ? activeGreen.lane_id.slice(0, 1).toUpperCase() : "AI"}
          </text>
          <text x="250" y="261" fill={centerColor} fontSize="11" fontWeight="900" textAnchor="middle">
            {typeof countdown === "number" ? `${countdown}s` : "SYNC"}
          </text>

          {/* NORTH APPROACH (CAM-01) */}
          <g
            transform="translate(250, 56)"
            style={{ cursor: onQuickOverride ? "pointer" : "default" }}
            onClick={() => onQuickOverride?.("northbound", north.signal_state === "GREEN" ? "RED" : "GREEN")}
          >
            <rect x="-52" y="-30" width="104" height="50" rx="7" fill="var(--map-label-bg)" stroke={north.signal_state === "GREEN" ? "#55d99a" : "var(--map-label-border)"} strokeWidth="1.3" />
            <text x="0" y="-12" fill="var(--text-accent)" fontSize="9" fontWeight="800" textAnchor="middle">CAM-01 · NORTH</text>
            <text x="0" y="6" fill="var(--text-strong)" fontSize="11" fontWeight="bold" textAnchor="middle">{north.vehicle_count} veh · {Number(north.density).toFixed(0)}%</text>
            <circle cx="0" cy="30" r="8" fill={getSignalColor(north.signal_state)} style={{ filter: `drop-shadow(${getSignalGlow(north.signal_state)})` }} />
            <polygon points="-5,45 5,45 0,55" fill={getSignalColor(north.signal_state)} />
          </g>

          {/* SOUTH APPROACH (CAM-02) */}
          <g
            transform="translate(250, 444)"
            style={{ cursor: onQuickOverride ? "pointer" : "default" }}
            onClick={() => onQuickOverride?.("southbound", south.signal_state === "GREEN" ? "RED" : "GREEN")}
          >
            <rect x="-52" y="-20" width="104" height="50" rx="7" fill="var(--map-label-bg)" stroke={south.signal_state === "GREEN" ? "#55d99a" : "var(--map-label-border)"} strokeWidth="1.3" />
            <text x="0" y="-2" fill="var(--text-accent)" fontSize="9" fontWeight="800" textAnchor="middle">CAM-02 · SOUTH</text>
            <text x="0" y="16" fill="var(--text-strong)" fontSize="11" fontWeight="bold" textAnchor="middle">{south.vehicle_count} veh · {Number(south.density).toFixed(0)}%</text>
            <circle cx="0" cy="-30" r="8" fill={getSignalColor(south.signal_state)} style={{ filter: `drop-shadow(${getSignalGlow(south.signal_state)})` }} />
            <polygon points="-5,-45 5,-45 0,-55" fill={getSignalColor(south.signal_state)} />
          </g>

          {/* WEST APPROACH (CAM-04) */}
          <g
            transform="translate(68, 250)"
            style={{ cursor: onQuickOverride ? "pointer" : "default" }}
            onClick={() => onQuickOverride?.("westbound", west.signal_state === "GREEN" ? "RED" : "GREEN")}
          >
            <rect x="-54" y="-30" width="108" height="50" rx="7" fill="var(--map-label-bg)" stroke={west.signal_state === "GREEN" ? "#55d99a" : "var(--map-label-border)"} strokeWidth="1.3" />
            <text x="0" y="-12" fill="var(--text-accent)" fontSize="9" fontWeight="800" textAnchor="middle">CAM-04 · WEST</text>
            <text x="0" y="6" fill="var(--text-strong)" fontSize="11" fontWeight="bold" textAnchor="middle">{west.vehicle_count} veh · {Number(west.density).toFixed(0)}%</text>
            <circle cx="38" cy="0" r="8" fill={getSignalColor(west.signal_state)} style={{ filter: `drop-shadow(${getSignalGlow(west.signal_state)})` }} />
            <polygon points="52,-5 52,5 62,0" fill={getSignalColor(west.signal_state)} />
          </g>

          {/* EAST APPROACH (CAM-03) */}
          <g
            transform="translate(432, 250)"
            style={{ cursor: onQuickOverride ? "pointer" : "default" }}
            onClick={() => onQuickOverride?.("eastbound", east.signal_state === "GREEN" ? "RED" : "GREEN")}
          >
            <rect x="-54" y="-30" width="108" height="50" rx="7" fill="var(--map-label-bg)" stroke={east.signal_state === "GREEN" ? "#55d99a" : "var(--map-label-border)"} strokeWidth="1.3" />
            <text x="0" y="-12" fill="var(--text-accent)" fontSize="9" fontWeight="800" textAnchor="middle">CAM-03 · EAST</text>
            <text x="0" y="6" fill="var(--text-strong)" fontSize="11" fontWeight="bold" textAnchor="middle">{east.vehicle_count} veh · {Number(east.density).toFixed(0)}%</text>
            <circle cx="-38" cy="0" r="8" fill={getSignalColor(east.signal_state)} style={{ filter: `drop-shadow(${getSignalGlow(east.signal_state)})` }} />
            <polygon points="-52,-5 -52,5 -62,0" fill={getSignalColor(east.signal_state)} />
          </g>
        </svg>
      </div>

      {onQuickOverride && (
        <p style={styles.hint}>
          Tip: Click any camera approach badge on the radar to toggle its signal directly.
        </p>
      )}
    </div>
  );
}

const styles = {
  card: {
    flex: 1,
    background: "var(--bg-map-card)",
    border: "1px solid var(--border-map-card)",
    borderRadius: 12,
    padding: "16px 20px",
    display: "flex",
    flexDirection: "column",
    justifyContent: "space-between",
    boxShadow: "var(--shadow-card)",
    minHeight: 0,
  },
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
    flexWrap: "wrap",
    gap: 10,
  },
  cardEyebrow: {
    fontSize: 9,
    fontWeight: 800,
    color: "var(--text-accent)",
    letterSpacing: 1.2,
  },
  cardTitle: {
    margin: "3px 0 0",
    fontSize: 16,
    fontWeight: 750,
    color: "var(--text-strong)",
  },
  legendRow: {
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
  },
  legendDot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
  },
  mapContainer: {
    flex: 1,
    width: "100%",
    margin: "0 auto",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 0,
  },
  svg: {
    width: "100%",
    height: "100%",
    maxWidth: 440,
    maxHeight: 410,
  },
  hint: {
    margin: "8px 0 0",
    textAlign: "center",
    fontSize: 11,
    color: "var(--text-muted)",
  },
};
