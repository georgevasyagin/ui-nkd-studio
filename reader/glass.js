// The plate's glass, as Figma draws it: the scape is drawn into a canvas by a WebGL shader that
// bends it at the plate's edge, splits its colours a little, frosts it and lights the rim.
//
// The shader is the web port of Enigma's `FigmaGlass.metal`, whose formulas were fitted to Figma's
// own renderer (see Enigma/Reference/glass-calibration). Plate settings from Figma, Frame 49
// ("Frame 7", 2295:9599): refraction 80, depth 38, splay 0, light -45° at 40%, dispersion 100,
// frost 4. Points are CSS pixels; y runs down.
//
// The video element stays in the page as the picture's source (hidden), and is shown as it is if
// WebGL is not there.

(() => {
  "use strict";

  const GLASS = { refraction: 0.8, depth: 38, splay: 0, lightAngle: -45, lightIntensity: 0.4, dispersion: 1, frost: 4 };
  // Where each picture is anchored when it is cropped to the window: the video a little right of
  // its middle, the dunes by their foot (Figma places the picture against the window's bottom).
  // The floatie's glass (Frame 63, "Format Bar"): refraction 87, depth 31, splay 65, light -45° at
  // 55%, no dispersion, frost 12.
  const FLOATIE = { refraction: 0.87, depth: 31, splay: 0.65, lightAngle: -45, lightIntensity: 0.55, dispersion: 0, frost: 12 };
  const FOCUS = { video: [0.544, 0.5], still: [0.5, 1] };

  const video = document.querySelector("video.scape");
  const still = document.querySelector(".scape-still");
  const usingStill = () => document.documentElement.classList.contains("scape-still-only");
  const windowFilm = () => document.documentElement.classList.contains("theme-window");
  const plate = document.querySelector(".plate");
  // The floatie's two pills.
  const pills = [...document.querySelectorAll(".floatie-pill")];
  const canvas = document.createElement("canvas");
  canvas.className = "scape-glass";
  canvas.setAttribute("aria-hidden", "true");
  const gl = canvas.getContext("webgl", { premultipliedAlpha: false, antialias: false, alpha: false });
  if (!gl) return;

  const vertex = `
    attribute vec2 a;
    void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

  // The floatie's ends: how far each reaches down the side (× its half width), and its power.
  const PILL = { reach: 1.28, power: 2.35 };
  const fragment = `
    precision highp float;
    uniform sampler2D uVideo;
    uniform sampler2D uBlur;   // the picture as the window shows it, blurred for the floatie's frost
    uniform vec2 uView;        // window, pt
    uniform float uScale;      // device pixels per pt
    uniform vec2 uVideoSize;   // video, px
    uniform vec2 uFocus;
    uniform vec4 uPlate;       // centre x, centre y, half width, half height, pt
    uniform vec4 uPlate2;      // a second plate while a page rolls in (no width otherwise)
    uniform float uRadius;
    uniform float uGlass[7];   // the plate's glass
    uniform vec4 uPill;        // the floatie's first pill, as uPlate; no width when it is not showing
    uniform vec4 uPill2;       // its second pill
    uniform vec4 uPill3;       // the bookmark's pill, right of the plate
    uniform float uPillGlass[7];
    // Our own liquid glass (visual-system, platforms/web/materials/liquid-glass), for the floatie.
    uniform float uLiquid;     // 1: the floatie is liquid glass, not Figma's
    uniform float uLDark;      // 1: dark glass (light content on it)
    // refraction, bezel, magnify, dispersion, blur, frost, vibrancy, brightness, dim, pickup,
    // specular, rim width, light angle, shadow, merge (one shape: unused), smoothing
    uniform float uL[16];

    float sdRoundedBox(vec2 p, vec2 halfSize, float radius) {
      radius = min(radius, min(halfSize.x, halfSize.y));
      vec2 q = abs(p) - halfSize + radius;
      return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - radius;
    }

    // The scape at a point of the window: the video, cropped to cover the window as the page has it.
    vec3 picture(vec2 p) {
      float s = max(uView.x / uVideoSize.x, uView.y / uVideoSize.y);
      vec2 size = uVideoSize * s;
      vec2 offset = (uView - size) * uFocus;
      vec2 uv = clamp((p - offset) / size, vec2(0.0), vec2(1.0));
      return texture2D(uVideo, uv).rgb;
    }

    // What is behind the glass at p, frosted: a Gaussian of sigma pt (nine taps for a light frost).
    vec3 behind(vec2 p, float sigma) {
      if (sigma < 0.01) return picture(p);
      // A heavy frost is read from a picture blurred beforehand (see frostPasses): taps taken
      // here would show as ghosts or a dot pattern.
      if (sigma > 2.5) return texture2D(uBlur, vec2(p.x / uView.x, 1.0 - p.y / uView.y)).rgb;
      float step = 1.1 * sigma;
      vec3 sum = picture(p);
      sum += 0.546 * (picture(p + vec2(step, 0.0)) + picture(p - vec2(step, 0.0))
                    + picture(p + vec2(0.0, step)) + picture(p - vec2(0.0, step)));
      sum += 0.298 * (picture(p + vec2(step)) + picture(p - vec2(step))
                    + picture(p + vec2(step, -step)) + picture(p - vec2(step, -step)));
      return sum / (1.0 + 4.0 * 0.546 + 4.0 * 0.298);
    }

    float rimFacing(float c) { return smoothstep(0.4, 0.95, c); }

    // One piece of glass. g: refraction, depth, splay, light angle, light intensity, dispersion,
    // frost sigma. Returns its colour and how much of the pixel it covers.
    vec4 glassAt(vec2 position, vec4 rect, float radius, float g[7], bool covered) {
      vec2 p = position - rect.xy;
      vec2 halfSize = rect.zw;
      float sd = sdRoundedBox(p, halfSize, radius);
      float coverage = clamp(0.5 - sd * uScale, 0.0, 1.0);
      if (coverage <= 0.0) return vec4(0.0);

      float d = max(-sd, 0.0);
      float depth = max(min(g[1], min(halfSize.x, halfSize.y)), 0.001);
      // Deep inside the plate, past the bend, the page covers the glass and blurs it far more.
      if (covered && d > depth + 6.0) return vec4(0.0);

      const float e = 0.5;
      vec2 grad = vec2(sdRoundedBox(p + vec2(e, 0.0), halfSize, radius) - sdRoundedBox(p - vec2(e, 0.0), halfSize, radius),
                       sdRoundedBox(p + vec2(0.0, e), halfSize, radius) - sdRoundedBox(p - vec2(0.0, e), halfSize, radius));
      float gradLen = length(grad);
      vec2 outward = gradLen > 1e-5 ? grad / gradLen : vec2(0.0);

      // Bend: D = refraction · depth · (1 − (d − 0.9) / depth)^3.45, in towards the middle.
      float tau = clamp((d - 0.9) / depth, 0.0, 1.0);
      float displacement = g[0] * depth * pow(1.0 - tau, 3.45);
      float toCentreLength = length(p);
      vec2 toCentre = toCentreLength > 1e-4 ? -p / toCentreLength : vec2(0.0);
      vec2 direction = mix(-outward, toCentre, g[2]);

      vec3 color = behind(position + direction * displacement, g[6]);
      // Dispersion: red bent 10% further, blue 10% less, at 100.
      float spread = 0.1 * g[5];
      if (spread > 0.0005 && displacement > 0.01) {
        color.r = behind(position + direction * displacement * (1.0 + spread), g[6]).r;
        color.b = behind(position + direction * displacement * (1.0 - spread), g[6]).b;
      }

      // Light: 0° is from above, 90° from the right.
      float angle = g[3] * 0.017453293;
      vec2 light = vec2(sin(angle), -cos(angle));
      float facing = dot(outward, light);
      color -= 0.05 * g[4] * facing * pow(1.0 - clamp(d / depth, 0.0, 1.0), 1.65);
      float width = sqrt(0.09 + 0.36 / (uScale * uScale));
      float line = exp(-pow((d - 0.19) / width, 2.0)) * (0.3 / width);
      color += g[4] * (0.9 * rimFacing(facing) + 0.64 * rimFacing(-facing)) * line;

      return vec4(clamp(color, 0.0, 1.0), coverage);
    }

    // ---- Liquid glass: the visual system's shader (shader.ts), for one shape -------------------
    // Rounded box with continuous corners. smoothing 0 = circular corners; 0.6 ≈ Figma "iOS".
    float sdSmoothBox(vec2 p, vec2 b, float r, float s) {
      float m = min(b.x, b.y);
      r = min(r, m);
      float R = min(r * (1.0 + s), m);
      vec2 q = abs(p) - b + R;
      if (R < 0.01) return min(max(q.x, q.y), 0.0) + length(max(q, 0.0));
      float n = 2.0 + 3.0 * (R / max(r, 0.01) - 1.0);
      vec2 k = max(q, 0.0) / R;
      float c = (k.x + k.y > 0.0) ? pow(pow(k.x, n) + pow(k.y, n), 1.0 / n) * R : 0.0;
      return c + min(max(q.x, q.y), 0.0) - R;
    }
    // Thick-lens refraction across the rim (Snell's law on a convex squircle rim), glass of 1.5.
    float refractionProfile(float x) {
      float u = 1.0 - x;
      float base = max(1.0 - u * u * u * u, 1e-6);
      float slope = u * u * u * pow(base, -0.75);
      float theta = atan(slope);
      float thetaR = asin(sin(theta) / 1.5);
      float edge = 1.5707963 - asin(1.0 / 1.5);
      return tan(theta - thetaR) / tan(edge);
    }
    vec3 blurred(vec2 p) { return texture2D(uBlur, vec2(p.x / uView.x, 1.0 - p.y / uView.y)).rgb; }
    vec3 through(vec2 p) { return uL[4] < 0.5 ? picture(p) : blurred(p); }
    // The floatie's outline: a pill whose ends ease into its sides (iOS continuous corners). Plain
    // corner smoothing has no room on a full pill, so each end is a superellipse a little longer
    // than a half circle: the curve starts further down the side and has no kink where it joins.
    // The same outline is the bar's clip in the page (pillPath below).
    float pillField(vec2 p, vec4 uPill) {
      p = abs(p - uPill.xy);
      float a = uPill.z, b = uPill.z * ${PILL.reach.toFixed(3)};
      float y = p.y - (uPill.w - b);
      if (y <= 0.0) return p.x - a;
      vec2 k = vec2(p.x / a, y / b);
      return (pow(pow(k.x, ${PILL.power.toFixed(3)}) + pow(k.y, ${PILL.power.toFixed(3)}), 1.0 / ${PILL.power.toFixed(3)}) - 1.0) * a;
    }

    vec3 liquid(vec2 p, vec3 under, vec4 uPill) {
      vec2 centre = uPill.xy;
      float d0 = pillField(p, uPill);
      const float e = 0.75;
      vec2 g = vec2(pillField(p + vec2(e, 0.0), uPill) - pillField(p - vec2(e, 0.0), uPill),
                    pillField(p + vec2(0.0, e), uPill) - pillField(p - vec2(0.0, e), uPill)) / (2.0 * e);
      float gl = max(length(g), 1e-4);
      vec2 n = g / gl;
      float d = d0 / gl;

      // Outside: contact shadow and the readability scrim.
      float ds = pillField(p - vec2(0.0, 5.0), uPill);
      float shadow = uL[13] * 0.32 * (1.0 - smoothstep(-4.0, 18.0, ds));
      float scrim = uL[8] * (1.0 - smoothstep(0.0, 90.0, d));
      vec3 outside = under * (1.0 - shadow) * (1.0 - scrim);
      float coverage = clamp(0.5 - d * uScale, 0.0, 1.0);
      if (coverage <= 0.0) return outside;

      // Lens: the rim bends what is behind it inward; the middle is magnified.
      float depth = max(-d, 0.0);
      float bezel = max(min(uL[1], min(uPill.z, uPill.w)), 0.001);
      float x = clamp(depth / bezel, 0.0, 1.0);
      float shift = uL[0] * refractionProfile(x);
      vec2 base = centre + (p - centre) / max(uL[2], 0.01);
      vec3 col = through(base - n * shift);
      if (uL[3] > 0.0 && shift > 0.01) {
        col.r = through(base - n * shift * (1.0 - uL[3])).r;
        col.b = through(base - n * shift * (1.0 + uL[3])).b;
      }

      // Surface.
      col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, uL[6]);
      col += uL[7];
      if (uL[9] > 0.0) {
        // The colour underneath: the mean of the blurred picture over the shape.
        vec3 mean = vec3(0.0);
        for (int i = 0; i < 3; i++) for (int j = 0; j < 5; j++)
          mean += blurred(centre + uPill.zw * vec2(float(i) - 1.0, (float(j) - 2.0) * 0.5) * 0.8);
        col = mix(col, mean / 15.0, uL[9] * 0.6);
      }
      vec3 haze = uLDark > 0.5 ? vec3(0.14) : vec3(0.97);
      col = mix(col, haze, uL[5] * 0.75);

      // Light: a key on the side facing it, a weaker reflection opposite.
      float a = radians(uL[12]);
      vec2 L = vec2(cos(a), sin(a));
      float rim = 1.0 - smoothstep(0.0, uL[11], depth);
      float key = pow(max(dot(n, L), 0.0), 1.5);
      float back = 0.55 * pow(max(dot(n, -L), 0.0), 1.5);
      col += uL[10] * rim * (0.08 + key + back) * (1.0 - 0.35 * col);

      return mix(outside, clamp(col, 0.0, 1.0), coverage);
    }

    void main() {
      vec2 position = vec2(gl_FragCoord.x, uView.y * uScale - gl_FragCoord.y) / uScale;
      vec3 color = picture(position);
      vec4 g = glassAt(position, uPlate, uRadius, uGlass, true);
      color = mix(color, g.rgb, g.a);
      if (uPlate2.z > 0.0) {
        g = glassAt(position, uPlate2, uRadius, uGlass, true);
        color = mix(color, g.rgb, g.a);
      }
      if (uPill.z > 0.0) {
        if (uLiquid > 0.5) color = liquid(position, color, uPill);
        else {
          g = glassAt(position, uPill, uPill.z, uPillGlass, false);
          color = mix(color, g.rgb, g.a);
        }
      }
      if (uPill2.z > 0.0) {
        if (uLiquid > 0.5) color = liquid(position, color, uPill2);
        else {
          g = glassAt(position, uPill2, uPill2.z, uPillGlass, false);
          color = mix(color, g.rgb, g.a);
        }
      }
      if (uPill3.z > 0.0) {
        if (uLiquid > 0.5) color = liquid(position, color, uPill3);
        else {
          g = glassAt(position, uPill3, uPill3.z, uPillGlass, false);
          color = mix(color, g.rgb, g.a);
        }
      }
      gl_FragColor = vec4(color, 1.0);
    }`;

  function compile(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error(gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  function build(fragmentSource) {
    const vs = compile(gl.VERTEX_SHADER, vertex), fs = compile(gl.FRAGMENT_SHADER, fragmentSource);
    if (!vs || !fs) return null;
    const pr = gl.createProgram();
    gl.attachShader(pr, vs);
    gl.attachShader(pr, fs);
    gl.bindAttribLocation(pr, 0, "a");
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(pr)); return null; }
    return pr;
  }
  // The frost for the floatie, made before the glass is drawn: the picture as the window shows
  // it, at a quarter of the size (each pixel the mean of 4 × 4 points), then a Gaussian across
  // and one down.
  const SMALL = 4;
  const shrink = `
    precision highp float;
    uniform sampler2D uVideo;
    uniform vec2 uView, uVideoSize, uFocus, uSize;
    vec3 picture(vec2 p) {
      float s = max(uView.x / uVideoSize.x, uView.y / uVideoSize.y);
      vec2 size = uVideoSize * s;
      vec2 offset = (uView - size) * uFocus;
      return texture2D(uVideo, clamp((p - offset) / size, vec2(0.0), vec2(1.0))).rgb;
    }
    void main() {
      vec2 uv = gl_FragCoord.xy / uSize;
      vec2 p = vec2(uv.x, 1.0 - uv.y) * uView;
      vec3 sum = vec3(0.0);
      for (int i = 0; i < 4; i++) for (int j = 0; j < 4; j++) sum += picture(p + vec2(float(i), float(j)) - 1.5);
      gl_FragColor = vec4(sum / 16.0, 1.0);
    }`;
  const smooth = `
    precision highp float;
    uniform sampler2D uTex;
    uniform vec2 uSize, uDir;
    uniform float uSigma;      // in this picture's pixels
    void main() {
      vec2 uv = gl_FragCoord.xy / uSize;
      vec3 sum = vec3(0.0);
      float weights = 0.0;
      for (int i = -24; i <= 24; i++) {
        float w = exp(-0.5 * float(i * i) / (uSigma * uSigma));
        sum += w * texture2D(uTex, uv + uDir * float(i) / uSize).rgb;
        weights += w;
      }
      gl_FragColor = vec4(sum / weights, 1.0);
    }`;
  const program = build(fragment), shrinkProgram = build(shrink), smoothProgram = build(smooth);
  if (!program || !shrinkProgram || !smoothProgram) return;
  const locate = (pr, names) => Object.fromEntries(names.map((n) => [n, gl.getUniformLocation(pr, n)]));
  const us = locate(shrinkProgram, ["uVideo", "uView", "uVideoSize", "uFocus", "uSize"]);
  const ub = locate(smoothProgram, ["uTex", "uSize", "uDir", "uSigma"]);
  gl.useProgram(program);

  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  const u = {};
  ["uVideo", "uBlur", "uView", "uScale", "uVideoSize", "uFocus", "uPlate", "uPlate2", "uRadius", "uGlass", "uPill", "uPill2", "uPill3", "uPillGlass", "uLiquid", "uLDark", "uL"]
    .forEach((n) => { u[n] = gl.getUniformLocation(program, n); });
  gl.uniform1i(u.uVideo, 0);
  gl.uniform1i(u.uBlur, 1);
  // Two small pictures to blur between, and what draws into them.
  const targets = [0, 1].map(() => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb };
  });
  let smallW = 0, smallH = 0;
  function frostPasses(w, h, videoW, videoH, focus) {
    const bw = Math.ceil(w / SMALL), bh = Math.ceil(h / SMALL);
    if (bw !== smallW || bh !== smallH) {
      smallW = bw; smallH = bh;
      for (const t of targets) {
        gl.bindTexture(gl.TEXTURE_2D, t.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      }
    }
    gl.viewport(0, 0, bw, bh);
    gl.activeTexture(gl.TEXTURE0);
    // The picture, small.
    gl.useProgram(shrinkProgram);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(us.uVideo, 0);
    gl.uniform2f(us.uView, w, h);
    gl.uniform2f(us.uVideoSize, videoW, videoH);
    gl.uniform2f(us.uFocus, focus[0], focus[1]);
    gl.uniform2f(us.uSize, bw, bh);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0].fb);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    // Across, then down. The shrinking already softens by about a point; the rest is the Gaussian.
    gl.useProgram(smoothProgram);
    gl.uniform1i(ub.uTex, 0);
    gl.uniform2f(ub.uSize, bw, bh);
    gl.uniform1f(ub.uSigma, Math.max(0.3, Math.min(10, pillSigma() / SMALL)));
    gl.bindTexture(gl.TEXTURE_2D, targets[0].tex);
    gl.uniform2f(ub.uDir, 1, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[1].fb);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindTexture(gl.TEXTURE_2D, targets[1].tex);
    gl.uniform2f(ub.uDir, 0, 1);
    gl.bindFramebuffer(gl.FRAMEBUFFER, targets[0].fb);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, targets[0].tex);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
  }
  // Frost: a Gaussian of 0.43 × the setting, in points.
  const settings = (g) => new Float32Array([g.refraction, g.depth, g.splay, g.lightAngle, g.lightIntensity, g.dispersion, 0.43 * g.frost]);
  gl.uniform1fv(u.uGlass, settings(GLASS));
  gl.uniform1fv(u.uPillGlass, settings(FLOATIE));
  // The floatie is the visual system's liquid glass, with the settings chosen for this bar.
  const LIQUID_KEYS = ["refraction", "bezel", "magnify", "dispersion", "blur", "frost", "vibrancy", "brightness", "dim",
    "pickup", "specular", "rimWidth", "lightAngle", "shadow", "merge", "smoothing"];
  // (Set by eye, with controls made for it and since removed.)
  const LIQUID = { on: true, dark: false, params: { refraction: 106, bezel: 8.5, magnify: 0.76, dispersion: 0, blur: 6, frost: 0,
    vibrancy: 1.75, brightness: -0.125, dim: 0, pickup: 1, specular: 0.39, rimWidth: 2, lightAngle: -115, shadow: 0,
    merge: 10, smoothing: 0.6 } };
  function sendPill() {
    gl.useProgram(program);
    gl.uniform1fv(u.uPillGlass, settings(FLOATIE));
    gl.uniform1f(u.uLiquid, LIQUID.on ? 1 : 0);
    gl.uniform1f(u.uLDark, LIQUID.dark ? 1 : 0);
    gl.uniform1fv(u.uL, new Float32Array(LIQUID_KEYS.map((k) => LIQUID.params[k])));
  }
  sendPill();
  // How far the floatie's backdrop is blurred, in points, and whether it needs the blurred picture.
  const pillSigma = () => (LIQUID.on ? LIQUID.params.blur : 0.43 * FLOATIE.frost);
  const pillNeedsBlur = () => (LIQUID.on ? LIQUID.params.blur >= 0.5 || LIQUID.params.pickup > 0 : 0.43 * FLOATIE.frost > 2.5);
  // The same outline for the bar in the page, so its tint is cut to the glass.
  function pillPath(w, h) {
    const a = w / 2, b = a * PILL.reach, n = PILL.power, pts = [];
    for (let i = 0; i <= 40; i++) {
      const t = (i / 40) * Math.PI / 2;
      pts.push([a * Math.pow(Math.cos(t), 2 / n), b * Math.pow(Math.sin(t), 2 / n)]);
    }
    const f = (v) => +v.toFixed(2), out = [];
    for (const [x, y] of pts) out.push(`${f(a + x)} ${f(h - b + y)}`);                 // bottom right, going down
    for (const [x, y] of pts.slice().reverse()) out.push(`${f(a - x)} ${f(h - b + y)}`); // bottom left, going up
    for (const [x, y] of pts) out.push(`${f(a - x)} ${f(b - y)}`);                     // top left
    for (const [x, y] of pts.slice().reverse()) out.push(`${f(a + x)} ${f(b - y)}`);   // top right
    return "M " + out.join(" L ") + " Z";
  }
  const pillSizes = new Map();
  function clipPill(el, f) {
    // (The pill's own size, not the size it is drawn at: it may be stretched a little, reader.js.)
    const w = el.offsetWidth, h = el.offsetHeight;
    const key = w + "x" + h;
    if (key === pillSizes.get(el) || !f.width) return;
    pillSizes.set(el, key);
    el.style.clipPath = `path('${pillPath(w, h)}')`;
  }

  // Above both pictures: they are only its sources.
  still.after(canvas);
  document.documentElement.classList.add("has-glass");

  let ready = false, uploaded = null;
  function draw() {
    // The still also stands in for a film that has not loaded yet.
    const source = usingStill() || video.readyState < 2 ? still : video;
    const loaded = source === still ? still.complete && still.naturalWidth > 0 : video.readyState >= 2;
    if (loaded) {
      const scale = devicePixelRatio || 1;
      const w = innerWidth, h = innerHeight;
      const pw = Math.round(w * scale), ph = Math.round(h * scale);
      if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
      gl.bindTexture(gl.TEXTURE_2D, texture);
      // The video gives a new picture each frame; the still is sent once.
      if (source === video || uploaded !== still.currentSrc) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, source);
      uploaded = source === still ? still.currentSrc : source;
      const focus = source === still || windowFilm() ? FOCUS.still : FOCUS.video;
      const videoW = source === still ? still.naturalWidth : video.videoWidth;
      const videoH = source === still ? still.naturalHeight : video.videoHeight;
      const none = { left: 0, top: 0, width: 0, height: 0 };
      // (A pill with no height, the colours' at rest, is not drawn.)
      const [f, f2, f3] = [0, 1, 2].map((i) => {
        const r = pills[i] ? pills[i].getBoundingClientRect() : none;
        if (r.height < 1) return none;
        clipPill(pills[i], r);
        return r;
      });
      if ((f.width > 0 || f2.width > 0 || f3.width > 0) && pillNeedsBlur()) frostPasses(w, h, videoW, videoH, focus);
      gl.viewport(0, 0, pw, ph);
      gl.uniform2f(u.uFocus, focus[0], focus[1]);
      const r = plate.getBoundingClientRect();
      gl.uniform2f(u.uView, w, h);
      gl.uniform1f(u.uScale, scale);
      gl.uniform2f(u.uVideoSize, videoW, videoH);
      gl.uniform4f(u.uPlate, r.left + r.width / 2, r.top + r.height / 2, r.width / 2, r.height / 2);
      gl.uniform1f(u.uRadius, 68);
      const ghost = document.querySelector(".plate-ghost");
      const r2 = ghost ? ghost.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 };
      gl.uniform4f(u.uPlate2, r2.left + r2.width / 2, r2.top + r2.height / 2, r2.width / 2, r2.height / 2);
      // The floatie is a pill: its half width is its radius. Nothing when it is not showing.
      gl.uniform4f(u.uPill, f.left + f.width / 2, f.top + f.height / 2, f.width / 2, f.height / 2);
      gl.uniform4f(u.uPill2, f2.left + f2.width / 2, f2.top + f2.height / 2, f2.width / 2, f2.height / 2);
      gl.uniform4f(u.uPill3, f3.left + f3.width / 2, f3.top + f3.height / 2, f3.width / 2, f3.height / 2);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (!ready) { ready = true; canvas.classList.add("ready"); }
    }
    schedule();
  }
  // A new picture for each frame of the video. While the scape is still, only when something
  // moves the plate (a resize), and once more when it plays again.
  let waiting = false;
  function schedule() {
    if (video.paused || usingStill() || waiting) return;
    waiting = true;
    const next = () => { waiting = false; draw(); };
    if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(next); else requestAnimationFrame(next);
  }
  // Each film as it arrives (the theme can change it).
  video.addEventListener("loadeddata", () => draw());
  video.addEventListener("play", () => schedule());
  if (video.readyState >= 2) draw();
  // The page lays itself out a moment after the window changes, and the plate can move without
  // changing size (a larger window only centres it again). So after
  // anything that may move it, redraw every frame until the plate has stayed put for a while.
  let settling = 0, lastRect = "", still_frames = 0;
  function settle() {
    still_frames = 0;
    if (settling) return;
    const tick = () => {
      const r = plate.getBoundingClientRect();
      const key = [r.left, r.top, r.width, r.height, innerWidth, innerHeight,
        ...pills.flatMap((p) => { const f = p.getBoundingClientRect(); return [f.left, f.top, f.width, f.height]; })].join();
      if (key !== lastRect) { lastRect = key; still_frames = 0; draw(); } else still_frames++;
      if (still_frames < 30) settling = requestAnimationFrame(tick); else settling = 0;
    };
    draw();
    settling = requestAnimationFrame(tick);
  }
  addEventListener("resize", settle);
  addEventListener("reader:theme", settle);
  addEventListener("reader:layout", settle);
  // The floatie moving to the selection, and its pills changing height.
  addEventListener("reader:floatie", settle);
  // A page being turned inside its frame: one picture for each place the frame is drawn at.
  addEventListener("reader:scroll", () => draw());
  still.addEventListener("load", settle);
  new ResizeObserver(settle).observe(plate);
})();
