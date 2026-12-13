import { useMemo, useState } from "react";
import {
  buildChartGeometry,
  buildMetricSeries,
  extractMetricNames,
  type OverviewObservation,
} from "./overviewHelpers";

const METRIC_UNITS: Record<string, string> = {
  water_level_m: "m",
  water_depth_m: "m",
  rain_mm_h: "mm/h",
  rainfall_mm_per_hour: "mm/h",
  rain_mm_hr: "mm/h",
  soil_moisture: "",
  soil_moisture_fraction: "",
  surface_temp_c: "°C",
  air_temperature_c: "°C",
  ambient_air_c: "°C",
  wind_speed_mps: "m/s",
  fire_area_m2: "m²",
};

function formatMetricValue(value: number, metric: string) {
  const unit = METRIC_UNITS[metric] ?? "";
  return unit ? `${value.toFixed(2)} ${unit}` : value.toFixed(2);
}

function formatAxisTime(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function TimeSeriesChart({ observations }: { observations: OverviewObservation[] }) {
  const metrics = useMemo(() => extractMetricNames(observations), [observations]);
  const [selectedMetric, setSelectedMetric] = useState("");
  const activeMetric = metrics.includes(selectedMetric) ? selectedMetric : (metrics[0] ?? "");
  const series = useMemo(
    () => (activeMetric ? buildMetricSeries(observations, activeMetric) : []),
    [observations, activeMetric],
  );
  const geometry = useMemo(() => buildChartGeometry(series), [series]);

  if (!metrics.length) {
    return null;
  }

  return (
    <div className="timeseries-box" aria-label="Zone sensor time series">
      <div className="timeseries-header">
        <div className="timeseries-tabs" role="group" aria-label="Sensor metric">
          {metrics.map((metric) => (
            <button
              key={metric}
              type="button"
              aria-pressed={activeMetric === metric}
              onClick={() => setSelectedMetric(metric)}
            >
              {metric.replaceAll("_", " ")}
            </button>
          ))}
        </div>
        {geometry && (
          <div className="timeseries-summary">
            <strong>{formatMetricValue(geometry.latest, activeMetric)}</strong>
            <span className={geometry.delta > 0 ? "delta-up" : geometry.delta < 0 ? "delta-down" : "delta-flat"}>
              {geometry.delta >= 0 ? "+" : ""}
              {geometry.delta.toFixed(2)}
            </span>
          </div>
        )}
      </div>

      {geometry ? (
        <>
          <svg
            className="timeseries-svg"
            viewBox="0 0 460 132"
            role="img"
            aria-label={`${activeMetric.replaceAll("_", " ")} trend across ${series.length} observations`}
          >
            <defs>
              <linearGradient id="ts-area-fill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#53a8f5" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#53a8f5" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            <line x1="10" y1="14" x2="450" y2="14" className="ts-grid" />
            <line x1="10" y1="66" x2="450" y2="66" className="ts-grid" />
            <line x1="10" y1="118" x2="450" y2="118" className="ts-grid" />
            <polygon points={geometry.areaPoints} fill="url(#ts-area-fill)" />
            <polyline points={geometry.polylinePoints} className="ts-line" />
            {geometry.nodes.map((node, index) => (
              <circle key={`${node.timestamp}-${index}`} cx={node.x} cy={node.y} r="3" className="ts-dot">
                <title>{`${new Date(node.timestamp).toLocaleString()} · ${formatMetricValue(node.value, activeMetric)}`}</title>
              </circle>
            ))}
          </svg>
          <div className="timeseries-axis">
            <span>{formatAxisTime(series[0].timestamp)} · min {geometry.min.toFixed(2)}</span>
            <span>{series.length} samples · max {geometry.max.toFixed(2)}</span>
            <span>{formatAxisTime(series[series.length - 1].timestamp)}</span>
          </div>
        </>
      ) : (
        <div className="timeseries-empty">
          Need at least 2 numeric samples of {activeMetric.replaceAll("_", " ")} to plot a trend.
        </div>
      )}
    </div>
  );
}
