export type GeoPosition = {
  lat: number;
  lon: number;
  alt_m: number;
};

export type OverviewObservation = {
  id: string;
  region_id: string;
  zone_id: string;
  patrol_id: string;
  sensor: string;
  timestamp: string;
  position: GeoPosition;
  readings: Record<string, number>;
};

export type ActiveMissionTelemetry = {
  runId: string;
  droneId: string;
  status: string;
  simulator: string;
  connected: boolean;
  zone: string;
  batteryPct: number;
  position: GeoPosition;
  timestamp: string;
  altitudeAboveHomeM?: number;
};

export type DroneSnapshot = {
  source: "mission" | "observation";
  label: string;
  detail: string;
  zone: string;
  position: GeoPosition;
  batteryPct: number | null;
  timestamp: string;
  connected: boolean;
};

export type SeriesPoint = {
  timestamp: string;
  ms: number;
  value: number;
};

export type ChartNode = SeriesPoint & {
  x: number;
  y: number;
};

export type ChartGeometry = {
  min: number;
  max: number;
  latest: number;
  delta: number;
  nodes: ChartNode[];
  polylinePoints: string;
  areaPoints: string;
};

const METRIC_PRIORITY = [
  "water_level_m",
  "water_depth_m",
  "rain_mm_h",
  "rainfall_mm_per_hour",
  "rain_mm_hr",
  "soil_moisture",
  "soil_moisture_fraction",
  "surface_temp_c",
  "air_temperature_c",
  "ambient_air_c",
  "wind_speed_mps",
  "fire_area_m2",
];

export function resolveDroneSnapshot(
  missionTelemetry: ActiveMissionTelemetry | null,
  observations: OverviewObservation[],
): DroneSnapshot | null {
  if (missionTelemetry) {
    const alt = missionTelemetry.altitudeAboveHomeM ?? missionTelemetry.position.alt_m;
    return {
      source: "mission",
      label: `${missionTelemetry.droneId} · ${missionTelemetry.status.replaceAll("_", " ")}`,
      detail: `${missionTelemetry.batteryPct.toFixed(0)}% battery · ${alt.toFixed(1)} m alt · ${missionTelemetry.simulator}`,
      zone: missionTelemetry.zone,
      position: missionTelemetry.position,
      batteryPct: missionTelemetry.batteryPct,
      timestamp: missionTelemetry.timestamp,
      connected: missionTelemetry.connected,
    };
  }
  if (!observations.length) {
    return null;
  }
  const latest = observations.reduce((best, item) =>
    Date.parse(item.timestamp) > Date.parse(best.timestamp) ? item : best,
  );
  return {
    source: "observation",
    label: `Patrol ${latest.patrol_id}`,
    detail: `Last field report · ${latest.position.alt_m.toFixed(1)} m alt · ${latest.sensor.replaceAll("_", " ")}`,
    zone: latest.zone_id,
    position: latest.position,
    batteryPct: null,
    timestamp: latest.timestamp,
    connected: true,
  };
}

export function extractMetricNames(observations: OverviewObservation[]): string[] {
  const names = new Set<string>();
  for (const obs of observations) {
    for (const [key, value] of Object.entries(obs.readings)) {
      if (typeof value === "number" && Number.isFinite(value)) {
        names.add(key);
      }
    }
  }
  return [...names].sort((a, b) => {
    const ia = METRIC_PRIORITY.indexOf(a);
    const ib = METRIC_PRIORITY.indexOf(b);
    if (ia !== -1 || ib !== -1) {
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      return ia - ib;
    }
    return a.localeCompare(b);
  });
}

export function buildMetricSeries(
  observations: OverviewObservation[],
  metric: string,
): SeriesPoint[] {
  const points: SeriesPoint[] = [];
  for (const obs of observations) {
    const value = obs.readings[metric];
    const ms = Date.parse(obs.timestamp);
    if (typeof value === "number" && Number.isFinite(value) && Number.isFinite(ms)) {
      points.push({ timestamp: obs.timestamp, ms, value });
    }
  }
  points.sort((a, b) => a.ms - b.ms);
  return points;
}

export function buildChartGeometry(
  points: SeriesPoint[],
  width = 460,
  height = 132,
  padX = 10,
  padY = 14,
): ChartGeometry | null {
  if (points.length < 2) {
    return null;
  }
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min;
  const startMs = points[0].ms;
  const endMs = points[points.length - 1].ms;
  const timeSpan = endMs - startMs;
  const innerW = Math.max(1, width - padX * 2);
  const innerH = Math.max(1, height - padY * 2);

  const nodes: ChartNode[] = points.map((point, index) => {
    const xRatio = timeSpan > 0 ? (point.ms - startMs) / timeSpan : index / (points.length - 1);
    const yRatio = span > 0 ? (point.value - min) / span : 0.5;
    return {
      ...point,
      x: +(padX + xRatio * innerW).toFixed(2),
      y: +(padY + (1 - yRatio) * innerH).toFixed(2),
    };
  });

  const polylinePoints = nodes.map((n) => `${n.x},${n.y}`).join(" ");
  const baseY = (height - padY).toFixed(2);
  const areaPoints = `${nodes[0].x},${baseY} ${polylinePoints} ${nodes[nodes.length - 1].x},${baseY}`;
  const latest = points[points.length - 1].value;
  const delta = latest - points[0].value;

  return { min, max, latest, delta, nodes, polylinePoints, areaPoints };
}
