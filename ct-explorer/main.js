import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { OBJExporter } from "three/addons/exporters/OBJExporter.js";
import { USDZExporter } from "three/addons/exporters/USDZExporter.js";
import { zipSync } from "fflate";
import workerCode from "./worker.txt";
const $ = (id) => document.getElementById(id),
  num = (id) => +$(id).value,
  V = T.Vector3,
  vec = (a) => new V(...a),
  note = (t) => ($("status").textContent = t),
  el = (tag, parent, text) => {
    let e = document.createElement(tag);
    parent.append(e);
    if (text) e.textContent = text;
    return e;
  };
const stage = $("stage"),
  scene = new T.Scene(),
  group = new T.Group(),
  renderer = new T.WebGLRenderer({
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
renderer.localClippingEnabled = true;
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
const canvas = renderer.domElement;
stage.append(canvas);
scene.add(group, new T.HemisphereLight(0xfffaff, 0x839fc7, 1.38));
let light = new T.DirectionalLight(0xffe1bd, 2.25),
  rim = new T.DirectionalLight(0x80cfff, 1.65);
rim.position.set(1, 2, 1);
scene.add(light, rim);
let cam,
  controls,
  orth = false,
  worker,
  D,
  S,
  L,
  ct,
  labels,
  meta,
  boxes,
  vol,
  tex,
  planes = [],
  layers = [],
  pending = 0,
  selection,
  point,
  marks = [],
  records = [],
  sweep = false,
  lastURL,
  dirty = true;
const views = {
  Front: [0, -1, 0],
  Back: [0, 1, 0],
  Left: [1, 0, 0],
  Right: [-1, 0, 0],
  Top: [0, 0, 1],
  Bottom: [0, 0, -1],
  Oblique: [0.52, -1, 0.17],
};
function resize() {
  let w = stage.clientWidth,
    h = stage.clientHeight,
    a = w / h;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  cam.aspect = a;
  let size = L ? Math.max(L[2], L[0] / a, L[1] / a) * 0.56 : 400;
  if (orth)
    Object.assign(cam, {
      top: size,
      bottom: -size,
      left: -size * a,
      right: size * a,
    });
  cam.updateProjectionMatrix();
  dirty = true;
  return size;
}
function reset() {
  controls?.dispose();
  cam = orth
    ? new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 30000)
    : new T.PerspectiveCamera(34, 1, 0.1, 30000);
  let r = resize() || 400,
    d = views[$("view").value];
  cam.up.set(
    0,
    d[2] === 1 ? 1 : d[2] === -1 ? -1 : 0,
    Math.abs(d[2]) === 1 ? 0 : 1,
  );
  cam.position.copy(
    vec(d)
      .normalize()
      .multiplyScalar(r * 3.5),
  );
  controls = new OrbitControls(cam, canvas);
  controls.autoRotateSpeed = 1;
  controls.autoRotate = $("spin").classList.contains("on");
  controls.addEventListener("change", () => (dirty = true));
  controls.update();
}
reset();
new ResizeObserver(() => {
  resize();
  draw();
}).observe(stage);
$("view").onchange = $("reset").onclick = reset;
$("spin").onclick = () =>
  (controls.autoRotate = $("spin").classList.toggle("on"));
$("proj").onclick = () => {
  orth = !orth;
  $("proj").textContent = orth ? "Perspective" : "Orthographic";
  reset();
};
$("quad").onclick = () => {
  $("quad").classList.toggle("on", $("grid").classList.toggle("quad"));
  requestAnimationFrame(() => {
    resize();
    reset();
    draw();
  });
};
$("full").onclick = async () => {
  if (document.fullscreenElement) await document.exitFullscreen();
  else if ($("grid").requestFullscreen) await $("grid").requestFullscreen();
  else $("grid").style.height = $("grid").style.height ? "" : "94dvh";
};
function axis(v) {
  let a = v.toArray(),
    i = a.map(Math.abs).indexOf(Math.max(...a.map(Math.abs)));
  return (a[i] > 0 ? "LPS" : "RAI")[i];
}
function render() {
  light.position
    .copy(cam.position)
    .sub(controls.target)
    .normalize()
    .add(new V(-0.36, 0, 0.52));
  let right = new V(1, 0, 0).applyQuaternion(cam.quaternion),
    up = new V(0, 1, 0).applyQuaternion(cam.quaternion);
  $("axes").textContent = meta?.image
    ? "Image stack"
    : axis(right.clone().negate()) +
      " ↔ " +
      axis(right) +
      "   ↑ " +
      axis(up) +
      "   ↓ " +
      axis(up.clone().negate());
  renderer.render(scene, cam);
  dirty = false;
}
function tick(t) {
  requestAnimationFrame(tick);
  controls.update();
  if (sweep && ct) {
    $("cut0").value = 50 + 49 * Math.sin(t / 1600);
    cuts();
  }
  if (dirty) render();
}
tick();
const axisNames = ["Sagittal", "Coronal", "Axial"],
  cutUI = $("planes");
for (let i = 0; i < 3; i++)
  cutUI.insertAdjacentHTML(
    "beforeend",
    '<label><input type="checkbox" id="enable' +
      i +
      '">' +
      axisNames[i] +
      '<input type="range" id="cut' +
      i +
      '"><input title="Invert" type="checkbox" id="flip' +
      i +
      '">Flip</label>',
  );
function cuts() {
  if (!ct) return;
  planes = [];
  for (let i = 0; i < 3; i++)
    if ($("enable" + i).checked) {
      let n = new V().setComponent(i, 1);
      if (!i) n.applyAxisAngle(new V(0, 0, 1), (num("tilt") * Math.PI) / 180);
      let s = $("flip" + i).checked ? -1 : 1,
        p = new T.Plane(
          n.multiplyScalar(s),
          s * (0.5 - num("cut" + i) / 100) * L[i],
        );
      planes.push(p);
      if (num("slab"))
        planes.push(new T.Plane(n.clone().negate(), num("slab") - p.constant));
    }
  group.children.forEach((o) => (o.material.clippingPlanes = planes));
  if (vol) {
    let u = vol.material.uniforms;
    u.count.value = planes.length;
    planes.forEach((p, i) =>
      u.eq.value[i].set(...p.normal.toArray(), p.constant),
    );
  }
  dirty = true;
}
cutUI.oninput = $("tilt").oninput = $("slab").oninput = cuts;
$("animate").onclick = () => {
  sweep = $("animate").classList.toggle("on");
  $("enable0").checked = true;
  cuts();
};
$("uncut").onclick = () => {
  sweep = false;
  $("animate").classList.remove("on");
  for (let i = 0; i < 3; i++) $("enable" + i).checked = false;
  cuts();
};
function volume() {
  if (vol) return;
  tex = new T.Data3DTexture(
    Uint8Array.from(ct, (x) => Math.min(255, Math.max(0, (x + 1024) / 12))),
    ...D,
  );
  tex.format = T.RedFormat;
  tex.minFilter = tex.magFilter = T.LinearFilter;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  vol = new T.Mesh(
    new T.BoxGeometry(...L),
    new T.ShaderMaterial({
      side: T.BackSide,
      transparent: true,
      uniforms: {
        data: { value: tex },
        size: { value: vec(L) },
        eq: { value: Array.from({ length: 6 }, () => new T.Vector4()) },
        count: { value: 0 },
        mip: { value: false },
        density: { value: 0 },
        alpha: { value: 1 },
      },
      vertexShader:
        "varying vec3 pos;void main(){pos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `precision highp sampler3D;uniform sampler3D data;uniform vec3 size;uniform vec4 eq[6];uniform int count;uniform float density,alpha;uniform bool mip;varying vec3 pos;
 void main(){vec3 dir=isOrthographic?-vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(pos-cameraPosition);
 vec3 dist=mix(vec3(1e8),(pos+sign(dir)*size*.5)/dir,greaterThan(abs(dir),vec3(.00001)));
 float len=min(min(dist.x,dist.y),dist.z);vec3 stepV=dir*len/256.;vec3 p=pos-stepV*255.5;vec4 acc=vec4(0.);float peak=0.;
 for(int i=0;i<256;i++,p+=stepV){bool keep=true;for(int j=0;j<6;j++){if(j<count&&dot(eq[j],vec4(p,1.))<0.)keep=false;}if(!keep)continue;
 float f=texture(data,p/size+.5).r;peak=max(peak,f);
 if(!mip){float a=smoothstep(density-.035,density+.08,f)*.16*alpha;vec3 c=mix(vec3(.73,.29,.19),vec3(.99,.93,.8),smoothstep(.34,.52,f));acc.rgb+=(1.-acc.a)*a*c;acc.a+=(1.-acc.a)*a;if(acc.a>.985)break;}}
 gl_FragColor=mip?vec4(vec3(smoothstep(density-.12,.73,peak)),alpha):vec4(acc.rgb/max(acc.a,.001),acc.a);}`,
    }),
  );
  scene.add(vol);
  cuts();
}
function category(i) {
  if (i < 0) return i === -1 ? "Density" : "Body outline";
  if ((i >= 25 && i <= 50) || (i >= 69 && i <= 78) || i >= 91)
    return "Skeleton";
  if ((i >= 10 && i <= 14) || i === 16) return "Respiratory";
  if (i >= 51 && i <= 68) return "Cardiovascular";
  if (i >= 80 && i <= 89) return "Muscles";
  if ([2, 3, 21, 22].includes(i)) return "Urinary";
  if ([4, 5, 6, 7, 15, 18, 19, 20].includes(i)) return "Digestive";
  return "Other organs";
}
function color(i, c) {
  return (
    {
      Skeleton: 0xf4e3c6,
      "Body outline": 0xe2af8c,
      Density: 0xeadbc1,
      Respiratory: 0xe699a3,
      Cardiovascular: [53, 59, 60, 62, 63, 64, 67, 68].includes(i)
        ? 0x638ec7
        : 0xc84048,
      Muscles: 0xad5249,
      Urinary: 0xb85b48,
      Digestive: [0xb86548, 0xe19c76, 0x9f5140, 0xe6b48e][i % 4],
    }[c] || 0xddad5c
  );
}
function dispose(o) {
  if (!o) return;
  o.removeFromParent();
  o.geometry.dispose();
  o.material.dispose();
}
function request(l) {
  if (l.mesh || l.loading) return;
  l.loading = true;
  pending++;
  worker.postMessage({
    id: l.id,
    threshold: num("threshold"),
    smooth: num("smooth"),
    step: Math.max(num("step"), ct.length > 30e6 && l.id < 0 ? 2 : 1),
  });
}
function sync() {
  if (!ct) return;
  for (let all of document.querySelectorAll("#layers summary input")) {
    let members = [
      ...all.closest("details").querySelectorAll(".layer input[type=checkbox]"),
    ];
    all.checked = members.every((x) => x.checked);
    all.indeterminate = !all.checked && members.some((x) => x.checked);
  }
  let mode = $("preset").value,
    isVol = ["vol", "mip"].includes(mode);
  if (isVol) {
    volume();
    let u = vol.material.uniforms;
    u.mip.value = mode === "mip";
    u.alpha.value = num("opacity") / 100;
    u.density.value = (num("threshold") + 1024) / 3060;
  }
  if (vol) vol.visible = isVol;
  group.visible = !isVol;
  for (let l of layers) {
    if (l.check.checked && !isVol) request(l);
    if (!l.mesh) continue;
    l.mesh.visible = l.check.checked;
    let m = l.mesh.material;
    m.opacity = (l.slider.value * num("opacity")) / 10000;
    m.transparent = m.opacity < 1;
    m.depthWrite = !m.transparent;
    m.emissive.setHex(l === selection ? 0x395649 : 0);
  }
  $("tag").textContent = isVol
    ? $("preset").selectedOptions[0].text
    : "3D · " + layers.filter((l) => l.check.checked).length + " visible";
  note(
    pending
      ? "Building surfaces · " + pending + " remaining"
      : isVol
        ? "Density adjusts the transfer function"
        : meta.image
          ? "Uncalibrated preview"
          : layers.some((l) => l.check.checked && l.mesh?.geometry.index.count)
            ? "Drag to rotate · Tap to inspect"
            : "No surface visible · Adjust density or layers",
  );
  dirty = true;
}
function preset() {
  let mode = $("preset").value;
  if (mode === "Custom") {
    sync();
    return;
  }
  for (let l of layers) {
    l.check.checked =
      mode === l.cat ||
      (mode === "density" && l.id === -1) ||
      (mode === "All" && l.id > 0) ||
      (mode === "Organs" &&
        l.id > 0 &&
        !["Skeleton", "Muscles"].includes(l.cat)) ||
      (mode === "Transparent" && l.id !== -1) ||
      (mode === "Bone + vessels" &&
        ["Skeleton", "Cardiovascular"].includes(l.cat));
    l.slider.value = l.id === -2 ? 22 : l.cat === "Respiratory" ? 65 : 100;
  }
  sync();
}
function init(r) {
  meta = r.meta;
  ct = r.ct;
  labels = r.m;
  boxes = r.boxes;
  D = meta.dims;
  S = meta.spacing;
  L = D.map((x, i) => x * S[i]);
  point = D.map((x) => x >> 1);
  $("welcome").hidden = true;
  $("info").textContent =
    D.join(" × ") +
    " · " +
    (meta.image
      ? "Uncalibrated"
      : S.map((x) => x.toFixed(2)).join(" × ") + " mm") +
    (meta.stride > 1 ? " · Reduced in-plane" : "") +
    (labels
      ? " · AI estimates"
      : meta.uncal
        ? " · Assumes CT in mm / HU"
        : " · Threshold only");
  $("layers").replaceChildren();
  $("preset").length = 3;
  let groups = {},
    names = { ...meta.names, "-1": "Density threshold" };
  if (r.body) names[-2] = "Body outline · estimated";
  for (let [key, name] of Object.entries(names)) {
    let id = Number(key),
      cat = category(id);
    if (!groups[cat]) {
      let d = (groups[cat] = el("details", $("layers"))),
        h = el("summary", d, cat);
      let all = el("input", h);
      all.type = "checkbox";
      all.title = "Toggle " + cat;
      all.onclick = (e) => e.stopPropagation();
      all.onchange = () => {
        layers
          .filter((l) => l.cat === cat)
          .forEach((l) => (l.check.checked = all.checked));
        custom();
      };
    }
    let row = el("div", groups[cat]);
    row.className = "layer";
    let label = el("label", row),
      check = el("input", label);
    check.type = "checkbox";
    label.append(document.createTextNode(name));
    let slider = el("input", row);
    slider.type = "range";
    slider.title = name + " opacity";
    let l = { id, name, cat, row, check, slider };
    layers.push(l);
    check.onchange = custom;
    slider.oninput = sync;
    label.ondblclick = () => select(l);
  }
  let options = labels
    ? [
        "Skeleton",
        "All",
        "Organs",
        "Bone + vessels",
        "Transparent",
        ...Object.keys(groups).filter(
          (c) => !["Density", "Skeleton"].includes(c),
        ),
      ]
    : r.body
      ? ["Body outline"]
      : [];
  for (let name of [...options, "Custom"])
    $("preset").add(new Option(name, name));
  $("preset").value = labels ? "Skeleton" : "density";
  $("view").value = "Oblique";
  $("tool").disabled = !!meta.image;
  $("threshold").value = meta.image ? 100 : 280;
  $("hu").textContent = num("threshold");
  if (ct.length > 30e6) $("step").value = "2";
  reset();
  preset();
  draw();
}
function custom() {
  $("preset").value = "Custom";
  sync();
}
$("preset").onchange = preset;
function rebuild(id) {
  for (let l of layers)
    if (!id || id === l.id) {
      if (l.loading) {
        l.stale = true;
        continue;
      }
      dispose(l.mesh);
      l.mesh = null;
    }
  sync();
}
$("smooth").onchange = $("step").onchange = () => rebuild();
$("threshold").oninput = () => {
  $("hu").textContent = num("threshold");
  if (vol?.visible) sync();
};
$("threshold").onchange = () => {
  if (!vol?.visible) {
    if (!layers.find((l) => l.id === -1)?.check.checked) {
      $("preset").value = "density";
      preset();
    }
    rebuild(-1);
  }
};
$("opacity").oninput = sync;
function area(geo) {
  if (!geo) return "";
  if (!geo.userData.area) {
    let f = geo.index.array,
      a = geo.attributes.position,
      r = 0,
      x = new V(),
      y = new V(),
      z = new V();
    for (let j = 0; j < f.length; j += 3) {
      x.fromBufferAttribute(a, f[j]);
      y.fromBufferAttribute(a, f[j + 1]);
      z.fromBufferAttribute(a, f[j + 2]);
      r += y.sub(x).cross(z.sub(x)).length() * 0.5;
    }
    geo.userData.area = r / 100;
  }
  return " · " + geo.userData.area.toFixed(1) + " cm² mesh";
}
function select(l) {
  selection = l;
  layers.forEach((x) => x.row.classList.toggle("active", x === l));
  $("pick").textContent = l
    ? l.name +
      (boxes[l.id]
        ? " · " +
          ((boxes[l.id][6] * S[0] * S[1] * S[2]) / 1000).toFixed(1) +
          " cm³ estimated"
        : "") +
      (meta.image ? "" : area(l.mesh?.geometry))
    : "";
  sync();
}
$("solo").onclick = () => {
  if (selection) {
    layers.forEach((l) => (l.check.checked = l === selection));
    custom();
  } else note("Tap a structure first");
};
$("hide").onclick = () => {
  if (selection) {
    selection.check.checked = false;
    custom();
  } else note("Tap a structure first");
};
$("show").onclick = () => {
  $("preset").value = labels ? "All" : "density";
  preset();
};
const panes = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 2, 0],
].map(([a, b, c]) => {
  let div = el("div", $("grid"));
  div.className = "pane slice";
  let title = el("span", div);
  title.className = "tag";
  let cv = el("canvas", div),
    slide = el("input", div);
  slide.type = "range";
  slide.ariaLabel = axisNames[c];
  slide.oninput = () => {
    point[c] = +slide.value;
    draw();
  };
  cv.onpointerdown = (e) => {
    if (!ct) return;
    let box = cv.getBoundingClientRect();
    point[a] = Math.floor(((e.clientX - box.left) * D[a]) / box.width);
    point[b] = Math.floor(((e.clientY - box.top) * D[b]) / box.height);
    if (b === 2) point[b] = D[b] - 1 - point[b];
    sample();
  };
  return { a, b, c, div, title, cv, slide };
});
function idx(p) {
  return p[0] + D[0] * (p[1] + D[1] * p[2]);
}
function world(p) {
  return vec(p.map((v, i) => (v - (D[i] - 1) / 2) * S[i]));
}
function voxel(p) {
  return p.toArray().map((v, i) => Math.round(v / S[i] + (D[i] - 1) / 2));
}
function draw() {
  if (!ct) return;
  let i = idx(point);
  $("point").textContent =
    point.join(" / ") +
    " · " +
    ct[i] +
    (meta.image ? " gray" : " HU") +
    " " +
    (meta.names[labels?.[i]] || "");
  if (!$("grid").classList.contains("quad")) return;
  let w = num("width"),
    level = num("level");
  for (let { a, b, c, div, title, cv, slide } of panes) {
    let W = (cv.width = D[a]),
      H = (cv.height = D[b]),
      ctx = cv.getContext("2d"),
      img = ctx.createImageData(W, H),
      q = [...point],
      scale = Math.min(div.clientWidth / L[a], div.clientHeight / L[b]);
    cv.style.width = L[a] * scale + "px";
    cv.style.height = L[b] * scale + "px";
    for (let y = 0, j = 0; y < H; y++) {
      q[b] = b === 2 ? H - 1 - y : y;
      for (let x = 0; x < W; x++) {
        q[a] = x;
        let f = meta.image
          ? ct[idx(q)]
          : 255 * ((ct[idx(q)] - level) / w + 0.5);
        img.data[j++] = f;
        img.data[j++] = f;
        img.data[j++] = f;
        img.data[j++] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    ctx.fillStyle = "#5ffad4aa";
    ctx.fillRect(point[a], 0, 1, H);
    ctx.fillRect(0, b === 2 ? H - 1 - point[b] : point[b], W, 1);
    slide.max = D[c] - 1;
    slide.value = point[c];
    title.textContent =
      (meta.image ? "Axis " + c : axisNames[c]) +
      " · " +
      (point[c] + 1) +
      " / " +
      D[c];
  }
}
$("window").onchange = () => {
  [$("width").value, $("level").value] = $("window").value.split(",");
  draw();
};
$("width").oninput = $("level").oninput = draw;
let down,
  lastTap = 0;
canvas.onpointerdown = (e) => (down = [e.clientX, e.clientY]);
canvas.onpointerup = (e) => {
  if (
    !ct ||
    !down ||
    vol?.visible ||
    Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5
  )
    return;
  let r = canvas.getBoundingClientRect(),
    ray = new T.Raycaster();
  ray.setFromCamera(
    {
      x: (2 * (e.clientX - r.left)) / r.width - 1,
      y: 1 - (2 * (e.clientY - r.top)) / r.height,
    },
    cam,
  );
  let hit = ray
    .intersectObjects(
      group.children.filter((o) => o.visible && o.material.opacity > 0),
    )
    .find((h) => planes.every((p) => p.distanceToPoint(h.point) >= 0));
  if (!hit) return;
  if (performance.now() - lastTap < 350) {
    controls.target.copy(hit.point);
    controls.update();
    dirty = true;
  }
  lastTap = performance.now();
  point = voxel(hit.point);
  select(layers.find((l) => l.mesh === hit.object));
  sample(hit.point);
};
function sample(p) {
  point = point.map((x, i) => Math.max(0, Math.min(D[i] - 1, x)));
  draw();
  let mode = $("tool").value;
  if (mode === "Inspect" || meta.image) {
    if (!p && labels) select(layers.find((x) => x.id === labels[idx(point)]));
    return;
  }
  marks.push(p || world(point));
  if (marks.length < (mode === "Distance" ? 2 : 3)) {
    note("Selected " + marks.length + " · Pick next point");
    return;
  }
  let [a, b, c] = marks,
    result =
      mode === "Distance"
        ? a.distanceTo(b).toFixed(2) + " mm"
        : mode === "Angle"
          ? (
              (a.clone().sub(b).angleTo(c.clone().sub(b)) * 180) /
              Math.PI
            ).toFixed(1) + "°"
          : a.clone().sub(b).cross(c.clone().sub(b)).length().toFixed(2) / 2 +
            " mm²";
  records.push([
    mode,
    result,
    ...marks.flatMap((p) => p.toArray().map((v) => v.toFixed(2))),
  ]);
  marks = [];
  note(result);
  list();
}
function list() {
  $("records").replaceChildren();
  records.forEach((r, i) => {
    let row = el("div", $("records"));
    el("span", row, r[0] + " · " + r[1] + " ").dataset.i = i;
    el("button", row, "×").onclick = () => {
      records.splice(i, 1);
      list();
    };
  });
}
$("tool").onchange = () => (marks = []);
$("records").onclick = (e) => {
  if (e.target.tagName === "SPAN") {
    let n = e.target.dataset.i;
    let t = prompt("Measurement name", records[n][0]);
    if (t) {
      records[n][0] = t
        .replace(/[^a-z0-9 _]/gi, "")
        .trim()
        .slice(0, 50);
      list();
    }
  }
};
$("undo").onclick = () => {
  if (marks.length) marks.pop();
  else records.pop();
  list();
};
$("erase").onclick = () => {
  marks = [];
  records = [];
  list();
};
$("csv").onclick = () =>
  save(
    [
      "Type,Value,x1,y1,z1,x2,y2,z2,x3,y3,z3",
      ...records.map((r) => r.join(",")),
    ].join("\n"),
    "csv",
  );
function save(data, ext) {
  if (lastURL) URL.revokeObjectURL(lastURL);
  let blob =
    data instanceof Blob
      ? data
      : new Blob([data], {
          type:
            ext === "usdz" ? "model/vnd.usdz+zip" : "application/octet-stream",
        });
  let url = (lastURL = URL.createObjectURL(blob));
  $("save").replaceChildren();
  let a = el("a", $("save"));
  a.href = url;
  a.download = "Strata." + ext;
  if (ext === "usdz") {
    a.rel = "ar";
    let img = el("img", a);
    img.alt = "View in AR";
    img.width = 1;
    img.height = 1;
    a.append("View in AR / Save USDZ");
  } else {
    a.textContent = "Save " + ext.toUpperCase();
    a.click();
  }
  note("Export ready · " + (blob.size / 1e6).toFixed(1) + " MB");
}
async function output(ext) {
  if (!ct || pending) return note("Wait for a study to finish loading");
  if (ext === "png") {
    render();
    canvas.toBlob((blob) => save(blob, ext));
    return;
  }
  if (ext === "zip") {
    if (!labels) return note("No segmentation available");
    return save(
      zipSync({
        "labels.raw": labels,
        "info.json": new TextEncoder().encode(JSON.stringify(meta)),
      }),
      ext,
    );
  }
  if (meta.image || vol?.visible)
    return note("Choose calibrated surfaces for mesh export");
  let root = new T.Group();
  for (let o of group.children)
    if (o.visible && o.geometry.index.count && o.material.opacity > 0) {
      let copy = o.clone();
      copy.material = o.material.clone();
      copy.material.emissive.set(0);
      if (ext === "usdz") copy.material.side = T.FrontSide;
      copy.material.clippingPlanes = [];
      root.add(copy);
    }
  if (!root.children.length) return note("No visible structures");
  note("Preparing " + ext.toUpperCase());
  // USDZExporter serializes children without the top-level group transform.
  if (ext === "usdz") {
    let scale = num("scale") * 0.001;
    for (let child of root.children) {
      child.geometry = child.geometry.clone().rotateX(-Math.PI/2).scale(scale, scale, scale);
    }
  }
  if (ext === "glb") {
    root.rotation.x = -Math.PI / 2;
    root.scale.setScalar(0.001);
  }
  root.updateMatrixWorld(true);
  if (ext === "glb")
    save(await new GLTFExporter().parseAsync(root, { binary: true }), ext);
  if (ext === "stl") save(new STLExporter().parse(root, { binary: true }), ext);
  if (ext === "obj") save(new OBJExporter().parse(root), ext);
  if (ext === "usdz")
    save(
      await new USDZExporter().parseAsync(root, { quickLookCompatible: true }),
      ext,
    );
}
for (let ext of ["glb", "stl", "obj", "png", "zip", "usdz"])
  el(
    "button",
    $("exports"),
    ext === "zip" ? "Masks" : ext.toUpperCase(),
  ).onclick = () => output(ext).catch((e) => note(e.message));
function clear() {
  worker?.terminate();
  worker = null;
  group.children.slice().forEach(dispose);
  dispose(vol);
  tex?.dispose();
  ct = labels = meta = vol = tex = selection = D = S = L = boxes = point = null;
  layers = [];
  pending = 0;
  if (lastURL) URL.revokeObjectURL(lastURL);
  $("files").value = $("folder").value = "";
  $("welcome").hidden = false;
  $("choose").hidden = true;
  $("info").textContent = "In memory only · No uploads";
  $("pick").textContent = $("point").textContent = $("save").textContent = "";
  $("layers").replaceChildren();
  $("preset").length = 3;
  $("preset").value = "density";
  panes.forEach(({ cv, title, slide }) => {
    cv.width = 1;
    title.textContent = "";
    slide.value = 0;
  });
  $("erase").click();
  $("uncut").click();
  planes = [];
  $("spin").classList.remove("on");
  $("tool").value = "Inspect";
  $("opacity").value = 100;
  $("tag").textContent = "3D · Surface";
  reset();
  note("Choose a study");
}
$("clear").onclick = clear;
function openWorker() {
  clear();
  let url = URL.createObjectURL(
    new Blob([workerCode], { type: "text/javascript" }),
  );
  worker = new Worker(url);
  URL.revokeObjectURL(url);
  worker.onerror = (e) => note("Worker error · " + e.message);
  worker.onmessage = ({ data: r }) => {
    if (r.error) {
      note(r.error);
      if ($("series").length && !ct) $("choose").hidden = false;
      return;
    }
    if (r.note) return note(r.note);
    if (r.series) {
      $("series").replaceChildren();
      r.series.forEach((s, i) => $("series").add(new Option(s, i)));
      $("choose").hidden = false;
      note("Choose a series and acquisition");
      return;
    }
    if (r.meta) {
      init(r);
      return;
    }
    let l = layers.find((x) => x.id === r.id);
    pending--;
    l.loading = false;
    if (l.stale) {
      l.stale = false;
      sync();
      return;
    }
    let geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(r.P, 3));
    geo.setIndex(new T.BufferAttribute(r.I, 1));
    geo.computeVertexNormals();
    let material = new T.MeshStandardMaterial({
      side: T.DoubleSide,
      color: color(l.id, l.cat),
      roughness: 0.64,
      clippingPlanes: planes,
    });
    l.mesh = new T.Mesh(geo, material);
    l.mesh.name = String(l.name).replace(/[^a-z0-9 _-]/gi, "");
    group.add(l.mesh);
    if (pending % 10 === 0 || pending < 3) sync();
    else {
      l.mesh.visible = false;
      note("Building surfaces · " + pending + " remaining");
    }
  };
}
async function openFiles(files) {
  if (!files.length) return;
  openWorker();
  note("Opening locally…");
  if (files.every((f) => /\.(png|jpe?g)$/i.test(f.name))) {
    files.sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { numeric: true }),
    );
    let c = document.createElement("canvas"),
      ctx = c.getContext("2d"),
      pixels,
      W,
      H;
    for (let [i, f] of files.entries()) {
      let img = await createImageBitmap(f);
      if (!i) {
        W = c.width = img.width;
        H = c.height = img.height;
        if (files.length < 2 || W * H * files.length > 24e6)
          throw Error("Use 2+ images under 24 million pixels total");
        pixels = new Int16Array(W * H * files.length);
      }
      if (W !== img.width || H !== img.height)
        throw Error("Image dimensions differ");
      ctx.drawImage(img, 0, 0);
      img.close();
      let a = ctx.getImageData(0, 0, W, H).data;
      for (let j = 0; j < W * H; j++) pixels[i * W * H + j] = a[4 * j];
    }
    worker.postMessage(
      {
        volume: {
          dims: [W, H, files.length],
          spacing: [1, 1, 1],
          names: {},
          image: true,
        },
        pixels,
      },
      [pixels.buffer],
    );
  } else worker.postMessage({ files });
}
for (let key of ["files", "folder"])
  $(key).onchange = (e) =>
    openFiles([...e.target.files]).catch((e) => note(e.message));
$("load").onclick = () => {
  if (worker)
    worker.postMessage({ series: num("series"), quality: num("quality") });
  $("choose").hidden = true;
};
if ($("embedded")) {
  let s = $("embedded").textContent.trim();
  $("embedded").remove();
  let parts = [];
  for (let i = 0; i < s.length; i += 524288)
    parts.push(
      Uint8Array.from(atob(s.slice(i, i + 524288)), (c) => c.charCodeAt(0)),
    );
  openFiles([new File(parts, "Local.ctpack")]);
}
