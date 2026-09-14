#!/usr/bin/env python3
"""Run Meta Clinic's fixed checks with Windows-safe repository script dispatch."""

from __future__ import annotations

import os
from pathlib import Path
import runpy
import shutil
import subprocess
import sys
import tempfile


def interpreter_command(command: list[str] | tuple[str, ...], cwd: str | os.PathLike[str] | None, workspace: Path) -> tuple[list[str], dict[str, str]]:
    values = list(command)
    if os.name != "nt" or not values:
        return values, {}

    environment: dict[str, str] = {}
    candidate = (Path(cwd or os.getcwd()) / values[0]).resolve()
    if values[:2] == ["bin/postgres", "exec"] and candidate.is_relative_to(workspace):
        values = values[2:]
        if values[:1] == ["env"]:
            values = values[1:]
            while values and "=" in values[0]:
                key, value = values.pop(0).split("=", 1)
                environment[key] = value

    candidate = (Path(cwd or os.getcwd()) / values[0]).resolve()
    try:
        candidate.relative_to(workspace)
    except ValueError:
        candidate = None
    if candidate and candidate.is_file():
        first_line = candidate.open("r", encoding="utf-8", errors="replace").readline(200).lower()
        if "ruby" in first_line:
            return ["ruby", str(candidate), *values[1:]], environment
        if "python" in first_line:
            return [sys.executable, str(candidate), *values[1:]], environment

    if values[0] in {"npm", "npx"}:
        launcher = shutil.which(values[0])
        if launcher:
            cli = Path(launcher).resolve().parent / "node_modules" / "npm" / "bin" / ("npx-cli.js" if values[0] == "npx" else "npm-cli.js")
            if cli.is_file():
                return ["node", str(cli), *values[1:]], environment
    return values, environment


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit("Usage: run-meta-agent-check.py WORKSPACE [agent-check arguments...]")
    workspace = Path(sys.argv[1]).resolve()
    target = (workspace / "bin" / "agent-check").resolve()
    try:
        target.relative_to(workspace)
    except ValueError as error:
        raise SystemExit("Meta Clinic checker is outside the isolated workspace.") from error
    if not target.is_file():
        raise SystemExit("Meta Clinic checker is unavailable in the isolated workspace.")

    original_run = subprocess.run

    def windows_safe_run(command, *args, **kwargs):
        if isinstance(command, (list, tuple)):
            resolved, additions = interpreter_command(command, kwargs.get("cwd"), workspace)
            if additions:
                kwargs["env"] = {**os.environ, **(kwargs.get("env") or {}), **additions}
        else:
            resolved = command
        return original_run(resolved, *args, **kwargs)

    subprocess.run = windows_safe_run
    sys.argv = [str(target), *sys.argv[2:]]
    proxy = Path(__file__).resolve().with_name("postgres-client-proxy.py")
    if os.name == "nt":
        if not proxy.is_file():
            raise SystemExit("The trusted PostgreSQL client proxy is unavailable.")
        with tempfile.TemporaryDirectory(prefix="astra-meta-pg-") as directory:
            for client in ("createdb", "dropdb", "psql", "pg_dump", "pg_restore", "pg_isready"):
                Path(directory, client + ".cmd").write_text(f'@echo off\npython "{proxy}" {client} %*\nexit /b %ERRORLEVEL%\n', encoding="utf-8")
            os.environ["PATH"] = directory + os.pathsep + os.environ.get("PATH", "")
            runpy.run_path(str(target), run_name="__main__")
    else:
        runpy.run_path(str(target), run_name="__main__")


if __name__ == "__main__":
    main()
