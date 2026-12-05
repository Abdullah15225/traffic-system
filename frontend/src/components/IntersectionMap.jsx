import React from "react";

export default function IntersectionMap({ lanes = [] }) {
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

  const north = laneMap["northbound"] || { signal_state: "RED", vehicle_count: 0, density: 0 };
  const south = laneMap["southbound"] || { signal_state: "RED", vehicle_count: 0, density: 0 };
  const east = laneMap["eastbound"] || { signal_state: "RED", vehicle_count: 0, density: 0 };
  const west = laneMap["westbound"] || { signal_state: "RED", vehicle_count: 0, density: 0 };

  return (
    <div style={styles.card}>
      <div style={styles.cardHeader}>
        <div>
          <span style={styles.cardEyebrow}>SCHEMATIC RADAR</span>
          <h3 style={styles.cardTitle}>Live Junction Topology Map</h3>
        </div>
        <div style={styles.legendRow}>
          <span style={styles.legendItem}>
            <span style={{ ...styles.legendDot, background: "#55d99a" }} /> Flow Permitted (GREEN)
          </span>
          <span style={styles.legendItem}>
            <span style={{ ...styles.legendDot, background: "#ff727a" }} /> Stopped (RED)
          </span>
        </div>
      </div>

      <div style={styles.mapContainer}>
        <svg viewBox="0 0 500 500" style={styles.svg}>
          {/* BACKGROUND ROADS */}
          {/* Vertical Road */}
          <rect x="190" y="0" width="120" height="500" fill="#132035" />
          {/* Horizontal Road */}
          <rect x="0" y="190" width="500" height="120" fill="#132035" />

          {/* ROAD BORDERS */}
          <line x1="190" y1="0" x2="190" y2="190" stroke="#2a3f5e" strokeWidth="2" />
          <line x1="310" y1="0" x2="310" y2="190" stroke="#2a3f5e" strokeWidth="2" />
          <line x1="190" y1="310" x2="190" y2="500" stroke="#2a3f5e" strokeWidth="2" />
          <line x1="310" y1="310" x2="310" y2="500" stroke="#2a3f5e" strokeWidth="2" />
          <line x1="0" y1="190" x2="190" y2="190" stroke="#2a3f5e" strokeWidth="2" />
          <line x1="310" y1="190" x2="500" y2="190" stroke="#2a3f5e" strokeWidth="2" />
          <line x1="0" y1="310" x2="190" y2="310" stroke="#2a3f5e" strokeWidth="2" />
          <line x1="310" y1="310" x2="500" y2="310" stroke="#2a3f5e" strokeWidth="2" />

          {/* DASHED CENTER LANES */}
          <line x1="250" y1="0" x2="250" y2="175" stroke="#48658a" strokeWidth="2" strokeDasharray="8 8" />
          <line x1="250" y1="325" x2="250" y2="500" stroke="#48658a" strokeWidth="2" strokeDasharray="8 8" />
          <line x1="0" y1="250" x2="175" y2="250" stroke="#48658a" strokeWidth="2" strokeDasharray="8 8" />
          <line x1="325" y1="250" x2="500" y2="250" stroke="#48658a" strokeWidth="2" strokeDasharray="8 8" />

          {/* JUNCTION BOX */}
          <rect x="190" y="190" width="120" height="120" fill="#0d1829" stroke="#375279" strokeWidth="1" strokeDasharray="4 4" />
          <circle cx="250" cy="250" r="18" fill="#1b2e4b" stroke="#4f75a6" strokeWidth="1.5" />
          <text x="250" y="254" fill="#a4c4ed" fontSize="10" fontWeight="bold" textAnchor="middle">AI</text>

          {/* CROSSWALK STRIPES */}
          {/* North crosswalk */}
          <line x1="192" y1="180" x2="308" y2="180" stroke="#2c4263" strokeWidth="4" strokeDasharray="6 4" />
          {/* South crosswalk */}
          <line x1="192" y1="320" x2="308" y2="320" stroke="#2c4263" strokeWidth="4" strokeDasharray="6 4" />
          {/* West crosswalk */}
          <line x1="180" y1="192" x2="180" y2="308" stroke="#2c4263" strokeWidth="4" strokeDasharray="6 4" />
          {/* East crosswalk */}
          <line x1="320" y1="192" x2="320" y2="308" stroke="#2c4263" strokeWidth="4" strokeDasharray="6 4" />

          {/* NORTH APPROACH (CAM-01) */}
          <g transform="translate(250, 60)">
            <rect x="-48" y="-30" width="96" height="50" rx="6" fill="#0c1728" stroke="#263d60" strokeWidth="1" />
            <text x="0" y="-12" fill="#71b8fa" fontSize="9" fontWeight="800" textAnchor="middle">CAM-01 · NORTH</text>
            <text x="0" y="6" fill="#ffffff" fontSize="11" fontWeight="bold" textAnchor="middle">{north.vehicle_count} veh · {Number(north.density).toFixed(0)}%</text>
            {/* Signal Light */}
            <circle cx="0" cy="30" r="8" fill={getSignalColor(north.signal_state)} style={{ filter: `drop-shadow(${getSignalGlow(north.signal_state)})` }} />
            <polygon points="-5,45 5,45 0,55" fill={getSignalColor(north.signal_state)} />
          </g>

          {/* SOUTH APPROACH (CAM-02) */}
          <g transform="translate(250, 440)">
            <rect x="-48" y="-20" width="96" height="50" rx="6" fill="#0c1728" stroke="#263d60" strokeWidth="1" />
            <text x="0" y="-2" fill="#71b8fa" fontSize="9" fontWeight="800" textAnchor="middle">CAM-02 · SOUTH</text>
            <text x="0" y="16" fill="#ffffff" fontSize="11" fontWeight="bold" textAnchor="middle">{south.vehicle_count} veh · {Number(south.density).toFixed(0)}%</text>
            {/* Signal Light */}
            <circle cx="0" cy="-30" r="8" fill={getSignalColor(south.signal_state)} style={{ filter: `drop-shadow(${getSignalGlow(south.signal_state)})` }} />
            <polygon points="-5,-45 5,-45 0,-55" fill={getSignalColor(south.signal_state)} />
          </g>

          {/* WEST APPROACH (CAM-04) */}
          <g transform="translate(70, 250)">
            <rect x="-50" y="-30" width="100" height="50" rx="6" fill="#0c1728" stroke="#263d60" strokeWidth="1" />
            <text x="0" y="-12" fill="#71b8fa" fontSize="9" fontWeight="800" textAnchor="middle">CAM-04 · WEST</text>
            <text x="0" y="6" fill="#ffffff" fontSize="11" fontWeight="bold" textAnchor="middle">{west.vehicle_count} veh · {Number(west.density).toFixed(0)}%</text>
            {/* Signal Light */}
            <circle cx="35" cy="0" r="8" fill={getSignalColor(west.signal_state)} style={{ filter: `drop-shadow(${getSignalGlow(west.signal_state)})` }} />
            <polygon points="50,-5 50,5 60,0" fill={getSignalColor(west.signal_state)} />
          </g>

          {/* EAST APPROACH (CAM-03) */}
          <g transform="translate(430, 250)">
            <rect x="-50" y="-30" width="100" height="50" rx="6" fill="#0c1728" stroke="#263d60" strokeWidth="1" />
            <text x="0" y="-12" fill="#71b8fa" fontSize="9" fontWeight="800" textAnchor="middle">CAM-03 · EAST</text>
            <text x="0" y="6" fill="#ffffff" fontSize="11" fontWeight="bold" textAnchor="middle">{east.vehicle_count} veh · {Number(east.density).toFixed(0)}%</text>
            {/* Signal Light */}
            <circle cx="-35" cy="0" r="8" fill={getSignalColor(east.signal_state)} style={{ filter: `drop-shadow(${getSignalGlow(east.signal_state)})` }} />
            <polygon points="-50,-5 -50,5 -60,0" fill={getSignalColor(east.signal_state)} />
          </g>
        </svg>
      </div>
    </div>
  );
}

const styles = {
  card: {
    background: "#0d1727",
    border: "1px solid #1c2c44",
    borderRadius: 12,
    padding: "18px 20px",
    display: "flex",
    flexDirection: "column",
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
    color: "#71b8fa",
    letterSpacing: 1.2,
  },
  cardTitle: {
    margin: "3px 0 0",
    fontSize: 16,
    fontWeight: 750,
    color: "#ffffff",
  },
  legendRow: {
    display: "flex",
    gap: 14,
    fontSize: 11,
    color: "#8fa3be",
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
    width: "100%",
    maxWidth: 440,
    margin: "0 auto",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  svg: {
    width: "100%",
    height: "auto",
    maxHeight: 380,
  },
};
