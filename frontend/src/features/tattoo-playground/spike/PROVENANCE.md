# MakeHuman HM08 — diagnostic asset

[Official base.obj](https://github.com/makehumancommunity/makehuman/blob/a8bc2d54ff0ac92e78ff71431b1023eda42bf482/makehuman/data/3dobjs/base.obj)
at `a8bc2d54ff0ac92e78ff71431b1023eda42bf482`. The OBJ header explicitly
releases this asset under [CC0](https://static.makehumancommunity.org/about/license.html).

From `frontend/`, run `python scripts/prepare-hm08.py <path-to-original-base.obj>`.
The script checks the SHA-256 before exporting just `g body`. It preserves the
source units, A-pose, winding and native unwrap. Normals are area-weighted
before splitting by (position, UV) pair. OBJ V is inverted once for glTF;
the unflipped canvas texture uses the same top-left origin as glTF.
The inspector reports OBJ UVs. Preset indices refer to this deterministic export.
