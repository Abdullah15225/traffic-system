const LANE_ORDER = ["northbound", "eastbound", "southbound", "westbound"];

const LANE_NAMES = {
  northbound: "Northbound Approach",
  southbound: "Southbound Approach",
  eastbound: "Eastbound Approach",
  westbound: "Westbound Approach",
};

function computeDensityLevel(density) {
  if (density >= 75) return "CRITICAL";
  if (density >= 50) return "HIGH";
  if (density >= 25) return "MEDIUM";
  return "LOW";
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function createDemoState() {
  const now = Date.now();
  const initialCounts = {
    northbound: 14,
    eastbound: 9,
    southbound: 18,
    westbound: 7,
  };

  const lanes = LANE_ORDER.map((laneId, idx) => {
    const capacity = 30;
    const count = initialCounts[laneId];
    const density = Number(((count / capacity) * 100).toFixed(1));
    const isGreen = idx === 0;
    return {
      intersection_id: "demo-junction",
      lane_id: laneId,
      name: LANE_NAMES[laneId],
      vehicle_count: count,
      capacity,
      density,
      density_level: computeDensityLevel(density),
      signal_state: isGreen ? "GREEN" : "RED",
      green_time_seconds: clamp(12 + Math.round(count * 1.1), 10, 60),
      min_green_seconds: 10,
      max_green_seconds: 60,
      control_mode: "AI_ADAPTIVE",
      emergency_detected: false,
      low_ai_confidence: false,
      phase_remaining: isGreen ? 18 : 0,
    };
  });

  const trends = [];
  for (let i = 19; i >= 0; i--) {
    const ts = new Date(now - i * 4000);
    const timeStr = ts.toLocaleTimeString([], { hour12: false });
    for (const laneId of LANE_ORDER) {
      const base = initialCounts[laneId] * 3.1;
      const wave = Math.sin((20 - i) * 0.45 + LANE_ORDER.indexOf(laneId)) * 14;
      const score = Number(clamp(base + wave, 8, 94).toFixed(1));
      trends.push({
        density_id: trends.length + 1,
        lane_id: laneId,
        vehicle_count: Math.round((score / 100) * 30),
        density_score: score,
        density_level: computeDensityLevel(score),
        observed_at: timeStr,
      });
    }
  }

  const signalLogs = [
    {
      signal_log_id: 1042,
      lane_id: "northbound",
      signal_state: "GREEN",
      green_time_seconds: 27,
      control_mode: "AI_ADAPTIVE",
      changed_by: "AI_ENGINE",
      changed_at: new Date(now - 12000).toISOString(),
    },
    {
      signal_log_id: 1041,
      lane_id: "westbound",
      signal_state: "RED",
      green_time_seconds: 18,
      control_mode: "AI_ADAPTIVE",
      changed_by: "AI_ENGINE",
      changed_at: new Date(now - 34000).toISOString(),
    },
    {
      signal_log_id: 1040,
      lane_id: "southbound",
      signal_state: "RED",
      green_time_seconds: 31,
      control_mode: "AI_ADAPTIVE",
      changed_by: "AI_ENGINE",
      changed_at: new Date(now - 68000).toISOString(),
    },
  ];

  const alerts = [
    {
      alert_id: 204,
      severity: "MEDIUM",
      alert_type: "CONGESTION_SPIKE",
      message: "Elevated evening queue detected on southbound corridor (60% density).",
      created_at: new Date(now - 180000).toISOString(),
      resolved_at: new Date(now - 90000).toISOString(),
    },
    {
      alert_id: 203,
      severity: "HIGH",
      alert_type: "ADAPTIVE_REBALANCE",
      message: "AI controller extended northbound green phase by +8s to clear platoon.",
      created_at: new Date(now - 420000).toISOString(),
      resolved_at: new Date(now - 310000).toISOString(),
    },
  ];

  return {
    activeIndex: 0,
    phaseState: "GREEN", // GREEN | YELLOW
    phaseRemaining: 18,
    lanes,
    trends,
    signalLogs,
    alerts,
    totalDetections: 54128,
    totalDensityRecords: 1161840,
    totalSignalChanges: 1388412,
    totalEmergencyEvents: 2,
    nextAlertId: 205,
    nextLogId: 1043,
    nextTrendId: trends.length + 1,
  };
}

export function stepDemoState(prev) {
  const state = structuredClone(prev);
  const now = new Date();
  const hasManualOverride = state.lanes.some((l) => l.control_mode === "MANUAL_OVERRIDE");
  const emergencyLane = state.lanes.find((l) => l.emergency_detected);

  // Advance signal phase timer if under AI adaptive control
  if (!hasManualOverride && !emergencyLane) {
    state.phaseRemaining = Math.max(0, state.phaseRemaining - 1);
    if (state.phaseRemaining === 0) {
      if (state.phaseState === "GREEN") {
        state.phaseState = "YELLOW";
        state.phaseRemaining = 3;
      } else {
        // Pick next lane (favor highest density or rotate)
        const nextIdx = (state.activeIndex + 1) % LANE_ORDER.length;
        state.activeIndex = nextIdx;
        state.phaseState = "GREEN";
        const targetLane = state.lanes[nextIdx];
        const nextGreen = clamp(12 + Math.round(targetLane.vehicle_count * 1.15), targetLane.min_green_seconds, targetLane.max_green_seconds);
        targetLane.green_time_seconds = nextGreen;
        state.phaseRemaining = Math.min(nextGreen, 24);
        state.totalSignalChanges += 1;
        state.signalLogs.unshift({
          signal_log_id: state.nextLogId++,
          lane_id: targetLane.lane_id,
          signal_state: "GREEN",
          green_time_seconds: nextGreen,
          control_mode: "AI_ADAPTIVE",
          changed_by: "AI_ENGINE",
          changed_at: now.toISOString(),
        });
        state.signalLogs = state.signalLogs.slice(0, 15);
      }
    }

    state.lanes.forEach((lane, idx) => {
      if (idx === state.activeIndex) {
        lane.signal_state = state.phaseState;
        lane.phase_remaining = state.phaseRemaining;
      } else {
        lane.signal_state = "RED";
        lane.phase_remaining = 0;
      }
    });
  }

  // Update vehicle counts and densities realistically
  const timeStr = now.toLocaleTimeString([], { hour12: false });
  state.lanes.forEach((lane) => {
    const arrival = Math.random() < 0.45 ? 1 : 0;
    const departure = lane.signal_state === "GREEN" ? (Math.random() < 0.85 ? (lane.vehicle_count > 12 ? 2 : 1) : 0) : 0;
    lane.vehicle_count = clamp(lane.vehicle_count + arrival - departure, 1, lane.capacity);
    lane.density = Number(((lane.vehicle_count / lane.capacity) * 100).toFixed(1));
    lane.density_level = computeDensityLevel(lane.density);
    lane.green_time_seconds = clamp(
      10 + Math.round(lane.vehicle_count * 1.1),
      lane.min_green_seconds,
      lane.max_green_seconds
    );

    if (arrival > 0) state.totalDetections += arrival;
    state.totalDensityRecords += 1;

    state.trends.push({
      density_id: state.nextTrendId++,
      lane_id: lane.lane_id,
      vehicle_count: lane.vehicle_count,
      density_score: lane.density,
      density_level: lane.density_level,
      observed_at: timeStr,
    });
  });

  if (state.trends.length > 80) {
    state.trends = state.trends.slice(-80);
  }

  return state;
}

export function buildDemoSnapshot(state) {
  const activeAlerts = state.alerts.filter((a) => !a.resolved_at);
  return {
    lanes: state.lanes,
    alerts: activeAlerts,
  };
}

export function buildDemoAnalytics(state) {
  const laneStats = state.lanes.map((l) => {
    const lanePoints = state.trends.filter((t) => t.lane_id === l.lane_id);
    const avg = lanePoints.length
      ? lanePoints.reduce((s, p) => s + p.density_score, 0) / lanePoints.length
      : l.density;
    const peak = lanePoints.length
      ? Math.max(...lanePoints.map((p) => p.vehicle_count))
      : l.vehicle_count;
    return {
      lane_id: l.lane_id,
      avg_density: Number(avg.toFixed(1)),
      peak_vehicles: peak,
      samples: lanePoints.length,
    };
  });

  const carCount = Math.round(state.totalDetections * 0.68);
  const motoCount = Math.round(state.totalDetections * 0.16);
  const truckCount = Math.round(state.totalDetections * 0.1);
  const busCount = Math.max(0, state.totalDetections - carCount - motoCount - truckCount);

  return {
    overview: {
      total_detections: state.totalDetections,
      total_density_records: state.totalDensityRecords,
      total_signal_changes: state.totalSignalChanges,
      total_emergency_events: state.totalEmergencyEvents,
      vehicle_classes: [
        { vehicle_class: "car", count: carCount },
        { vehicle_class: "motorcycle", count: motoCount },
        { vehicle_class: "truck", count: truckCount },
        { vehicle_class: "bus", count: busCount },
      ],
      lane_stats: laneStats,
      recent_signal_logs: state.signalLogs,
    },
    trends: state.trends,
  };
}

export function buildDemoDbStats(state, session) {
  return {
    database: "traffic_control_demo",
    host: "in-memory-simulator",
    total_tables: 11,
    tables: {
      intersections: 1,
      lanes: 4,
      cameras: 4,
      traffic_density: state.totalDensityRecords,
      vehicle_detection_log: state.totalDetections,
      signal_control_log: state.totalSignalChanges,
      emergency_vehicle_log: state.totalEmergencyEvents,
      system_alerts: state.alerts.length,
      users: 2,
      password_recovery_requests: 0,
      audit_trail: state.signalLogs.length + 140,
    },
    users: [
      {
        user_id: 1,
        username: session?.user?.username || "demo_admin",
        role: session?.user?.role || "ADMIN",
        created_at: new Date(Date.now() - 86400000 * 7).toISOString(),
      },
      {
        user_id: 2,
        username: "field_warden_01",
        role: "WARDEN",
        created_at: new Date(Date.now() - 86400000 * 3).toISOString(),
      },
    ],
  };
}
