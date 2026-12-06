"""Localize a second recording against a COLMAP block and score its exported PLY.

Run in the bundled gsplat environment. The poses file freezes the evaluation
views before any PLY is scored. See the reconstruction quality section in README.
"""

import argparse
import json
from pathlib import Path
import sys

import cv2
import numpy as np
from PIL import Image
from scipy.spatial import cKDTree
import yaml


def features(parser, index, detector):
    path = parser.image_paths[index]
    image = cv2.imdecode(np.fromfile(path, np.uint8), cv2.IMREAD_GRAYSCALE)
    if image is None:
        raise ValueError(f"Unreadable image: {path}")
    h, w = image.shape
    size = tuple(max(1, round(v * 1000 / max(h, w))) for v in (w, h))
    k = parser.Ks_dict[parser.camera_ids[index]].copy()
    k[0] *= size[0] / w
    k[1] *= size[1] / h
    k[:2, 2] -= 0.5  # Convert from COLMAP's pixel origin to OpenCV's.
    keys, descriptors = detector.detectAndCompute(cv2.resize(image, size, interpolation=cv2.INTER_AREA), None)
    xy = np.asarray([key.pt for key in keys]).reshape(-1, 2)
    if descriptors is not None:
        descriptors = np.sqrt(descriptors / np.maximum(1e-8, descriptors.sum(axis=1, keepdims=True)))
    return xy, descriptors, k, size


def flann(trees, checks):
    return cv2.FlannBasedMatcher(dict(algorithm=1, trees=trees), dict(checks=checks))


def build_index(parser, detector):
    global_matcher = flann(6, 80)
    local_matchers, point_ids = [], []
    count = len(parser.image_names)
    for i in np.linspace(0, count - 1, min(160, count), dtype=int):
        ids = parser.point_indices.get(parser.image_names[i], [])
        if not len(ids):
            continue
        xy, descriptors, k, _ = features(parser, i, detector)
        if descriptors is None:
            continue
        w2c = np.linalg.inv(parser.camtoworlds[i])
        cam = parser.points[ids] @ w2c[:3, :3].T + w2c[:3, 3]
        front = cam[:, 2] > 0
        if not front.any():
            continue
        projection = cam[front] @ k.T
        distances, nearest = cKDTree(projection[:, :2] / projection[:, 2:3]).query(xy)
        keep = distances <= 2.5
        if keep.sum() < 2:
            continue
        desc = np.ascontiguousarray(descriptors[keep])
        global_matcher.add([desc])
        point_ids.append(np.asarray(ids)[front][nearest[keep]])
        local = flann(3, 50)
        local.add([desc])
        local.train()
        local_matchers.append(local)
    if sum(map(len, point_ids)) < 12:
        raise ValueError("Too few image features with 3D anchors in the source block")
    global_matcher.train()
    return global_matcher, local_matchers, point_ids


def match_points(descriptors, index):
    global_matcher, local_matchers, point_ids = index
    candidates = []
    votes = np.zeros(len(point_ids), dtype=int)
    for neighbors in global_matcher.knnMatch(descriptors, k=12):
        if not neighbors:
            continue
        best = neighbors[0]
        point = point_ids[best.imgIdx][best.trainIdx]
        other = next((m for m in neighbors[1:] if point_ids[m.imgIdx][m.trainIdx] != point), None)
        if other is not None and best.distance < 0.82 * other.distance:
            candidates.append((best.distance, int(point), best.queryIdx))
            votes[best.imgIdx] += 1
    for view in votes.argsort()[-8:]:
        for neighbors in local_matchers[view].knnMatch(descriptors, k=2):
            if len(neighbors) == 2 and neighbors[0].distance < 0.74 * neighbors[1].distance:
                best = neighbors[0]
                candidates.append((best.distance, int(point_ids[view][best.trainIdx]), best.queryIdx))
    unique, used = {}, set()
    for _, point, key in sorted(candidates):
        if point not in unique and key not in used:
            unique[point] = key
            used.add(key)
    return unique


def localize_view(source, query, i, detector, index):
    row = {"index": int(i), "image": query.image_names[i], "accepted": False}
    xy, descriptors, k, size = features(query, i, detector)
    matches = {} if descriptors is None else match_points(descriptors, index)
    row["matches"] = len(matches)
    if len(matches) < 32:
        return row
    xyz = source.points[list(matches)].astype(np.float64)
    pixels = xy[list(matches.values())].astype(np.float64)
    perm = np.random.default_rng(42 + int(i)).permutation(len(matches))
    check, fit = np.split(perm, [len(perm) // 4])
    ok, r, t, inliers = cv2.solvePnPRansac(
        xyz[fit], pixels[fit], k, None, iterationsCount=6000, reprojectionError=3.0,
        confidence=0.999, flags=cv2.SOLVEPNP_EPNP)
    if not ok or inliers is None or len(inliers) < 24:
        return row
    fitted = fit[inliers.ravel()]
    r, t = cv2.solvePnPRefineLM(xyz[fitted], pixels[fitted], k, None, r, t)
    projection = cv2.projectPoints(xyz[check], r, t, k, None)[0].reshape(-1, 2)
    error = np.linalg.norm(projection - pixels[check], axis=1)
    good = error <= 3
    cells = len(np.unique(np.floor(pixels[check][good] / np.asarray(size) * 3), axis=0))
    row.update(fit_inliers=len(fitted), validation_inliers=int(good.sum()), validation_matches=len(check),
               validation_cells=cells, median_inlier_px=round(float(np.median(error[good])), 3) if good.any() else None)
    if good.sum() >= 8 and good.mean() >= 0.2 and cells >= 3:
        w2c = np.eye(4)
        w2c[:3, :3] = cv2.Rodrigues(r)[0]
        w2c[:3, 3] = t.ravel()
        row.update(accepted=True, c2w=np.linalg.inv(w2c).tolist())
    return row


def localize(args, Parser):
    cv2.setNumThreads(3)
    cv2.setRNGSeed(42)
    source = Parser(str(args.source / "dense"), factor=1, normalize=False)
    query = Parser(str(args.query / "dense"), factor=1, normalize=False)
    if args.views < 1:
        raise ValueError("The number of requested views must be positive")
    if args.fixed_test:
        frozen = json.loads(args.fixed_test.read_text(encoding="utf-8"))
        indices = {name: i for i, name in enumerate(query.image_names)}
        requested = [indices[r["image"]] for r in frozen["attempts"] if r["accepted"]]
    else:
        count = len(query.image_names)
        requested = np.linspace(0, count - 1, min(args.views, count), dtype=int)
    detector = cv2.SIFT_create(nfeatures=4500)
    index = build_index(source, detector)
    rows = [localize_view(source, query, i, detector, index) for i in requested]
    poses = {"source": str(args.source.resolve()), "query": str(args.query.resolve()), "attempts": rows}
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(poses, indent=2, allow_nan=False), encoding="utf-8")
    print(f"Localized {sum(r['accepted'] for r in rows)} / {len(rows)} views")


def score(args, Parser):
    from datasets.normalize import transform_cameras
    from gsplat_validation import load_gaussians, render_view

    poses = json.loads(args.poses.read_text(encoding="utf-8"))
    query = Parser(str(Path(poses["query"]) / "dense"), factor=1, normalize=False)
    config = yaml.load((args.block / "gs_model/cfg.yml").read_text(encoding="utf-8"), Loader=yaml.BaseLoader)
    anchor = Path(poses["source"]).resolve()
    if args.block.resolve() != anchor:
        source = Parser(str(anchor / "dense"), factor=1, normalize=False)
        target = Parser(str(args.block / "dense"), factor=1, normalize=False)
        if source.image_names != target.image_names or not np.allclose(source.camtoworlds, target.camtoworlds):
            raise ValueError("The blocks have different SfM cameras. Localize the fixed views in this block first.")
    normalization = None
    if config["normalize_world_space"] == "true":
        normalization = Parser(str(args.block / "dense"), factor=1, normalize=True).transform
    mode = "antialiased" if config.get("antialiased") == "true" else "classic"
    query.point_indices = {}  # The query's sparse cloud is in another coordinate system.
    model = load_gaussians(args.block / "point_cloud.ply")
    args.out.mkdir(parents=True, exist_ok=True)
    rows = []
    for camera in poses["attempts"]:
        if not camera["accepted"]:
            continue
        i = camera["index"]
        if query.image_names[i] != camera["image"]:
            raise ValueError("The query dataset no longer matches the frozen image list")
        c2w = np.asarray(camera["c2w"])
        query.camtoworlds[i] = c2w if normalization is None else transform_cameras(normalization, c2w[None])[0]
        metrics, gt, rgb, _ = render_view(model, query, i, 800, mode, depth=True)
        rows.append({k: metrics[k] for k in ("image", "psnr_db", "ssim")})
        Image.fromarray(gt).save(args.out / f"{i:06d}-reference.jpg", quality=93)
        Image.fromarray(rgb).save(args.out / f"{i:06d}-render.jpg", quality=93)
    scores = [r["psnr_db"] for r in rows]
    similarities = [r["ssim"] for r in rows if r["ssim"] is not None]
    summary = {"attempted": len(poses["attempts"]), "tested": len(rows),
               "psnr_mean_db": float(np.mean(scores)) if scores else None,
               "psnr_p10_db": float(np.percentile(scores, 10)) if scores else None,
               "ssim": float(np.mean(similarities)) if similarities else None}
    (args.out / "external.json").write_text(json.dumps({"summary": summary, "views": rows},
                                                      indent=2, allow_nan=False), encoding="utf-8")
    print(summary)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--trainer", type=Path, required=True, help="Path to the bundled gsplat simple_trainer.py")
    commands = cli.add_subparsers(dest="command", required=True)
    locate = commands.add_parser("localize")
    locate.add_argument("--source", type=Path, required=True, help="Block whose SfM coordinates to use")
    locate.add_argument("--query", type=Path, required=True, help="Block with a second recording's undistorted images")
    locate.add_argument("--out", type=Path, required=True, help="Destination poses JSON")
    locate.add_argument("--views", type=int, default=144)
    locate.add_argument("--fixed-test", type=Path, help="Attempt only the previously accepted image names")
    scoring = commands.add_parser("score")
    scoring.add_argument("--poses", type=Path, required=True)
    scoring.add_argument("--block", type=Path, required=True)
    scoring.add_argument("--out", type=Path, required=True, help="Destination for metrics and image pairs")
    args = cli.parse_args()
    sys.path.insert(0, str(args.trainer.resolve().parent))
    from datasets.colmap import Parser
    (localize if args.command == "localize" else score)(args, Parser)
