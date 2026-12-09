// The reader: one piece, read as pages.
//
// Measures come from Figma, Frame 49 (2295:9598). Figma places text by the tops of capitals and by
// baselines; the browser by line boxes. The font metrics are measured once the fonts are in, and
// the line boxes are placed so the capitals and baselines land where Figma has them.

(() => {
  "use strict";

  // ---- Measures (Figma, at the default text size) ---------------------------------------------

  const M = {
    plate: { w: 1578, h: 1050, minSide: 56, minTop: 58 },
    rim: 13,                 // plate edge to page: 12 of glass inside the 1px hairline
    pageW: 1552,
    side: 96,                // page edge to text
    gutter: 160,             // between the two columns, the line in its middle
    col: 600,
    titleTop: 93,            // tops of the title's capitals, down the page
    textTop: 88,             // tops of the running text's capitals, on every other column
    foot: 122,               // last baseline to the page's foot
    numberTop: 82,           // tops of the page numbers' figures, above the page's foot
    titleToBody: 64,         // title's last baseline to the first body line's capitals
    size: 20, line: 32,
    titleSize: 64, titleLine: 78,
    capSize: 62, capSlot: 51, capCentre: 23.5,
    // The Window theme's one page (Frame 63), measured in Figma: capitals 96 from the top, 26 lines,
    // the last baseline 117 above the foot, the page number's top 40 under it (77 above the foot).
    single: { textTop: 96, maxH: 1054, minTop: 56, foot: 117, numberTop: 77 },   // the Window theme's one page (Frame 63)
    // Turning a page inside its frame (Frame 69, 2432:3916). Drawn out, the frame is `open` from the
    // window's top and foot (56 at rest), the text `shift` further up, and under the page's number a
    // line and the first line of the next page (`gap` between each, the capitals `peek` above the foot).
    // `full` and `commit` are how far the wheel must go to draw it out, and to turn.
    // The rest is the motion: `curve` is the turn's easing (a cubic bezier; over 1 is a bounce),
    // the bounces are how far past and back the frame and a let-go spring (0: not at all).
    // (Set by eye, with a panel made for it and since removed.)
    pull: {
      open: 47, shift: 20, peek: 24, gap: 56, full: 300, commit: 15,
      stretch: 0, hold: 500, pale: 0.3,
      turnMs: 350, curve: [0.25, 1.065, 0.44, 1.0163], frameBounce: 0.95, frameSplit: 0.12,
      releaseMs: 200, releaseBounce: 0.5,
    },
    onePageBelow: 1000,      // a page narrower than this shows one column at a time
  };
  /** Text sizes the reader can step through: [size, line]. 20 on 32 is the frame's. */
  const SIZES = [[17, 28], [18, 29], [20, 32], [22, 35], [24, 38]];

  const params = new URLSearchParams(location.search);
  const pieceId = params.get("piece") || "moon";
  // The piece as written (pieces.js), with what has been changed with the Type tool in this
  // browser over it (reader.text.<piece>; take that away and the piece is as written again).
  const piece = { ...(window.PIECES[pieceId] || window.PIECES.moon) };
  try {
    const kept = JSON.parse(localStorage.getItem("reader.text." + pieceId) || "null");
    if (kept && typeof kept.title === "string" && Array.isArray(kept.paragraphs) && kept.paragraphs.length) Object.assign(piece, { title: kept.title, paragraphs: kept.paragraphs });
  } catch {}

  // The sheets view (`?view=sheets`; Figma, Frame 75, 2484:5048): the piece on separate square
  // sheets, one under the other, scrolled through like a document. Window's picture, ink, tools
  // and ruler; the measures are these, at the text size `size` (24/38), and go with the reader's.
  const SHEETS = params.get("view") === "sheets";
  const SHEET = {
    page: 1024, col: 760,     // the sheet's width, and the text's (a narrower window takes the margins first)
    lines: 29, top: 84, foot: 140,   // lines of text, the first line's box down the sheet, and what is left under the last
    firstTop: 168,            // the first sheet's own top, the title's: twice the others'
    gap: 32, edge: 48,        // between sheets; above the first and under the last
    titleSize: 72, titleLine: 80, titleGap: 56,
    size: 4,
    readY: 96,                // where the line being read is put when the reader comes back
    ease: 110,                // the scroll's softness: ms for it to cover about two thirds of what is left
    crawl: 45,                // and its least speed, points a second: it stops cleanly, it does not creep to a stop
  };

  // ---- What the reader has chosen, kept in this browser ---------------------------------------

  const store = {
    get(key, fallback) {
      try { const v = localStorage.getItem("reader." + key); return v === null ? fallback : JSON.parse(v); }
      catch { return fallback; }
    },
    set(key, value) { try { localStorage.setItem("reader." + key, JSON.stringify(value)); } catch {} },
  };
  // What changes with the screen (Window): how far the frame keeps from the window's top and foot,
  // the text size when the reader has not chosen one (2 is the frame's 20/32, 1 is 18/29, 0 is 17/28), and how
  // far the text keeps from the page's edges (sides and top; the foot and the number come in by as much).
  const SCREENS = {
    27: { gap: 56, size: 2, width: 792, margin: 96, textTop: 96, foot: 117, numberTop: 77, titleSize: 64, titleLine: 78, titleToBody: 64 },
    16: { gap: 24, size: 1, width: 650, margin: 64, textTop: 56, foot: 106, numberTop: 66, titleSize: 56, titleLine: 68, titleToBody: 54 },
    15: { gap: 16, size: 1, width: 650, margin: 64, textTop: 56, foot: 106, numberTop: 66, titleSize: 58, titleLine: 70, titleToBody: 58 },
    13: { gap: 12, size: 0, width: 620, margin: 64, textTop: 56, foot: 64, numberTop: 56, titleSize: 48, titleLine: 56, titleToBody: 48 },
  };
  // (`foot` is the last baseline above the page's foot, `numberTop` the top of the page number
  // above it. The title's measures are at the screen's own text size, and grow or shrink with the
  // reader's. 27 stands for any screen larger than a laptop's: the Figma frame's own measures. The
  // laptops' were set by eye, with screen-switch.js's controls; 16 is 15 with 24 at the top and foot and a title of 56/68, 54 above the text.)
  // (`width` is the whole page's; the text's column is what the side margins leave of it.)
  // A page cannot know the screen's size in inches: the screen's height in points stands for it
  // (a 13 inch MacBook's is 900 to 982, a 15 inch one's 1107, a 16 inch one's 1117; 1200 and up
  // is a larger screen). `?screen=13|15|16|27` sets it by hand (screen-switch.js uses that to show each screen).
  const screenAsked = Number(params.get("screen"));
  const screenClass = () => (SCREENS[screenAsked] ? screenAsked : screen.height < 1000 ? 13 : screen.height < 1112 ? 15 : screen.height < 1200 ? 16 : 27);
  const frameGap = () => SCREENS[screenClass()].gap;
  const autoSize = () => SCREENS[screenClass()].size;
  const sizeChosen = () => !!params.get("size") || store.get("size", null) !== null;
  // The three sizes the sheets view comes in; the middle one is the one it opens in. They go by
  // one rule: each step down the text is 2 smaller, the sheet 128 narrower (it keeps its shape),
  // and a line 6 characters shorter (78, 72, 66: the column is what gives that).
  const SHEET_SIZES = {
    small: { body: [18, 29], measure: 536, page: 768 },
    medium: { body: [20, 32], measure: 640, page: 896 },
    large: { body: [22, 35], measure: 760, page: 1024 },
  };
  const sheetType = { title: null, ...SHEET_SIZES.medium };
  const state = {
    // The layout: the reader's own choice if they made one, otherwise what suits the window.
    sizeIndex: params.get("size") ? Math.max(0, Math.min(4, Number(params.get("size")))) : SHEETS ? SHEET.size : store.get("size", autoSize()),
    scape: store.get("scape", "moving"),
    theme: SHEETS ? "window" : params.get("theme") || store.get("theme", "window"),
    // Where the reader is: a character in the text, not a page number.
    position: store.get("pos." + pieceId, 0),
    bookmark: store.get("bookmark." + pieceId, null),
    highlights: store.get("hl." + pieceId, []),
    spread: 0,
    spreads: 1,
  };

  // ---- Elements --------------------------------------------------------------------------------

  const $ = (s, r = document) => r.querySelector(s);
  const root = document.documentElement;
  const stage = $(".stage"), plateEl = $(".plate"), page = $(".page"), viewport = $(".viewport"), flow = $("#flow");
  const rules = $(".rules");
  const divider = $(".divider"), numbers = $(".numbers"), nLeft = $(".n-left"), nRight = $(".n-right");
  const floatie = $(".floatie"), still = $(".scape-still");
  // The floatie (the two pills beside the page) shows in Window. FLOATIE is the earlier switch
  // that put the highlights away: it stays off (the tool in hand decides now, see showsMarks).
  const FLOATIE = false;
  root.classList.add("has-floatie");
  root.classList.toggle("view-sheets", SHEETS);
  const sheetsEl = Object.assign(document.createElement("div"), { className: "sheets" });
  sheetsEl.setAttribute("aria-hidden", "true");
  if (SHEETS) page.prepend(sheetsEl);
  // The sheets' frosted backs are not in the page. A live blur of what is behind costs a surface
  // of its own for each piece of glass, and a browser only keeps so many, and only so far down a
  // long page: with one on every sheet, Safari stopped drawing the last ones. So the page holds
  // none: a layer the size of the window, held still, holds a few backs (as many as can show at
  // once), and each is moved to wherever its sheet is as the page scrolls (placeBacks). However
  // long the piece, there are never more of them than fit the window, and they never leave it.
  const backsEl = Object.assign(document.createElement("div"), { className: "sheet-backs" });
  backsEl.setAttribute("aria-hidden", "true");
  if (SHEETS) page.before(backsEl);
  const bookmarkBtn = $(".corner-bookmark"), comfortBtn = $(".corner-comfort"), comfort = $(".comfort");
  const video = $(".scape");
  const selBack = $(".sel-back"), selUI = $(".sel-ui"), selBar = $(".sel-bar");
  const handleStart = $(".sel-handle-start"), handleEnd = $(".sel-handle-end");

  // ---- Font metrics ----------------------------------------------------------------------------

  const ctx = document.createElement("canvas").getContext("2d");
  /** Where, in a line box `line` tall, the capitals start and the baseline sits. */
  function metrics(font, size, line) {
    ctx.font = font;
    const box = ctx.measureText("Hxgf");
    const ascent = box.fontBoundingBoxAscent, descent = box.fontBoundingBoxDescent;
    const cap = ctx.measureText("H").actualBoundingBoxAscent;
    const half = (line - (ascent + descent)) / 2;
    return { capTop: half + ascent - cap, baseline: half + ascent, ascent, descent, cap };
  }

  // ---- The text --------------------------------------------------------------------------------

  /** Builds the piece: the title, then paragraphs; the first opens with the decorative letter. */
  function render() {
    flow.textContent = "";
    const header = document.createElement("header");
    const h1 = document.createElement("h1");
    h1.textContent = piece.title;
    header.append(h1);
    flow.append(header);
    piece.paragraphs.forEach((text, i) => {
      const p = document.createElement("p");
      if (i === 0 && /^[\p{L}\p{N}]/u.test(text)) {
        // The letter is the text's own first character, set large in a slot of its own, so it can
        // be selected and copied with the rest. After a one-letter word ("I wanted"), the space
        // goes into the slot too, where it takes no room, and is still copied.
        const letter = text[0];
        const oneLetterWord = /^\p{L}\s/u.test(text);
        const cap = document.createElement("span");
        cap.className = "dropcap";
        const glyph = document.createElement("span");
        glyph.textContent = oneLetterWord ? text.slice(0, 2) : letter;
        cap.append(glyph);
        p.append(cap, document.createTextNode(text.slice(oneLetterWord ? 2 : 1)));
      } else if (text) {
        p.textContent = text;
      } else {
        // (An empty paragraph, while the text is being edited: a line for the caret to stand on.)
        p.append(document.createElement("br"));
      }
      // (A line break at the very end shows no line after it by itself: this gives it one.)
      if (text.endsWith("\n")) p.append(document.createElement("br"));
      flow.append(p);
    });
    readText();
  }

  // ---- Places in the text: a character count over the text the reader sees ---------------------

  function textNodes() {
    const out = [];
    const walker = document.createTreeWalker(flow, NodeFilter.SHOW_TEXT, {
      acceptNode: (n) => (n.parentElement.closest("[data-skip]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    for (let n = walker.nextNode(); n; n = walker.nextNode()) out.push(n);
    return out;
  }
  function offsetOf(node, offset) {
    let total = 0;
    for (const n of textNodes()) {
      if (n === node) return total + offset;
      if (node.nodeType === 1 && node.contains(n)) return total;
      total += n.data.length;
    }
    if (node.nodeType === 1) {
      // A boundary between elements: count what comes before the child at `offset`.
      const child = node.childNodes[offset];
      if (child) return offsetOf(child, 0);
    }
    return total;
  }
  function pointAt(target) {
    let total = 0;
    const nodes = textNodes();
    for (const n of nodes) {
      if (total + n.data.length >= target) return { node: n, offset: target - total };
      total += n.data.length;
    }
    const last = nodes[nodes.length - 1];
    return { node: last, offset: last ? last.data.length : 0 };
  }
  function rectAt(target) {
    const { node, offset } = pointAt(target);
    if (!node) return null;
    const r = document.createRange();
    r.setStart(node, Math.min(offset, node.data.length));
    r.setEnd(node, Math.min(offset + 1, node.data.length));
    return r.getClientRects()[0] || r.getBoundingClientRect();
  }

  // ---- Highlights ------------------------------------------------------------------------------

  // A highlight is a stretch of the text and a colour. Nothing is added to the text for it: its
  // shape is drawn behind the words, as the selection's is (see drawSelection), and only while
  // the highlights are showing.
  function applyHighlights() { drawSelection(); }
  function saveHighlights() { store.set("hl." + pieceId, state.highlights); updateProgress(); }

  // ---- The progress bar (Window theme; Figma, Section 1, 2432:4211): a ruler at the window's right edge
  // A tick for each page, 16 apart. The page that is open has the long tick (20, white), the ones
  // next to it 16, the rest 12 at 75%. Under the pointer the long tick goes to the page pointed
  // at, with its number beside it, and dots show the pages that have highlights (notes too, once
  // there are notes). A press or a drag on it goes to that page.
  const progress = $(".progress"), ticksEl = $(".progress-ticks"), tickLabel = $(".progress-label");
  const TICK_GAP = 16;
  let tickGap = TICK_GAP, tickOver = -1, marked = new Set();
  /** How many ticks: the pages. */
  const pageCount = () => state.spreads;
  const pageNow = () => state.spread;
  /** The tick of a place in the text. */
  const pageOf = (target) => spreadOf(target);
  /** Lays the ruler out again: its ticks, and which of them have highlights. */
  function updateProgress() {
    if (!geometry) return;
    const n = pageCount();
    if (ticksEl.childElementCount !== n) {
      ticksEl.textContent = "";
      for (let i = 0; i < n; i++) ticksEl.append(document.createElement("i"));
    }
    // 16 apart, closer where the window is too short for that.
    tickGap = n > 1 ? Math.min(TICK_GAP, Math.max(40, innerHeight - 120) / (n - 1)) : 0;
    progress.style.height = tickGap * (n - 1) + 1 + "px";
    [...ticksEl.children].forEach((t, i) => { t.style.top = i * tickGap + "px"; });
    marked = new Set(state.highlights.map((h) => pageOf(h.start)));
    drawProgress();
  }
  /** Which tick is long, and the number beside it. */
  function drawProgress() {
    if (!geometry) return;
    const now = pageNow(), n = ticksEl.childElementCount;
    const focus = tickOver >= 0 ? Math.min(tickOver, n - 1) : now;
    [...ticksEl.children].forEach((t, i) => {
      const d = Math.abs(i - focus);
      t.className = (d === 0 ? "long" : d === 1 ? "mid" : "") + (i === now ? " now" : "") + (marked.has(i) ? " marked" : "");
    });
    tickLabel.textContent = String(focus + 1);
    tickLabel.style.top = focus * tickGap + "px";
    tickLabel.classList.toggle("marked", marked.has(focus));
    progress.setAttribute("aria-valuemax", String(n));
    progress.setAttribute("aria-valuenow", String(now + 1));
  }
  const updateProgressValues = drawProgress;
  const tickAt = (e) => {
    const r = progress.getBoundingClientRect(), n = ticksEl.childElementCount;
    return Math.max(0, Math.min(n - 1, Math.round((e.clientY - r.top) / (tickGap || 1))));
  };
  function seek(e, smooth) {
    const i = tickAt(e);
    if (i !== state.spread) showSpread(i, smooth);
  }
  let seeking = false;
  progress.addEventListener("pointerdown", (e) => { seeking = true; progress.setPointerCapture(e.pointerId); seek(e, true); e.preventDefault(); });
  progress.addEventListener("pointermove", (e) => {
    progress.classList.add("over");
    const i = tickAt(e);
    if (i !== tickOver) { tickOver = i; drawProgress(); }
    if (seeking) seek(e, false);
  });
  const leaveProgress = () => { if (seeking) return; tickOver = -1; progress.classList.remove("over"); drawProgress(); };
  progress.addEventListener("pointerleave", leaveProgress);
  ["pointerup", "pointercancel"].forEach((n) => progress.addEventListener(n, (e) => {
    seeking = false;
    if (!progress.matches(":hover")) leaveProgress();
  }));

  function addHighlight(start, end, color) {
    // A new highlight swallows any it touches.
    let s = start, e = end;
    state.highlights = state.highlights.filter((h) => {
      if (h.end < s || h.start > e) return true;
      s = Math.min(s, h.start); e = Math.max(e, h.end);
      return false;
    });
    const made = { id: Math.random().toString(36).slice(2, 9), start: s, end: e, at: Date.now(), color };
    state.highlights.push(made);
    state.highlights.sort((a, b) => a.start - b.start);
    saveHighlights();
    applyHighlights();
    return made;
  }
  function removeHighlight(id) {
    state.highlights = state.highlights.filter((h) => h.id !== id);
    saveHighlights();
    applyHighlights();
  }

  // ---- iOS corner smoothing ----------------------------------------------------------------------

  /** The outline of a rectangle with smoothed corners, as Figma draws "corner smoothing" (and iOS
      its continuous corners): each corner a short arc between two curves that ease into the sides.
      The construction is Figma's, as published by its engineers and the figma-squircle library. */
  function squircle(w, h, radius, smoothing) {
    const budget = Math.min(w, h) / 2;
    const r = Math.min(radius, budget);
    let s = smoothing;
    let p = Math.min((1 + s) * r, budget);
    s = Math.min(s, budget / r - 1);
    const rad = (deg) => (deg * Math.PI) / 180;
    const arcMeasure = 90 * (1 - s);
    const arc = Math.sin(rad(arcMeasure / 2)) * r * Math.SQRT2;
    const alpha = (90 - arcMeasure) / 2;
    const p3ToP4 = r * Math.tan(rad(alpha / 2));
    const beta = 45 * s;
    const c = p3ToP4 * Math.cos(rad(beta));
    const d = c * Math.tan(rad(beta));
    const b = (p - arc - c - d) / 3;
    const a = 2 * b;
    const f = (n) => +n.toFixed(3);
    return [
      `M ${f(w - p)} 0`,
      `c ${f(a)} 0 ${f(a + b)} 0 ${f(a + b + c)} ${f(d)}`,
      `a ${f(r)} ${f(r)} 0 0 1 ${f(arc)} ${f(arc)}`,
      `c ${f(d)} ${f(c)} ${f(d)} ${f(b + c)} ${f(d)} ${f(a + b + c)}`,
      `L ${f(w)} ${f(h - p)}`,
      `c 0 ${f(a)} 0 ${f(a + b)} ${f(-d)} ${f(a + b + c)}`,
      `a ${f(r)} ${f(r)} 0 0 1 ${f(-arc)} ${f(arc)}`,
      `c ${f(-c)} ${f(d)} ${f(-(b + c))} ${f(d)} ${f(-(a + b + c))} ${f(d)}`,
      `L ${f(p)} ${f(h)}`,
      `c ${f(-a)} 0 ${f(-(a + b))} 0 ${f(-(a + b + c))} ${f(-d)}`,
      `a ${f(r)} ${f(r)} 0 0 1 ${f(-arc)} ${f(-arc)}`,
      `c ${f(-d)} ${f(-c)} ${f(-d)} ${f(-(b + c))} ${f(-d)} ${f(-(a + b + c))}`,
      `L 0 ${f(p)}`,
      `c 0 ${f(-a)} 0 ${f(-(a + b))} ${f(d)} ${f(-(a + b + c))}`,
      `a ${f(r)} ${f(r)} 0 0 1 ${f(arc)} ${f(-arc)}`,
      `c ${f(c)} ${f(-d)} ${f(b + c)} ${f(-d)} ${f(a + b + c)} ${f(-d)}`,
      "Z",
    ].join(" ");
  }

  /** A closed outline of straight sides (its corners in order, clockwise on the screen), with every
      corner rounded and smoothed as squircle() does it: the ones that turn out and the ones that
      turn in alike. A corner between short sides takes a smaller radius, so two always fit. */
  function smoothOutline(pts, radius, smoothing) {
    const n = pts.length, f = (v) => +v.toFixed(2), rad = (deg) => (deg * Math.PI) / 180;
    const side = (i) => Math.hypot(pts[(i + 1) % n][0] - pts[i][0], pts[(i + 1) % n][1] - pts[i][1]);
    const out = [];
    for (let i = 0; i < n; i++) {
      const P = pts[i], A = pts[(i - 1 + n) % n], B = pts[(i + 1) % n];
      const li = side((i - 1 + n) % n), lo = side(i);
      const u = [(P[0] - A[0]) / li, (P[1] - A[1]) / li], v = [(B[0] - P[0]) / lo, (B[1] - P[1]) / lo];
      const budget = Math.min(li, lo) / 2, r = Math.min(radius, budget);
      if (r < 0.5) { out.push(`${i ? "L" : "M"} ${f(P[0])} ${f(P[1])}`); continue; }
      const p = Math.min((1 + smoothing) * r, budget), s = Math.max(0, Math.min(smoothing, budget / r - 1));
      const arcMeasure = 90 * (1 - s), arc = Math.sin(rad(arcMeasure / 2)) * r * Math.SQRT2;
      const p3ToP4 = r * Math.tan(rad((90 - arcMeasure) / 4)), beta = 45 * s;
      const c = p3ToP4 * Math.cos(rad(beta)), d = c * Math.tan(rad(beta));
      const b = (p - arc - c - d) / 3, a = 2 * b;
      // The corner in its own measure: x along the side coming in, y along the side going out.
      const at = (x, y) => `${f(P[0] - u[0] * p + u[0] * x + v[0] * y)} ${f(P[1] - u[1] * p + u[1] * x + v[1] * y)}`;
      const e1 = [a + b + c, d], e2 = [a + b + c + arc, d + arc];
      const sweep = u[0] * v[1] - u[1] * v[0] > 0 ? 1 : 0;
      out.push(`${i ? "L" : "M"} ${at(0, 0)}`,
        `C ${at(a, 0)} ${at(a + b, 0)} ${at(e1[0], e1[1])}`,
        `A ${f(r)} ${f(r)} 0 0 ${sweep} ${at(e2[0], e2[1])}`,
        `C ${at(e2[0] + d, e2[1] + c)} ${at(e2[0] + d, e2[1] + b + c)} ${at(p, p)}`);
    }
    return out.join(" ") + " Z";
  }

  // Corners of 56 with 60% smoothing, as the frame has them. The outline follows the page's size on
  // every frame, so it holds while the page changes size.
  if (!SHEETS && CSS.supports("clip-path", "path('M 0 0 Z')")) {
    new ResizeObserver(() => {
      page.style.clipPath = `path('${squircle(page.offsetWidth, page.offsetHeight, 56, 0.6)}')`;
      page.style.borderRadius = "0";
    }).observe(page);
  }

  // ---- Layout ----------------------------------------------------------------------------------

  let geometry = null;

  function layout() {
    finishSlide();
    closePull();
    endRoll();
    if (SHEETS) return layoutSheets();
    const [size, line] = SIZES[state.sizeIndex];
    const scale = size / M.size;
    const W = innerWidth, H = innerHeight;

    // The plate keeps the frame's size; in a smaller window it shrinks to keep the frame's margins.
    // Window (Frame 63, 2343:10050): one page at a time, in a plate drawn round the one column:
    // 96 either side of the text, the capitals 96 from the top, the page 1027 tall.
    const single = state.theme === "window";
    const screen = SCREENS[screenClass()], sideM = single ? screen.margin : M.side;
    const oneCol = Math.round((single ? Math.max(200, screen.width - 2 * screen.margin) : M.col) * Math.max(1, scale));
    Object.assign(M.single, { textTop: screen.textTop, foot: screen.foot, numberTop: screen.numberTop });
    const textTop = single ? M.single.textTop : M.textTop, titleTop = textTop + (M.titleTop - M.textTop);
    const foot = single ? M.single.foot : M.foot, numberTop = single ? M.single.numberTop : M.numberTop;
    const widest = single ? oneCol + 2 * sideM + 2 * M.rim : M.plate.w;
    // In Window the frame keeps 56 from the window's top and foot, and is never taller than 1054.
    const tallest = single ? M.single.maxH : M.plate.h;
    const pw = Math.round(Math.min(widest, Math.max(0, W - 2 * M.plate.minSide)));
    const ph = Math.round(Math.min(tallest, Math.max(0, H - 2 * (single ? frameGap() : M.plate.minTop))));
    const px = Math.round((W - pw) / 2), py = Math.round((H - ph) / 2);
    Object.assign(plateEl.style, { left: px + "px", top: py + "px", width: pw + "px", height: ph + "px" });
    const pg = { x: px + M.rim, y: py + M.rim, w: pw - 2 * M.rim, h: ph - 2 * M.rim };
    Object.assign(page.style, { left: pg.x + "px", top: pg.y + "px", width: pg.w + "px", height: pg.h + "px" });

    // A narrower page brings its margins and gap in with it; the type keeps its size.
    const fit = Math.min(1, Math.max(0.6, pg.w / (single ? oneCol + 2 * sideM : M.pageW)));
    const side = Math.round(sideM * fit), gutter = Math.round((M.gutter * fit) / 2) * 2;
    const twoUp = !single && pg.w >= M.onePageBelow;
    const col = twoUp ? Math.floor((pg.w - 2 * side - gutter) / 2) : Math.min(pg.w - 2 * side, oneCol);

    // The running text is Regular at night and Medium at dusk.
    const weight = state.theme === "night" ? 400 : 500;
    const body = metrics(`${weight} ${size}px Ceramika`, size, line);
    // (Window: the screen's own title, scaled by the reader's size against the screen's.)
    const tScale = single ? size / SIZES[screen.size][0] : scale;
    const T0 = single ? screen : M;
    const titleSize = Math.round(T0.titleSize * tScale), titleLine = Math.round(T0.titleLine * tScale);
    const title = metrics(`700 ${titleSize}px Ceramika`, titleSize, titleLine);
    const capSize = Math.round(M.capSize * scale);
    const capM = metrics(`500 ${capSize}px Ceramika`, capSize, capSize);

    root.style.setProperty("--size", size + "px");
    root.style.setProperty("--line", line + "px");
    root.style.setProperty("--title-size", titleSize + "px");
    root.style.setProperty("--title-line", titleLine + "px");
    root.style.setProperty("--col", col + "px");
    root.style.setProperty("--gutter", gutter + "px");
    root.style.setProperty("--cap-size", capSize + "px");
    root.style.setProperty("--cap-slot", Math.round(M.capSlot * scale) + "px");
    root.style.setProperty("--cap-centre", (M.capCentre * scale) + "px");
    // The letter stands on the second line's baseline.
    root.style.setProperty("--cap-top", (line + body.baseline - capM.baseline) + "px");

    page.classList.add("pages");
    page.classList.toggle("one-up", !twoUp);
    // The column's width is set before the title is measured: how many lines the title takes
    // depends on it.
    flow.style.width = (twoUp ? 2 * col + gutter : col) + "px";

    // The title's block: its capitals at `titleTop`, and tall enough, in whole lines, that the
    // first line after it lands `titleToBody` under its last baseline.
    const header = flow.querySelector("header"), h1 = header.firstChild;
    const titleShift = (titleTop - textTop) + body.capTop - title.capTop;
    // Moved, not padded: the shift can be upwards, and padding cannot be less than nothing.
    h1.style.top = titleShift + "px";
    header.style.height = "auto";
    const titleLines = Math.max(1, Math.round(h1.getBoundingClientRect().height / titleLine));
    const lastBaseline = titleShift + (titleLines - 1) * titleLine + title.baseline;
    const firstLine = Math.round((lastBaseline + T0.titleToBody * tScale - body.capTop) / line);
    header.style.height = firstLine * line + "px";

    // Lines of the column: the line boxes start so the first line's capitals are at `textTop`,
    // and there are as many as end on or above the foot line.
    const top = textTop - body.capTop;
    const lines = Math.max(3, Math.floor((pg.h - foot - textTop + body.capTop - body.baseline) / line) + 1);
    const colH = lines * line;
    const lastBase = top + (lines - 1) * line + body.baseline;
    const width = twoUp ? 2 * col + gutter : col;
    Object.assign(viewport.style, { left: side + "px", top: top + "px", width: width + "px", height: colH + "px", right: "", bottom: "" });
    flow.style.width = width + "px";
    // The line between the pages, in a window as wide as the text's.
    Object.assign(rules.style, { left: side + "px", width: width + "px", top: textTop + "px", height: (lastBase - textTop) + "px" });
    const ruleLeft = Math.round(pg.w / 2 - 0.5) - side + "px";
    divider.style.left = ruleLeft;
    const mono = metrics(`${weight} 14px "Geist Mono"`, 14, 27);
    Object.assign(numbers.style, { left: side + "px", width: width + "px", top: (pg.h - numberTop - mono.capTop) + "px" });
    geometry = { col, gutter, pitch: col + gutter, perSpread: twoUp ? 2 : 1, width, single, py, ph };
    // The floatie: 16 to the left of the plate (kept inside a narrow window). Its height is
    // placeFloatie's: the window's middle, or level with the selection.
    floatie.style.left = Math.max(px - 16 - 60, 8) + "px";
    placeFlow();
    updateProgress();
    // The glass follows the plate.
    dispatchEvent(new Event("reader:layout"));
  }

  /** The sheets view: the text is one flow down the page, broken into sheets by a run of floats in
      it: one of no width as tall as a sheet's text, then one as wide as the column and as tall as
      the foot, the gap and the next top, which no line can cross. (A float cannot sit higher than
      one before it in the source, so the run comes after the first paragraph, whose large letter
      is a float too, and its first piece is only as tall as what is left of the first sheet.) */
  const typeNow = () => (SHEETS && sheetType.body) || SIZES[state.sizeIndex];
  function layoutSheets() {
    const [size, line] = typeNow();
    const [size0, line0] = SIZES[SHEET.size];
    const k = size / size0, scale = size / M.size;
    // (TEMPORARY, sheet-type.js: a narrower sheet keeps its shape: its height, top and foot come in with its width.)
    const pageW = sheetType.page || SHEET.page, f = pageW / SHEET.page;
    const top = Math.round(SHEET.top * f), firstTop = Math.round(SHEET.firstTop * f), foot = Math.round(SHEET.foot * f);
    const room = Math.round(SHEET.lines * line0 * f);   // the height a sheet has for its text
    const pw = Math.round(Math.max(320, Math.min(pageW, innerWidth - 32)));
    // (TEMPORARY, sheet-type.js: with a text size set there, the column may narrow with it.)
    const colW = typeof sheetType.measure === "number" ? sheetType.measure : sheetType.body && sheetType.measure ? Math.round(SHEET.col * k) : SHEET.col;   // (a number: that width)
    const side = Math.round(Math.max(24, Math.min((pageW - colW) / 2, (pw - colW) / 2)));
    const col = pw - 2 * side;
    // A sheet keeps its height at every text size: as many lines as fit where 29 of 38 do.
    const sheetH = top + room + foot;
    const lines = Math.max(3, Math.floor(room / line));
    const textH = lines * line, skip = sheetH - textH + SHEET.gap;
    const weight = 500;
    const body = metrics(`${weight} ${size}px Ceramika`, size, line);
    const [titleSize, titleLine] = sheetType.title || [Math.round(SHEET.titleSize * k), Math.round(SHEET.titleLine * k)];
    const capSize = Math.round(M.capSize * scale);
    const capM = metrics(`500 ${capSize}px Ceramika`, capSize, capSize);
    const set = (name, v) => root.style.setProperty(name, v);
    set("--size", size + "px"); set("--line", line + "px");
    set("--title-size", titleSize + "px"); set("--title-line", titleLine + "px");
    set("--col", col + "px");
    set("--cap-size", capSize + "px"); set("--cap-slot", Math.round(M.capSlot * scale) + "px");
    set("--cap-centre", (M.capCentre * scale) + "px");
    set("--cap-top", (line + body.baseline - capM.baseline) + "px");
    // The first sheet starts lower, and holds as many whole lines as are left above the same foot.
    const extra = firstTop - top;
    const firstH = Math.max(3, Math.floor((textH - extra) / line)) * line, firstSkip = skip + (textH - extra - firstH);
    set("--sheet-top", firstTop + "px"); set("--sheet-side", side + "px"); set("--sheet-h", sheetH + "px");
    set("--sheet-text", textH + "px"); set("--sheet-skip", skip + "px");
    // The page number stands as far above the sheet's foot as the text's capitals are under its top.
    const mono = metrics('500 16px "Geist Mono"', 16, 16);
    set("--sheet-number", Math.round(top + body.capTop - (16 - mono.baseline)) + "px");

    page.classList.remove("pages", "one-up");
    Object.assign(page.style, { left: "", top: "", width: pw + "px", height: "", clipPath: "" });
    Object.assign(viewport.style, { left: side + "px", top: "0px", width: col + "px", height: "", right: "", bottom: "" });
    flow.style.width = col + "px";
    flow.style.transform = "";
    flow.querySelectorAll(".hold, .skip").forEach((f) => f.remove());

    // The title's block is a whole number of lines, so the text under it keeps to the lines.
    const header = flow.querySelector("header"), h1 = header.firstChild;
    h1.style.top = "0px";
    header.style.height = "auto";
    header.style.height = Math.ceil((h1.getBoundingClientRect().height + SHEET.titleGap * (titleSize / SHEET.titleSize)) / line) * line + "px";

    const paras = flow.querySelectorAll("p"), first = paras[0], last = paras[paras.length - 1];
    const textTop = () => flow.getBoundingClientRect().top + firstTop;
    // (A first paragraph longer than the first sheet: the run goes to the very start, and the
    // large letter is set in its line.)
    // The large letter is two lines tall: it is only set where the first paragraph has two lines
    // to stand it beside. A shorter one starts with a plain letter.
    flow.classList.add("plain-cap");
    // (Nor where a line break falls in those two lines: the letter would hang over the gap.)
    const breakEarly = () => {
      const w = document.createTreeWalker(first, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const i = n.data.indexOf("\n");
        if (i < 0) continue;
        const r = document.createRange();
        r.setStart(n, i); r.setEnd(n, i + 1);
        const box = r.getClientRects()[0];
        return !box || box.top - first.getBoundingClientRect().top < 2 * line - 1;
      }
      return false;
    };
    const capFits = first.getBoundingClientRect().height >= 2 * line - 1 && !breakEarly();
    flow.classList.toggle("plain-cap", !capFits);
    let before = first.getBoundingClientRect().bottom - textTop();
    const after = before <= firstH + 0.5;
    if (!after) { flow.classList.add("plain-cap"); before = 0; }
    let tail = null, count = 0;
    const add = () => {
      const made = [];
      if (tail) made.push(Object.assign(document.createElement("div"), { className: "skip" }));
      if (count === 1) made[0].style.height = firstSkip + "px";
      const hold = Object.assign(document.createElement("div"), { className: "hold" });
      if (!tail) hold.style.height = firstH - before + "px";
      made.push(hold);
      if (tail) tail.after(...made); else if (after) first.after(...made); else header.before(...made);
      tail = hold;
    };
    // As many sheets as the text needs: one more until the last paragraph ends on the last.
    do { add(); count++; } while (last.getBoundingClientRect().bottom - textTop() > (count === 1 ? firstH : count * textH + (count - 1) * skip - extra) + 0.5 && count < 3000);

    const pitchY = sheetH + SHEET.gap;
    page.style.height = count * sheetH + (count - 1) * SHEET.gap + "px";
    viewport.style.height = page.style.height;
    if (sheetsEl.childElementCount !== count) {
      sheetsEl.textContent = "";
      for (let i = 0; i < count; i++) {
        const s = Object.assign(document.createElement("div"), { className: "sheet" });
        s.append(Object.assign(document.createElement("span"), { textContent: String(i + 1) }));
        sheetsEl.append(s);
      }
    }
    [...sheetsEl.children].forEach((s, i) => { s.style.top = i * pitchY + "px"; });
    state.spreads = count;
    geometry = { col, gutter: 0, pitch: col, perSpread: 1, width: col, single: true, sheets: true, sheetH, pitchY, pw };
    // As many backs as sheets can show at once (one more than fit the window's height).
    const need = Math.min(count, Math.ceil(innerHeight / pitchY) + 1);
    while (backsEl.childElementCount < need) backsEl.append(Object.assign(document.createElement("div"), { className: "sheet-back" }));
    while (backsEl.childElementCount > need) backsEl.lastChild.remove();
    placeBacks();
    // The floatie stands at the window's left edge, as far in as the ruler is at the right (32).
    floatie.style.left = "32px";
    updateProgress();
    dispatchEvent(new Event("reader:layout"));
  }

  /** Puts each back under its sheet: sheet i has the back i mod (how many there are), so a back
      only changes sheets when its own has left the window. Called with every move of the page, in
      the same frame, so back and text never part. */
  function placeBacks() {
    if (!geometry || !geometry.sheets) return;
    const n = backsEl.childElementCount, y = stage.scrollTop, H = innerHeight;
    const left = Math.round((stage.clientWidth - geometry.pw) / 2);
    const first = Math.max(0, Math.floor((y - SHEET.edge + SHEET.gap) / geometry.pitchY));
    const used = new Set();
    for (let i = first; i < state.spreads && i < first + n; i++) {
      const top = SHEET.edge + i * geometry.pitchY - y;
      if (top >= H || top + geometry.sheetH <= 0) continue;
      const el = backsEl.children[i % n];
      used.add(el);
      el.style.cssText = `display:block;left:${left}px;width:${geometry.pw}px;height:${geometry.sheetH}px;transform:translate3d(0,${top}px,0)`;
    }
    for (const el of backsEl.children) if (!used.has(el)) el.style.display = "none";
  }

  // The sheets view scrolls softly: the wheel, the keys and the ruler set where to go, and the
  // page follows, covering a share of what is left on every frame.
  let scrollGoal = null, scrollAt = 0, scrollFrame = 0, scrollTime = 0;
  function scrollTo(y, soft) {
    y = Math.max(0, Math.min(stage.scrollHeight - stage.clientHeight, y));
    if (!soft) { cancelAnimationFrame(scrollFrame); scrollFrame = 0; scrollGoal = null; stage.scrollTop = y; placeBacks(); return; }
    if (scrollGoal === null) { scrollAt = stage.scrollTop; scrollTime = performance.now(); }
    scrollGoal = y;
    if (!scrollFrame) scrollFrame = requestAnimationFrame(scrollStep);
  }
  function scrollStep(now) {
    scrollFrame = 0;
    if (scrollGoal === null) return;
    const dt = Math.min(64, Math.max(1, now - scrollTime));
    scrollTime = now;
    // A share of what is left, but never slower than `crawl`: left to the share alone, the last
    // few points take a fifth of a second at less than a screen pixel a frame, and since the page
    // can only rest on whole screen pixels the text hops there unevenly (it looked like a shiver).
    const left = scrollGoal - scrollAt, share = Math.abs(left) * (1 - Math.exp(-dt / SHEET.ease));
    const move = Math.min(Math.abs(left), Math.max(share, (SHEET.crawl * dt) / 1000));
    scrollAt += Math.sign(left) * move;
    if (Math.abs(scrollGoal - scrollAt) < 0.25) { stage.scrollTop = scrollGoal; scrollGoal = null; placeBacks(); return; }
    // (On whole screen pixels, so every frame's step is one the screen can show.)
    const dpr = devicePixelRatio || 1;
    stage.scrollTop = Math.round(scrollAt * dpr) / dpr;
    placeBacks();
    scrollFrame = requestAnimationFrame(scrollStep);
  }
  const scrollBy = (d) => scrollTo((scrollGoal === null ? stage.scrollTop : scrollGoal) + d, !lessMotion());
  let scrollIdle = 0;
  if (SHEETS) stage.addEventListener("scroll", () => {
    if (!geometry) return;
    placeBacks();
    // The sheet at the window's middle is the one the ruler shows.
    const n = Math.max(0, Math.min(state.spreads - 1, Math.floor((stage.scrollTop + innerHeight / 2 - SHEET.edge) / geometry.pitchY)));
    if (n !== state.spread) { state.spread = n; drawProgress(); updateBookmark(); }
    notePosition();
    // The tools keep level with a selection as it goes by, at once (no easing while it scrolls).
    root.classList.add("scrolling");
    clearTimeout(scrollIdle);
    scrollIdle = setTimeout(() => root.classList.remove("scrolling"), 160);
    // (Only with something selected: placing them has the glass drawn again.)
    if (sel) placeFloatie();
    checkHover();
  }, { passive: true });

  /** How many spreads the text takes, and which one holds `target`. */
  function countSpreads() {
    if (!geometry || geometry.sheets) return;
    const flowLeft = flow.getBoundingClientRect().left;
    // The last column in use: where the last character of the text lies.
    const total = textNodes().reduce((a, n) => a + n.data.length, 0);
    const last = rectAt(Math.max(0, total - 1));
    const columns = last ? Math.floor((last.left - flowLeft) / geometry.pitch) + 1 : 1;
    state.spreads = Math.max(1, Math.ceil(columns / geometry.perSpread));
  }
  function spreadOf(target) {
    const r = rectAt(target);
    if (!r) return 0;
    if (geometry.sheets) return Math.max(0, Math.min(state.spreads - 1, Math.floor((r.top + r.height / 2 - page.getBoundingClientRect().top) / geometry.pitchY)));
    const flowLeft = flow.getBoundingClientRect().left;
    const column = Math.max(0, Math.floor((r.left - flowLeft + 1) / geometry.pitch));
    return Math.floor(column / step());
  }

  /** How many pages one turn moves: all that are open. */
  function step() { return geometry.perSpread; }

  /** Opens spread `n`. Animated, the pages stack: the next one comes up from under the window
      and lies over the one that was open; going back, the open one slides down off the one
      before it. The frame goes with its page. */
  function showSpread(n, animate) {
    // Sheets: the sheet's top comes to the window's (a little of the gap above it showing).
    if (SHEETS) {
      const to = Math.max(0, Math.min(state.spreads - 1, n));
      return scrollTo(to === 0 ? 0 : SHEET.edge + to * geometry.pitchY - 16, animate && !lessMotion());
    }
    finishSlide();
    const before = state.spread;
    state.spread = Math.max(0, Math.min(state.spreads - 1, n));
    const dir = state.spread >= before ? 1 : -1;
    // The ruler shows the turn as it starts.
    drawProgress();
    const set = () => {
      placeFlow();
      const first = state.spread * step() + 1;
      nLeft.textContent = String(first);
      nRight.textContent = geometry.perSpread === 2 && hasColumn(first) ? String(first + 1) : "";
      updateProgress();
      notePosition();
      drawSelection();
    };
    if (!animate) { endRoll(); closePull(); return set(); }
    if (state.spread === before) return set();
    endRoll();
    // No sliding for a reader who has asked for less motion.
    if (lessMotion()) { closePull(); return set(); }
    // Window: the text turns inside its frame.
    if (geometry.single) return slide(state.spread, dir, set);
    const ghost = page.cloneNode(true);
    ghost.querySelectorAll("[id]").forEach((e) => e.removeAttribute("id"));
    set();
    rollPages(ghost, dir);
  }

  let rolling = null;
  function endRoll() {
    if (!rolling) return;
    cancelAnimationFrame(rolling.frame);
    rolling.ghosts.forEach((g) => g.remove());
    plateEl.style.transform = page.style.transform = "";
    page.style.opacity = "";
    rolling = null;
    dispatchEvent(new Event("reader:scroll"));
  }
  function rollPages(ghostPage, dir) {
    const ghostPlate = plateEl.cloneNode(false);
    ghostPlate.classList.add("plate-ghost");
    ghostPage.classList.add("page-ghost");
    ghostPage.style.pointerEvents = "none";
    ghostPage.setAttribute("aria-hidden", "true");
    // Forward, the page that was open lies under the new one; back, it lies over it.
    if (dir > 0) { plateEl.before(ghostPlate); page.before(ghostPage); }
    else { plateEl.after(ghostPlate); page.after(ghostPage); }
    const over = dir > 0 ? [plateEl, page] : [ghostPlate, ghostPage];
    const under = dir > 0 ? ghostPage : page;
    // From below the window's foot to its place.
    const distance = innerHeight - plateEl.offsetTop + 24;
    const t0 = performance.now(), ms = 560;
    rolling = { ghosts: [ghostPlate, ghostPage], frame: 0 };
    const frame = (now) => {
      if (!rolling) return;
      const t = Math.min(1, Math.max(0, (now - t0) / ms));
      // Forward the page comes up and settles; back it eases away.
      const e = dir > 0 ? 1 - Math.pow(1 - t, 4) : t < 0.5 ? 4 * t * t * t : 1 - Math.pow(2 - 2 * t, 3) / 2;
      const y = (dir > 0 ? 1 - e : e) * distance;
      over[0].style.transform = over[1].style.transform = `translateY(${y}px)`;
      // The page underneath shows faintly through the one over it (the page is frosted glass,
      // not paper), so it goes as it is covered and comes as it is uncovered.
      under.style.opacity = String(dir > 0 ? 1 - Math.max(0, (t - 0.45) / 0.55) : Math.min(1, t / 0.35));
      // The glass is drawn again for each place.
      dispatchEvent(new Event("reader:scroll"));
      if (t < 1) rolling.frame = requestAnimationFrame(frame); else endRoll();
    };
    frame(t0);
  }

  // ---- Window: a page turns inside its frame (Frame 69, 2432:3916) ------------------------------
  // The frame stays. As the reader starts to scroll, the text goes up a little and the frame
  // grows towards the window's top and foot, like a spring being drawn: under the page's number
  // a line shows, and under that the first line of the next page, pale. Let go, and it all
  // springs back. Carry on, and the next page comes up into place and the frame returns to its
  // size. Back is the same the other way up: the line and the foot of the page before show at
  // the top.
  const lessMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  let T = null;            // the turn in hand: { dir, target, D, shift, grow, show, lit, dim, … }
  let pullSum = 0, pullTimer = 0;

  /** Makes ready to turn towards `target` (null: there is no page that way). */
  function openPull(dir, target) {
    if (T && T.dir === dir && T.target === target) return T;
    closePull();
    const g = geometry, P = M.pull;
    // Drawn out, the frame grows by what 56 is more than `open` (9; Figma's frame has 24), top and foot alike.
    const growMax = Math.max(0, Math.min(g.py - 8, M.single.minTop - P.open));
    // How far apart two pages lie in the one strip they move in: so that, with the frame drawn
    // out and the text `shift` up, the next page's capitals are `peek` above the frame's foot.
    const D = (innerHeight - (g.py - growMax) - M.rim - P.peek + P.shift) - (g.py + M.rim + M.single.textTop);
    T = { dir, target, D, growMax, shift: 0, grow: 0, show: 0, lit: 0, dim: 1, dimNumber: 1, frame: 0, sliding: false, done: null, ghost: null, line: null };
    if (target === null) return T;
    // The other page: a copy of the text, moved to its column, and its number.
    const ghost = document.createElement("div");
    ghost.className = "turn-ghost";
    ghost.setAttribute("aria-hidden", "true");
    ghost.style.top = dir * D + "px";
    const v = viewport.cloneNode(true), n = numbers.cloneNode(true);
    const f = v.querySelector(".flow");
    f.removeAttribute("id");
    f.classList.remove("pale");
    f.style.transform = `translateX(${-target * step() * g.pitch}px)`;
    v.style.opacity = n.style.opacity = "";
    n.firstElementChild.textContent = String(target * step() + 1);
    n.lastElementChild.textContent = "";
    ghost.append(v, n);
    // The line between the two pages, the text's width.
    const line = document.createElement("div");
    line.className = "turn-line";
    Object.assign(line.style, { left: viewport.style.left, width: viewport.style.width, top: M.single.textTop - P.gap + (dir > 0 ? D : 0) + "px" });
    viewport.after(ghost, line);
    T.ghost = ghost; T.line = line;
    return T;
  }
  /** Draws the turn as it stands: the frame's size, and where the strip of pages is. */
  function drawPull() {
    const g = geometry, t = T;
    plateEl.style.top = g.py - t.grow + "px";
    plateEl.style.height = g.ph + 2 * t.grow + "px";
    page.style.top = g.py + M.rim - t.grow + "px";
    page.style.height = g.ph - 2 * M.rim + 2 * t.grow + "px";
    // (The page's top has moved up with the frame: what is in it is moved from there.)
    page.style.setProperty("--shift", t.shift + t.grow + "px");
    if (t.line) t.line.style.opacity = String(t.show);
    if (t.ghost) t.ghost.style.opacity = String(t.lit);
    viewport.style.opacity = t.dim === 1 ? "" : String(t.dim);
    numbers.style.opacity = t.dim === 1 ? "" : String(Math.min(t.dim, t.dimNumber));
    // The glass is drawn again for each size.
    dispatchEvent(new Event("reader:scroll"));
  }
  function closePull() {
    clearTimeout(pullTimer);
    pullSum = 0;
    if (!T) return;
    cancelAnimationFrame(T.frame);
    if (T.ghost) T.ghost.remove();
    if (T.line) T.line.remove();
    T = null;
    const g = geometry;
    if (g && g.single) {
      plateEl.style.top = g.py + "px";
      plateEl.style.height = g.ph + "px";
      page.style.top = g.py + M.rim + "px";
      page.style.height = g.ph - 2 * M.rim + "px";
    }
    page.style.removeProperty("--shift");
    viewport.style.opacity = numbers.style.opacity = "";
    dispatchEvent(new Event("reader:scroll"));
  }
  function animatePull(ms, each, done) {
    const t = T, t0 = performance.now();
    cancelAnimationFrame(t.frame);
    const frame = (now) => {
      if (T !== t) return;
      const k = Math.min(1, Math.max(0, (now - t0) / ms));
      each(k);
      drawPull();
      if (k < 1) t.frame = requestAnimationFrame(frame); else done();
    };
    t.frame = requestAnimationFrame(frame);
  }
  /** Let go before the turn: everything springs back. */
  function releasePull() {
    if (!T || T.sliding) return;
    const t = T, from = { shift: t.shift, grow: t.grow, show: t.show, lit: t.lit };
    t.releasing = true;
    pullSum = 0;
    animatePull(M.pull.releaseMs, (k) => {
      const e = back(k, M.pull.releaseBounce);
      t.shift = from.shift * (1 - e);
      t.grow = Math.max(0, from.grow * (1 - e));
      t.show = from.show * Math.max(0, 1 - k * 1.6);
      t.lit = from.lit * Math.max(0, 1 - k * 1.6);
    }, closePull);
  }
  /** Out, and a little past, and back: 1 at the end. */
  function back(k, c) { return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); }
  /** A cubic bezier easing, as CSS has it: how far along at time `x` (0…1). */
  function bezier([x1, y1, x2, y2], x) {
    const at = (a, b, t) => 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t;
    let lo = 0, hi = 1, t = x;
    for (let i = 0; i < 24; i++) { t = (lo + hi) / 2; if (at(x1, x2, t) < x) lo = t; else hi = t; }
    return at(y1, y2, t);
  }
  /** The turn itself: the strip of pages runs on until `target` is where the open page was,
      while the frame comes back to its size. Then the text is put there for real (`done`). */
  function slide(target, dir, done) {
    const t = openPull(dir, target);
    clearTimeout(pullTimer);
    pullSum = 0;
    t.sliding = true; t.releasing = false; t.done = done;
    const from = { shift: t.shift, grow: t.grow, show: t.show, lit: t.lit }, end = -dir * t.D;
    const clamp = (x) => Math.min(1, Math.max(0, x));
    const P = M.pull, split = Math.min(0.9, Math.max(0.01, P.frameSplit));
    animatePull(P.turnMs, (k) => {
      const e = bezier(P.curve, k);
      t.shift = from.shift + (end - from.shift) * e;
      // The frame finishes drawing out (when the turn came all at once), then springs back.
      t.grow = k < split ? from.grow + (t.growMax - from.grow) * (1 - Math.pow(1 - k / split, 2))
        : t.growMax * (1 - back((k - split) / (1 - split), P.frameBounce));
      // What goes, goes while it is still moving, by how far the pages have come and not by the
      // clock: the line between them and the number of the page that was open are both gone
      // nine tenths of the way there. Neither is left to vanish once the page has arrived.
      const going = 1 - clamp((e - 0.45) / 0.45);
      t.show = Math.min(Math.max(from.show, clamp(e / 0.12)), going);
      t.dimNumber = going;
      // The page coming takes its ink; the one going pales.
      t.lit = from.lit + (1 - from.lit) * clamp(e / 0.6);
      t.dim = 1 - 0.7 * clamp(e / 0.5);
    }, finishSlide);
  }
  function finishSlide() {
    if (!T || !T.sliding) return;
    const done = T.done;
    closePull();
    if (done) done();
  }
  /** The wheel or the trackpad, by `delta`: draws the turn out, and past `commit`, turns. */
  function pullBy(delta) {
    const now = performance.now(), P = M.pull;
    // One turn per push: what is left of a push's glide after the turn is not a new one. A glide
    // only ever dies away, so a scroll that grows again is a new push, though the glide of the
    // last one has not stopped (a trackpad's lasts a second or more: without this, pushes made
    // one after another did nothing until the hand had rested).
    const size = Math.abs(delta), rising = size >= 4 && size > glideSize + 3;
    glideSize = size;
    if (T && T.sliding) { wheelQuietAt = now; turnedThisPush = true; return; }
    if (turnedThisPush && now - wheelQuietAt < 220 && !rising) { wheelQuietAt = now; return; }
    turnedThisPush = false; wheelQuietAt = now;
    if (T && T.releasing) {
      // Taken up again as it springs back: carry on from where it is.
      cancelAnimationFrame(T.frame);
      T.releasing = false;
      const p = T.growMax ? Math.min(1, T.grow / T.growMax) : 0;
      pullSum = T.target === null ? 0 : T.dir * (1 - Math.sqrt(1 - p)) * P.full;
    }
    pullSum += delta;
    if (!pullSum) return;
    const dir = pullSum > 0 ? 1 : -1, next = state.spread + dir, s = Math.abs(pullSum);
    const target = next >= 0 && next < state.spreads ? next : null;
    if (target !== null && s >= P.commit) return turn(dir);
    const keep = pullSum, t = openPull(dir, target);   // (opening afresh clears the sum)
    pullSum = keep;
    if (target === null) {
      // No page that way: the text gives a little and no more.
      pullSum = dir * Math.min(s, 400);
      t.shift = -dir * 14 * (1 - Math.exp(-s / 90));
    } else {
      const x = Math.min(1, s / P.full), p = 1 - (1 - x) * (1 - x);
      const past = Math.max(0, (s - P.full) / (P.commit - P.full));
      t.shift = -dir * (P.shift * p + P.stretch * past);
      t.grow = t.growMax * p;
      t.show = p;
      t.lit = P.pale * Math.min(1, p * 1.4);
    }
    drawPull();
    clearTimeout(pullTimer);
    pullTimer = setTimeout(releasePull, P.hold);
  }

  /** Puts the open spread in view: only the text moves, the page numbers stay where they are. */
  function placeFlow() {
    if (!geometry || geometry.sheets) return;
    flow.style.width = geometry.width + "px";
    flow.style.transform = `translateX(${-state.spread * step() * geometry.pitch}px)`;
  }
  function hasColumn(index) {
    const total = textNodes().reduce((a, n) => a + n.data.length, 0);
    const last = rectAt(Math.max(0, total - 1));
    const flowLeft = flow.getBoundingClientRect().left;
    return last && Math.floor((last.left - flowLeft) / geometry.pitch) >= index;
  }

  /** The first character in view: that is where the reader is. */
  function visibleOffset() {
    if (SHEETS) {
      // The line at `readY` down the window, or the next one under it (the place may be a gap).
      if (stage.scrollTop < 1) return 0;
      const x = flow.getBoundingClientRect().left + 4, line = typeNow()[1];
      for (let i = 0; i < 12; i++) {
        const y = SHEET.readY + 12 + i * line;
        const range = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
        const pos = !range && document.caretPositionFromPoint ? document.caretPositionFromPoint(x, y) : null;
        const node = range ? range.startContainer : pos && pos.offsetNode;
        if (node && node.nodeType === 3 && flow.contains(node)) return offsetOf(node, range ? range.startOffset : pos.offset);
      }
      return state.position;
    }
    const vr = viewport.getBoundingClientRect();
    const x = vr.left + 2, y = vr.top + 4;
    const range = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    const pos = !range && document.caretPositionFromPoint ? document.caretPositionFromPoint(x, y) : null;
    const node = range ? range.startContainer : pos && pos.offsetNode;
    const offset = range ? range.startOffset : pos && pos.offset;
    if (!node || !flow.contains(node)) return state.position;
    return offsetOf(node, offset);
  }
  let saveTimer = 0;
  function notePosition() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      state.position = visibleOffset();
      store.set("pos." + pieceId, state.position);
      updateBookmark();
      updateProgress();
    }, 200);
  }

  /** Goes to a place in the text: the spread that holds it. */
  function goTo(target) {
    if (SHEETS) {
      const r = target > 0 ? rectAt(target) : null;
      return scrollTo(r ? stage.scrollTop + r.top - SHEET.readY : 0, false);
    }
    countSpreads();
    showSpread(spreadOf(target), false);
  }
  /** Runs a change that moves the text about (a size, a layout, a highlight) and stays at the same place. */
  function keepPlace(change) {
    const at = geometry ? visibleOffset() : state.position;
    change();
    layout();
    goTo(at);
    state.position = at;
  }

  // ---- Turning pages ---------------------------------------------------------------------------

  function turn(by) {
    const next = Math.max(0, Math.min(state.spreads - 1, state.spread + by));
    if (next !== state.spread) { clearSelection(); showSpread(next, true); }
  }
  addEventListener("keydown", (e) => {
    if (e.target.closest && e.target.closest("input, textarea")) return;
    if (typing()) return;   // the keys are the text's
    // The tools: C the cursor, T type, H the highlighter (N will be notes, which are not built).
    if (!e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) {
      const pick = { c: "pointer", t: "type", h: "pen" }[e.key.toLowerCase()];
      if (pick) { e.preventDefault(); return setTool(pick); }
    }
    // Escape lets the selection go; with none, it puts the highlights away.
    if (e.key === "Escape") { if (sel) clearSelection(); else setMarking(false); closeComfort(); return; }
    if (!geometry) return;
    if (e.shiftKey && e.key.startsWith("Arrow")) return; // the selection's own keys
    if (SHEETS) {
      // Up and down by three lines, Space and Page Down by most of a window, left and right by the sheet.
      const line = typeNow()[1], win = Math.round(innerHeight * 0.85);
      const by = { ArrowDown: 3 * line, ArrowUp: -3 * line, PageDown: win, PageUp: -win, " ": e.shiftKey ? -win : win }[e.key];
      if (by) { e.preventDefault(); scrollBy(by); }
      else if (e.key === "ArrowRight" || e.key === "ArrowLeft") { e.preventDefault(); showSpread(state.spread + (e.key === "ArrowRight" ? 1 : -1), true); }
      else if (e.key === "Home" || e.key === "End") { e.preventDefault(); scrollTo(e.key === "Home" ? 0 : Infinity, !lessMotion()); }
      return;
    }
    if (["ArrowRight", "ArrowDown", "PageDown"].includes(e.key) || (e.key === " " && !e.shiftKey)) { e.preventDefault(); turn(1); }
    if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key) || (e.key === " " && e.shiftKey)) { e.preventDefault(); turn(-1); }
  });
  // The wheel and the trackpad: one turn per push, however long its glide. A short push is
  // enough: one notch of a wheel, or a small move on a trackpad.
  let wheelSum = 0, wheelQuietAt = 0, turnedThisPush = false, glideSize = 0;
  // Anywhere in the window, not only over the page.
  addEventListener("wheel", (e) => {
    if (!geometry || e.ctrlKey) return;
    if (e.target.closest && e.target.closest(".comfort, .tune")) return;   // (.tune: a temporary panel of controls)
    e.preventDefault();
    const now = performance.now();
    const delta = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 16 : 1);
    if (SHEETS) return scrollBy(e.deltaY * (e.deltaMode === 1 ? typeNow()[1] : e.deltaMode === 2 ? innerHeight : 1));
    // Window: the scroll draws the turn out before it turns.
    if (geometry.single && !lessMotion()) return pullBy(delta);
    if (now - wheelQuietAt > 220) { wheelSum = 0; turnedThisPush = false; }
    wheelQuietAt = now;
    if (turnedThisPush) return;
    wheelSum += (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) * (e.deltaMode === 1 ? 16 : 1);
    if (Math.abs(wheelSum) > 8) { turnedThisPush = true; turn(wheelSum > 0 ? 1 : -1); }
  }, { passive: false });
  addEventListener("reader:scroll", () => checkHover());

  // ---- The corners -----------------------------------------------------------------------------

  const CORNER = 150;
  page.addEventListener("pointermove", (e) => {
    const r = page.getBoundingClientRect();
    const inTop = e.clientY - Math.max(r.top, 0) < CORNER;
    page.classList.toggle("near-right", inTop && r.right - e.clientX < CORNER);
    page.classList.toggle("near-left", inTop && e.clientX - r.left < CORNER);
  });
  page.addEventListener("pointerleave", () => page.classList.remove("near-right", "near-left"));

  /** The bookmark is filled when the place it marks is in view. */
  function updateBookmark() {
    let on = false;
    if (state.bookmark !== null && geometry) {
      on = spreadOf(state.bookmark) === state.spread;
    }
    bookmarkBtn.classList.toggle("on", on);
    $(".floatie-bookmark").classList.toggle("on", on);
    $(".floatie-bookmark").setAttribute("aria-pressed", String(on));
    bookmarkBtn.setAttribute("aria-pressed", String(on));
    bookmarkBtn.setAttribute("aria-label", on ? "Remove the bookmark" : "Bookmark this place");
  }
  // The floatie (Window theme): the bookmark, the highlights shown or put away, and notes (not yet).
  $(".floatie-bookmark").addEventListener("click", () => bookmarkBtn.click());
  floatie.addEventListener("mousedown", (e) => e.preventDefault());
  bookmarkBtn.addEventListener("click", () => {
    state.bookmark = bookmarkBtn.classList.contains("on") ? null : visibleOffset();
    store.set("bookmark." + pieceId, state.bookmark);
    updateBookmark();
  });

  function syncComfort() {
    comfort.querySelectorAll("[data-scape]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.scape === state.scape)));
    comfort.querySelectorAll("[data-theme]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.theme === state.theme)));
    comfort.querySelector('[data-size="-1"]').disabled = state.sizeIndex === 0;
    comfort.querySelector('[data-size="1"]').disabled = state.sizeIndex === SIZES.length - 1;
  }
  function closeComfort() { comfort.hidden = true; comfortBtn.setAttribute("aria-expanded", "false"); }
  comfortBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const open = comfort.hidden;
    comfort.hidden = !open;
    comfortBtn.setAttribute("aria-expanded", String(open));
    syncComfort();
  });
  comfort.addEventListener("click", (e) => {
    e.stopPropagation();
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.size) {
      state.sizeIndex = Math.max(0, Math.min(SIZES.length - 1, state.sizeIndex + Number(b.dataset.size)));
      store.set("size", state.sizeIndex);
      keepPlace(() => {});
    }
    if (b.dataset.theme && b.dataset.theme !== state.theme) {
      state.theme = b.dataset.theme;
      store.set("theme", state.theme);
      keepPlace(applyTheme);
      applyScape();
    }
    if (b.dataset.scape) {
      state.scape = b.dataset.scape;
      store.set("scape", state.scape);
      applyScape();
    }
    syncComfort();
  });
  document.addEventListener("click", (e) => { if (!comfort.hidden && !comfort.contains(e.target)) closeComfort(); });
  function applyScape() {
    // Night lies on a moving picture; Dusk and Window on still ones.
    if (state.scape === "still" || state.theme !== "night") video.pause(); else video.play().catch(() => {});
  }
  function applyTheme() {
    // Dusk and Window are both light pages with dark ink, each on a still picture: Dusk on the
    // dunes, Window on a pink wall under a palm (media/wall.jpg, sharp, darkened 15% in the file). (Window's earlier film, media/window.mp4, is still in the folder, unused.)
    root.classList.toggle("theme-dusk", state.theme !== "night");
    root.classList.toggle("theme-window", state.theme === "window");
    root.classList.toggle("scape-still-only", state.theme !== "night");
    const picture = state.theme === "window" ? "media/wall.jpg?v2-15" : "media/dusk.jpg";
    if (!still.src.endsWith(picture)) still.src = picture;
    const film = "media/space.mp4";
    if (state.theme === "night" && !video.src.endsWith(film)) { video.src = film; video.muted = true; video.loop = true; }
    applyScape();
    // A selected highlight goes when the highlights do (Window, with its highlighter off).
    if (sel && sel.hlId && !showsMarks()) { sel = null; paint(); }
    dispatchEvent(new Event("reader:theme"));
  }

  // ---- Selection: by the sentence, then word by word --------------------------------------------
  // (Figma, Frames 64 to 66: 2370:10312, 2370:10343, 2370:10378.) Over the text, the sentence under
  // the pointer keeps its ink and the rest goes pale. A click takes the whole sentence: a white
  // shape behind it, a handle at each end to take in or let go a word at a time, and a bar under
  // it. Nothing is added to the text for this: the inks are CSS highlights, the shape is drawn
  // behind the text.

  let sentences = [], wordList = [];   // { start, end } in characters of the text
  /** Finds the sentences and the words of the running text (not the title). */
  function readText() {
    sentences = []; wordList = [];
    const seg = typeof Intl !== "undefined" && Intl.Segmenter ? new Intl.Segmenter(piece.lang || "en", { granularity: "sentence" }) : null;
    let base = 0;
    for (const block of flow.children) {
      const text = block.textContent;
      if (block.tagName === "P") {
        const parts = seg ? Array.from(seg.segment(text), (x) => [x.index, x.segment]) : [[0, text]];
        for (const [at, part] of parts) {
          const lead = part.length - part.trimStart().length, body = part.trim();
          if (body) sentences.push({ start: base + at + lead, end: base + at + lead + body.length });
        }
        for (const m of text.matchAll(/\S+/g)) wordList.push({ start: base + m.index, end: base + m.index + m[0].length });
      }
      base += text.length;
    }
  }
  const within = (list, at) => list.find((x) => at >= x.start && at < x.end) || null;
  /** The word at a place in the text, or the nearest one to it. */
  function wordAt(at) {
    let best = -1, gap = Infinity;
    wordList.forEach((w, i) => {
      const d = at < w.start ? w.start - at : at >= w.end ? at - w.end + 1 : 0;
      if (d < gap) { gap = d; best = i; }
    });
    return best;
  }
  /** The place in the running text under a point of the window, or -1. */
  function offsetAt(x, y) {
    const range = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    const pos = !range && document.caretPositionFromPoint ? document.caretPositionFromPoint(x, y) : null;
    const node = range ? range.startContainer : pos && pos.offsetNode;
    if (!node || !flow.contains(node) || !(node.nodeType === 3 ? node.parentElement : node).closest("p")) return -1;
    const at = offsetOf(node, range ? range.startOffset : pos.offset);
    // The browser gives the nearest place in the text, however far: under the last line of a
    // page that can be a place on another page. Only a place by the point counts: a letter
    // that shows, on the point's line or the next one to it.
    // (The letter after the place or the one before it: they are a paragraph apart where one ends.)
    const vr = viewport.getBoundingClientRect();
    const by = (b) => b && b.right >= vr.left && b.left <= vr.right && y >= b.top - b.height && y <= b.bottom + b.height;
    const after = letterBox(at), before = letterBox(at - 1);
    if ((after || before) && !by(after) && !by(before)) return -1;
    return at;
  }
  /** The box of one letter of the text, where it has one (a space at a line's end has none). */
  function letterBox(i) {
    if (i < 0) return null;
    return [...rangeOf(i, i + 1).getClientRects()].find((b) => b.width > 0.5) || null;
  }
  /** The letter under a point, given the gap between letters found there (`at`): the one before
      the gap or the one after it, whichever the point is in or nearer. (Where one paragraph ends
      and the next begins the gap is the same place in the text, and only this tells them apart.) */
  function letterNear(at, x, y) {
    const far = (b) => (b ? Math.max(0, b.left - x, x - b.right) + 4 * Math.max(0, b.top - y, y - b.bottom) : Infinity);
    return far(letterBox(at - 1)) <= far(letterBox(at)) ? Math.max(0, at - 1) : at;
  }
  function rangeOf(start, end) {
    const a = pointAt(start), b = pointAt(end), r = document.createRange();
    r.setStart(a.node, a.offset); r.setEnd(b.node, b.offset);
    return r;
  }
  function textBetween(start, end) { return rangeOf(start, end).toString(); }

  let sel = null;          // { start, end, hlId }: what is selected; hlId when it is a highlight
  let hover = null;        // the sentence under the pointer
  let dragging = null;     // "start" | "end" while a handle is held
  const inks = typeof CSS !== "undefined" && CSS.highlights && typeof Highlight !== "undefined";

  // How long the text takes to come back to its ink when the pointer leaves it (`out`), to go
  // pale when it comes to the text (`in`), and to pass the ink from one sentence to the next
  // (`step`), in ms.
  const HOVER = { out: 120, in: 20, step: 90 };   // (set by eye)
  function applyHover() {
    root.style.setProperty("--ink-out", HOVER.out + "ms");
    root.style.setProperty("--ink-in", HOVER.in + "ms");
  }
  applyHover();
  // The sentence under the pointer takes the full ink and a very light shape behind it (Figma,
  // 2428:3800), and nothing goes pale. The earlier versions, to compare: ?underline (the sentence
  // is underlined) and ?fade (the sentence keeps its ink and the rest goes pale).
  const HOVER_AS = params.has("fade") ? "fade" : params.has("underline") ? "underline" : "light";
  const UNDERLINE = HOVER_AS !== "fade";   // (no paling, and so no fading: both later versions)
  root.classList.toggle("hover-underline", HOVER_AS === "underline");
  root.classList.toggle("hover-light", HOVER_AS === "light");
  let wasPale = false, inkTimer = 0;
  let shown = null;        // the sentence that has the pointer's ink now: { s, near }
  let stepFrame = 0, stepTimer = 0, stepEnd = null;
  // From one sentence to the next the ink is passed over in steps: nine inks between pale and
  // full ("ink1" … "ink9" in the styles), and a sentence is moved from one to the next as it
  // takes its ink or gives it up. (A highlight's colour cannot be faded by the styles.)
  const STEPS = 10, NEAR_TOP = 0.67;   // (a second sentence's ink is two thirds of the way to full)
  const INKS = ["held", "over", "near"];
  function setSteps(items) {
    const by = {};
    for (const [s, level] of items) {
      const n = Math.min(STEPS - 1, Math.round(level * STEPS));
      if (n > 0) (by[n] = by[n] || []).push(rangeOf(s.start, s.end));
    }
    for (let n = 1; n < STEPS; n++) {
      if (by[n]) CSS.highlights.set("ink" + n, new Highlight(...by[n])); else CSS.highlights.delete("ink" + n);
    }
  }
  /** Stops a hand-over where it is; `finish` puts the sentence come to in its full ink. */
  function endStep(finish) {
    cancelAnimationFrame(stepFrame);
    clearTimeout(stepTimer);
    const end = stepEnd;
    stepEnd = null;
    if (!end) return;
    setSteps([]);
    if (finish && end.to) CSS.highlights.set(end.to.near ? "near" : "over", new Highlight(rangeOf(end.to.s.start, end.to.s.end)));
  }
  function stepInk(from, to) {
    const t0 = performance.now(), ms = HOVER.step;
    const top = (x) => (x.near ? NEAR_TOP : 1);
    stepEnd = { to };
    const frame = (now) => {
      const k = Math.min(1, (now - t0) / ms), e = 1 - (1 - k) * (1 - k);
      if (k >= 1) return endStep(true);
      setSteps([...(from ? [[from.s, top(from) * (1 - e)]] : []), ...(to ? [[to.s, top(to) * e]] : [])]);
      stepFrame = requestAnimationFrame(frame);
    };
    frame(t0);
    // (Should the page not be drawing, the inks still end where they should.)
    stepTimer = setTimeout(() => endStep(true), ms + 120);
  }
  /** The inks: the selected text and the sentence under the pointer keep theirs, the rest pales. */
  function paint() { paintInks(); drawHover(); }
  function paintInks() {
    const pale = !!(sel || hover), leaving = wasPale && !pale, stayed = wasPale && pale;
    wasPale = pale;
    flow.classList.toggle("pale", pale);
    if (!inks) return;
    clearTimeout(inkTimer);
    // The pointer has left the text (or the selection was let go): the rest of the text comes
    // back softly (a transition, in the styles), and what had its ink keeps it meanwhile, so
    // nothing dips on the way.
    endStep(true);
    if (leaving && HOVER.out > 0 && !UNDERLINE && CSS.highlights.has("over") + CSS.highlights.has("held") + CSS.highlights.has("near") > 0) {
      shown = null;
      inkTimer = setTimeout(() => INKS.forEach((n) => CSS.highlights.delete(n)), HOVER.out + 40);
      return;
    }
    const over = hover && !(sel && hover.start >= sel.start && hover.end <= sel.end) ? hover : null;
    INKS.forEach((n) => CSS.highlights.delete(n));
    const before = shown;
    shown = over ? { s: over, near: !!sel } : null;
    // The pointer has gone to another sentence (the text was pale already and stays so): the
    // ink is handed over softly, and the sentence come to gets its own ink at the end of that.
    const b0 = before && !(sel && before.s.start >= sel.start && before.s.end <= sel.end) ? before : null;
    const handing = stayed && HOVER.step > 0 && !UNDERLINE && (before && before.s) !== over && (b0 || shown);
    if (sel) CSS.highlights.set("held", new Highlight(rangeOf(sel.start, sel.end)));
    // With something selected, the sentence under the pointer shows a little less than it.
    if (handing) return stepInk(b0, shown);
    if (over) CSS.highlights.set(sel ? "near" : "over", new Highlight(rangeOf(over.start, over.end)));
  }

  /** The lines of a stretch of the text, as boxes a line tall, in the page's own measure. */
  function linesOf(start, end) {
    const line = parseFloat(getComputedStyle(flow).lineHeight);
    // (The shapes' own place: it moves with the text while a page is being turned.)
    const pr = selBack.getBoundingClientRect(), vr = viewport.getBoundingClientRect();
    const rects = [];
    let total = 0, cap = null;
    for (const n of textNodes()) {
      const len = n.data.length, from = Math.max(start, total), to = Math.min(end, total + len);
      total += len;
      if (total <= start) continue;
      if (total - len >= end) break;
      if (to <= from) continue;
      // The decorative letter has no line of its own: the lines beside it reach out over it (below).
      const capEl = n.parentElement.closest(".dropcap");
      if (capEl) { cap = capEl.getBoundingClientRect(); continue; }
      const r = document.createRange();
      r.setStart(n, from - (total - len)); r.setEnd(n, to - (total - len));
      for (const b of r.getClientRects()) if (b.width > 0.5) rects.push(b);
    }
    const lines = [];
    for (const b of rects) {
      const mid = b.top + b.height / 2;
      // Only what shows: in pages, the text of other pages lies to the side, out of view.
      if (b.right < vr.left + 1 || b.left > vr.right - 1 || mid < vr.top || mid > vr.bottom) continue;
      const on = lines.find((l) => Math.abs(l.mid - mid) < line / 2 && b.left < l.right + line * 2 && b.right > l.left - line * 2);
      if (on) { on.left = Math.min(on.left, b.left); on.right = Math.max(on.right, b.right); }
      else lines.push({ mid, left: b.left, right: b.right });
    }
    if (cap) for (const l of lines) if (l.mid > cap.top && l.mid < cap.bottom && l.left >= cap.left && l.left < cap.right + line) l.left = cap.left;
    // The lines stay in the order of the text (a second column's come after the first's).
    return lines.map((l) => ({ top: l.mid - line / 2 - pr.top, left: l.left - pr.left, right: l.right - pr.left, line }));
  }

  // The shapes behind the text (the selection's, a highlight's, and the light one under the
  // pointer) are all the one box (Figma, 2428:3810): on each line, 4 wider than the words either
  // side and 2 short of the line at its top and its foot (28 of 32). The selection's and the
  // highlights' corners are square (Figma, Frame 66 as it is now); the pointer's are 2 round.
  const PAD = 4, INSET = 2, ROUND = 2;
  const SVG_NS = "http://www.w3.org/2000/svg";
  const shapes = document.createElementNS(SVG_NS, "svg");
  shapes.setAttribute("class", "sel-shapes");
  selBack.append(shapes);
  function addShape(lines, className, colour, into = shapes, round = 0) {
    for (const l of lines) {
      const box = document.createElementNS(SVG_NS, "rect");
      const at = { x: l.left - PAD, y: l.top + INSET, width: l.right - l.left + 2 * PAD, height: l.line - 2 * INSET, rx: round };
      for (const k in at) box.setAttribute(k, at[k]);
      if (className) box.setAttribute("class", className);
      if (colour) box.dataset.c = colour;
      into.append(box);
    }
  }

  // The light shape behind the sentence under the pointer: the ink at 5%. It goes softly when the
  // pointer leaves the text.
  const hoverShapes = document.createElementNS(SVG_NS, "svg");
  hoverShapes.setAttribute("class", "sel-shapes hover-shapes");
  selBack.prepend(hoverShapes);
  function drawHover() {
    if (HOVER_AS !== "light") return;
    const over = hover && !dragging && !(sel && hover.start >= sel.start && hover.end <= sel.end) ? hover : null;
    hoverShapes.classList.toggle("on", !!over);
    if (!over) return;   // (the last shape stays while it fades)
    hoverShapes.textContent = "";
    addShape(linesOf(over.start, over.end), "", "", hoverShapes, ROUND);
  }

  let selBoxes = [];       // the selection's lines, as last drawn
  /** Draws the shapes behind the text (the selection's, and the highlights' while they show),
      and places the two handles and the bar. */
  function drawSelection() {
    drawSelectionOnly();
    placeFloatie();
  }
  /** The floatie's face and height (Figma, Frames 66 and 71). At rest it is at the window's
      middle. With something selected it shows the pen and its colours, and the pen (32 down the
      first pill) is level with the middle of the selection's first line. */
  function placeFloatie() {
    // (In the sheets view what can be done with a selection is in the pop-up over it, below: the
    // floatie stays as it is at rest, where it is.)
    const on = !!sel && !SHEETS;
    floatie.classList.toggle("selecting", on);
    floatie.querySelectorAll(".face-rest").forEach((f) => { f.inert = on; });
    floatie.querySelectorAll(".face-sel").forEach((f) => { f.inert = !on; });
    const H = innerHeight, tall = on ? 176 + 12 + 60 : 208;
    let top = (H - tall) / 2;
    // With something selected: its first colour (74 down: 20, the pen's 24, 20, half its own 20)
    // is level with the selection's first line, but it keeps 48 inside the plate's top and its
    // foot (Figma, Frames 73 and 74, 2472:4845 and 2472:4948).
    if (on && selBoxes.length) top = page.getBoundingClientRect().top + selBoxes[0].top + selBoxes[0].line / 2 - 74;
    // (Sheets have no plate: the window's own top and foot.)
    const pl = SHEETS ? { top: 0, bottom: H } : plateEl.getBoundingClientRect();
    const lo = Math.max(16, pl.top + 48), hi = Math.max(lo, Math.min(H - 16, pl.bottom - 48) - tall);
    floatie.style.top = Math.round(Math.max(lo, Math.min(hi, top))) + "px";
    const h = on && sel.hlId && state.highlights.find((x) => x.id === sel.hlId);
    floatie.querySelectorAll(".swatch").forEach((b) => b.setAttribute("aria-checked", String(!!h && b.dataset.c === (h.color || "sand"))));
    // The glass under the pills follows them.
    dispatchEvent(new Event("reader:floatie"));
    placePopup();
  }
  function drawSelectionOnly() {
    drawHover();
    root.classList.toggle("adjusting-sel", !!dragging);
    root.classList.toggle("marking", !!sel || (FLOATIE && showsMarks()));
    shapes.textContent = "";
    const lines = sel ? linesOf(sel.start, sel.end) : [];
    selBoxes = lines;
    if (lines.length) addShape(lines, "sel-shape");
    // A highlight lies over the selection's white, so a selected one keeps its colour.
    // (And one whose handle is being moved follows it at once, not only when it is let go.)
    if (showsMarks()) for (const h of state.highlights) {
      const at = sel && sel.hlId === h.id ? sel : h;
      addShape(linesOf(at.start, at.end), "hl-shape", h.color || "sand");
    }
    if (!lines.length) { selUI.hidden = true; showControls(false); return; }
    // The handles (Figma, Groups 13 and 14, 2449:4217 and 2449:4218): a line 1 thick down each
    // end of the shape and a flag on it: at the start the line is the shape's first column, 12
    // above it to 1 below, its flag above; at the end it is 1 clear of the shape, 1 above it to
    // 12 below, its flag below.
    const first = lines[0], last = lines[lines.length - 1];
    const boxH = first.line - 2 * INSET;
    Object.assign(handleStart.style, { left: first.left - PAD - 11 + "px", top: first.top + INSET - 20 + "px", height: boxH + 21 + "px" });
    Object.assign(handleEnd.style, { left: last.right + PAD + 1 + "px", top: last.top + INSET - 1 + "px", height: boxH + 21 + "px" });
    // An end that is on another page has no handle here: it is moved from its own page.
    const vr = viewport.getBoundingClientRect();
    const shows = (i) => { const b = letterBox(i); return !!b && b.right > vr.left && b.left < vr.right && b.bottom > vr.top && b.top < vr.bottom; };
    handleStart.style.visibility = shows(sel.start) ? "" : "hidden";
    handleEnd.style.visibility = shows(sel.end - 1) ? "" : "hidden";
    selUI.hidden = false;
    selUI.classList.toggle("adjusting", !!dragging);
    // The bar: 8 under the shape's last box, its right end 6 short of that box's, but never
    // starting to the left of that box (a single word: the bar starts where the word does); above
    // the shape where there is no room below.
    const bw = selBar.offsetWidth, bh = selBar.offsetHeight, pw = page.clientWidth;
    const left = Math.max(16, Math.min(pw - bw - 16, Math.max(last.left - PAD, last.right + PAD - 6 - bw)));
    const pr = page.getBoundingClientRect();
    const foot = Math.max(...lines.map((l) => l.top + l.line)), head = Math.min(...lines.map((l) => l.top));
    let top = foot - INSET + 8;
    const floor = Math.min(page.clientHeight, innerHeight - pr.top) - 16;
    if (top + bh > floor && head + INSET - 8 - bh > 0) top = head + INSET - 8 - bh;
    Object.assign(selBar.style, { left: Math.round(left) + "px", top: Math.round(top) + "px" });
    checkHover();
  }

  // The handles and the bar show only while the pointer is on the selected text, or on them. They
  // stay a moment after it leaves, long enough to cross the gap to the bar.
  let pointer = null, hideTimer = 0;
  function showControls(on) {
    clearTimeout(hideTimer); hideTimer = 0;
    selUI.classList.toggle("shown", on);
    // Unseen, the bar is out of the keyboard's reach too. (The handles always show.)
    selBar.inert = !on;
  }
  function overSelection(x, y) {
    const pr = page.getBoundingClientRect(), px = x - pr.left, py = y - pr.top;
    if (selBoxes.some((l) => px >= l.left - PAD - 2 && px <= l.right + PAD + 2 && py >= l.top - 1 && py <= l.top + l.line + 1)) return true;
    // The controls count only once they show: where they would be is other text.
    if (!selUI.classList.contains("shown")) return false;
    return [selBar, handleStart, handleEnd].some((el) => {
      const r = el.getBoundingClientRect();
      return x >= r.left - 12 && x <= r.right + 12 && y >= r.top - 12 && y <= r.bottom + 12;
    });
  }
  function checkHover() {
    if (!sel || selUI.hidden) return;
    if (dragging || (pointer && overSelection(pointer[0], pointer[1]))) return showControls(true);
    if (selUI.classList.contains("shown") && !hideTimer) hideTimer = setTimeout(() => showControls(false), 260);
  }
  ["pointermove", "pointerdown"].forEach((n) => addEventListener(n, (e) => { pointer = [e.clientX, e.clientY]; checkHover(); }, true));
  // (A finger "leaves" as it lifts; only a mouse going out of the window counts.)
  document.documentElement.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") { pointer = null; checkHover(); } });

  // Highlights show while the pen is in hand; going back to the pointer puts them away. With the
  // pointer, one that has just been made (a colour picked for a selection) shows them until a
  // click away from the text (`marking`).
  let marking = false;
  let tool = "pointer", penColour = "sand";
  // Night and Dusk have no floatie to put them away with, so there they always show.
  const showsMarks = () => tool === "pen" || marking || state.theme !== "window";
  function setMarking(on) {
    if (marking === on) return;
    marking = on;
    // A selected highlight goes with the rest.
    if (!showsMarks() && sel && sel.hlId) sel = null;
    paint(); drawSelection();
  }

  function select(start, end, hlId) {
    sel = { start, end, hlId: hlId || null };
    paint(); drawSelection();
  }
  function clearSelection() {
    if (!sel && !hover) return;
    sel = null; hover = null; dragging = null;
    paint(); drawSelection();
  }

  // Over the text: the sentence under the pointer.
  flow.addEventListener("pointermove", (e) => {
    if (dragging || sweep || tool === "type") return;
    const at = offsetAt(e.clientX, e.clientY);
    let s = at < 0 ? null : within(sentences, at);
    // Between paragraphs, and anywhere else in the text that is not a sentence, the last
    // sentence stays: only the title, or leaving the text, lets it go.
    if (!s && hover && !(e.target.closest && e.target.closest("header"))) s = hover;
    if (s !== hover) { hover = s; paint(); }
  });
  flow.addEventListener("pointerleave", () => { if (hover) { hover = null; paint(); } });
  // A press in the text is a click on a sentence, not the start of the browser's own selection.
  // (With Type in hand it is the caret's, as in any text.)
  flow.addEventListener("mousedown", (e) => { if (e.button === 0 && !editing) e.preventDefault(); });
  // Press, hold and move: the selection runs from the sentence pressed to the one under the
  // pointer, whole sentences, either way. (It starts once the pointer has moved 4; less is a click.)
  let sweep = null, swept = false;
  try { penColour = localStorage.getItem("reader.pen") || "sand"; } catch {}
  /** With the pen in hand, what has just been selected is highlighted. */
  const penMark = () => { if (tool === "pen" && sel && !sel.hlId) colour(penColour); };
  flow.addEventListener("pointerdown", (e) => {
    swept = false;
    if (e.button !== 0 || !e.isPrimary || tool === "type") return;
    const at = offsetAt(e.clientX, e.clientY);
    const from = at < 0 ? null : within(sentences, at);
    if (!from) return;
    const x0 = e.clientX, y0 = e.clientY;
    let last = null;
    const move = (ev) => {
      if (!sweep) {
        if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return;
        sweep = from; hover = null; root.classList.add("sweeping");
      }
      const to = offsetAt(ev.clientX, ev.clientY);
      const s = (to < 0 ? null : within(sentences, to)) || last || from;
      if (s === last) return;
      last = s;
      select(Math.min(from.start, s.start), Math.max(from.end, s.end));
    };
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
      if (sweep) { sweep = null; swept = true; root.classList.remove("sweeping"); paint(); drawSelection(); penMark(); }
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  });
  flow.addEventListener("click", (e) => {
    if (swept) { swept = false; return; }
    if (tool === "type") return;
    const at = offsetAt(e.clientX, e.clientY);
    if (at < 0) { clearSelection(); setMarking(false); return; }
    if (sel && at >= sel.start && at < sel.end) return;
    // A highlight (while they show) is taken whole, a sentence otherwise.
    const h = showsMarks() ? state.highlights.find((x) => at >= x.start && at < x.end) : null;
    const s = h || within(sentences, at);
    if (s) { select(s.start, s.end, h && h.id); penMark(); } else clearSelection();
  });
  // (The press, not the mouse's own event: the progress bar keeps that one to itself.)
  document.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".flow, .sel-ui, .floatie, .popup, .comfort, .corner, .progress")) return;
    clearSelection(); setMarking(false);
  });

  /** Moves one end of the selection to a word's edge; there is always a word left. */
  function setEdge(which, wordIndex) {
    if (!sel || wordIndex < 0) return;
    const firstWord = wordAt(sel.start), lastWord = wordAt(sel.end - 1);
    const next = which === "start"
      ? { start: wordList[Math.max(0, Math.min(wordIndex, lastWord))].start, end: sel.end }
      : { start: sel.start, end: wordList[Math.min(wordList.length - 1, Math.max(wordIndex, firstWord))].end };
    if (next.start === sel.start && next.end === sel.end) return;
    sel.start = next.start; sel.end = next.end;
    paint(); drawSelection();
  }
  /** A handle being moved: the selection runs between the end that is not held (`anchor`) and
      the place under the pointer, whichever side of it that is, so a handle taken across the
      other end carries on from there and the two change places. By the word, or by the letter. */
  function dragTo(anchor, at, letters, x, y) {
    if (!sel) return;
    let start, end;
    if (letters) {
      if (at === anchor) return;
      [start, end] = at < anchor ? [at, anchor] : [anchor, at];
    } else {
      // By the word: the edge goes to the side of the word the pointer is on, left of the word's
      // middle to its start, right of it to its end. So a word is taken in, or let go, as the
      // pointer passes its middle, not only once it has passed the whole word.
      const w = wordList[wordAt(at)];
      if (!w) return;
      const boxes = [...rangeOf(w.start, w.end).getClientRects()].filter((b) => b.width > 0.5);
      // (A word broken over two lines: the part on the pointer's line.)
      const off = (b) => Math.abs(b.top + b.height / 2 - y);
      const near = boxes.reduce((a, b) => (off(b) < off(a) ? b : a), boxes[0]);
      const part = boxes.filter((b) => near && Math.abs(off(b) - off(near)) < near.height / 2);
      const mid = part.length ? (Math.min(...part.map((b) => b.left)) + Math.max(...part.map((b) => b.right))) / 2 : x;
      const edge = x < mid ? w.start : w.end;
      if (edge === anchor) return;
      [start, end] = edge < anchor ? [edge, anchor] : [anchor, edge];
    }
    // (No space left at either end, as where the selection now starts after its old end.)
    const text = textBetween(start, end);
    start += text.length - text.trimStart().length;
    end -= text.length - text.trimEnd().length;
    if (end <= start || (start === sel.start && end === sel.end)) return;
    sel.start = start; sel.end = end;
    paint(); drawSelection();
  }
  /** A highlight is kept where its selection is once the handle is let go. */
  function settleHighlight() {
    const h = sel && sel.hlId && state.highlights.find((x) => x.id === sel.hlId);
    if (!h || (h.start === sel.start && h.end === sel.end)) return;
    h.start = sel.start; h.end = sel.end;
    saveHighlights();
    applyHighlights();
  }
  // The handles: held and moved, they take the selection to the word under them.
  [[handleStart, "start"], [handleEnd, "end"]].forEach(([el, which]) => {
    el.addEventListener("pointerdown", (e) => {
      if (!sel) return;
      e.preventDefault();
      // The handle hangs under its line: the place it points at is the line's middle, at the text's edge.
      // (The letter's own box: where a paragraph starts, the place before its first letter is
      // also the end of the paragraph above, and that is not the one meant.)
      const letter = which === "start" ? sel.start : sel.end - 1;
      const edge = letterBox(letter) || rectAt(letter);
      // (A little inside the letter, not on its very edge: the edge is as near the letter beside it,
      // and a press that does not move must not change anything.)
      const inside = edge ? Math.min(2, edge.width / 2) : 0;
      const grip = edge ? [(which === "start" ? edge.left + inside : edge.right - inside) - e.clientX, edge.top + edge.height / 2 - e.clientY] : [0, 0];
      // Up and down, the line is the one the pointer itself is on, so the selection goes to the
      // next line only when the pointer does. The flag hangs outside its own line, though: from
      // where it was pressed to the far side of its line, it is still that line (and 6 further, so a small slip of the hand does not jump a line).
      const lineH = parseFloat(getComputedStyle(flow).lineHeight) || 32;
      const home = edge ? { mid: edge.top + edge.height / 2, from: Math.min(e.clientY - 6, edge.top + edge.height / 2 - lineH / 2), to: Math.max(e.clientY + 6, edge.top + edge.height / 2 + lineH / 2) } : null;
      dragging = which; hover = null;
      // The end that is not held stays where it is; the held one may cross it.
      const anchor = which === "start" ? sel.end : sel.start;
      drawSelection();
      const move = (ev) => {
        // The pointer may be off the text (in the page's margins, off the page, between two
        // paragraphs): the place meant is the nearest in the text that shows.
        const vr = viewport.getBoundingClientRect(), line = parseFloat(getComputedStyle(flow).lineHeight) || 32;
        const x = Math.max(vr.left + 2, Math.min(vr.right - 2, ev.clientX + grip[0]));
        const py = !home ? ev.clientY + grip[1] : ev.clientY >= home.from && ev.clientY <= home.to ? home.mid : ev.clientY;
        let y = Math.max(vr.top + 2, Math.min(vr.bottom - 2, py)), at = offsetAt(x, y);
        for (let d = line / 2; at < 0 && d <= line * 3; d += line / 2) {
          for (const yy of [y - d, y + d]) {
            if (at < 0 && yy > vr.top && yy < vr.bottom && (at = offsetAt(x, yy)) >= 0) y = yy;
          }
        }
        if (at < 0) return;
        // The place found is the gap between two letters nearest the pointer. With Command held
        // (Alt, on Windows), a letter at a time: that gap is the edge. By the word, it is the
        // word of the letter the pointer is on.
        const letters = ev.metaKey || ev.altKey;
        dragTo(anchor, letters ? at : letterNear(at, x, y), letters, x, y);
      };
      const up = () => {
        removeEventListener("pointermove", move); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
        dragging = null;
        settleHighlight(); paint(); drawSelection();
      };
      addEventListener("pointermove", move); addEventListener("pointerup", up); addEventListener("pointercancel", up);
    });
  });
  // The keys: Shift with left or right moves the end a word; with Option as well, the start.
  // Command-C copies what is selected.
  addEventListener("keydown", (e) => {
    if (!sel) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
      navigator.clipboard.writeText(textBetween(sel.start, sel.end)).catch(() => {});
      e.preventDefault();
    } else if (e.shiftKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      e.preventDefault();
      const by = e.key === "ArrowRight" ? 1 : -1;
      if (e.altKey) setEdge("start", wordAt(sel.start) + by); else setEdge("end", wordAt(sel.end - 1) + by);
      settleHighlight();
    }
  });

  /** Highlights the selection in a colour ("" takes the highlight away). */
  function colour(c) {
    if (!sel) return;
    if (c) { penColour = c; try { localStorage.setItem("reader.pen", c); } catch {} }
    const h = sel.hlId && state.highlights.find((x) => x.id === sel.hlId);
    if (!c) {
      if (h) removeHighlight(h.id);
      sel.hlId = null;
    } else {
      // What is made is shown.
      setMarking(true);
      if (h) { h.color = c; h.start = sel.start; h.end = sel.end; saveHighlights(); applyHighlights(); }
      else {
        const made = addHighlight(sel.start, sel.end, c);
        sel = { start: made.start, end: made.end, hlId: made.id };
      }
    }
    paint(); drawSelection();
  }
  selUI.addEventListener("mousedown", (e) => e.preventDefault());
  // The floatie is a little alive, and no more than that: a pill the pointer comes onto grows 1.75%
  // quickly (120 ms) with a tiny bounce, in place, and goes back as quickly when the pointer
  // leaves. It does not move or tilt. (The glass under the pill follows it, glass.js.) Not where
  // less motion is asked for.
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.querySelectorAll(".floatie-pill").forEach((el) => {
      el.addEventListener("pointerenter", (e) => {
        if (e.pointerType !== "mouse") return;
        el.style.transition = "height 320ms cubic-bezier(.22, 1, .36, 1), transform 120ms cubic-bezier(.34, 1.4, .64, 1)";
        el.style.transform = "scale(1.0175)";
        dispatchEvent(new Event("reader:floatie"));
      });
      el.addEventListener("pointerleave", () => {
        el.style.transition = "height 320ms cubic-bezier(.22, 1, .36, 1), transform 120ms ease-out";
        el.style.transform = "";
        dispatchEvent(new Event("reader:floatie"));
      });
    });
  }
  // (The bar's two pills, "Add a note" and "Crystal Ball", are drawn, not built yet.)
  // The floatie. At rest: the tool in hand. The pointer selects; the pen highlights what is
  // selected at once, in the colour last used. With something selected: a colour highlights it (or
  // changes its colour), and the bin takes the highlight away and lets the selection go.
  floatie.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.tool) setTool(b.dataset.tool);
    else if (b.classList.contains("swatch")) colour(b.dataset.c);
    else if (b.classList.contains("floatie-delete") && sel) {
      if (sel.hlId) removeHighlight(sel.hlId);
      clearSelection();
    }
  });
  // The pop-up over a selection (Figma, "Reader / Highlight Pop-up", 2499:5225; the sheets view):
  // a black pill, 10 above the selection's first line (below its last where there is no room
  // above). What is in it is this list, in order, and nothing else: to add, remove or reorder,
  // change the list. A colour highlights the selection, or changes the highlight's colour; the
  // colour it already has takes the highlight away. An action with nothing in POPUP_DO is drawn
  // and does nothing yet.
  const POPUP = [
    { colours: ["amber", "coral", "mint", "sky", "lilac"] },
    { divider: true },
    { id: "note", label: "Save as note", icon: "note" },
    { id: "voice", label: "Talk to AI", icon: "microphone" },
  ];
  const POPUP_DO = {};   // id: (sel) => { ... }
  const popup = Object.assign(document.createElement("div"), { className: "popup" });
  popup.setAttribute("role", "toolbar");
  popup.setAttribute("aria-label", "Selection");
  for (const item of POPUP) {
    if (item.divider) popup.append(Object.assign(document.createElement("span"), { className: "popup-divider" }));
    else if (item.colours) {
      const group = Object.assign(document.createElement("div"), { className: "popup-colours" });
      group.setAttribute("role", "radiogroup");
      group.setAttribute("aria-label", "Highlight colour");
      for (const c of item.colours) {
        const b = Object.assign(document.createElement("button"), { type: "button", className: "popup-colour" });
        b.dataset.c = c;
        b.setAttribute("role", "radio");
        b.setAttribute("aria-label", c[0].toUpperCase() + c.slice(1));
        b.append(Object.assign(document.createElement("img"), { src: `media/popup/${c}.svg`, alt: "", width: 28, height: 30, draggable: false }));
        group.append(b);
      }
      popup.append(group);
    } else {
      const b = Object.assign(document.createElement("button"), { type: "button", className: "popup-action" });
      b.dataset.id = item.id;
      b.setAttribute("aria-label", item.label);
      b.title = item.label + (POPUP_DO[item.id] ? "" : " (not yet)");
      b.append(Object.assign(document.createElement("img"), { src: `media/popup/${item.icon}.svg`, alt: "", width: 16, height: 16, draggable: false }));
      popup.append(b);
    }
  }
  if (SHEETS) stage.after(popup);
  // (A press on it does not let the selection go.)
  popup.addEventListener("mousedown", (e) => e.preventDefault());
  popup.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b || !sel) return;
    if (b.dataset.c) {
      const h = sel.hlId && state.highlights.find((x) => x.id === sel.hlId);
      colour(h && h.color === b.dataset.c ? "" : b.dataset.c);
    } else if (POPUP_DO[b.dataset.id]) POPUP_DO[b.dataset.id](sel);
  });
  function placePopup() {
    if (!SHEETS) return;
    const show = !!sel && !dragging && selBoxes.length > 0 && tool !== "type";
    popup.classList.toggle("on", show);
    popup.inert = !show;
    if (!show) return;
    const h = sel.hlId && state.highlights.find((x) => x.id === sel.hlId);
    popup.querySelectorAll(".popup-colour").forEach((b) => b.setAttribute("aria-checked", String(!!h && b.dataset.c === h.color)));
    const pr = selBack.getBoundingClientRect(), first = selBoxes[0], last = selBoxes[selBoxes.length - 1];
    const w = popup.offsetWidth, tall = popup.offsetHeight, GAP = 10;
    let top = pr.top + first.top - GAP - tall;
    if (top < 12) top = Math.min(innerHeight - 12 - tall, Math.max(12, pr.top + last.top + last.line + GAP));
    const mid = pr.left + (first.left + first.right) / 2;
    popup.style.left = Math.round(Math.max(12, Math.min(innerWidth - 12 - w, mid - w / 2))) + "px";
    popup.style.top = Math.round(top) + "px";
  }

  /** Takes a tool in hand (the floatie's buttons, and the keys C, T and H). */
  function setTool(name) {
    if (name === tool) return;
    tool = name;
    floatie.querySelectorAll(".floatie-tool").forEach((t) => t.setAttribute("aria-pressed", String(t.dataset.tool === tool)));
    root.classList.toggle("tool-pen", tool === "pen");
    root.classList.toggle("tool-type", tool === "type");
    // Back to the pointer: the highlights go, and a selected one with them. Type lets any selection go.
    marking = false;
    if (tool === "type") { sel = null; hover = null; dragging = null; }
    else if (!showsMarks() && sel && sel.hlId) sel = null;
    setEditing(tool === "type" && SHEETS);
    paint(); drawSelection();
  }

  // ---- Type: the text is edited in place (the sheets view) ---------------------------------------
  // With Type in hand the text takes a caret and is typed into like any text. Nothing the browser
  // would do to the page is let through: every change it asks for (a letter, a deletion, a new
  // paragraph, a paste, a correction) is made here, to the piece itself (its title and its
  // paragraphs, as plain text), and the page is drawn again from that, the caret put back. So the
  // page never holds anything the piece does not. Highlights, the bookmark and the place being
  // read keep to their words as the text before them grows or shrinks. What is changed is kept
  // in this browser (reader.text.<piece>).
  let editing = false;
  const typing = () => editing && document.activeElement === flow;
  const blocks = () => [piece.title, ...piece.paragraphs];            // 0 is the title
  const blockEls = () => [flow.querySelector("h1"), ...flow.querySelectorAll("p")];
  function setEditing(on) {
    if (on === editing) return;
    editing = on;
    if (on) { flow.contentEditable = "true"; flow.spellcheck = false; return; }
    flow.removeAttribute("contenteditable");
    flow.blur();
    // Paragraphs left empty go.
    if (piece.paragraphs.some((p) => !p.trim()) && piece.paragraphs.some((p) => p.trim())) {
      const B = blocks();
      for (let i = B.length - 1; i > 0; i--) if (!B[i].trim()) { moveMarks(placeOf({ b: i, o: 0 }, B), placeOf({ b: i, o: B[i].length }, B), 0); B.splice(i, 1); }
      commit(B, null);
    }
    undone.length = redone.length = 0;
  }
  /** A place in the page as a block and a count of characters into it. */
  function locate(node, offset) {
    const els = blockEls(), B = blocks();
    const el = (node.nodeType === 3 ? node.parentElement : node).closest("p, h1");
    if (el && flow.contains(el) && els.includes(el)) {
      const r = document.createRange();
      r.selectNodeContents(el);
      try { r.setEnd(node, offset); } catch { return { b: els.indexOf(el), o: 0 }; }
      const b = els.indexOf(el);
      return { b, o: Math.min(r.toString().length, B[b].length) };
    }
    // Between blocks: the start of the next one, or the end of the text.
    const r = document.createRange();
    try { r.setStart(node, offset); } catch { return { b: B.length - 1, o: B[B.length - 1].length }; }
    r.collapse(true);
    const b = els.findIndex((x) => r.comparePoint(x, 0) >= 0);
    return b < 0 ? { b: B.length - 1, o: B[B.length - 1].length } : { b, o: 0 };
  }
  /** The same place as a count over the whole text (what highlights and the bookmark are kept as). */
  const placeOf = (at, B) => B.slice(0, at.b).reduce((n, t) => n + t.length, 0) + at.o;
  function setCaret(at) {
    const el = blockEls()[at.b];
    if (!el) return;
    const r = document.createRange();
    let left = at.o, put = false;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      if (left <= n.data.length) { r.setStart(n, left); put = true; break; }
      left -= n.data.length;
    }
    if (!put) r.setStart(el, 0);
    r.collapse(true);
    const s = getSelection();
    s.removeAllRanges(); s.addRange(r);
    // The caret stays in the window.
    const box = r.getClientRects()[0] || el.getBoundingClientRect();
    if (box.bottom > innerHeight - 64) scrollTo(stage.scrollTop + box.bottom - (innerHeight - 160), false);
    else if (box.top < 64) scrollTo(stage.scrollTop + box.top - 160, false);
  }
  /** The text from `from` to `to` (places over the whole text) has become `n` characters: what
      was marked after it moves by the difference, what was marked inside it closes up. */
  function moveMarks(from, to, n) {
    const d = n - (to - from);
    if (!d && from === to) return;
    const start = (x) => (x < from ? x : x >= to ? x + d : from + n);
    const end = (x) => (x <= from ? x : x >= to ? x + d : from);
    state.highlights = state.highlights.map((h) => ({ ...h, start: start(h.start), end: end(h.end) })).filter((h) => h.end > h.start);
    if (state.bookmark !== null) state.bookmark = start(state.bookmark);
    state.position = start(state.position);
  }
  // What can be taken back: the piece, its marks and the caret, as they were before each change
  // (a run of typing counts as one).
  const undone = [], redone = [];
  let lastKind = "", lastAt = 0;
  const snapshot = (caret) => ({ B: blocks(), hl: state.highlights.map((h) => ({ ...h })), bookmark: state.bookmark, caret });
  function remember(kind, caret) {
    const now = Date.now(), run = kind === "insertText" && lastKind === kind && now - lastAt < 1200;
    lastKind = kind; lastAt = now;
    if (run) return;
    undone.push(snapshot(caret));
    if (undone.length > 300) undone.shift();
    redone.length = 0;
  }
  function restore(from, to) {
    const was = from.pop();
    if (!was) return;
    const s = getSelection();
    to.push(snapshot(s.rangeCount ? locate(s.anchorNode, s.anchorOffset) : null));
    state.highlights = was.hl; state.bookmark = was.bookmark;
    lastKind = "";
    commit(was.B, was.caret);
  }
  /** Makes the piece `B` (title, then paragraphs), keeps it, draws the page again and puts the caret at `caret`. */
  function commit(B, caret) {
    piece.title = B[0];
    piece.paragraphs = B.length > 1 ? B.slice(1) : [""];
    store.set("text." + pieceId, { title: piece.title, paragraphs: piece.paragraphs });
    store.set("hl." + pieceId, state.highlights);
    store.set("bookmark." + pieceId, state.bookmark);
    render();
    layout();
    if (caret && editing) setCaret(caret);
  }
  /** Puts `text` in place of what lies between two places. A line break in it starts a paragraph
      (as in pasted text); BREAK stands for a break inside the paragraph: the next line, no gap. */
  const BREAK = "\u2028";
  function edit(a, c, text, kind) {
    const B = blocks();
    if (a.b > c.b || (a.b === c.b && a.o > c.o)) [a, c] = [c, a];
    // The title is one block of its own: it does not run into the text, or break in two.
    if (a.b === 0 && c.b > 0) c = { b: 0, o: B[0].length };
    let parts = text.replace(/\r\n?/g, "\n").split(/\n+/);
    if (a.b === 0) parts = [parts.join(" ").replaceAll(BREAK, " ")];
    parts = parts.map((x) => x.replaceAll(BREAK, "\n"));
    if (parts.length === 1 && !parts[0] && a.b === c.b && a.o === c.o) return;
    remember(kind, a);
    const head = B[a.b].slice(0, a.o), tail = B[c.b].slice(c.o), last = parts[parts.length - 1];
    moveMarks(placeOf(a, B), placeOf(c, B), parts.join("").length);
    B.splice(a.b, c.b - a.b + 1, ...(parts.length === 1 ? [head + last + tail] : [head + parts[0], ...parts.slice(1, -1), last + tail]));
    commit(B, { b: a.b + parts.length - 1, o: (parts.length === 1 ? head.length : 0) + last.length });
  }
  flow.addEventListener("beforeinput", (e) => {
    if (!editing) return;
    // (Text being composed, as with an accent or an input method, is the browser's until it is done.)
    if (e.isComposing || e.inputType === "insertCompositionText") return;
    e.preventDefault();
    const t = e.inputType;
    if (t.startsWith("history") || t.startsWith("format")) return;
    const s = getSelection(), ranges = e.getTargetRanges ? e.getTargetRanges() : [];
    const r = ranges[0] || (s.rangeCount ? s.getRangeAt(0) : null);
    if (!r) return;
    let a = locate(r.startContainer, r.startOffset), c = locate(r.endContainer, r.endOffset);
    if (t.startsWith("delete")) {
      // Nothing selected and nothing named to delete: the letter before the caret, or after it;
      // at a paragraph's edge, the break (the two become one).
      if (a.b === c.b && a.o === c.o) {
        const B = blocks(), back = !t.includes("Forward");
        if (back && a.o > 0) a = { b: a.b, o: a.o - (/[\uDC00-\uDFFF]/.test(B[a.b][a.o - 1]) && a.o > 1 ? 2 : 1) };
        else if (back && a.b > 1) a = { b: a.b - 1, o: B[a.b - 1].length };
        else if (!back && c.o < B[c.b].length) c = { b: c.b, o: c.o + (/[\uD800-\uDBFF]/.test(B[c.b][c.o]) ? 2 : 1) };
        else if (!back && c.b > 0 && c.b < B.length - 1) c = { b: c.b + 1, o: 0 };
        else return;
      }
      return edit(a, c, "", t);
    }
    // (Return itself is taken at the key, below; this is for a break that comes another way.)
    if (t === "insertParagraph" || t === "insertLineBreak") return edit(a, c, BREAK, t);
    if (t.startsWith("insert")) {
      const text = e.data != null ? e.data : e.dataTransfer ? e.dataTransfer.getData("text/plain") : "";
      return edit(a, c, text, t);
    }
  });
  // Composed text is read back from the page once it is done.
  flow.addEventListener("compositionend", () => {
    if (!editing) return;
    const s = getSelection();
    if (!s.rangeCount) return;
    const el = (s.anchorNode.nodeType === 3 ? s.anchorNode.parentElement : s.anchorNode).closest("p, h1");
    const b = el ? blockEls().indexOf(el) : -1;
    if (b < 0) return;
    const B = blocks(), now = el.textContent;
    const upTo = document.createRange();
    upTo.selectNodeContents(el);
    upTo.setEnd(s.anchorNode, s.anchorOffset);
    remember("compose", { b, o: Math.min(B[b].length, upTo.toString().length) });
    moveMarks(placeOf({ b, o: 0 }, B), placeOf({ b, o: B[b].length }, B), now.length);
    B[b] = now;
    commit(B, { b, o: Math.min(now.length, upTo.toString().length) });
  });
  flow.addEventListener("keydown", (e) => {
    if (!editing) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) restore(redone, undone); else restore(undone, redone); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") { e.preventDefault(); restore(redone, undone); }
    else if (e.key === "Tab") e.preventDefault();
    // Return goes to the next line, inside the paragraph; with Command (or Control), it starts a
    // new paragraph, a line's gap below.
    else if (e.key === "Enter" && !e.isComposing) {
      e.preventDefault();
      const s = getSelection();
      if (!s.rangeCount) return;
      const r = s.getRangeAt(0), para = e.metaKey || e.ctrlKey;
      edit(locate(r.startContainer, r.startOffset), locate(r.endContainer, r.endOffset), para ? "\n" : BREAK, para ? "insertParagraph" : "insertLineBreak");
    }
    // Escape leaves the text (the tool stays in hand; C, H and T work again).
    else if (e.key === "Escape") { e.preventDefault(); flow.blur(); getSelection().removeAllRanges(); }
  });

  // The text moves under the selection when it is laid out again.
  addEventListener("reader:layout", () => { if (sel) paint(); drawSelection(); });

  // ---- Start -----------------------------------------------------------------------------------

  let resizeTimer = 0;
  addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    // (A size the reader did not choose follows the window.)
    resizeTimer = setTimeout(() => keepPlace(() => { if (!SHEETS && !sizeChosen()) state.sizeIndex = autoSize(); }), 80);
  });

  async function start() {
    applyTheme();
    render();
    try {
      await Promise.all([
        document.fonts.load("400 20px Ceramika"), document.fonts.load("700 64px Ceramika"),
        document.fonts.load("500 62px Ceramika"), document.fonts.load('400 14px "Geist Mono"'),
        document.fonts.load("500 20px Ceramika"), document.fonts.load('500 14px "Geist Mono"'),
      ]);
    } catch {}
    await document.fonts.ready;
    layout();
    countSpreads();
    goTo(state.position);
    applyScape();
    syncComfort();
    updateBookmark();
    // For checking: ?spread=2 opens that spread, ?hover=bookmark shows the bookmark.
    if (params.get("spread")) showSpread(Number(params.get("spread")) - 1, false);
    if (params.get("hover") === "bookmark") page.classList.add("near-right");
    if (params.get("hover") === "comfort") page.classList.add("near-left");
    document.body.dataset.ready = "1";
  }
  start();
})();
