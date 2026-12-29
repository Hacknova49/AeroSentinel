"""Fly seeded hazard scenarios in Unreal and record a labelled training dataset.

Without ``--images`` nothing is rendered and only sensor values are kept, which is all the risk models
need. With it, RGB and thermal frames are saved with their boxes and masks for the detection models.

A scripted pilot circles every hazard site from before its onset until after its peak. It reads the
sites from the ground truth: this produces training data, and is not an example of autonomy.
"""
from __future__ import annotations

import argparse
import json
import math
import random
import shutil
import time
from pathlib import Path

import numpy as np

from aerosentinel.autonomy.unreal_bridge import UnrealAgentBridge, UnrealAgentObservation
from aerosentinel.autonomy.unreal_launch import running_simulation

_CRUISE_CM_S = 1_400.0
_MINIMUM_FREE_GB = 3.0


def hazard_sites(records: Path, run_id: str, *, skip: tuple[str, ...] = ()) -> list[np.ndarray]:
    """Origins, in world centimetres, of the hazards in a run's ground-truth timeline."""
    sites: dict[str, np.ndarray] = {}
    for path in (records / "GroundTruth").glob(f"*/{run_id}/*.jsonl"):
        for line in path.read_text(encoding="utf-8").splitlines():
            row = json.loads(line)
            if row["disaster_type"] in skip:
                continue
            origin = row["origin_cm"]
            sites[row["instance_id"]] = np.array([origin["x"], origin["y"], origin["z"]], dtype=float)
    return list(sites.values())


def orbit_command(
    observation: UnrealAgentObservation, site: np.ndarray, radius_cm: float, height_cm: float
) -> tuple[float, float, float, float]:
    """Heading-frame velocity and yaw rate that circle ``site`` while the camera keeps facing it. Radius 0 hovers over it."""
    position = np.array(observation.position)
    to_site = site - position
    distance = float(np.hypot(to_site[0], to_site[1]))
    inward = to_site[:2] / max(distance, 1.0)
    tangent = np.array([-inward[1], inward[0]])
    approach = float(np.clip((distance - radius_cm) / 3_000.0, -1.0, 1.0))
    circling = 0.6 * (1.0 - abs(approach)) if radius_cm else 0.0
    velocity = _CRUISE_CM_S * (approach * inward + circling * tangent)

    ground_m, ahead_m = observation.values[19], observation.values[20]
    climb = float(np.clip(site[2] + height_cm - position[2], -500.0, 700.0))
    if ground_m < 25.0:  # rise with the hillside, however low the site is
        climb = 700.0
        velocity = velocity * 0.35
    elif ground_m < 35.0:
        climb = max(climb, 0.0)
    if ahead_m < 30.0:
        climb = 900.0
        velocity = velocity * 0.2

    yaw = math.radians(observation.yaw)
    cosine, sine = math.cos(yaw), math.sin(yaw)
    bearing = math.degrees(math.atan2(to_site[1], to_site[0]))
    turn = (bearing - observation.yaw + 180.0) % 360.0 - 180.0 if distance > 1_000.0 else 0.0
    return (
        float(cosine * velocity[0] + sine * velocity[1]),
        float(cosine * velocity[1] - sine * velocity[0]),
        climb,
        float(np.clip(2.0 * turn, -90.0, 90.0)),
    )


def collect_run(
    bridge: UnrealAgentBridge, records: Path, seed: int, *, seconds: float, visit_seconds: float, hover: bool = False
) -> dict[str, object]:
    """Fly one scenario, filed under its own run ID, and describe how it went.

    Hazards are only 8 to 40 m across, so readings of one need the drone directly over it (``hover``).
    Pictures need it at a distance, seeing the hazard from changing directions.
    """
    observation = bridge.reset(seed=seed, new_run=True)
    run_id = observation.scenario_run_id
    if not run_id:
        raise RuntimeError("Unreal did not report a run ID")
    rng = random.Random(seed)
    sites: list[np.ndarray] = []
    order: list[int] = []
    radius, height, leave_at = 12_000.0, 6_000.0, 0.0
    outcome = "complete"
    while observation.episode_seconds < seconds:
        if not sites:
            observation = bridge.step(0.0, 0.0, 600.0)
            if observation.step % 20 == 0:
                sites = hazard_sites(records, run_id, skip=("Earthquake",) if hover else ())
                if not sites and observation.episode_seconds > 30.0:
                    raise RuntimeError(f"No ground truth was written for run {run_id}")
        else:
            if observation.episode_seconds >= leave_at:
                if not order:
                    order = rng.sample(range(len(sites)), len(sites))
                target = sites[order.pop()]
                radius = 0.0 if hover else rng.uniform(8_000.0, 18_000.0)
                height = rng.uniform(4_000.0, 8_000.0)
                leave_at = observation.episode_seconds + visit_seconds
            observation = bridge.step(*orbit_command(observation, target, radius, height))
        if observation.crashed or not observation.battery_pct:
            outcome = "crashed" if observation.crashed else "battery empty"
            break
    return {"seed": seed, "run_id": run_id, "seconds": round(observation.episode_seconds, 1), "outcome": outcome}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--output", type=Path, required=True, help="new or existing dataset folder")
    parser.add_argument("--runs", type=int, default=20, help="number of scenario seeds to fly")
    parser.add_argument("--first-seed", type=int, default=1, help="use a new range to add to an existing dataset")
    parser.add_argument("--seconds", type=float, help="simulated seconds per scenario (default: 1800, or 600 with --images)")
    parser.add_argument("--visit-seconds", type=float,
                        help="time at one hazard site before the next (default: 180, or 45 with --images)")
    parser.add_argument("--images", action="store_true", help="also render and save labelled camera frames")
    parser.add_argument("--engine", type=Path, help="UE 5.8 folder, if it is not found")
    args = parser.parse_args()
    args.seconds = args.seconds if args.seconds is not None else 600.0 if args.images else 1_800.0
    args.visit_seconds = args.visit_seconds if args.visit_seconds is not None else 45.0 if args.images else 180.0
    if args.runs < 1 or args.seconds <= 0 or args.visit_seconds <= 0 or args.first_seed < 0:
        parser.error("--runs, --seconds and --visit-seconds must be positive and --first-seed not negative")

    records = args.output.resolve()
    records.mkdir(parents=True, exist_ok=True)
    index = records / "collected.jsonl"
    done = {json.loads(line)["seed"] for line in index.read_text(encoding="utf-8").splitlines()} if index.exists() else set()
    seeds = [seed for seed in range(args.first_seed, args.first_seed + args.runs) if seed not in done]
    if not seeds:
        print("Every one of these seeds is already in the dataset; use --first-seed to add more")
        return
    # Hazards spread over most of the run leave time to record a place both before and after its hazard starts.
    # The pilot picks sites at random, so its visits say nothing about when that will be.
    spread = None if args.images else 0.75 * args.seconds
    with running_simulation(
        engine=args.engine, records=records, render=args.images, hazard_start_spread=spread
    ) as simulation:
        bridge = UnrealAgentBridge(
            simulation.bridge_directory, port=simulation.port, timeout_seconds=30.0, free_flight=True
        )
        try:
            for count, seed in enumerate(seeds, 1):
                free_gb = shutil.disk_usage(records).free / 1e9
                if free_gb < _MINIMUM_FREE_GB:
                    print(f"Stopping early: only {free_gb:.1f} GB is free on this drive")
                    break
                started = time.monotonic()
                result = collect_run(bridge, records, seed, seconds=args.seconds,
                                     visit_seconds=args.visit_seconds, hover=not args.images)
                with index.open("a", encoding="utf-8") as stream:
                    stream.write(json.dumps(result) + "\n")
                print(f"[{count}/{len(seeds)}] seed {seed}: {result['outcome']} after {result['seconds']} simulated s, "
                      f"{time.monotonic() - started:.0f} s", flush=True)
        except KeyboardInterrupt:
            print("Stopped. Run the same command again to continue.")
        finally:
            time.sleep(2.0)  # let Unreal finish the files it has queued
            bridge.close()


if __name__ == "__main__":
    main()
