"""Point-cloud plumbing for the graded training pipeline.

Three jobs live here, all of them pure file manipulation (no COLMAP, no GPU), so
they can be unit tested and reused by both the backend and the training script:

* ``merge_ply``     — concatenate 3DGS point clouds. Every block of a run shares
                      one COLMAP reconstruction, so the coordinate systems are
                      identical and merging really is just "join the vertex
                      lists" (docs/training-pipeline.md §6.1).
* ``write_colmap_subset_model`` — cut one block's poses out of the building-wide
                      sparse model, so all blocks keep that same coordinate
                      system.
* ``write_gps_file`` / ``write_mock_splat`` — the RTK reference file for
                      ``colmap model_aligner``, and a renderable ply so the mock
                      pipeline can be previewed without a GPU.
"""

from __future__ import annotations

import math
import json
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Callable, Iterable, Sequence

import numpy as np

PLY_MAGIC = b"ply"

# 3DGS stores f_dc_* as spherical-harmonics coefficients; this is the degree-0
# basis constant used to go from a colour in [0, 1] to f_dc (and back).
SH_C0 = 0.28209479177387814

# Number of extra SH coefficients for degree 3 (what the original 3DGS writes)
SH_REST_COUNT = 45

_TYPE_SIZES = {
    "char": 1, "int8": 1,
    "uchar": 1, "uint8": 1,
    "short": 2, "int16": 2,
    "ushort": 2, "uint16": 2,
    "int": 4, "int32": 4,
    "uint": 4, "uint32": 4,
    "float": 4, "float32": 4,
    "double": 8, "float64": 8,
}

# The property layout the original 3DGS writes. The viewer needs the same names.
GAUSSIAN_PROPERTIES: list[tuple[str, str]] = (
    [("float", name) for name in ("x", "y", "z", "nx", "ny", "nz")]
    + [("float", f"f_dc_{i}") for i in range(3)]
    + [("float", f"f_rest_{i}") for i in range(SH_REST_COUNT)]
    + [("float", "opacity")]
    + [("float", f"scale_{i}") for i in range(3)]
    + [("float", f"rot_{i}") for i in range(4)]
)


class PlyError(ValueError):
    """Raised when a ply file is not a binary little-endian point cloud we can
    concatenate (a broken or ascii file, say)."""


@dataclass
class PlyHeader:
    header_lines: list[str]
    vertex_count: int
    properties: list[tuple[str, str]]
    stride: int
    data_offset: int


def read_ply_header(path: str | Path) -> PlyHeader:
    """Parse the header of a binary little-endian ply and locate its data."""
    path = Path(path)
    if not path.exists():
        raise PlyError(f"ply 文件不存在：{path}")

    raw = bytearray()
    data_offset = 0
    with path.open("rb") as handle:
        if handle.readline().strip() != PLY_MAGIC:
            raise PlyError(f"不是 ply 文件：{path}")
        while True:
            line = handle.readline()
            if not line:
                raise PlyError(f"ply 头没有正常结束：{path}")
            raw.extend(line)
            if line.strip() == b"end_header":
                data_offset = handle.tell()
                break

    lines = raw.decode("ascii", errors="replace").splitlines()
    fmt = ""
    vertex_count = -1
    properties: list[tuple[str, str]] = []
    current_element = ""
    for line in lines:
        tokens = line.split()
        if not tokens:
            continue
        if tokens[0] == "format":
            fmt = tokens[1]
        elif tokens[0] == "element":
            current_element = tokens[1]
            if current_element == "vertex":
                vertex_count = int(tokens[2])
        elif tokens[0] == "property" and current_element == "vertex":
            if tokens[1] == "list":
                raise PlyError(f"不支持含 list 属性的 ply：{path}")
            properties.append((tokens[1], tokens[2]))

    if fmt != "binary_little_endian":
        raise PlyError(f"只支持 binary_little_endian 的 ply，实际是 {fmt or '未知'}：{path}")
    if vertex_count < 0 or not properties:
        raise PlyError(f"ply 缺少 vertex 元素或属性：{path}")

    stride = sum(_TYPE_SIZES[dtype] for dtype, _ in properties)
    return PlyHeader(
        header_lines=["ply", *lines],
        vertex_count=vertex_count,
        properties=properties,
        stride=stride,
        data_offset=data_offset,
    )


def summarize_ply(path: str | Path) -> dict:
    """Vertex count / file size, used for the admin artifact list."""
    path = Path(path)
    try:
        header = read_ply_header(path)
        return {
            "gaussians": header.vertex_count,
            "size_bytes": path.stat().st_size,
            "properties": len(header.properties),
        }
    except PlyError:
        return {"gaussians": 0, "size_bytes": path.stat().st_size if path.exists() else 0}


def merge_ply(
    sources: Sequence[str | Path],
    dest: str | Path,
    *,
    on_progress: Callable[[float], None] | None = None,
) -> dict:
    """Concatenate several 3DGS point clouds into one file.

    The sources must share the exact property layout — which is the case for any
    two outputs of the same training toolchain. No transformation is applied:
    identical COLMAP poses mean identical coordinate systems.
    """
    sources = [Path(p) for p in sources]
    if not sources:
        raise PlyError("没有可合并的 ply")

    headers = [read_ply_header(p) for p in sources]
    base = headers[0]
    for header, path in zip(headers[1:], sources[1:]):
        if header.properties != base.properties:
            raise PlyError(f"属性不一致，无法直接拼接：{path}")

    total_vertices = sum(header.vertex_count for header in headers)
    total_bytes = sum(header.vertex_count * header.stride for header in headers)

    out_lines: list[str] = []
    replaced = False
    for line in base.header_lines:
        if line.startswith("element vertex "):
            out_lines.append(f"element vertex {total_vertices}")
            replaced = True
        else:
            out_lines.append(line)
    if not replaced:
        raise PlyError("ply 头里找不到 element vertex")

    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)

    written = 0
    with dest.open("wb") as out:
        out.write(("\n".join(out_lines) + "\n").encode("ascii"))
        for path, header in zip(sources, headers):
            remaining = header.vertex_count * header.stride
            with path.open("rb") as src:
                src.seek(header.data_offset)
                while remaining > 0:
                    chunk = src.read(min(1 << 22, remaining))
                    if not chunk:
                        raise PlyError(f"ply 数据被截断：{path}")
                    remaining -= len(chunk)
            # Re-read in chunks after the size check, so a truncated file fails
            # before we start copying gigabytes into the destination.
            with path.open("rb") as src:
                src.seek(header.data_offset)
                copied = 0
                while copied < header.vertex_count * header.stride:
                    chunk = src.read(min(1 << 22, header.vertex_count * header.stride - copied))
                    if not chunk:
                        break
                    out.write(chunk)
                    copied += len(chunk)
                    written += len(chunk)
                    if on_progress and total_bytes:
                        on_progress(min(1.0, written / (total_bytes + 1)))

    return {
        "sources": [str(p) for p in sources],
        "gaussians": total_vertices,
        "size_bytes": dest.stat().st_size,
    }


# ---------------------------------------------------------------- COLMAP models


def _read_colmap_lines(path: Path):
    with path.open(encoding="utf-8") as stream:
        for line in stream:
            if line.strip() and not line.lstrip().startswith("#"):
                yield line.strip()


def reusable_text_model(output: Path) -> Path | None:
    for name in ("sparse_geo", "sparse_txt"):
        model = output / name
        if all((model / file).is_file() for file in ("cameras.txt", "images.txt", "points3D.txt")):
            return model
    return None


def write_colmap_subset_model(
    model_txt_dir: str | Path,
    out_dir: str | Path,
    image_names: Iterable[str],
) -> dict:
    """Write a COLMAP text model containing only ``image_names``.

    This is the "split" stage of the pipeline: the poses come from the single
    building-wide reconstruction, so every block inherits the same coordinate
    system and no later registration is needed.

    Ids are renumbered from 1 so the written model is self-consistent.
    """
    model_dir = Path(model_txt_dir)
    out_dir = Path(out_dir)
    requested = {Path(name).as_posix() for name in image_names}
    if not requested:
        raise ValueError("没有指定要保留的图像")

    # Per-frame observations can occupy several GB. Index the small pose lines
    # and seek to a selected frame's observations only when writing it.
    poses = {}
    by_basename: dict[str, list[str]] = {}
    images_path = model_dir / "images.txt"
    with images_path.open("rb") as images:
        while line := images.readline():
            if line.lstrip().startswith(b"#") or not line.strip():
                continue
            fields = line.decode("utf-8").strip().split(maxsplit=9)
            offset = images.tell()
            if len(fields) != 10 or not images.readline():
                raise ValueError("COLMAP 图像记录不完整")
            name = fields[9]
            if name in poses:
                raise ValueError(f"重复的 COLMAP 图像路径：{name}")
            poses[name] = (fields, offset)
            by_basename.setdefault(Path(name).name, []).append(name)

    selected = set()
    for name in requested:
        basename = Path(name).name
        if name in poses:
            match = name
        elif name == basename and basename in by_basename:
            # Older plans used bare filenames. Accept those only when unambiguous.
            matches = by_basename[basename]
            if len(matches) != 1:
                raise ValueError(f"图像文件名对应多个相机目录：{basename}")
            match = matches[0]
        elif basename in poses:  # Old mock models omitted the camera directory.
            match = basename
        else:
            continue
        if match in selected:
            raise ValueError(f"多个训练输入对应同一个位姿：{match}")
        selected.add(match)
    if not selected:
        raise ValueError("整栋楼的 COLMAP 模型里没有这个房间的照片，请检查房间之间的连接键")

    records = sorted((poses[name] for name in selected), key=lambda rec: int(rec[0][0]))
    image_ids = {int(fields[0]): i for i, (fields, _) in enumerate(records, start=1)}
    cameras = {int(line.split()[0]): line.split() for line in _read_colmap_lines(model_dir / "cameras.txt")}
    camera_ids = {cid: i for i, cid in enumerate(sorted({int(f[8]) for f, _ in records}), start=1)}
    out_dir.mkdir(parents=True, exist_ok=True)
    with (out_dir / "cameras.txt").open("w", encoding="utf-8", newline="\n") as dest:
        dest.write("# CAMERA_ID MODEL WIDTH HEIGHT PARAMS[]\n")
        for old, new in camera_ids.items():
            dest.write(" ".join([str(new), *cameras[old][1:]]) + "\n")

    # Only the ID remapping survives between the point and image passes. Keep
    # indices within each frame intact, since tracks address those 2D positions.
    point_ids = {}
    with (out_dir / "points3D.txt").open("w", encoding="utf-8", newline="\n") as dest:
        dest.write("# POINT3D_ID X Y Z R G B ERROR TRACK[]\n")
        for line in _read_colmap_lines(model_dir / "points3D.txt"):
            fields = line.split()
            track = []
            for image, obs in zip(fields[8::2], fields[9::2]):
                new_image = image_ids.get(int(image))
                if new_image is not None:
                    track.extend((str(new_image), obs))
            if track:
                new = len(point_ids) + 1
                point_ids[int(fields[0])] = new
                dest.write(" ".join([str(new), *fields[1:8], *track]) + "\n")

    with images_path.open("rb") as src, (out_dir / "images.txt").open("w", encoding="utf-8", newline="\n") as dest:
        dest.write("# IMAGE_ID QW QX QY QZ TX TY TZ CAMERA_ID NAME, followed by POINTS2D[]\n")
        for fields, offset in records:
            dest.write(" ".join([str(image_ids[int(fields[0])]), *fields[1:8],
                                 str(camera_ids[int(fields[8])]), fields[9]]) + "\n")
            src.seek(offset)
            obs = src.readline().decode("utf-8").split()
            for i in range(2, len(obs), 3):
                obs[i] = str(point_ids.get(int(obs[i]), -1))
            dest.write(" ".join(obs) + "\n")

    return {"images": len(records), "cameras": len(camera_ids), "points": len(point_ids)}


def _camera_records(path: Path):
    with path.open(encoding="utf-8") as stream:
        for line in stream:
            if line.lstrip().startswith("#") or not line.strip():
                continue
            observations = next(stream, None)
            tokens = line.split(maxsplit=9)
            if len(tokens) == 10 and observations is not None:
                yield tokens, observations


def _camera_poses(path: Path):
    for tokens, observations in _camera_records(path):
        qw, qx, qy, qz, tx, ty, tz = (float(value) for value in tokens[1:8])

        norm = math.sqrt(qw * qw + qx * qx + qy * qy + qz * qz) or 1.0
        qw, qx, qy, qz = qw / norm, qx / norm, qy / norm, qz / norm
        # Rotation from the unit quaternion (world-to-camera)
        rotation = np.array(
            [
                [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw)],
                [2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw)],
                [2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)],
            ],
            dtype=np.float64,
        )
        center = -rotation.T @ np.array([tx, ty, tz], dtype=np.float64)
        yield tokens[9].strip(), center, rotation, int(tokens[8]), observations


def camera_centers(model_txt_dir: str | Path, *, full_names: bool = False) -> dict[str, list[float]]:
    """World-space COLMAP camera centres, -Rᵀt."""
    return {(name if full_names else Path(name).name): center.tolist()
            for name, center, _, _, _ in _camera_poses(Path(model_txt_dir) / "images.txt")}


def _navigation_up(rotations: np.ndarray, fallback: np.ndarray) -> np.ndarray:
    """Fit the horizon plane to camera right axes, ignoring occasional rolled views."""
    rights = rotations[:, 0]
    image_ups = -rotations[:, 1]
    typical_up = np.median(image_ups, axis=0)
    if np.linalg.norm(typical_up) < 1e-6:
        typical_up = fallback
    typical_up = typical_up / np.linalg.norm(typical_up)

    # Deterministically sample candidate plane normals and select by median
    # angular residual. Refit the scatter matrix using all consistent views.
    sample = rights[np.linspace(0, len(rights) - 1, min(24, len(rights)), dtype=int)]
    a, b = np.triu_indices(len(sample), k=1)
    normals = np.cross(sample[a], sample[b])
    lengths = np.linalg.norm(normals, axis=1)
    usable = lengths > 0.1
    if not usable.any():
        return typical_up
    normals = normals[usable] / lengths[usable, None]
    median_errors = np.median(np.abs(normals @ sample.T), axis=1)
    residual = np.abs(rights @ normals[np.argmin(median_errors)])
    inliers = residual <= max(0.04, 3 * np.median(residual))
    axes = rights[inliers]
    values, vectors = np.linalg.eigh(axes.T @ axes / len(axes))
    if values[1] - values[0] < max(0.002, values[0]):
        return typical_up
    up = vectors[:, 0]
    alignment = np.median(image_ups[inliers] @ up)
    if abs(alignment) < 1e-6:
        alignment = fallback @ up
    return -up if alignment < 0 else up


@lru_cache(maxsize=32)
def _model_navigation_up(path: Path, modified_ns: int, size: int):
    rotations = [r for _, _, r, _, _ in _camera_poses(path) if np.isfinite(r).all()]
    if rotations:
        return _navigation_up(np.array(rotations), -rotations[0][1]).tolist()
    return None


def _with_navigation_up(camera: dict, model_txt_dir: Path) -> dict:
    try:
        axis = np.asarray(camera.get("navigation_up"), dtype=float)
        if axis.shape == (3,):
            length = math.hypot(*axis)
            if math.isfinite(length) and length > 1e-9:
                return {**camera, "navigation_up": (axis / length).tolist()}
    except (TypeError, ValueError):
        pass
    path = model_txt_dir / "images.txt"
    try:
        stat = path.stat()
        navigation_up = _model_navigation_up(path, stat.st_mtime_ns, stat.st_size)
    except (OSError, ValueError):
        navigation_up = None
    if navigation_up is None:
        up = np.asarray(camera["up"], dtype=float)
        navigation_up = (up / np.linalg.norm(up)).tolist()
    return {**camera, "navigation_up": navigation_up}


def preview_camera(model_txt_dir: Path) -> dict | None:
    verified = model_txt_dir.parent / "preview_camera.json"
    if verified.is_file():
        try:
            camera = json.loads(verified.read_text(encoding="utf-8"))
            vectors = np.asarray([camera[key] for key in ("position", "target", "up")], dtype=float)
            if isinstance(camera.get("image"), str) and vectors.shape == (3, 3) and np.isfinite(vectors).all():
                position, target, up = vectors
                if np.linalg.norm(np.cross(target - position, up)) > 1e-9:
                    return _with_navigation_up(camera, model_txt_dir)
        except (OSError, KeyError, TypeError, ValueError):
            pass
    candidates = preview_camera_candidates(model_txt_dir)
    return _with_navigation_up(candidates[0], model_txt_dir) if candidates else None


def preview_camera_candidates(model_txt_dir: Path) -> tuple[dict, ...]:
    path = model_txt_dir / "images.txt"
    cameras = model_txt_dir / "cameras.txt"
    if not path.is_file() or not cameras.is_file():
        return ()
    stat = path.stat()
    return _preview_camera(path, stat.st_mtime_ns, stat.st_size, cameras.stat().st_mtime_ns)


@lru_cache(maxsize=32)
def _preview_camera(path: Path, modified_ns: int, size: int, intrinsics_ns: int) -> tuple[dict, ...]:
    """Choose a well-observed capture pose looking into the sampled camera path."""
    bounds = {}
    for line in _read_colmap_lines(path.with_name("cameras.txt")):
        cam, model, width, height, *params = line.split()
        if model.startswith(("SIMPLE_", "RADIAL")):
            fx, cx, cy = map(float, params[:3])
            fy = fx
        else:
            fx, fy, cx, cy = map(float, params[:4])
        if fx > 0 and fy > 0:
            bounds[int(cam)] = (-cx/fx, (int(width)-cx)/fx, -cy/fy, (int(height)-cy)/fy)
    views = []
    for name, center, rotation, cam, observations in _camera_poses(path):
        support = sum(pid != "-1" for pid in observations.split()[2::3])
        if support and cam in bounds and np.isfinite(center).all() and np.isfinite(rotation).all():
            views.append((name, center, rotation, support, bounds[cam]))
    if not views:
        return ()
    views.sort(key=lambda view: view[0])
    positions = np.array([v[1] for v in views])
    support = np.array([v[3] for v in views])
    eligible = np.flatnonzero(support >= np.median(support))
    candidates = eligible[np.linspace(0, len(eligible) - 1, min(256, len(eligible)), dtype=int)]
    sample = positions[np.linspace(0, len(views) - 1, min(256, len(views)), dtype=int)]
    extent = max(1e-6, float(np.percentile(np.linalg.norm(sample - np.median(sample, axis=0), axis=1), 75)))

    def score(i):
        x, y, z = ((sample - positions[i]) @ views[i][2].T).T
        left, right, top, bottom = views[i][4]
        visible = ((z > extent * .04) & (z < 2 * extent) & (x > left*z) & (x < right*z)
                   & (y > top*z) & (y < bottom*z))
        return int(visible.sum()), int(support[i])

    selected = []
    for index in sorted(candidates, key=score, reverse=True):
        if all(abs(index - other) >= max(1, len(views) // 32) for other in selected):
            selected.append(index)
        if len(selected) == 16:
            break
    def camera(i):
        name, center, rotation, _, (left, right, top, bottom) = views[i]
        return {
            "image": name, "position": center.tolist(),
            "target": (center + rotation[2]).tolist(), "up": (-rotation[1]).tolist(),
            "horizontal_fov_deg": math.degrees(2 * math.atan(min(-left, right))),
            "vertical_fov_deg": math.degrees(2 * math.atan(min(-top, bottom))),
        }

    return tuple(camera(i) for i in selected)


def write_gps_file(entries: Iterable[tuple[str, float, float, float | None]], dest: str | Path) -> int:
    """Write the reference file for ``colmap model_aligner --ref_is_gps 1``.

    One line per image: ``name latitude longitude altitude``. Images without a
    GPS tag are skipped, and the return value is how many lines were written.
    """
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    written = 0
    with dest.open("w", encoding="utf-8", newline="\n") as handle:
        for name, lat, lng, alt in entries:
            if lat is None or lng is None:
                continue
            handle.write(f"{Path(name).name} {lat:.10f} {lng:.10f} {float(alt or 0.0):.4f}\n")
            written += 1
    return written


def write_mock_colmap_model(
    dest_dir: str | Path,
    images: Sequence[tuple[str, Sequence[float]]],
    *,
    camera_id: int = 1,
    width: int = 4000,
    height: int = 3000,
) -> dict:
    """Write a tiny, valid COLMAP text model (used by the mock pipeline).

    Being a real text model means the mock run exercises the *actual* split
    logic — pose cutting, id renumbering, track filtering — instead of a
    stand-in.
    """
    dest_dir = Path(dest_dir)
    dest_dir.mkdir(parents=True, exist_ok=True)
    focal = 0.9 * max(width, height)

    with (dest_dir / "cameras.txt").open("w", encoding="utf-8", newline="\n") as handle:
        handle.write("# Camera list with one line of data per camera:\n")
        handle.write("#   CAMERA_ID, MODEL, WIDTH, HEIGHT, PARAMS[]\n")
        handle.write(
            f"{camera_id} PINHOLE {width} {height} {focal:.4f} {focal:.4f} "
            f"{width / 2:.4f} {height / 2:.4f}\n"
        )

    with (dest_dir / "images.txt").open("w", encoding="utf-8", newline="\n") as handle:
        handle.write("# Image list with two lines of data per image:\n")
        handle.write("#   IMAGE_ID, QW, QX, QY, QZ, TX, TY, TZ, CAMERA_ID, NAME\n")
        handle.write("#   POINTS2D[] as (X, Y, POINT3D_ID)\n")
        for index, (name, center) in enumerate(images, start=1):
            # Identity rotation, so the camera centre is simply -t.
            handle.write(
                f"{index} 1.0 0.0 0.0 0.0 "
                f"{-center[0]:.6f} {-center[1]:.6f} {-center[2]:.6f} {camera_id} {name}\n"
            )
            handle.write(f"0.0 0.0 {index}\n")

    with (dest_dir / "points3D.txt").open("w", encoding="utf-8", newline="\n") as handle:
        handle.write("# 3D point list with one line of data per point:\n")
        handle.write("#   POINT3D_ID, X, Y, Z, R, G, B, ERROR, TRACK[] as (IMAGE_ID, POINT2D_IDX)\n")
        for index, (_name, center) in enumerate(images, start=1):
            handle.write(
                f"{index} {center[0]:.6f} {center[1]:.6f} {center[2]:.6f} "
                f"200 200 200 0.5 {index} 0\n"
            )

    return {"images": len(images), "cameras": 1, "points": len(images)}


# ---------------------------------------------------------------- mock output


def _room_surface_points(
    count: int,
    rng: np.random.Generator,
    origin: np.ndarray,
    size: np.ndarray,
) -> np.ndarray:
    """Sample points on the walls / floor / ceiling of a box, weighted by area."""
    width, depth, height = size
    faces = [
        # (area, sampler returning local offsets)
        (depth * height, lambda n, r: np.stack([np.zeros(n), r.uniform(0, depth, n), r.uniform(0, height, n)], axis=1)),
        (depth * height, lambda n, r: np.stack([np.full(n, width), r.uniform(0, depth, n), r.uniform(0, height, n)], axis=1)),
        (width * height, lambda n, r: np.stack([r.uniform(0, width, n), np.zeros(n), r.uniform(0, height, n)], axis=1)),
        (width * height, lambda n, r: np.stack([r.uniform(0, width, n), np.full(n, depth), r.uniform(0, height, n)], axis=1)),
        (width * depth, lambda n, r: np.stack([r.uniform(0, width, n), r.uniform(0, depth, n), np.zeros(n)], axis=1)),
        (width * depth, lambda n, r: np.stack([r.uniform(0, width, n), r.uniform(0, depth, n), np.full(n, height)], axis=1)),
    ]
    weights = np.array([area for area, _ in faces], dtype=np.float64)
    weights /= weights.sum()

    counts = np.floor(weights * count).astype(int)
    counts[0] += count - int(counts.sum())

    chunks: list[np.ndarray] = []
    for (_area, sampler), face_count in zip(faces, counts):
        if face_count <= 0:
            continue
        chunks.append(sampler(face_count, rng))

    stacked = np.concatenate(chunks, axis=0)[:count]
    return stacked + origin


def write_mock_splat(
    dest: str | Path,
    *,
    count: int = 8000,
    seed: int = 0,
    origin: Sequence[float] = (0.0, 0.0, 0.0),
    size: Sequence[float] = (5.0, 4.0, 3.0),
    color: Sequence[float] | None = None,
    scale: float = 0.045,
) -> dict:
    """Write a small, renderable 3DGS-format ply (used by the mock pipeline).

    The property layout matches the original 3DGS output, so the admin preview
    works without ever touching a GPU.
    """
    dest = Path(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    rng = np.random.default_rng(seed)

    points = _room_surface_points(
        count, rng, np.asarray(origin, dtype=np.float64), np.asarray(size, dtype=np.float64)
    )

    # Colour: a base tint plus a little per-point noise and a vertical gradient,
    # so blocks are visually distinguishable in the preview.
    base = np.asarray(color if color is not None else (0.72, 0.74, 0.78), dtype=np.float64)
    gradient = (points[:, 2] - points[:, 2].min()) / max(1e-6, float(np.ptp(points[:, 2])))
    tint = base[None, :] * (0.75 + 0.35 * gradient[:, None])
    tint += rng.normal(0.0, 0.03, size=tint.shape)
    rgb = np.clip(tint, 0.02, 0.98)

    vertex_count = len(points)
    dtype = []
    for name in ("x", "y", "z", "nx", "ny", "nz"):
        dtype.append((name, "<f4"))
    for index in range(3):
        dtype.append((f"f_dc_{index}", "<f4"))
    for index in range(SH_REST_COUNT):
        dtype.append((f"f_rest_{index}", "<f4"))
    dtype.append(("opacity", "<f4"))
    for index in range(3):
        dtype.append((f"scale_{index}", "<f4"))
    for index in range(4):
        dtype.append((f"rot_{index}", "<f4"))

    data = np.zeros(vertex_count, dtype=np.dtype(dtype))
    data["x"], data["y"], data["z"] = points[:, 0], points[:, 1], points[:, 2]
    # The original 3DGS writes zero normals — keep the layout identical
    data["nx"], data["ny"], data["nz"] = 0.0, 0.0, 0.0
    for index in range(3):
        data[f"f_dc_{index}"] = (rgb[:, index] - 0.5) / SH_C0
    # opacity is stored as a logit; 0.9 alpha looks solid without being a wall
    data["opacity"] = math.log(0.9 / 0.1)
    for index in range(3):
        data[f"scale_{index}"] = math.log(scale)
    data["rot_0"] = 1.0

    header = ["ply", "format binary_little_endian 1.0", f"element vertex {vertex_count}"]
    for dtype_name, name in GAUSSIAN_PROPERTIES:
        header.append(f"property {dtype_name} {name}")
    header.append("end_header")

    with dest.open("wb") as handle:
        handle.write(("\n".join(header) + "\n").encode("ascii"))
        data.tofile(handle)

    return {"gaussians": vertex_count, "size_bytes": dest.stat().st_size}


def gaussian_estimate(photo_count: int) -> int:
    """Very rough gaussian count for a block, for the VRAM warning."""
    # Imported lazily so this module stays importable from the training script
    # without dragging the whole app config in at import time.
    from .. import config

    per_million = max(1, config.TRAINING_PHOTOS_PER_MILLION_GAUSSIANS)
    return int(photo_count / per_million * 1_000_000)


# ---------------------------------------------------------------- placements


def identity_matrix() -> list[list[float]]:
    """4x4 identity, row major."""
    return [
        [1.0, 0.0, 0.0, 0.0],
        [0.0, 1.0, 0.0, 0.0],
        [0.0, 0.0, 1.0, 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ]


def identity_placement(pivot: Sequence[float] = (0.0, 0.0, 0.0)) -> dict:
    return {
        "pivot": [float(value) for value in pivot],
        "offset": [0.0, 0.0, 0.0],
        "yaw": 0.0,
        "pitch": 0.0,
        "roll": 0.0,
        "scale": 1.0,
    }


def matrix_for_placement(placement: dict | None) -> list[list[float]]:
    """Derive the 4x4 from a structured placement (missing angles read as 0)."""
    data = placement or {}
    return similarity_matrix(
        data.get("pivot") or (0.0, 0.0, 0.0),
        data.get("offset") or (0.0, 0.0, 0.0),
        float(data.get("yaw") or 0.0),
        float(data.get("scale") or 1.0),
        float(data.get("pitch") or 0.0),
        float(data.get("roll") or 0.0),
    )


def similarity_matrix(
    pivot: Sequence[float],
    offset: Sequence[float],
    yaw: float,
    scale: float,
    pitch: float = 0.0,
    roll: float = 0.0,
) -> list[list[float]]:
    """Matrix for ``T(pivot + offset) · R · S(scale) · T(-pivot)``.

    Human placement of a block is a similarity transform: the indoor and
    outdoor reconstructions are two independent SfM solves, so they differ by
    rotation *and scale*, not just by a rigid motion
    (docs/training-pipeline.md §6.2).

    ``R`` is the ZYX Euler rotation ``Rz(roll) · Ry(yaw) · Rx(pitch)`` — the
    aviation convention, which keeps the old yaw-only behaviour intact when the
    other two angles are zero. Rotating/scaling around the pivot keeps the cloud
    anchored where the admin put it, which is what makes dragging feel right.
    """
    px, py, pz = (float(value) for value in pivot)
    ox, oy, oz = (float(value) for value in offset)
    alpha, beta, gamma = float(pitch), float(yaw), float(roll)

    ca, sa = math.cos(alpha), math.sin(alpha)
    cb, sb = math.cos(beta), math.sin(beta)
    cg, sg = math.cos(gamma), math.sin(gamma)

    # R = Rz(roll) · Ry(yaw) · Rx(pitch), row major
    r00 = cb * cg
    r01 = cg * sb * sa - ca * sg
    r02 = ca * cg * sb + sa * sg
    r10 = cb * sg
    r11 = sa * sb * sg + ca * cg
    r12 = ca * sb * sg - cg * sa
    r20 = -sb
    r21 = cb * sa
    r22 = ca * cb

    s = float(scale)
    # t = pivot + offset - R·S·pivot
    tx = px + ox - s * (r00 * px + r01 * py + r02 * pz)
    ty = py + oy - s * (r10 * px + r11 * py + r12 * pz)
    tz = pz + oz - s * (r20 * px + r21 * py + r22 * pz)

    return [
        [s * r00, s * r01, s * r02, tx],
        [s * r10, s * r11, s * r12, ty],
        [s * r20, s * r21, s * r22, tz],
        [0.0, 0.0, 0.0, 1.0],
    ]


def is_valid_matrix(value: object) -> bool:
    """True for a finite 4x4 nested list."""
    if not isinstance(value, list) or len(value) != 4:
        return False
    for row in value:
        if not isinstance(row, list) or len(row) != 4:
            return False
        for entry in row:
            if not isinstance(entry, (int, float)) or isinstance(entry, bool):
                return False
            if not math.isfinite(float(entry)):
                return False
    return True


def sanitize_placement(raw: dict | None, fallback_pivot: Sequence[float]) -> dict:
    """Clamp a placement coming from the admin UI into a known-good shape."""
    data = raw or {}

    def vec3(name: str, default: Sequence[float]) -> list[float]:
        value = data.get(name)
        if not isinstance(value, (list, tuple)) or len(value) != 3:
            return [float(item) for item in default]
        out = []
        for item in value:
            try:
                number = float(item)
            except (TypeError, ValueError):
                return [float(part) for part in default]
            if not math.isfinite(number):
                return [float(part) for part in default]
            out.append(number)
        return out

    def angle(name: str) -> float:
        try:
            value = float(data.get(name) or 0.0)
        except (TypeError, ValueError):
            return 0.0
        if not math.isfinite(value):
            return 0.0
        # Wrap into (-180°, 180°] so repeated dragging can't pile up to 70000°
        wrapped = ((value + math.pi) % (2 * math.pi)) - math.pi
        return wrapped

    try:
        scale = float(data.get("scale") or 1.0)
    except (TypeError, ValueError):
        scale = 1.0
    if not math.isfinite(scale) or scale <= 0:
        scale = 1.0
    scale = max(0.02, min(50.0, scale))

    return {
        "pivot": vec3("pivot", fallback_pivot),
        "offset": vec3("offset", (0.0, 0.0, 0.0)),
        "yaw": angle("yaw"),
        "pitch": angle("pitch"),
        "roll": angle("roll"),
        "scale": scale,
    }
