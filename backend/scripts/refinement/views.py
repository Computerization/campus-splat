"""Select fitting-only camera views and load RGB and sparse depth in COLMAP coordinates."""
from collections import defaultdict
from pathlib import Path
import struct

import cv2
import numpy as np
from PIL import Image
from scipy.spatial.transform import Rotation


COUNT = struct.Struct("<Q")
POSE = struct.Struct("<i7di")
OBSERVATION = np.dtype([("x", "<f8"), ("y", "<f8"), ("id", "<i8")])


def read_count(stream):
    return COUNT.unpack(stream.read(COUNT.size))[0]


def sparse_model(root):
    sparse = root / "sparse"
    return sparse / "0" if (sparse / "0" / "cameras.bin").is_file() else sparse


def cameras(path):
    intrinsics = {}
    with path.open("rb") as stream:
        for _ in range(read_count(stream)):
            camera_id, model, width, height = struct.unpack("<iiQQ", stream.read(24))
            if model == 1:
                fx, fy, cx, cy = struct.unpack("<4d", stream.read(32))
            elif model == 0:
                fx, cx, cy = struct.unpack("<3d", stream.read(24))
                fy = fx
            else:
                raise ValueError(f"Expected an undistorted pinhole camera, got {model}")
            matrix = np.array([[fx, 0, cx], [0, fy, cy], [0, 0, 1]], dtype=np.float32)
            intrinsics[camera_id] = (width, height, matrix)
    return intrinsics


def detail_views(fitting, originals):
    """Pick sharp originals in temporal bins, with a proportional budget per camera folder."""
    if not fitting:
        raise ValueError("No registered fitting views")
    groups = defaultdict(list)
    for name in fitting:
        groups[Path(name).parent].append(name)
    goal = min(4200, max(1, round(len(fitting) * .75)))

    def sharpness(name):
        source = originals / name
        image = cv2.imdecode(np.fromfile(source, dtype=np.uint8), cv2.IMREAD_REDUCED_GRAYSCALE_8)
        if image is None:
            raise ValueError(f"Cannot read {source}")
        return cv2.Laplacian(image, cv2.CV_32F).var()

    selected = []
    cumulative = 0
    for names in groups.values():
        cumulative += len(names)
        quota = round(goal * cumulative / len(fitting)) - len(selected)
        if quota:
            for indices in np.array_split(np.arange(len(names)), quota):
                selected.append(max((names[i] for i in indices), key=sharpness))
    return sorted(selected)


class TrainingViews:
    def __init__(self, dense, high, originals):
        sparse = sparse_model(dense)
        self.images = sparse / "images.bin"
        self.datasets = {"2400": high, "1600": dense}
        self.cameras = {size: cameras(sparse_model(folder) / "cameras.bin")
                        for size, folder in self.datasets.items()}
        self.roster = {}
        with self.images.open("rb") as stream:
            for _ in range(read_count(stream)):
                _, qw, qx, qy, qz, tx, ty, tz, camera_id = POSE.unpack(stream.read(POSE.size))
                filename = bytearray()
                while (char := stream.read(1)) != b"\0":
                    if not char:
                        raise EOFError("Incomplete COLMAP image name")
                    filename += char
                count = read_count(stream)
                world_to_camera = np.eye(4)
                world_to_camera[:3, :3] = Rotation.from_quat([qx, qy, qz, qw]).as_matrix()
                world_to_camera[:3, 3] = [tx, ty, tz]
                self.roster[filename.decode()] = (camera_id, world_to_camera, stream.tell(), count)
                stream.seek(count * OBSERVATION.itemsize, 1)
        ordered = sorted(self.roster)
        self.held = set(ordered[::8])
        fitting = [name for name in ordered if name not in self.held]
        self.high = detail_views(fitting, originals)
        self.replay = sorted(set(fitting) - set(self.high)) or self.high
        positions = np.stack([-matrix[:3, :3].T @ matrix[:3, 3] for _, matrix, _, _ in self.roster.values()])
        self.scale = float(1.1 * np.linalg.norm(positions - positions.mean(0), axis=1).max())

        cloud = {}
        with (sparse / "points3D.bin").open("rb") as stream:
            for _ in range(read_count(stream)):
                point_id, x, y, z = struct.unpack("<Q3d", stream.read(32))
                cloud[point_id] = [x, y, z]
                stream.seek(11, 1)  # RGB + reprojection error.
                stream.seek(8 * read_count(stream), 1)  # Pairs of image/observation IDs.
        self.ids = np.array(sorted(cloud), dtype=np.int64)
        self.xyz = np.array([cloud[i] for i in self.ids], dtype=np.float64)

    def schedule(self, steps, seed=42):
        rng = np.random.default_rng(seed)

        def cycle(names):
            while True:
                for index in rng.permutation(len(names)):
                    yield names[index]

        high, replay = cycle(self.high), cycle(self.replay)
        return [("1600", next(replay)) if i % 4 == 3 else ("2400", next(high)) for i in range(steps)]

    def load(self, entry):
        resolution, name = entry
        camera_id, view, offset, count = self.roster[name]
        width, height, intrinsics = self.cameras[resolution][camera_id]
        with Image.open(self.datasets[resolution] / "images" / name) as opened:
            if opened.size != (width, height):
                raise ValueError(f"Camera and image dimensions disagree for {name}")
            image = np.asarray(opened.convert("RGB")).copy()
        with self.images.open("rb") as stream:
            stream.seek(offset)
            tracks = np.frombuffer(stream.read(count * OBSERVATION.itemsize), OBSERVATION)["id"]
        tracks = tracks[tracks >= 0]
        indices = np.searchsorted(self.ids, tracks)
        if np.any(indices == len(self.ids)) or not np.array_equal(self.ids[indices], tracks):
            raise ValueError(f"Unknown SfM point in {name}")
        camera = self.xyz[indices] @ view[:3, :3].T + view[:3, 3]
        camera = camera[camera[:, 2] > 0]
        screen = camera @ intrinsics.T
        uv = screen[:, :2] / screen[:, 2:3] - .5
        valid = (uv[:, 0] >= 0) & (uv[:, 1] >= 0) & (uv[:, 0] <= width-1) & (uv[:, 1] <= height-1)
        return dict(name=name, res=resolution, pixels=image, w2c=view.astype(np.float32), K=intrinsics,
                    uv=uv[valid].astype(np.float32), depth=camera[valid, 2].astype(np.float32))
