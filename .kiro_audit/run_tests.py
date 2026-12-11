import subprocess, sys, os

python = r"d:\RandomShit\.venv\Scripts\python.exe"
tests = [
    r"d:\RandomShit\python\tests\test_unreal_rl_env.py",
    r"d:\RandomShit\python\tests\test_unreal_agent_bridge.py",
    r"d:\RandomShit\python\tests\test_unreal_rl_training.py",
    r"d:\RandomShit\python\tests\test_unreal_bridge.py",
    r"d:\RandomShit\python\tests\test_unreal_dataset.py",
    r"d:\RandomShit\python\tests\test_unreal_mission.py",
    r"d:\RandomShit\python\tests\test_unreal_telemetry.py",
]

env = os.environ.copy()
env["PYTHONPATH"] = r"d:\RandomShit\python\src;d:\RandomShit\packages\schemas\src;d:\RandomShit\scripts"

result = subprocess.run(
    [python, "-m", "pytest"] + tests + ["-v", "--tb=short", "--no-header"],
    env=env,
    capture_output=True,
    text=True,
    timeout=300,
)
print(result.stdout[-8000:] if len(result.stdout) > 8000 else result.stdout)
print(result.stderr[-3000:] if len(result.stderr) > 3000 else result.stderr)
sys.exit(result.returncode)
