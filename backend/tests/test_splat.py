"""Unit tests for the point-cloud plumbing of the graded pipeline.

These are pure file manipulations (no COLMAP, no GPU), so they run anywhere:
ply merging, cutting one room's poses out of the building-wide model, the RTK
reference file, and the mock point cloud the preview relies on.
"""

from __future__ import annotations

import json
import math

import numpy as np
import pytest

from app.services import splat


def test_mock_splat_is_a_valid_3dgs_ply(tmp_path):
    path = tmp_path / "block.ply"
    info = splat.write_mock_splat(path, count=500, seed=3)

    assert info["gaussians"] == 500
    header = splat.read_ply_header(path)
    assert header.vertex_count == 500
    names = [name for _dtype, name in header.properties]
    # The original 3DGS layout, which is what the browser viewers expect
    assert names[:6] == ["x", "y", "z", "nx", "ny", "nz"]
    assert names[6:9] == ["f_dc_0", "f_dc_1", "f_dc_2"]
    assert len([name for name in names if name.startswith("f_rest_")]) == 45
    assert names[-8:] == ["opacity", "scale_0", "scale_1", "scale_2", "rot_0", "rot_1", "rot_2", "rot_3"]
    assert path.stat().st_size == header.data_offset + 500 * header.stride


def test_merge_ply_concatenates_without_transforming(tmp_path):
    first = tmp_path / "a.ply"
    second = tmp_path / "b.ply"
    splat.write_mock_splat(first, count=300, seed=1, origin=(0, 0, 0))
    splat.write_mock_splat(second, count=200, seed=2, origin=(8, 0, 0))

    merged = tmp_path / "merged.ply"
    info = splat.merge_ply([first, second], merged)

    assert info["gaussians"] == 500
    header = splat.read_ply_header(merged)
    assert header.vertex_count == 500
    # One header + both vertex blocks, byte for byte
    assert merged.stat().st_size == header.data_offset + 500 * header.stride


def test_merge_ply_rejects_mismatched_layouts(tmp_path):
    good = tmp_path / "good.ply"
    splat.write_mock_splat(good, count=10)

    other = tmp_path / "other.ply"
    other.write_bytes(
        b"ply\nformat binary_little_endian 1.0\nelement vertex 1\n"
        b"property float x\nend_header\n" + b"\x00" * 4
    )
    with pytest.raises(splat.PlyError):
        splat.merge_ply([good, other], tmp_path / "out.ply")


def test_read_ply_header_rejects_ascii(tmp_path):
    ascii_ply = tmp_path / "ascii.ply"
    ascii_ply.write_text(
        "ply\nformat ascii 1.0\nelement vertex 1\nproperty float x\nend_header\n0\n",
        encoding="utf-8",
    )
    with pytest.raises(splat.PlyError):
        splat.read_ply_header(ascii_ply)


def test_colmap_subset_keeps_one_room_and_renumbers(tmp_path):
    model = tmp_path / "model"
    splat.write_mock_colmap_model(
        model,
        [
            ("room_a/0001.jpg", (0, 0, 0)),
            ("room_a/0002.jpg", (1, 0, 0)),
            ("corridor/0003.jpg", (5, 0, 0)),
        ],
    )

    out = tmp_path / "block"
    info = splat.write_colmap_subset_model(model, out, ["0001.jpg", "0002.jpg"])

    assert info["images"] == 2
    lines = [line for line in (out / "images.txt").read_text(encoding="utf-8").splitlines() if line and not line.startswith("#")]
    # Two lines per image, ids renumbered from 1
    assert len(lines) == 4
    assert lines[0].split()[0] == "1"
    assert lines[0].split()[9] == "room_a/0001.jpg"
    assert lines[2].split()[0] == "2"

    points = [line for line in (out / "points3D.txt").read_text(encoding="utf-8").splitlines() if line and not line.startswith("#")]
    assert len(points) == 2  # the corridor point is dropped
    assert points[0].split()[0] == "1"
    assert points[0].split()[-2] == "1"  # track still points at a valid image id


def test_colmap_subset_remaps_observations_and_preserves_track_indices(tmp_path):
    model = tmp_path / "model"
    model.mkdir()
    (model / "cameras.txt").write_text("9 PINHOLE 100 100 80 80 50 50\n")
    (model / "images.txt").write_text(
        "20 1 0 0 0 0 0 0 9 room/a.jpg\n"
        "10 20 1000 30 40 -1 50 60 9000 70 80 9999\n"
        "30 1 0 0 0 1 0 0 9 corridor/b.jpg\n"
        "11 21 1000 31 41 7000\n"
        "40 1 0 0 0 2 0 0 9 room/empty.jpg\n\n"
    )
    (model / "points3D.txt").write_text(
        "1000 0 0 5 100 100 100 0.2 20 0 30 0\n"
        "7000 1 0 5 100 100 100 0.2 30 1\n"
        "9000 2 0 5 100 100 100 0.2 20 2\n"
    )
    out = tmp_path / "subset"
    info = splat.write_colmap_subset_model(model, out, ["a.jpg", "empty.jpg"])
    assert info == {"images": 2, "cameras": 1, "points": 2}
    images = [line for line in (out / "images.txt").read_text().splitlines() if not line.startswith("#")]
    observations = images[1].split()
    assert observations == ["10", "20", "1", "30", "40", "-1", "50", "60", "2", "70", "80", "-1"]
    assert images[3] == ""  # Images with no observations retain their second line.
    points = [line.split() for line in (out / "points3D.txt").read_text().splitlines() if not line.startswith("#")]
    assert [point[0] for point in points] == ["1", "2"]
    for point in points:
        assert point[8] == "1"
        point_index = int(point[9])
        assert observations[3 * point_index + 2] == point[0]
    assert points[1][9] == "2"  # Do not compact unmatched 2D observations.


def test_colmap_subset_fails_when_the_room_is_missing(tmp_path):
    model = tmp_path / "model"
    splat.write_mock_colmap_model(model, [("room_a/0001.jpg", (0, 0, 0))])
    with pytest.raises(ValueError, match="连接键"):
        splat.write_colmap_subset_model(model, tmp_path / "block", ["missing.jpg"])


def test_colmap_subset_keeps_camera_directory_in_image_identity(tmp_path):
    model = tmp_path / "model"
    splat.write_mock_colmap_model(model, [("phone1/frame.jpg", (0, 0, 0)),
                                          ("phone2/frame.jpg", (2, 0, 0))])
    out = tmp_path / "block"
    result = splat.write_colmap_subset_model(model, out, ["phone2/frame.jpg"])
    assert result["images"] == 1
    assert splat.camera_centers(out, full_names=True) == {"phone2/frame.jpg": [2., 0., 0.]}
    with pytest.raises(ValueError, match="多个相机目录"):
        splat.write_colmap_subset_model(model, out, ["frame.jpg"])


def test_camera_centers_round_trip(tmp_path):
    model = tmp_path / "model"
    splat.write_mock_colmap_model(model, [("a.jpg", (1.0, 2.0, 3.0)), ("b.jpg", (-4.0, 0.5, 2.0))])
    centers = splat.camera_centers(model)
    assert centers["a.jpg"] == pytest.approx([1.0, 2.0, 3.0])
    assert centers["b.jpg"] == pytest.approx([-4.0, 0.5, 2.0])


def test_opening_camera_uses_an_observed_colmap_view_and_verified_override(tmp_path):
    model = tmp_path / "sparse"
    model.mkdir()
    (model / "cameras.txt").write_text("1 PINHOLE 640 480 500 500 320 240\n")
    (model / "images.txt").write_text(
        "1 1 0 0 0 1 2 3 1 empty.jpg\n\n"
        "2 1 0 0 0 1 2 3 1 room/desk.jpg\n10 20 1 30 40 -1\n"
    )
    pose = splat.preview_camera(model)
    assert pose == {"image": "room/desk.jpg", "position": [-1, -2, -3],
                    "target": [-1, -2, -2], "up": [0, -1, 0], "navigation_up": [0, -1, 0],
                    "horizontal_fov_deg": pytest.approx(math.degrees(2 * math.atan(320 / 500))),
                    "vertical_fov_deg": pytest.approx(math.degrees(2 * math.atan(240 / 500)))}
    selected = dict(pose, target=[1, 2, 3])
    file = tmp_path / "preview_camera.json"
    legacy = {k: v for k, v in selected.items() if k != "navigation_up"}
    file.write_text(json.dumps(legacy))
    assert splat.preview_camera(model) == selected
    assert json.loads(file.read_text()) == legacy
    file.write_text(json.dumps(dict(selected, up=[None, 1, 0])))
    assert splat.preview_camera(model) == pose
    (model / "images.txt").write_text("1 1 0 0 0 0 0 0 1 empty.jpg\n\n")
    assert splat.preview_camera(model) is None


def test_navigation_up_handles_sloping_views_and_rolled_outliers():
    rotations = []
    for heading in np.linspace(0, 2 * math.pi, 32, endpoint=False):
        right = np.array([math.cos(heading), math.sin(heading), 0.])
        down = np.array([-0.6 * math.sin(heading), 0.6 * math.cos(heading), -0.8])
        rotations.append([right, down, np.cross(right, down)])
    rotations.extend([np.eye(3)[[2, 0, 1]]] * 7)
    assert splat._navigation_up(np.array(rotations), -rotations[0][1]) == pytest.approx([0, 0, 1])


def test_navigation_up_parallel_right_axes_uses_image_up():
    rotations = np.repeat(np.eye(3)[None], 4, axis=0)
    assert splat._navigation_up(rotations, -rotations[0, 1]) == pytest.approx([0, -1, 0])


def test_gps_file_skips_photos_without_a_fix(tmp_path):
    dest = tmp_path / "gps.txt"
    written = splat.write_gps_file(
        [
            ("000001.jpg", 31.2304, 121.4737, 12.5),
            ("000002.jpg", None, None, None),
            ("000003.jpg", 31.2310, 121.4740, None),
        ],
        dest,
    )
    assert written == 2
    lines = dest.read_text(encoding="utf-8").splitlines()
    assert lines[0].startswith("000001.jpg 31.2304000000 121.4737000000 12.5000")
    assert lines[1].endswith(" 0.0000")


def test_gaussian_estimate_grows_with_the_block():
    assert splat.gaussian_estimate(0) == 0
    assert splat.gaussian_estimate(600) > splat.gaussian_estimate(200)


def test_summarize_ply_on_a_missing_file_still_reports_size(tmp_path):
    assert splat.summarize_ply(tmp_path / "nope.ply")["gaussians"] == 0


# ---------------------------------------------------------------- placements


def test_identity_placement_is_the_identity_matrix():
    matrix = splat.similarity_matrix([1.0, 2.0, 3.0], [0.0, 0.0, 0.0], 0.0, 1.0)
    assert matrix == splat.identity_matrix()
    assert splat.is_valid_matrix(matrix)


def test_similarity_keeps_the_pivot_and_applies_yaw_around_it():
    pivot = [10.0, 0.0, 5.0]
    offset = [1.0, 2.0, -3.0]
    yaw = 0.5
    scale = 2.0
    matrix = np.array(splat.similarity_matrix(pivot, offset, yaw, scale), dtype=float)

    # The pivot ends up exactly at pivot + offset …
    pivot_point = np.append(np.array(pivot, dtype=float), 1.0)
    moved = matrix @ pivot_point
    assert moved[:3] == pytest.approx(np.array(pivot, dtype=float) + np.array(offset, dtype=float))

    # … and a point offset from it is rotated/scaled around it
    delta = np.array([0.5, 0.0, -0.25])
    point = np.append(np.array(pivot) + delta, 1.0)
    expected = (
        np.array(pivot)
        + np.array(offset)
        + np.array(
            [
                scale * (np.cos(yaw) * delta[0] + np.sin(yaw) * delta[2]),
                scale * delta[1],
                scale * (-np.sin(yaw) * delta[0] + np.cos(yaw) * delta[2]),
            ]
        )
    )
    assert (matrix @ point)[:3] == pytest.approx(expected)


def test_scale_is_applied_uniformly():
    matrix = np.array(splat.similarity_matrix([0, 0, 0], [0, 0, 0], 0.0, 3.0), dtype=float)
    point = np.array([1.0, -2.0, 0.5, 1.0])
    assert (matrix @ point)[:3] == pytest.approx([3.0, -6.0, 1.5])


def test_pitch_rotates_around_x():
    """R = Rz·Ry·Rx: a 90° pitch sends local +Y to world +Z."""
    matrix = np.array(
        splat.similarity_matrix([0, 0, 0], [0, 0, 0], 0.0, 1.0, math.pi / 2, 0.0),
        dtype=float,
    )
    assert (matrix @ np.array([0.0, 1.0, 0.0, 1.0]))[:3] == pytest.approx([0.0, 0.0, 1.0])


def test_roll_rotates_around_z():
    matrix = np.array(
        splat.similarity_matrix([0, 0, 0], [0, 0, 0], 0.0, 1.0, 0.0, math.pi / 2),
        dtype=float,
    )
    assert (matrix @ np.array([1.0, 0.0, 0.0, 1.0]))[:3] == pytest.approx([0.0, 1.0, 0.0])


def test_three_axis_rotation_still_keeps_the_pivot():
    pivot = [2.0, -1.0, 0.5]
    offset = [5.0, 0.0, 0.0]
    placement = {
        "pivot": pivot,
        "offset": offset,
        "yaw": 0.3,
        "pitch": -0.7,
        "roll": 1.1,
        "scale": 0.5,
    }
    matrix = np.array(splat.matrix_for_placement(placement), dtype=float)
    moved = matrix @ np.array([*pivot, 1.0])
    assert moved[:3] == pytest.approx([pivot[0] + offset[0], pivot[1], pivot[2]])

    # The rotation part stays orthogonal and the determinant is scale^3
    rotation = matrix[:3, :3] / 0.5
    assert rotation @ rotation.T == pytest.approx(np.eye(3), abs=1e-12)
    assert float(np.linalg.det(matrix[:3, :3])) == pytest.approx(0.5**3)


def test_sanitize_placement_clamps_hostile_input():
    fallback = [1.0, 2.0, 3.0]
    cleaned = splat.sanitize_placement(
        {
            "offset": [float("nan"), 1, 2],
            "yaw": 99.0,
            "pitch": float("inf"),
            "roll": -99.0,
            "scale": -5.0,
        },
        fallback,
    )
    assert cleaned["pivot"] == fallback
    assert cleaned["offset"] == [0.0, 0.0, 0.0]  # NaN in the vector -> default
    assert all(abs(cleaned[name]) <= math.pi + 1e-9 for name in ("yaw", "pitch", "roll"))
    assert cleaned["scale"] == 1.0

    empty = splat.sanitize_placement(None, fallback)
    assert empty == {
        "pivot": fallback,
        "offset": [0.0, 0.0, 0.0],
        "yaw": 0.0,
        "pitch": 0.0,
        "roll": 0.0,
        "scale": 1.0,
    }


def test_angles_wrap_instead_of_piling_up():
    cleaned = splat.sanitize_placement({"yaw": 3 * 2 * math.pi + 0.25}, [0, 0, 0])
    assert cleaned["yaw"] == pytest.approx(0.25, abs=1e-9)


def test_is_valid_matrix_rejects_junk():
    assert splat.is_valid_matrix(splat.identity_matrix())
    assert not splat.is_valid_matrix([[1, 0, 0], [0, 1, 0], [0, 0, 1]])
    assert not splat.is_valid_matrix([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, "x"]])
    assert not splat.is_valid_matrix([[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, float("inf")]])
