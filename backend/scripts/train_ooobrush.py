"""Train native OOOBrush on the fitting split of an undistorted COLMAP scene."""
from __future__ import annotations

import argparse
from contextlib import contextmanager
import hashlib
import json
import math
import os
from pathlib import Path, PureWindowsPath
import shutil
import struct
import subprocess
import sys
import tempfile
import uuid

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.services.splat import GAUSSIAN_PROPERTIES, read_ply_header


COUNT = struct.Struct("<Q")
CAMERA = struct.Struct("<iiQQ")
POSE = struct.Struct("<i7di")
REQUIRED = {name for _, name in GAUSSIAN_PROPERTIES} - {"nx", "ny", "nz"}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def take(stream, n):
    data = stream.read(n)
    if len(data) != n:
        raise ValueError("Truncated COLMAP record")
    return data


def count(stream):
    return COUNT.unpack(take(stream, COUNT.size))[0]


def skip_array(stream, stride, end):
    length = count(stream) * stride
    if length > end - stream.tell():
        raise ValueError("Truncated COLMAP observation array")
    stream.seek(length, os.SEEK_CUR)


def contained(path, root):
    resolved = path.resolve()
    if not resolved.is_relative_to(root):
        raise ValueError(f"Path escapes {root}: {path}")
    return resolved


def image_name(stream):
    raw = bytearray()
    while (c := take(stream, 1)) != b"\0":
        raw.extend(c)
        if len(raw) > 32767:
            raise ValueError("COLMAP image name exceeds filesystem limits")
    name = raw.decode("utf-8").replace("\\", "/")
    # Apply Windows and POSIX rules even on a different host.
    for part in name.split("/"):
        if (part in ("", ".", "..") or part.endswith((" ", ".")) or
                any(ord(c) < 32 or c in '<>:"|?*' for c in part) or PureWindowsPath(part).is_reserved()):
            raise ValueError(f"Invalid COLMAP image name: {name!r}")
    return name


def model_directory(source):
    for model in (source / "sparse" / "0", source / "sparse"):
        if all(contained(model / name, source).is_file() for name in ("images.bin", "cameras.bin", "points3D.bin")):
            return model
    raise ValueError("Expected a complete COLMAP binary model under sparse/0 or sparse")


def camera_records(model):
    records = {}
    with (model / "cameras.bin").open("rb") as f:
        for _ in range(count(f)):
            header = take(f, CAMERA.size)
            cid, kind, w, h = CAMERA.unpack(header)
            if kind not in (0, 1) or cid in records or not w or not h:
                raise ValueError("Expected unique undistorted SIMPLE_PINHOLE or PINHOLE cameras")
            n = 3 if kind == 0 else 4
            data = take(f, 8*n)
            values = struct.unpack(f"<{n}d", data)
            if not all(map(math.isfinite, values)) or min(values[:1 if kind == 0 else 2]) <= 0:
                raise ValueError("Invalid COLMAP intrinsics")
            records[cid] = header + data
        if f.read(1):
            raise ValueError("Trailing COLMAP camera data")
    return records


def image_records(model, cameras):
    records, ids, folded = {}, set(), set()
    with (model / "images.bin").open("rb") as f:
        end = os.fstat(f.fileno()).st_size
        for _ in range(count(f)):
            raw = take(f, POSE.size)
            iid, *pose, cid = POSE.unpack(raw)
            name = image_name(f)
            if (iid in ids or name.casefold() in folded or cid not in cameras or
                    not all(map(math.isfinite, pose)) or not any(pose[:4])):
                raise ValueError(f"Duplicate or invalid COLMAP image record: {name}")
            records[name] = (cid, raw)
            ids.add(iid)
            folded.add(name.casefold())
            skip_array(f, 24, end)
        if f.tell() != end:
            raise ValueError("Trailing COLMAP image data")
    return records


def copy_seed_points(source, target):
    # RGB and geometry are retained exactly. Tracks reference original 2D
    # observations, which the native RGB trainer does not consume.
    with source.open("rb") as src, target.open("xb") as out:
        end = os.fstat(src.fileno()).st_size
        n = count(src)
        if not n:
            raise ValueError("No SfM points for initialization")
        out.write(COUNT.pack(n))
        for _ in range(n):
            record = take(src, 43)
            if not all(map(math.isfinite, struct.unpack_from("<3d", record, 8))):
                raise ValueError("Nonfinite SfM seed position")
            out.write(record + COUNT.pack(0))
            skip_array(src, 8, end)
        if src.tell() != end:
            raise ValueError("Trailing COLMAP point data")
    return n


def link_or_copy(source, target):
    try:
        os.link(source, target)
    except FileExistsError:
        raise
    except OSError:
        shutil.copyfile(source, target)


def prepare(source, scene, audit, test_every):
    if test_every < 2:
        raise ValueError("test-every must be at least 2")
    source = source.resolve(strict=True)
    model = model_directory(source)
    cameras = camera_records(model)
    records = image_records(model, cameras)
    names = sorted(records)
    withheld = names[::test_every]
    withheld_set = set(withheld)
    fit = [name for name in names if name not in withheld_set]
    if not fit:
        raise ValueError("No fitting images after applying the held-out split")
    model_out = scene / "sparse" / "0"
    model_out.mkdir(parents=True)
    source_images = contained(source / "images", source)
    held_files = set()
    for name in withheld:
        path = contained(source_images / name, source_images)
        info = path.stat()
        if not path.is_file():
            raise ValueError(f"Invalid held-out image: {name}")
        held_files.add((info.st_dev, info.st_ino))
    used_cameras = set()
    with (model_out / "images.bin").open("xb") as out:
        out.write(COUNT.pack(len(fit)))
        for name in fit:
            path = contained(source_images / name, source_images)
            info = path.stat()
            if not path.is_file() or (info.st_dev, info.st_ino) in held_files:
                raise ValueError(f"Invalid fitting image or alias of a held-out file: {name}")
            cid, raw = records[name]
            used_cameras.add(cid)
            out.write(raw + name.encode("utf-8") + b"\0" + COUNT.pack(0))
            dest = scene / "images" / name
            dest.parent.mkdir(parents=True, exist_ok=True)
            link_or_copy(path, dest)
    with (model_out / "cameras.bin").open("xb") as out:
        out.write(COUNT.pack(len(used_cameras)))
        for cid in sorted(used_cameras):
            out.write(cameras[cid])
    seeds = copy_seed_points(model / "points3D.bin", model_out / "points3D.bin")
    metadata = {"source": str(source), "model": str(model), "test_every": test_every, "registered": len(names),
                "fit": len(fit), "held_out": len(withheld), "seed_points": seeds, "manifests": {},
                "input_model_sha256": {p.name: sha256(p) for p in sorted(model_out.glob("*.bin"))}}
    for key, roster in (("fit", fit), ("holdout", withheld)):
        manifest = audit / f"{key}.txt"
        manifest.write_bytes(("\n".join(roster) + "\n").encode("utf-8"))
        metadata["manifests"][key] = {"path": str(manifest), "sha256": sha256(manifest)}
    return metadata


def inspect_export(path):
    if not path.is_file() or path.is_symlink():
        raise ValueError(f"Missing final Brush PLY: {path}")
    header = read_ply_header(path)
    props = {name: kind for kind, name in header.properties}
    names = set(props)
    sh = {key for key in names if key.startswith(("f_dc_", "f_rest_"))}
    if (header.vertex_count <= 0 or len(props) != len(header.properties) or not REQUIRED <= names or
            sh != {key for key in REQUIRED if key.startswith(("f_dc_", "f_rest_"))} or
            any(props[key] not in ("float", "float32") for key in REQUIRED) or
            sum(line.startswith("element ") for line in header.header_lines) != 1):
        raise ValueError("Expected a complete binary SH3 Gaussian vertex table")
    if path.stat().st_size != header.data_offset + header.vertex_count * header.stride:
        raise ValueError("Brush PLY payload length does not match its header")
    # Native Brush writes float32 parameters. Normals or scalar metadata may be interleaved.
    sizes = {"char": 1, "uchar": 1, "int8": 1, "uint8": 1, "short": 2, "ushort": 2, "int16": 2, "uint16": 2,
             "int": 4, "uint": 4, "int32": 4, "uint32": 4, "float": 4, "float32": 4, "double": 8, "float64": 8}
    offsets, pos = [], 0
    fields = []
    for kind, key in header.properties:
        if key in REQUIRED:
            fields.append(key)
            offsets.append(pos)
        pos += sizes[kind]
    dtype = np.dtype(dict(names=fields, formats=["<f4"]*len(fields), offsets=offsets, itemsize=header.stride))
    with path.open("rb") as f:
        f.seek(header.data_offset)
        left = header.vertex_count
        while left:
            n = min(left, 32768)
            chunk = np.frombuffer(take(f, n*header.stride), dtype=dtype)
            if any(not np.isfinite(chunk[field]).all() for field in fields):
                raise ValueError("Nonfinite Gaussian parameter in Brush output")
            left -= n
    return header.vertex_count


@contextmanager
def result_lock(path):
    # OS releases the lock on process exit, including an interrupted run.
    with path.open("a+b") as f:
        if os.name == "nt":
            import msvcrt
            if f.seek(0, os.SEEK_END) == 0:
                f.write(b"0")
                f.flush()
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        yield


def write_json(path, value):
    temporary = path.with_suffix(".tmp")
    temporary.write_text(json.dumps(value, indent=2, ensure_ascii=False), encoding="utf-8")
    os.replace(temporary, path)


def train(source, result, iterations, executable, test_every=8):
    if iterations < 1 or test_every < 2:
        raise ValueError("Expected iterations >= 1 and test-every >= 2")
    source, result = source.resolve(strict=True), result.resolve()
    executable = executable.resolve(strict=True)
    if result.is_relative_to(source) or source.is_relative_to(result):
        raise ValueError("Result and source directories must be separate")
    result.mkdir(parents=True, exist_ok=True)
    metadata = contained(result / "ooobrush", result)
    metadata.mkdir(exist_ok=True)
    with result_lock(contained(metadata / ".lock", result)):
        publish_dir = contained(result / "ply", result)
        publish_dir.mkdir(exist_ok=True)
        final = publish_dir / f"point_cloud_{iterations-1}.ply"
        if os.path.lexists(final):
            raise FileExistsError(f"Final PLY already exists: {final}")
        attempt = metadata / uuid.uuid4().hex
        attempt.mkdir()
        report = {"status": "preparing", "executable": str(executable), "executable_sha256": sha256(executable),
                  "iterations": iterations, "units_per_meter": 1, "sh_degree": 3}
        audit = attempt / "provenance.json"
        write_json(audit, report)
        staged = publish_dir / f".{attempt.name}.partial"
        try:
            # Native scans only this private dataset. Every attempt has its own empty export folder.
            with tempfile.TemporaryDirectory(prefix=".ooobrush-", dir=result.parent) as temp:
                work = Path(temp)
                scene, exports = work / "dataset", work / "exports"
                exports.mkdir()
                report.update(prepare(source, scene, attempt, test_every))
                args = [str(executable), str(scene), "--total-train-iters", str(iterations), "--export-every", str(iterations),
                        "--export-path", str(exports), "--max-resolution", "8192", "--max-scene-batch-cache-size", "2GiB",
                        "--units-per-meter", "1", "--max-splats", "1500000", "--sh-degree", "3", "--refine-every", "200",
                        "--growth-grad-threshold", "0.0016", "--growth-select-fraction", "0.14", "--growth-stop-iter", "23000"]
                # Brush pads {iter} to the digit count of total iterations, not a fixed five.
                padding = "0" * max(0, 5 - len(str(iterations)))
                args.extend(["--export-name", "export_" + padding + "{iter}.ply"])
                report.update(argv=args, status="running")
                write_json(audit, report)
                subprocess.run(args, check=True)
                native = contained(exports / f"export_{iterations:05d}.ply", exports)
                gaussians = inspect_export(native)
                # Stage beside the destination to support atomic replace even when native output is copied.
                link_or_copy(native, staged)
                report.update(output=str(final), final_ply_sha256=sha256(staged),
                              final_bytes=staged.stat().st_size, gaussians=gaussians)
            # Final PLY is the commit marker: provenance and temporary-scene cleanup finish first.
            report["status"] = "succeeded"
            write_json(audit, report)
            write_json(metadata / "provenance.json", report)
            os.replace(staged, final)
        except Exception as err:
            report.update(status="failed", error=str(err))
            if isinstance(err, subprocess.CalledProcessError):
                report["returncode"] = err.returncode
            write_json(audit, report)
            write_json(metadata / "provenance.json", report)
            raise
        finally:
            staged.unlink(missing_ok=True)
    return final


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    for key in ("source", "result", "executable"):
        cli.add_argument("--"+key, type=Path, required=True)
    cli.add_argument("--iterations", type=int, required=True)
    cli.add_argument("--test-every", type=int, default=8)
    args = cli.parse_args()
    try:
        train(args.source, args.result, args.iterations, args.executable, args.test_every)
    except subprocess.CalledProcessError as exc:
        return exc.returncode if exc.returncode > 0 else 128 - exc.returncode
    except (OSError, ValueError) as exc:
        print(f"OOOBrush: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

