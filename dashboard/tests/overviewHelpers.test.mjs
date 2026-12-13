import assert from "node:assert/strict";
import test from "node:test";
import {
  buildChartGeometry,
  buildMetricSeries,
  extractMetricNames,
  resolveDroneSnapshot,
} from "../src/overviewHelpers.ts";

const obs = (id, timestamp, readings, lat = 27.0, lon = 88.2) => ({
  id,
  region_id: "region-001",
  zone_id: "region-001/z-01",
  patrol_id: `patrol-${id}`,
  sensor: "water_level",
  timestamp,
  position: { lat, lon, alt_m: 42 },
  readings,
});

test("resolveDroneSnapshot prioritizes active mission telemetry over field observations", () => {
  const observations = [obs("1", "2026-12-09T10:00:00Z", { water_level_m: 0.4 })];
  const fromObs = resolveDroneSnapshot(null, observations);
  assert.equal(fromObs?.source, "observation");
  assert.equal(fromObs?.label, "Patrol patrol-1");
  assert.equal(fromObs?.batteryPct, null);

  const fromMission = resolveDroneSnapshot(
    {
      runId: "run-1",
      droneId: "DRN-001",
      status: "running",
      simulator: "python",
      connected: true,
      zone: "region-001/z-11",
      batteryPct: 81.4,
      position: { lat: 27.1, lon: 88.3, alt_m: 50 },
      timestamp: "2026-12-09T10:05:00Z",
    },
    observations,
  );
  assert.equal(fromMission?.source, "mission");
  assert.equal(fromMission?.batteryPct, 81.4);
  assert.equal(fromMission?.zone, "region-001/z-11");
  assert.equal(resolveDroneSnapshot(null, []), null);
});

test("extractMetricNames prioritizes hydrology/weather metrics and filters non-finite values", () => {
  const metrics = extractMetricNames([
    obs("1", "2026-12-09T10:00:00Z", { custom_sensor: 1, rain_mm_h: 12, bad: Number.NaN }),
    obs("2", "2026-12-09T10:05:00Z", { water_level_m: 1.5, alpha: 3 }),
  ]);
  assert.deepEqual(metrics, ["water_level_m", "rain_mm_h", "alpha", "custom_sensor"]);
});

test("buildMetricSeries sorts chronologically and buildChartGeometry handles slopes and flat lines", () => {
  const series = buildMetricSeries(
    [
      obs("2", "2026-12-09T10:10:00Z", { water_level_m: 2.0 }),
      obs("1", "2026-12-09T10:00:00Z", { water_level_m: 1.0 }),
      obs("3", "2026-12-09T10:20:00Z", { water_level_m: 2.5 }),
    ],
    "water_level_m",
  );
  assert.deepEqual(
    series.map((p) => p.value),
    [1.0, 2.0, 2.5],
  );
  const geom = buildChartGeometry(series, 460, 132, 10, 14);
  assert.ok(geom);
  assert.equal(geom.min, 1.0);
  assert.equal(geom.max, 2.5);
  assert.equal(geom.latest, 2.5);
  assert.equal(geom.delta, 1.5);
  assert.equal(geom.nodes.length, 3);
  assert.equal(geom.nodes[0].x, 10);
  assert.equal(geom.nodes[2].x, 450);

  const flat = buildChartGeometry(
    [
      { timestamp: "2026-12-09T10:00:00Z", ms: 1000, value: 3.0 },
      { timestamp: "2026-12-09T10:05:00Z", ms: 2000, value: 3.0 },
    ],
    460,
    132,
    10,
    14,
  );
  assert.ok(flat);
  assert.equal(flat.nodes[0].y, flat.nodes[1].y);
  assert.equal(buildChartGeometry([series[0]]), null);
});
