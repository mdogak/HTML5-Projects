import { surfaceNets } from "isosurface/lib/surfacenets.js";
import { unzipSync, inflateSync, strFromU8, gunzipSync } from "fflate";
import dp from "dicom-parser";
import * as nii from "nifti-reader-js";
let v, m, b, D, S, G, boxes;
function check(ok, msg = "Invalid volume") {
  if (!ok) throw Error(msg);
}
function progress(note) {
  postMessage({ note });
}
function start(meta, ct, labels, body) {
  D = meta.dims;
  S = meta.spacing;
  check(
    D.length === 3 &&
      D.every((x) => Number.isInteger(x) && x > 1 && x <= 4096) &&
      S.length === 3 &&
      S.every((x) => Number.isFinite(x) && x > 0) &&
      D[0] * D[1] * D[2] === ct.length &&
      ct.length < 160e6 &&
      (!labels || labels.length === ct.length) &&
      (!body || body.length === ct.length),
  );
  v = ct;
  m = labels;
  b = body;
  boxes = {};
  if (m)
    for (let i = 0; i < m.length; i++) {
      let id = m[i];
      if (!id) continue;
      let c = (boxes[id] ??= [Infinity, Infinity, Infinity, 0, 0, 0, 0]),
        x = i % D[0],
        y = Math.floor(i / D[0]) % D[1],
        z = Math.floor(i / (D[0] * D[1]));
      c[0] = Math.min(c[0], x);
      c[1] = Math.min(c[1], y);
      c[2] = Math.min(c[2], z);
      c[3] = Math.max(c[3], x);
      c[4] = Math.max(c[4], y);
      c[5] = Math.max(c[5], z);
      c[6]++;
    }
  postMessage({ meta, ct, m, boxes, body: !!b });
}
const read = async (f, o = 0, n = f.size) =>
  new Uint8Array(await f.slice(o, o + n).arrayBuffer());
const u = (a, i) => a[i] + 256 * a[i + 1],
  l = (a, i) => u(a, i) + 65536 * u(a, i + 2);
async function entries(f) {
  let end = await read(f, Math.max(0, f.size - 65557)),
    i = end.length - 22;
  while (i >= 0 && l(end, i) !== 0x06054b50) i--;
  check(i >= 0 && l(end, i + 12) < 16e6, "Use a standard ZIP under 4 GB");
  let a = await read(f, l(end, i + 16), l(end, i + 12)),
    out = [];
  for (let j = 0; j < a.length;) {
    check(l(a, j) === 0x02014b50, "Bad ZIP directory");
    let off = l(a, j + 42),
      size = l(a, j + 20),
      raw = l(a, j + 24),
      method = u(a, j + 10);
    if (raw && raw < 64e6 && size < 64e6 && [0, 8].includes(method))
      out.push(async (head = false) => {
        let h = await read(f, off, 30),
          p = off + 30 + u(h, 26) + u(h, 28);
        if (!method) return read(f, p, head ? Math.min(65536, size) : size);
        return inflateSync(await read(f, p, size), {
          out: new Uint8Array(raw),
        });
      });
    j += 46 + u(a, j + 28) + u(a, j + 30) + u(a, j + 32);
  }
  return out;
}
async function index(files) {
  let items =
    files.length === 1 && l(await read(files[0], 0, 4), 0) === 0x04034b50
      ? await entries(files[0])
      : files.map((f) => (head) => read(f, 0, head ? 65536 : f.size));
  G = new Map();
  for (let [i, get] of items.entries()) {
    if (i % 25 === 0) progress("Reading headers · " + i + " / " + items.length);
    try {
      let d = dp.parseDicom(await get(true), { untilTag: "x7fe00010" }),
        s = (x) => d.string("x" + x),
        nums = (x) => s(x).split("\\").map(Number);
      if (
        s("00080060") !== "CT" ||
        !["1.2.840.10008.1.2", "1.2.840.10008.1.2.1"].includes(s("00020010")) ||
        d.uint16("x00280100") !== 16 ||
        +s("00280008") > 1 ||
        !s("0020000e")
      )
        continue;
      if (
        nums("00200037").length !== 6 ||
        !nums("00200037").every(
          (v, i) => Math.abs(v - [1, 0, 0, 0, 1, 0][i]) < 0.0001,
        )
      )
        continue;
      let key = s("0020000e") + "/" + s("00200012"),
        p = nums("00200032"),
        [dy, dx] = nums("00280030");
      if (!G.has(key))
        G.set(key, {
          name:
            "Series " +
            +s("00200011") +
            " · Acquisition " +
            (+s("00200012") || 1),
          rows: [],
        });
      G.get(key).rows.push({
        get,
        p,
        dx,
        dy,
        w: d.uint16("x00280011"),
        h: d.uint16("x00280010"),
      });
    } catch {}
  }
  G = [...G.values()].filter((g) => g.rows.length > 2);
  check(
    G.length,
    "No supported axial CT series. Use the desktop converter for compressed or differently oriented scans.",
  );
  postMessage({
    series: G.map((g) => g.name + " · " + g.rows.length + " slices"),
  });
}
async function load(k, quality) {
  const rows = G[k].rows.sort((a, b) => a.p[2] - b.p[2]),
    { w, h, p, dx, dy } = rows[0],
    dz = (rows.at(-1).p[2] - p[2]) / (rows.length - 1);
  check(
    dz > 0 &&
      rows.every(
        (r, i) =>
          r.w === w &&
          r.h === h &&
          r.dx === dx &&
          r.dy === dy &&
          Math.abs(r.p[0] - p[0]) < 0.01 &&
          Math.abs(r.p[1] - p[1]) < 0.01 &&
          Math.abs(r.p[2] - p[2] - i * dz) < 0.025,
      ),
    "Missing, repeated, tilted or irregular slices. Choose another acquisition.",
  );
  let step = Math.max(1, Math.ceil(Math.max(w, h) / quality)),
    W = Math.ceil(w / step),
    H = Math.ceil(h / step),
    n = W * H * rows.length;
  check(n < 100e6, "Select a smaller resolution");
  let data = new Int16Array(n),
    j = 0,
    t = performance.now();
  for (let [i, r] of rows.entries()) {
    if (i % 10 === 0)
      progress(
        "Decoding " +
          i +
          " / " +
          rows.length +
          (i
            ? " · ~" +
              Math.ceil(
                ((performance.now() - t) * (rows.length - i)) / i / 1000,
              ) +
              " s"
            : ""),
      );
    let a = await r.get(),
      d = dp.parseDicom(a),
      off = d.elements.x7fe00010.dataOffset,
      sign = d.uint16("x00280103"),
      bits = d.uint16("x00280101"),
      s = +d.string("x00281053"),
      b = +d.string("x00281052");
    check(
      s > 0 &&
        Number.isFinite(b) &&
        bits > 0 &&
        bits <= 16 &&
        d.uint16("x00280102") === bits - 1 &&
        d.uint16("x00280002") === 1 &&
        a.length >= off + 2 * w * h,
      "Invalid CT calibration or pixel layout",
    );
    for (let y = 0; y < h; y += step)
      for (let x = 0; x < w; x += step) {
        let z = u(a, off + 2 * (y * w + x)) & ((1 << bits) - 1);
        if (sign && z >= 2 ** (bits - 1)) z -= 2 ** bits;
        data[j++] = Math.round(z * s + b);
      }
  }
  start(
    {
      dims: [W, H, rows.length],
      spacing: [dx * step, dy * step, dz],
      stride: step,
      names: {},
    },
    data,
  );
}
function surface(id, threshold, smooth, step) {
  let c = boxes[id] || [0, 0, 0, ...D.map((x) => x - 1)],
    lo = D.map((_, i) => c[i] - step),
    dims = D.map((_, i) => Math.ceil((c[i + 3] - lo[i]) / step) + 2);
  let { positions, cells } = surfaceNets(dims, (x, y, z) => {
    x = lo[0] + x * step;
    y = lo[1] + y * step;
    z = lo[2] + z * step;
    if (x < 0 || y < 0 || z < 0 || x >= D[0] || y >= D[1] || z >= D[2])
      return 1;
    let i = x + D[0] * (y + D[1] * z);
    return id === -1
      ? threshold - v[i]
      : id === -2
        ? 0.5 - b[i]
        : m[i] === id
          ? -0.5
          : 0.5;
  });
  let P = new Float32Array(positions.length * 3),
    I = new Uint32Array(cells.length * 3);
  positions.forEach((q, i) => {
    for (let j = 0; j < 3; j++)
      P[i * 3 + j] = (q[j] * step + lo[j] - (D[j] - 1) / 2) * S[j];
  });
  cells.forEach((f, i) => I.set(f, i * 3));
  for (let k = 0; k < smooth; k++) {
    let sum = new Float32Array(P.length),
      cnt = new Uint32Array(P.length / 3);
    for (let j = 0; j < I.length; j++) {
      let a = I[j],
        b = I[j % 3 === 2 ? j - 2 : j + 1];
      cnt[a]++;
      for (let t = 0; t < 3; t++) sum[3 * a + t] += P[3 * b + t];
    }
    for (let j = 0; j < P.length; j++)
      if (cnt[(j / 3) | 0]) P[j] = 0.5 * (P[j] + sum[j] / cnt[(j / 3) | 0]);
  }
  postMessage({ id, P, I }, [P.buffer, I.buffer]);
}
onmessage = async ({ data: r }) => {
  try {
    if (r.files) {
      let f = r.files[0];
      if (/\.ctpack$/i.test(f.name)) {
        let total = 0,
          zip = unzipSync(await read(f), {
            filter: (e) => {
              total += e.originalSize;
              check(total < 480e6, "Pack too large");
              return true;
            },
          });
        start(
          JSON.parse(strFromU8(zip["info.json"])),
          new Int16Array(zip["ct.raw"].buffer),
          zip["labels.raw"],
          zip["body.raw"],
        );
      } else if (/\.nii(\.gz)?$/i.test(f.name)) {
        let raw = await read(f),
          buf = nii.isCompressed(raw.buffer)
            ? gunzipSync(raw).buffer
            : raw.buffer,
          h = nii.readHeader(buf);
        check(
          h.littleEndian &&
            h.datatypeCode === 4 &&
            h.dims[0] === 3 &&
            h.affine.every((row, i) =>
              row.every(
                (x, j) =>
                  j === 3 ||
                  Math.abs(
                    x - (i === j ? h.pixDims[i + 1] * (i === 2 ? 1 : -1) : 0),
                  ) < 0.001,
              ),
            ),
          "Use desktop conversion for non-LPS or non-int16 NIfTI",
        );
        start(
          {
            dims: h.dims.slice(1, 4),
            spacing: h.pixDims.slice(1, 4),
            names: {},
            stride: 1,
            uncal: true,
          },
          new Int16Array(nii.readImage(h, buf)).map(
            (x) => x * (h.scl_slope || 1) + (h.scl_inter || 0),
          ),
        );
      } else await index(r.files);
    } else if (r.volume) start(r.volume, r.pixels);
    else if (r.series !== undefined) await load(r.series, r.quality);
    else surface(r.id, r.threshold, r.smooth, r.step);
  } catch (e) {
    postMessage({ error: e.message });
  }
};
