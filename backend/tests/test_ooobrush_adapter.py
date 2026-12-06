"""CPU-only contract tests for the native OOOBrush adapter."""
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import sys

import pytest

from scripts import train_ooobrush as adapter


def make_scene(root, *, nested=False, names=None):
    names = names or ["clip/z.jpg", "clip/a.jpg", "clip/b.jpg", "clip/m.jpg", "clip/n.jpg"]
    sparse = root / "sparse"
    if nested:
        sparse /= "0"
    sparse.mkdir(parents=True)
    image_root = root / "images"
    image_root.mkdir()
    # With stride 3, the sorted a and n photos use a held-out-only camera ID.
    with (sparse / "cameras.bin").open("wb") as f:
        f.write(struct.pack("<Q", 2))
        f.write(struct.pack("<iiQQ4d", 1, 1, 20, 18, 11, 12, 10, 9))
        f.write(struct.pack("<iiQQ3d", 2, 0, 20, 18, 11, 10, 9))
    poses = {}
    with (sparse / "images.bin").open("wb") as f:
        f.write(struct.pack("<Q", len(names)))
        for i, name in enumerate(names, 1):
            cid = 2 if name in ("clip/a.jpg", "clip/n.jpg") else 1
            pose = struct.pack("<i7di", i, 1, 0, 0, 0, i/10, 0, 0, cid)
            poses[name] = pose
            f.write(pose + name.encode() + b"\0" + struct.pack("<Qddq", 1, 2., 3., 100))
            if name.startswith("clip/") and ".." not in name:
                file = image_root / name
                file.parent.mkdir(exist_ok=True)
                file.write_bytes(name.encode())
    seed = struct.pack("<Q3d3Bd", 100, 1.4, 2.5, 3.6, 70, 80, 90, .1)
    (sparse/"points3D.bin").write_bytes(struct.pack("<Q", 1) + seed + struct.pack("<Qii", 1, 2, 0))
    return sparse, poses, seed


def ply_bytes(missing=None, nonfinite=False):
    # Brush writes XYZ, scales, opacity, rotations, then SH appearance.
    fields = ["x", "y", "z", *[f"scale_{i}" for i in range(3)], "opacity",
              *[f"rot_{i}" for i in range(4)], *[f"f_dc_{i}" for i in range(3)], *[f"f_rest_{i}" for i in range(45)]]
    if missing:
        fields.remove(missing)
    header = "ply\nformat binary_little_endian 1.0\ncomment Exported from Brush\nelement vertex 2\n"
    header += "".join(f"property float {name}\n" for name in fields) + "end_header\n"
    data = [0.] * (2*len(fields))
    data[0] = float("nan") if nonfinite else 1.5
    return header.encode() + struct.pack(f"<{len(data)}f", *data)


@pytest.mark.parametrize("nested", [False, True])
def test_prepare_uses_sorted_roster_and_preserves_seed_pose(tmp_path, nested):
    source = tmp_path/"dense"
    _, poses, seed = make_scene(source, nested=nested)
    scene, audit = tmp_path/"prepared", tmp_path/"audit"
    audit.mkdir()
    meta = adapter.prepare(source, scene, audit, 3)
    assert meta["fit"] == 3 and meta["held_out"] == 2 and meta["seed_points"] == 1
    names = ["clip/b.jpg", "clip/m.jpg", "clip/z.jpg"]
    assert (audit/"fit.txt").read_bytes() == ("\n".join(names)+"\n").encode()
    assert (audit/"holdout.txt").read_text().splitlines() == ["clip/a.jpg", "clip/n.jpg"]
    model = scene/"sparse/0"
    assert (model/"points3D.bin").read_bytes() == struct.pack("<Q", 1) + seed + struct.pack("<Q", 0)
    cameras = adapter.camera_records(model)
    assert set(cameras) == {1}
    records = adapter.image_records(model, cameras)
    assert list(records) == names
    assert all(records[n][1] == poses[n] for n in names)
    assert sorted(p.relative_to(scene/"images").as_posix() for p in (scene/"images").rglob("*.jpg")) == names
    for n in names:
        assert (scene/"images"/n).read_bytes() == (source/"images"/n).read_bytes()
    assert (model/"images.bin").stat().st_size == 8 + sum(64+len(n)+1+8 for n in names)


@pytest.mark.parametrize("unsafe", ["../outside.jpg", "/outside.jpg", "C:/outside.jpg",
                                    "clip/../outside.jpg", "clip\\..\\outside.jpg", "clip/CON.jpg", "x:y.jpg"])
def test_rejects_out_of_tree_image_names_even_for_holdout(tmp_path, unsafe):
    source = tmp_path/"dense"
    make_scene(source, names=[unsafe, "clip/a.jpg", "clip/b.jpg"])
    with pytest.raises(ValueError, match="Invalid COLMAP image name"):
        adapter.prepare(source, tmp_path/"scene", tmp_path, 2)


def test_rejects_fitting_hardlink_to_holdout(tmp_path):
    source = tmp_path/"dense"
    make_scene(source)
    fit, held = source/"images/clip/b.jpg", source/"images/clip/a.jpg"
    fit.unlink()
    os.link(held, fit)
    with pytest.raises(ValueError, match="alias"):
        adapter.prepare(source, tmp_path/"scene", tmp_path, 3)


def test_rejects_truncated_colmap_track(tmp_path):
    source = tmp_path/"dense"
    model, _, _ = make_scene(source)
    points = model/"points3D.bin"
    points.write_bytes(points.read_bytes()[:-1])
    with pytest.raises(ValueError, match="Truncated"):
        adapter.prepare(source, tmp_path/"scene", tmp_path, 3)


@pytest.mark.parametrize("payload", [ply_bytes(missing="f_rest_44"), ply_bytes()[:-4],
                                     ply_bytes()+b"unexpected", ply_bytes(nonfinite=True)])
def test_rejects_partial_or_invalid_ply(tmp_path, payload):
    file = tmp_path/"bad.ply"
    file.write_bytes(payload)
    with pytest.raises(ValueError):
        adapter.inspect_export(file)


def fake_engine(tmp_path, monkeypatch):
    fixture = tmp_path/"template.ply"
    fixture.write_bytes(ply_bytes())
    monkeypatch.setenv("FAKE_BRUSH_PLY", str(fixture))
    script = tmp_path/"mock_brush.py"
    script.write_text(
        "import os, sys, json, pathlib, shutil\n"
        "args=sys.argv[1:]\n"
        "root=pathlib.Path(args[0]); out=pathlib.Path(args[args.index('--export-path')+1]); "
        "n=int(args[args.index('--total-train-iters')+1])\n"
        "assert set(p.name for p in root.iterdir())=={'images','sparse'}\n"
        "assert sorted(p.name for p in (root/'images').rglob('*.jpg'))==['b.jpg','m.jpg','z.jpg']\n"
        "assert not list(out.iterdir())\n"
        "mode=os.environ.get('FAKE_BRUSH_MODE','ok')\n"
        "if mode=='fail': sys.exit(17)\n"
        "file=args[args.index('--export-name')+1].replace('{iter}',f'{n:0{len(str(n))}d}')\n"
        "if mode=='ok': shutil.copyfile(os.environ['FAKE_BRUSH_PLY'],out/file)\n",
        encoding="utf-8")
    if os.name == "nt":
        exe = tmp_path/"brush cli.cmd"
        exe.write_text(f'@"{sys.executable}" "{script}" %*\r\n@exit /b %errorlevel%\r\n', encoding="utf-8")
    else:
        exe = tmp_path/"brush-cli"
        exe.write_text("#!/usr/bin/env python3\n"+script.read_text(), encoding="utf-8")
        exe.chmod(0o755)
    return exe, fixture


def test_end_to_end_manifest_final_and_exclusive_output(tmp_path, monkeypatch):
    source, result = tmp_path/"dense", tmp_path/"block"/"gs_model"
    make_scene(source, nested=True)
    exe, fixture = fake_engine(tmp_path, monkeypatch)
    # Exercise the copy fallback for images and destination publication.
    def unavailable(*args):
        raise OSError("hard links unavailable")
    monkeypatch.setattr(adapter.os, "link", unavailable)
    output = adapter.train(source, result, 7, exe, 3)
    assert output == result/"ply/point_cloud_6.ply"
    assert output.read_bytes() == fixture.read_bytes()
    report = json.loads((result/"ooobrush/provenance.json").read_text())
    assert report["status"] == "succeeded" and report["gaussians"] == 2
    assert report["final_ply_sha256"] == hashlib.sha256(fixture.read_bytes()).hexdigest()
    assert report["executable_sha256"] == hashlib.sha256(exe.read_bytes()).hexdigest()
    assert report["argv"][0] == str(exe)
    assert report["argv"][2:6] == ["--total-train-iters","7","--export-every","7"]
    assert report["argv"][8:] == ["--max-resolution","8192","--max-scene-batch-cache-size","2GiB",
              "--units-per-meter","1","--max-splats","1500000","--sh-degree","3","--refine-every","200",
              "--growth-grad-threshold","0.0016","--growth-select-fraction","0.14","--growth-stop-iter","23000","--export-name","export_0000{iter}.ply"]
    assert not Path(report["argv"][1]).exists()
    for info in report["manifests"].values():
        assert info["sha256"] == adapter.sha256(Path(info["path"]))
    with pytest.raises(FileExistsError):
        adapter.train(source, result, 7, exe, 3)


def test_failed_attempt_never_consumes_stale_export_and_can_retry(tmp_path, monkeypatch):
    source, result = tmp_path/"dense", tmp_path/"gs_model"
    make_scene(source)
    exe, fixture = fake_engine(tmp_path, monkeypatch)
    old = result/"old"/"export_00007.ply"
    old.parent.mkdir(parents=True)
    old.write_bytes(fixture.read_bytes())
    monkeypatch.setenv("FAKE_BRUSH_MODE", "fail")
    cmd = [sys.executable, str(Path(adapter.__file__)), "--source", str(source), "--result", str(result),
           "--iterations", "7", "--executable", str(exe), "--test-every", "3"]
    done = subprocess.run(cmd, capture_output=True, text=True)
    assert done.returncode == 17, done.stderr
    monkeypatch.setenv("FAKE_BRUSH_MODE", "empty")
    with pytest.raises(ValueError, match="Missing final Brush PLY"):
        adapter.train(source, result, 7, exe, 3)
    assert not (result/"ply/point_cloud_6.ply").exists()
    assert old.read_bytes() == fixture.read_bytes()
    statuses = [json.loads(p.read_text())["status"] for p in (result/"ooobrush").glob("*/provenance.json")]
    assert statuses == ["failed", "failed"]
    monkeypatch.delenv("FAKE_BRUSH_MODE")
    assert adapter.train(source, result, 7, exe, 3).is_file()


def test_concurrent_same_result_fails_before_running_engine(tmp_path, monkeypatch):
    source, result = tmp_path/"dense", tmp_path/"gs_model"
    make_scene(source)
    exe, _ = fake_engine(tmp_path, monkeypatch)
    metadata = result/"ooobrush"
    metadata.mkdir(parents=True)
    with adapter.result_lock(metadata/".lock"), pytest.raises(OSError):
        adapter.train(source, result, 7, exe, 3)
    assert not list(metadata.glob("*/provenance.json"))
    assert adapter.train(source, result, 7, exe, 3).is_file()


def test_atomic_publication_failure_leaves_no_success_marker(tmp_path, monkeypatch):
    source, result = tmp_path/"dense", tmp_path/"gs_model"
    make_scene(source)
    exe, _ = fake_engine(tmp_path, monkeypatch)
    actual_replace = adapter.os.replace
    def fail_final(src, dst):
        if Path(dst).name == "point_cloud_6.ply":
            raise OSError("publication failed")
        return actual_replace(src, dst)
    monkeypatch.setattr(adapter.os, "replace", fail_final)
    with pytest.raises(OSError, match="publication failed"):
        adapter.train(source, result, 7, exe, 3)
    assert not list((result/"ply").iterdir())
    assert json.loads((result/"ooobrush/provenance.json").read_text())["status"] == "failed"
