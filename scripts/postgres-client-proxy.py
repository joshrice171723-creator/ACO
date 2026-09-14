#!/usr/bin/env python3
"""Run a PostgreSQL client in Meta Clinic's local container with ephemeral credentials."""

from __future__ import annotations

import os
from pathlib import Path
import re
import subprocess
import sys


CLIENTS = {"createdb", "dropdb", "psql", "pg_dump", "pg_restore", "pg_isready"}


def extract_file(arguments: list[str], flags: tuple[str, ...]) -> tuple[list[str], Path | None]:
    result: list[str] = []
    selected = None
    index = 0
    while index < len(arguments):
        value = arguments[index]
        if value in flags and index + 1 < len(arguments):
            selected = Path(arguments[index + 1]).resolve()
            result.extend((value, "-"))
            index += 2
        elif any(value.startswith(flag + "=") for flag in flags):
            selected = Path(value.split("=", 1)[1]).resolve()
            result.append(value.split("=", 1)[0] + "=-")
            index += 1
        else:
            result.append(value)
            index += 1
    return result, selected


def extract_output_file(arguments: list[str], flags: tuple[str, ...]) -> tuple[list[str], Path | None]:
    result: list[str] = []
    selected = None
    index = 0
    while index < len(arguments):
        value = arguments[index]
        if value in flags and index + 1 < len(arguments):
            selected = Path(arguments[index + 1]).resolve()
            index += 2
        elif any(value.startswith(flag + "=") for flag in flags):
            selected = Path(value.split("=", 1)[1]).resolve()
            index += 1
        else:
            result.append(value)
            index += 1
    return result, selected


def main() -> int:
    if len(sys.argv) < 2 or sys.argv[1] not in CLIENTS:
        raise SystemExit("Unsupported PostgreSQL client.")
    client, arguments = sys.argv[1], sys.argv[2:]
    container = os.environ.get("APPLY_POSTGRES_CONTAINER", "apply-postgres-development")
    if not re.fullmatch(r"apply-[a-z0-9-]+", container):
        raise SystemExit("Invalid PostgreSQL container name.")
    if not os.environ.get("PGUSER") or not os.environ.get("PGPASSWORD"):
        raise SystemExit("Disposable PostgreSQL credentials are unavailable.")

    input_path = output_path = None
    if client == "psql":
        arguments, input_path = extract_file(arguments, ("--file", "-f"))
        arguments = ["/dev/null" if value.upper() == "NUL" and index and arguments[index - 1] in {"--output", "-o"} else value for index, value in enumerate(arguments)]
    elif client == "pg_restore" and arguments and Path(arguments[-1]).is_file():
        input_path, arguments = Path(arguments[-1]).resolve(), arguments[:-1]
    elif client == "pg_dump":
        arguments, output_path = extract_output_file(arguments, ("--file", "-f"))

    docker = ["docker", "exec", "-i", "-e", "PGHOST=127.0.0.1", "-e", "PGPORT=5432"]
    for key in ("PGUSER", "PGPASSWORD", "PGDATABASE", "PGOPTIONS"):
        if os.environ.get(key):
            docker.extend(("-e", key))
    docker.extend((container, client, *arguments))
    input_data = input_path.read_bytes() if input_path else None
    result = subprocess.run(docker, input=input_data, capture_output=output_path is not None)
    if output_path is not None and result.returncode == 0:
        output_path.parent.mkdir(parents=True, exist_ok=True)
        output_path.write_bytes(result.stdout)
        if result.stderr:
            sys.stderr.buffer.write(result.stderr)
    return result.returncode


if __name__ == "__main__":
    raise SystemExit(main())
