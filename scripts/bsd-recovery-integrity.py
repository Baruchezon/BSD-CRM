"""Validate BSD recovery packages without printing customer or document data."""

import hashlib
import json
import sys
import tarfile
from pathlib import Path, PurePosixPath
from urllib.parse import urlsplit


def storage_inventory(root):
    return json.loads((root / "storage-inventory.json").read_text(encoding="utf-8"))


def verify_objects(root):
    inventory = storage_inventory(root)
    expected = {}
    for item in inventory["objects"]:
        name = PurePosixPath(item["name"])
        if name.is_absolute() or ".." in name.parts or str(name) != item["name"]:
            raise ValueError("Unsupported Storage object path")
        key = (PurePosixPath(item["bucket"]) / name).as_posix()
        if key in expected:
            raise ValueError("Duplicate Storage object")
        expected[key] = int(item["size"])
    storage = root / "storage"
    actual = {
        path.relative_to(storage).as_posix(): path.stat().st_size
        for path in storage.rglob("*")
        if path.is_file()
    }
    if actual != expected:
        raise ValueError("Storage paths or sizes differ from source inventory")


def manifest(root):
    result = {}
    for path in sorted(root.rglob("*")):
        relative = path.relative_to(root).as_posix()
        if path.is_symlink():
            raise ValueError("Symlinks are not permitted in recovery packages")
        if path.is_file() and relative != "checksums.json":
            with path.open("rb") as stream:
                result[relative] = hashlib.file_digest(stream, "sha256").hexdigest()
    return result


def check_local_url(url):
    parsed = urlsplit(url)
    if (parsed.scheme not in ("postgres", "postgresql")
            or parsed.hostname not in ("127.0.0.1", "::1")
            or parsed.port is None or parsed.query or parsed.fragment
            or parsed.path != "/postgres" or parsed.username != "postgres"):
        raise ValueError("Only a direct loopback PostgreSQL test URL is allowed")


def main():
    action, folder, *args = sys.argv[1:]
    root = Path(folder)
    if action == "buckets":
        print(*storage_inventory(root)["buckets"], sep="\n")
    elif action == "extract":
        with tarfile.open(args[0], "r:gz") as archive:
            for item in archive.getmembers():
                if not (item.isdir() or item.isfile()):
                    raise ValueError("Unsupported archive member")
            archive.extractall(root, filter="data")
    elif action == "local-url":
        check_local_url(args[0])
    elif action in ("seal", "verify"):
        verify_objects(root)
        checksums = root / "checksums.json"
        actual = manifest(root)
        if action == "seal":
            checksums.write_text(json.dumps(actual, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        elif json.loads(checksums.read_text(encoding="utf-8")) != actual:
            raise ValueError("Archive files do not match the SHA256 manifest")
    else:
        raise ValueError("Unknown recovery action")


if __name__ == "__main__":
    main()
