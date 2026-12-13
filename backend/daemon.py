"""Entry point of the packaged Windows daemon.

Built with PyInstaller (see scripts/package-portable.ps1).

Runs the same FastAPI relay as `uvicorn app.main:app`, bound to localhost by default.
Override with NIIMBOT_DAEMON_HOST / NIIMBOT_DAEMON_PORT.
"""

import os
import sys

import uvicorn

from app.main import app


def main() -> None:
    # A windowed PyInstaller build has no console: stdout/stderr are None.
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w")  # noqa: SIM115
    if sys.stderr is None:
        sys.stderr = open(os.devnull, "w")  # noqa: SIM115
    host = os.environ.get("NIIMBOT_DAEMON_HOST", "127.0.0.1")
    port = int(os.environ.get("NIIMBOT_DAEMON_PORT", "8000"))
    uvicorn.run(app, host=host, port=port, log_config=None, log_level="warning")


if __name__ == "__main__":
    main()
