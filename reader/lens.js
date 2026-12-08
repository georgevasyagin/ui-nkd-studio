// The pills of the selection's bar, as pieces of the floatie's liquid glass.
//
// The floatie's glass is drawn by glass.js in a canvas under the page, where it bends the scape.
// The pills lie over the page and its text, which a canvas cannot see, so here the same lens is
// handed to the browser instead: a displacement map made from the same outline and the same
// refraction (the visual system's liquid glass; settings as the floatie's in glass.js), used as
// the pill's backdrop filter. That works in Chromium; elsewhere the pill keeps a plain blur, with
// the same outline, lit rim and shadow.

(() => {
  "use strict";

  // The floatie's settings (glass.js, LIQUID), light instead of dark.
  const G = { refraction: 43, bezel: 15, magnify: 1.44, vibrancy: 1.35, specular: 0.14, rimWidth: 11.2, lightAngle: -135 };
  // Over text the glass is frosted a little more than the floatie's, so the words under a pill do
  // not fight its label; and its rim is lit more strongly, to show on a white page.
  const BLUR = 6, RIM = 3;
  // The ends: a superellipse a little longer than a half circle (iOS continuous corners), as the
  // floatie's (glass.js, PILL).
  const END = { reach: 1.28, power: 2.35 };
  // The shadow Figma gives the pills: 8 right, 8 down, 28 soft, black at 9%.
  const SHADOW = { x: 8, y: 8, blur: 28, alpha: 0.09, room: 48 };
  const SCALE = 2;

  const lens = typeof CSS !== "undefined" && CSS.supports("backdrop-filter", "url(#a)") && /Chrom(e|ium)\//.test(navigator.userAgent);
  const NS = "http://www.w3.org/2000/svg";
  const holder = document.createElementNS(NS, "svg");
  holder.setAttribute("width", "0"); holder.setAttribute("height", "0"); holder.setAttribute("aria-hidden", "true");
  holder.style.position = "absolute";
  document.body.append(holder);

  /** How far a point is outside the pill (inside: below zero). The pill lies on its side. */
  function field(x, y, w, h) {
    const a = h / 2, b = Math.min(a * END.reach, w / 2), n = END.power;
    const qx = Math.abs(x - w / 2) - (w / 2 - b), qy = Math.abs(y - h / 2);
    if (qx <= 0) return qy - a;
    return (Math.pow(Math.pow(qx / b, n) + Math.pow(qy / a, n), 1 / n) - 1) * a;
  }
  /** The same outline as a path. */
  function outline(w, h) {
    const a = h / 2, b = Math.min(a * END.reach, w / 2), n = END.power, q = [];
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * Math.PI / 2;
      q.push([b * Math.pow(Math.cos(t), 2 / n), a * Math.pow(Math.sin(t), 2 / n)]);
    }
    const back = q.slice().reverse(), f = (v) => +v.toFixed(2), out = [];
    for (const [x, y] of back) out.push(`${f(w - b + x)} ${f(a - y)}`);   // top right
    for (const [x, y] of q) out.push(`${f(w - b + x)} ${f(a + y)}`);      // bottom right
    for (const [x, y] of back) out.push(`${f(b - x)} ${f(a + y)}`);       // bottom left
    for (const [x, y] of q) out.push(`${f(b - x)} ${f(a - y)}`);          // top left
    return "M " + out.join(" L ") + " Z";
  }
  // Thick-lens refraction across the rim (glass.js, refractionProfile).
  function profile(x) {
    const u = 1 - x, base = Math.max(1 - u * u * u * u, 1e-6);
    const theta = Math.atan(u * u * u * Math.pow(base, -0.75));
    return Math.tan(theta - Math.asin(Math.sin(theta) / 1.5)) / Math.tan(Math.PI / 2 - Math.asin(1 / 1.5));
  }
  const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const canvasOf = (w, h) => Object.assign(document.createElement("canvas"), { width: w, height: h });

  let made = 0;
  function build(pill) {
    const w = pill.offsetWidth, h = pill.offsetHeight;
    if (!w || !h || pill.dataset.lens === w + "x" + h) return;
    pill.dataset.lens = w + "x" + h;
    const glass = pill.querySelector(".pill-glass"), shade = pill.querySelector(".pill-shade");
    const path = outline(w, h);
    glass.style.clipPath = `path('${path}')`;

    // The lens and the lit rim, point by point.
    const mw = w * SCALE, mh = h * SCALE;
    const dx = new Float32Array(mw * mh), dy = new Float32Array(mw * mh);
    const rimCanvas = canvasOf(mw, mh), rimCtx = rimCanvas.getContext("2d"), rim = rimCtx.createImageData(mw, mh);
    const bezel = Math.max(Math.min(G.bezel, w / 2, h / 2), 0.001);
    const angle = (G.lightAngle * Math.PI) / 180, lx = Math.cos(angle), ly = Math.sin(angle);
    let most = 0.001;
    for (let j = 0; j < mh; j++) for (let i = 0; i < mw; i++) {
      const x = (i + 0.5) / SCALE, y = (j + 0.5) / SCALE, e = 0.75;
      const gx = (field(x + e, y, w, h) - field(x - e, y, w, h)) / (2 * e), gy = (field(x, y + e, w, h) - field(x, y - e, w, h)) / (2 * e);
      const gl = Math.max(Math.hypot(gx, gy), 1e-4), nx = gx / gl, ny = gy / gl;
      const depth = -field(x, y, w, h) / gl;
      if (depth <= 0) continue;
      const shift = G.refraction * profile(Math.min(depth / bezel, 1));
      const k = i + j * mw;
      dx[k] = (x - w / 2) / G.magnify + w / 2 - nx * shift - x;
      dy[k] = (y - h / 2) / G.magnify + h / 2 - ny * shift - y;
      most = Math.max(most, Math.abs(dx[k]), Math.abs(dy[k]));
      const edge = 1 - smoothstep(0, G.rimWidth, depth);
      const key = Math.pow(Math.max(nx * lx + ny * ly, 0), 1.5), back = 0.55 * Math.pow(Math.max(-(nx * lx + ny * ly), 0), 1.5);
      rim.data[k * 4] = rim.data[k * 4 + 1] = rim.data[k * 4 + 2] = 255;
      rim.data[k * 4 + 3] = Math.min(255, 255 * RIM * G.specular * edge * (0.08 + key + back));
    }
    rimCtx.putImageData(rim, 0, 0);
    glass.style.backgroundImage = `url(${rimCanvas.toDataURL()})`;

    if (lens) {
      const mapCanvas = canvasOf(mw, mh), mapCtx = mapCanvas.getContext("2d"), map = mapCtx.createImageData(mw, mh);
      for (let k = 0; k < mw * mh; k++) {
        map.data[k * 4] = Math.round(127.5 + 127.5 * dx[k] / most);
        map.data[k * 4 + 1] = Math.round(127.5 + 127.5 * dy[k] / most);
        map.data[k * 4 + 2] = 128; map.data[k * 4 + 3] = 255;
      }
      mapCtx.putImageData(map, 0, 0);
      const id = pill.dataset.lensId || (pill.dataset.lensId = "lens-" + ++made);
      let filter = holder.querySelector("#" + id);
      if (!filter) { filter = document.createElementNS(NS, "filter"); filter.id = id; holder.append(filter); }
      const attrs = (el, o) => { for (const k in o) el.setAttribute(k, o[k]); return el; };
      attrs(filter, { x: 0, y: 0, width: w, height: h, filterUnits: "userSpaceOnUse", primitiveUnits: "userSpaceOnUse", "color-interpolation-filters": "sRGB" });
      filter.textContent = "";
      filter.append(
        attrs(document.createElementNS(NS, "feImage"), { href: mapCanvas.toDataURL(), x: 0, y: 0, width: w, height: h, preserveAspectRatio: "none", result: "map" }),
        attrs(document.createElementNS(NS, "feDisplacementMap"), { in: "SourceGraphic", in2: "map", scale: (2 * most).toFixed(3), xChannelSelector: "R", yChannelSelector: "G" }));
      glass.style.backdropFilter = `url(#${id}) blur(${BLUR}px) saturate(${G.vibrancy})`;
    }

    // The shadow, with the pill's own place cut out of it (the glass is see-through).
    const room = SHADOW.room, sw = (w + 2 * room) * SCALE, sh = (h + 2 * room) * SCALE;
    const shadowCanvas = canvasOf(sw, sh), c = shadowCanvas.getContext("2d");
    c.scale(SCALE, SCALE); c.translate(room, room);
    const shapePath = new Path2D(path);
    c.shadowColor = `rgba(0, 0, 0, ${SHADOW.alpha})`;
    c.shadowBlur = SHADOW.blur * SCALE; c.shadowOffsetX = SHADOW.x * SCALE; c.shadowOffsetY = SHADOW.y * SCALE;
    c.fill(shapePath);
    c.shadowColor = "transparent"; c.globalCompositeOperation = "destination-out";
    c.fill(shapePath);
    shade.style.backgroundImage = `url(${shadowCanvas.toDataURL()})`;
  }

  const watch = new ResizeObserver((entries) => entries.forEach((e) => build(e.target)));
  document.querySelectorAll(".pill").forEach((pill) => {
    // The pill's own content goes into a body, over a shadow and the glass.
    const body = document.createElement("span");
    body.className = "pill-body";
    body.append(...pill.childNodes);
    const shade = document.createElement("span"), glass = document.createElement("span");
    shade.className = "pill-shade"; glass.className = "pill-glass";
    shade.setAttribute("aria-hidden", "true"); glass.setAttribute("aria-hidden", "true");
    pill.append(shade, glass, body);
    watch.observe(pill);
  });
})();
