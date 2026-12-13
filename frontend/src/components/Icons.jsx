import React from "react";

const baseProps = (size = 16, strokeWidth = 1.8) => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  style: { flexShrink: 0, display: "inline-block" },
});

export function IconActivity({ size = 16 }) {
  return (
    <svg {...baseProps(size)}>
      <path d="M3 12h4l3-7 4 14 3-7h4" />
    </svg>
  );
}

export function IconCamera({ size = 16 }) {
  return (
    <svg {...baseProps(size)}>
      <path d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14v-4z" />
      <rect x="3" y="6" width="12" height="12" rx="2" />
    </svg>
  );
}

export function IconTrafficSignal({ size = 16 }) {
  return (
    <svg {...baseProps(size)}>
      <rect x="7" y="2" width="10" height="20" rx="3" />
      <circle cx="12" cy="7" r="1.5" />
      <circle cx="12" cy="12" r="1.5" />
      <circle cx="12" cy="17" r="1.5" />
    </svg>
  );
}

export function IconChart({ size = 16 }) {
  return (
    <svg {...baseProps(size)}>
      <path d="M3 3v18h18" />
      <path d="M7 15l4-4 4 3 5-7" />
    </svg>
  );
}

export function IconAlert({ size = 16 }) {
  return (
    <svg {...baseProps(size)}>
      <path d="M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
    </svg>
  );
}

export function IconDatabase({ size = 16 }) {
  return (
    <svg {...baseProps(size)}>
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
      <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
    </svg>
  );
}

export function IconCar({ size = 16 }) {
  return (
    <svg {...baseProps(size)}>
      <path d="M5 17h14v-5l-2-5H7l-2 5v5z" />
      <circle cx="7.5" cy="17" r="1.5" />
      <circle cx="16.5" cy="17" r="1.5" />
      <path d="M5 12h14" />
    </svg>
  );
}

export function IconCpu({ size = 16 }) {
  return (
    <svg {...baseProps(size)}>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <rect x="9" y="9" width="6" height="6" />
      <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
    </svg>
  );
}

export function IconPower({ size = 15 }) {
  return (
    <svg {...baseProps(size)}>
      <path d="M12 2v8" />
      <path d="M17.66 6.34a8 8 0 11-11.32 0" />
    </svg>
  );
}

export function IconRefresh({ size = 14 }) {
  return (
    <svg {...baseProps(size)}>
      <path d="M21 12a9 9 0 11-2.64-6.36" />
      <path d="M21 3v6h-6" />
    </svg>
  );
}

export function IconDownload({ size = 14 }) {
  return (
    <svg {...baseProps(size)}>
      <path d="M12 3v12" />
      <path d="M7 10l5 5 5-5" />
      <path d="M4 20h16" />
    </svg>
  );
}

export function IconSliders({ size = 14 }) {
  return (
    <svg {...baseProps(size)}>
      <path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6" />
    </svg>
  );
}

export function IconPlay({ size = 14 }) {
  return (
    <svg {...baseProps(size)}>
      <polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconStop({ size = 14 }) {
  return (
    <svg {...baseProps(size)}>
      <rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none" />
    </svg>
  );
}

export function IconShieldCheck({ size = 15 }) {
  return (
    <svg {...baseProps(size)}>
      <path d="M12 2l7 3v6c0 5-3.4 9.1-7 11-3.6-1.9-7-6-7-11V5l7-3z" />
      <path d="M9 12l2 2 4-4" />
    </svg>
  );
}

export function IconGrid({ size = 14 }) {
  return (
    <svg {...baseProps(size)}>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

export function IconGlobe({ size = 14 }) {
  return (
    <svg {...baseProps(size)}>
      <circle cx="12" cy="12" r="9" />
      <path d="M3.6 9h16.8M3.6 15h16.8M12 3a14 14 0 010 18M12 3a14 14 0 000 18" />
    </svg>
  );
}

export function IconMapPin({ size = 16 }) {
  return (
    <svg {...baseProps(size)}>
      <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1116 0z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  );
}

export function IconCompass({ direction = "north", size = 15 }) {
  const rotation =
    direction === "southbound" || direction === "south"
      ? 180
      : direction === "eastbound" || direction === "east"
        ? 90
        : direction === "westbound" || direction === "west"
          ? 270
          : 0;
  return (
    <svg
      {...baseProps(size, 2)}
      style={{ flexShrink: 0, display: "inline-block", transform: `rotate(${rotation}deg)` }}
    >
      <path d="M12 19V5" />
      <path d="M6 11l6-6 6 6" />
    </svg>
  );
}
