import sys, os

sys.path.insert(0, r"d:\RandomShit\python\src")
sys.path.insert(0, r"d:\RandomShit\packages\schemas\src")
sys.path.insert(0, r"d:\RandomShit\scripts")

os.chdir(r"d:\RandomShit")

import pytest

exit_code = pytest.main([
    r"d:\RandomShit\python\tests\test_unreal_rl_env.py",
    r"d:\RandomShit\python\tests\test_unreal_agent_bridge.py",
    r"d:\RandomShit\python\tests\test_unreal_rl_training.py",
    "-v", "--tb=short", "--no-header",
])
print(f"\nExit code: {exit_code}")
