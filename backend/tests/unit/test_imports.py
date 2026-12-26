import subprocess
import sys
from pathlib import Path

import pytest

BACKEND = Path(__file__).parents[2]


@pytest.mark.parametrize("module", ["app.demo", "app.demo_honours", "app.modules.contests.announcement"])
def test_module_can_be_imported_first(module: str) -> None:
    """In a new interpreter: here other tests have already imported the modules, which hides import cycles."""
    run = subprocess.run(
        [sys.executable, "-c", f"import {module}"], cwd=BACKEND, capture_output=True, text=True
    )
    assert run.returncode == 0, run.stderr
