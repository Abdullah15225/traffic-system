import React, { useEffect, useRef } from "react";

export default function SimulatedCameraCanvas({
  laneId = "northbound",
  camLabel = "CAM-01",
  vehicleCount = 8,
  signalState = "RED",
  emergencyDetected = false,
  accentColor = "#71b8fa",
  isMaster = false,
}) {
  const canvasRef = useRef(null);
  const stateRef = useRef({
    vehicleCount,
    signalState,
    emergencyDetected,
    accentColor,
    camLabel,
    laneId,
    isMaster,
  });

  stateRef.current = {
    vehicleCount,
    signalState,
    emergencyDetected,
    accentColor,
    camLabel,
    laneId,
    isMaster,
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    let animId = 0;
    let lastDrawAt = 0;
    let lastClockUpdateAt = 0;
    let clock = new Date().toLocaleTimeString([], { hour12: false });

    // Seed deterministic-feeling vehicle entities
    const vehicles = Array.from({ length: 14 }, (_, i) => ({
      lane: i % 2,
      y: (i * 0.14) % 1.1,
      speed: 0.0028 + (i % 4) * 0.0007,
      type: i === 0 ? "ambulance" : i % 5 === 0 ? "bus" : i % 4 === 0 ? "truck" : i % 3 === 0 ? "moto" : "car",
      conf: (0.87 + (i % 11) * 0.01).toFixed(2),
    }));

    const draw = (time) => {
      if (time - lastDrawAt < 50) {
        animId = requestAnimationFrame(draw);
        return;
      }
      const frameScale = lastDrawAt
        ? Math.min((time - lastDrawAt) / (1000 / 60), 2)
        : 1;
      lastDrawAt = time;
      if (time - lastClockUpdateAt >= 1000) {
        clock = new Date().toLocaleTimeString([], { hour12: false });
        lastClockUpdateAt = time;
      }
      const w = canvas.width;
      const h = canvas.height;
      const cfg = stateRef.current;

      // Background night/asphalt scene
      ctx.fillStyle = "#080f1c";
      ctx.fillRect(0, 0, w, h);

      // Perspective road trapezoid
      ctx.fillStyle = "#141f30";
      ctx.beginPath();
      ctx.moveTo(w * 0.34, 0);
      ctx.lineTo(w * 0.66, 0);
      ctx.lineTo(w * 0.92, h);
      ctx.lineTo(w * 0.08, h);
      ctx.closePath();
      ctx.fill();

      // Road shoulder lines
      ctx.strokeStyle = "#365073";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(w * 0.34, 0);
      ctx.lineTo(w * 0.08, h);
      ctx.moveTo(w * 0.66, 0);
      ctx.lineTo(w * 0.92, h);
      ctx.stroke();

      // Center dashed divider
      ctx.strokeStyle = "#6282ab";
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.moveTo(w * 0.5, 0);
      ctx.lineTo(w * 0.5, h);
      ctx.stroke();
      ctx.setLineDash([]);

      // Stop line near bottom
      const stopY = h * 0.82;
      ctx.strokeStyle = cfg.signalState === "GREEN" ? "rgba(85, 217, 154, 0.5)" : "rgba(255, 114, 122, 0.7)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(w * 0.14, stopY);
      ctx.lineTo(w * 0.86, stopY);
      ctx.stroke();

      // ROI Detection Zone polygon
      ctx.strokeStyle = `${cfg.accentColor}88`;
      ctx.fillStyle = `${cfg.accentColor}12`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(w * 0.31, h * 0.16);
      ctx.lineTo(w * 0.69, h * 0.16);
      ctx.lineTo(w * 0.84, h * 0.79);
      ctx.lineTo(w * 0.16, h * 0.79);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Determine visible vehicle count (capped cleanly for canvas clarity)
      const visibleCount = Math.max(1, Math.min(12, Math.round(cfg.vehicleCount * 0.65) || 2));
      const isFlowing = cfg.signalState === "GREEN";

      for (let i = 0; i < visibleCount; i++) {
        const v = vehicles[i];
        if (isFlowing) {
          v.y += v.speed * frameScale;
          if (v.y > 1.08) v.y = -0.12;
        } else {
          const queueSlot = 0.72 - Math.floor(i / 2) * 0.12;
          if (v.y < queueSlot) {
            v.y = Math.min(queueSlot, v.y + v.speed * 0.75 * frameScale);
          }
        }

        const progress = Math.max(0.05, Math.min(1.05, v.y));
        const scale = 0.45 + progress * 0.75;
        const laneOffset = v.lane === 0 ? -0.13 : 0.13;
        const cx = w * (0.5 + laneOffset * (0.55 + progress * 0.8));
        const cy = h * progress;
        const bw = (v.type === "bus" || v.type === "truck" ? 34 : v.type === "moto" ? 16 : 26) * scale;
        const bh = (v.type === "bus" || v.type === "truck" ? 44 : v.type === "moto" ? 20 : 30) * scale;

        const isEmergency = cfg.emergencyDetected && i === 0;
        const bodyColor = isEmergency
          ? (Math.floor(time / 180) % 2 === 0 ? "#ff4d5a" : "#38bdf8")
          : v.type === "bus"
            ? "#eab308"
            : v.type === "truck"
              ? "#fb923c"
              : v.type === "moto"
                ? "#c084fc"
                : "#60a5fa";

        // Vehicle silhouette
        ctx.fillStyle = bodyColor;
        ctx.fillRect(cx - bw / 2, cy - bh / 2, bw, bh);

        // Headlights when moving toward junction
        ctx.fillStyle = "#fef08a";
        ctx.fillRect(cx - bw * 0.36, cy + bh * 0.38, bw * 0.2, 2.5);
        ctx.fillRect(cx + bw * 0.16, cy + bh * 0.38, bw * 0.2, 2.5);

        // YOLO corner-bracket detection box
        const boxColor = isEmergency ? "#ff4d5a" : "#55d99a";
        const bx = cx - bw / 2 - 4;
        const by = cy - bh / 2 - 4;
        const bW = bw + 8;
        const bH = bh + 8;
        const corner = Math.min(7, bW * 0.28, bH * 0.28);

        ctx.strokeStyle = boxColor;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        // Top-left
        ctx.moveTo(bx, by + corner); ctx.lineTo(bx, by); ctx.lineTo(bx + corner, by);
        // Top-right
        ctx.moveTo(bx + bW - corner, by); ctx.lineTo(bx + bW, by); ctx.lineTo(bx + bW, by + corner);
        // Bottom-right
        ctx.moveTo(bx + bW, by + bH - corner); ctx.lineTo(bx + bW, by + bH); ctx.lineTo(bx + bW - corner, by + bH);
        // Bottom-left
        ctx.moveTo(bx + corner, by + bH); ctx.lineTo(bx, by + bH); ctx.lineTo(bx, by + bH - corner);
        ctx.stroke();

        // Subtle fill inside detection box
        ctx.fillStyle = isEmergency ? "rgba(255, 77, 90, 0.08)" : "rgba(85, 217, 154, 0.06)";
        ctx.fillRect(bx, by, bW, bH);

        // Label tag
        const label = isEmergency ? `AMBULANCE 0.98` : `${v.type} ${v.conf}`;
        ctx.font = "600 9px ui-monospace, monospace";
        const textW = ctx.measureText(label).width;
        ctx.fillStyle = boxColor;
        ctx.fillRect(bx, by - 12, textW + 6, 12);
        ctx.fillStyle = "#041310";
        ctx.fillText(label, bx + 3, by - 3);
      }

      // HUD Footer overlay
      ctx.fillStyle = "rgba(5, 11, 20, 0.78)";
      ctx.fillRect(0, h - 22, w, 22);
      ctx.font = "bold 10px monospace";
      ctx.fillStyle = "#9ab2d0";
      ctx.fillText(
        `${cfg.isMaster ? "MASTER JUNCTION" : cfg.camLabel} · YOLOv8 AI PERCEPTION · ${clock}`,
        8,
        h - 7
      );

      animId = requestAnimationFrame(draw);
    };

    animId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(animId);
  }, []);

  return (
    <canvas
      ref={canvasRef}
      width={480}
      height={270}
      style={{
        width: "100%",
        height: "100%",
        display: "block",
        objectFit: "contain",
      }}
    />
  );
}
