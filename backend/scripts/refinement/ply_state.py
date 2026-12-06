"""Read and write fixed-topology SH3 PLYs in the native COLMAP coordinate frame."""
import os
from pathlib import Path

import numpy as np
from plyfile import PlyData
import torch


PARAMETER_FIELDS = {
    "means": ["x", "y", "z"],
    "sh0": [f"f_dc_{i}" for i in range(3)],
    "shN": [f"f_rest_{i}" for i in range(45)],
    "opacities": ["opacity"],
    "scales": [f"scale_{i}" for i in range(3)],
    "quats": [f"rot_{i}" for i in range(4)],
}
FIELDS = [field for fields in PARAMETER_FIELDS.values() for field in fields]
TYPES = {"f4": "float", "f8": "double", "i1": "char", "u1": "uchar",
         "i2": "short", "u2": "ushort", "i4": "int", "u4": "uint"}


class Source:
    def __init__(self, path):
        self.path = Path(path).resolve()
        self.file = PlyData.read(str(self.path))
        if self.file.text or [element.name for element in self.file.elements] != ["vertex"]:
            raise ValueError("Expected a binary Gaussian PLY with a single vertex element")
        self.vertices = self.file["vertex"].data
        self.count = len(self.vertices)
        dtype = self.vertices.dtype
        if self.count < 1 or not isinstance(self.vertices, np.memmap):
            raise ValueError("Expected a nonempty fixed-width vertex table")
        if self.vertices.offset + self.vertices.nbytes != self.path.stat().st_size:
            raise ValueError("File size does not match the declared vertex payload")
        missing = set(FIELDS).difference(dtype.names)
        if missing:
            raise ValueError(f"Missing SH3 or Gaussian fields: {sorted(missing)}")
        self.extras = [key for key in dtype.names if key not in FIELDS]
        if any(key.startswith(("f_dc_", "f_rest_", "scale_", "rot_")) for key in self.extras):
            raise ValueError("Unexpected SH band or geometry component")
        if any(dtype[key].kind != "f" or dtype[key].itemsize != 4 for key in FIELDS):
            raise ValueError("Expected float32 Gaussian parameters")
        if any(dtype[key].str[1:] not in TYPES for key in self.extras):
            raise ValueError("Unsupported ancillary vertex property")
        self.output_dtype = np.dtype([(key, "<f4") for key in FIELDS]
                                     + [(key, dtype[key].newbyteorder("<")) for key in self.extras])

    def header(self):
        lines = ["ply", "format binary_little_endian 1.0"]
        lines.extend("comment " + value for value in self.file.comments)
        lines.extend("obj_info " + value for value in self.file.obj_info)
        lines.append(f"element vertex {self.count}")
        lines.extend("comment " + value for value in self.file["vertex"].comments)
        for key in self.output_dtype.names:
            lines.append(f"property {TYPES[self.output_dtype[key].str[1:]]} {key}")
        return ("\n".join(lines) + "\nend_header\n").encode("ascii")


def load(source, device):
    params = torch.nn.ParameterDict()
    for key, names in PARAMETER_FIELDS.items():
        values = np.column_stack([source.vertices[name] for name in names])
        if key == "sh0":
            values = values[:, None, :]
        elif key == "shN":
            values = values.reshape(-1, 3, 15).transpose(0, 2, 1)
        elif key == "opacities":
            values = values[:, 0]
        if not np.isfinite(values).all():
            raise ValueError(f"Nonfinite {key}")
        tensor = torch.from_numpy(np.ascontiguousarray(values, dtype=np.float32)).to(device)
        params[key] = torch.nn.Parameter(tensor, requires_grad=key in ("sh0", "shN"))
    return params


def optimizer(params, scale):
    rates = {"sh0": .0004, "shN": .00002, "means": .0000004 * scale, "scales": .00006}
    groups = [dict(name=key, params=[params[key]], lr=rate, initial_lr=rate)
              for key, rate in rates.items()]
    return torch.optim.Adam(groups, eps=1e-12, betas=(.9, .999), fused=params["means"].is_cuda)


def raw_chunk(params, start, end):
    def field(key):
        return params[key].detach()[start:end]
    pieces = [field("means"), field("sh0")[:, 0, :], field("shN").transpose(1, 2).reshape(end - start, 45),
              field("opacities").reshape(-1, 1), field("scales"), field("quats")]
    return torch.cat(pieces, dim=1).cpu().numpy()


def save(params, path, source):
    if len(params["means"]) != source.count:
        raise ValueError("Fine-tuning changed the Gaussian count")
    temporary = path.with_suffix(".partial")
    with temporary.open("wb") as target:
        target.write(source.header())
        for start in range(0, source.count, 32768):
            end = min(start + 32768, source.count)
            block = raw_chunk(params, start, end)
            if not np.isfinite(block).all():
                raise ValueError("Nonfinite fine-tuned parameter")
            if source.extras:
                rows = np.empty(end - start, dtype=source.output_dtype)
                for i, key in enumerate(FIELDS):
                    rows[key] = block[:, i]
                for key in source.extras:
                    rows[key] = source.vertices[key][start:end]
                target.write(rows.tobytes())
            else:
                target.write(block.astype("<f4", copy=False).tobytes())
    os.replace(temporary, path)
