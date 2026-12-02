// Estipro CRM: BDE training manual. Builds the deck from the demo screenshots in ./shots.
const path = require("path");
const fs = require("fs");
const pptxgen = require("pptxgenjs");
const sharp = require("sharp");
const SKILL = process.env.PPTX_SKILL;
const { applyTheme } = require(path.join(SKILL, "scripts", "apply_theme.js"));

const HERE = __dirname;
// DECK_SHOTS and DECK_IMG keep the working images outside the project if set.
const SHOTS = process.env.DECK_SHOTS || path.join(HERE, "shots");
const IMG = process.env.DECK_IMG || path.join(HERE, "img");
const OUT = process.argv[2] || path.join(HERE, "Estipro CRM BDE Training Manual.pptx");
const PROJECT = process.env.CRM_ROOT;
fs.mkdirSync(IMG, { recursive: true });

const THEME = {
  name: "Estipro CRM",
  headFontFace: "Calibri",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "13253A", lt1: "FFFFFF", dk2: "0A1F33", lt2: "F3F6FA",
    accent1: "FF8A1E", accent2: "1F6FD1", accent3: "17704A", accent4: "B3261E",
    accent5: "5B6B80", accent6: "D5DCE5", hlink: "1F6FD1", folHlink: "13304D",
  },
};
const HEX = { ink: "13253A", navy: "0A1F33", orange: "FF8A1E", muted: "5B6B80", rule: "D5DCE5", key: "9AA6B6", wash: "F3F6FA", red: "B3261E", green: "17704A", blue: "1F6FD1", ice: "C9D6E6", orangeTint: "FFF3E6", redTint: "FDECEA", greenTint: "E7F6EE", blueTint: "EAF2FD" };

// ---------- images ----------
const S = 2.618; // small review image (1100 wide) to 2x capture pixels
const crops = {
  "today-band": ["today", [190, 95, 1085, 177]],
  "today-queue": ["today", [190, 196, 836, 688]],
  "today-rail": ["today", [842, 196, 1085, 600]],
  "hours-chart": ["today-hours", [190, 194, 1085, 293]],
  "record-left": ["record-full", [188, 345, 416, 895]],
  "record-timeline": ["record-full", [424, 705, 822, 1120]],
  "record-right": ["record-full", [830, 345, 1083, 1005]],
};
const meta = {};
async function prep() {
  const jobs = [];
  for (const f of fs.readdirSync(SHOTS).filter((f) => f.endsWith(".png"))) {
    const name = f.slice(0, -4);
    jobs.push(save(name, sharp(path.join(SHOTS, f)), name === "dlg-new-prospect" || name === "dialer-convert" ? { left: 0, top: 0, width: 1020, height: 2024 } : null));
  }
  for (const [name, [src, [x0, y0, x1, y1]]] of Object.entries(crops)) {
    const r = { left: Math.round(x0 * S), top: Math.round(y0 * S), width: Math.round((x1 - x0) * S), height: Math.round((y1 - y0) * S) };
    jobs.push(save(name, sharp(path.join(SHOTS, src + ".png")), r));
  }
  for (const [name, file] of [["logo-primary", "estipro-logo-primary.svg"], ["logo-reverse", "estipro-logo-reverse.svg"]]) {
    const out = path.join(IMG, name + ".png");
    await sharp(path.join(PROJECT, "public", "brand", file), { density: 600 }).resize({ height: 240 }).png().toFile(out);
    const m = await sharp(out).metadata();
    meta[name] = { path: out, w: m.width, h: m.height };
  }
  for (const [name, dir] of [["sign-in", "stage-6d"], ["choose-password", "stage-6c"]]) {
    jobs.push(save(name, sharp(path.join(PROJECT, "design", "qa", dir, name + ".png")), { left: 300, top: 70, width: 680, height: 560 }));
  }
  await Promise.all(jobs);
}
async function save(name, img, region) {
  if (region) {
    const m = await img.metadata();
    region = { ...region };
    region.width = Math.min(region.width, m.width - region.left);
    region.height = Math.min(region.height, m.height - region.top);
    img = img.extract(region);
  }
  const out = path.join(IMG, name + ".jpg");
  let pipe = img;
  const m0 = region ? region : await sharp(path.join(SHOTS, name + ".png")).metadata();
  if ((m0.width || 0) > 2400) pipe = pipe.resize({ width: 2400 });
  await pipe.flatten({ background: "#ffffff" }).jpeg({ quality: 88, chromaSubsampling: "4:4:4" }).toFile(out);
  const m = await sharp(out).metadata();
  meta[name] = { path: out, w: m.width, h: m.height };
}

// ---------- deck ----------
async function build() {
  await prep();
  const pres = new pptxgen();
  pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
  pres.title = "Estipro CRM: BDE training manual";
  pres.author = "Estipro Global";
  pres.company = "Estipro Global, LLC";
  pres.subject = "How BDEs use Estipro CRM";
  pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
  const C = pres.SchemeColor;
  const W = 13.333, M = 0.6;

  pres.defineSlideMaster({
    title: "Title",
    background: { color: C.text2 },
    objects: [
      { image: { path: meta["logo-reverse"].path, x: M, y: 0.6, h: 0.55, w: 0.55 * meta["logo-reverse"].w / meta["logo-reverse"].h } },
      { placeholder: { options: { name: "title", type: "title", x: M, y: 2.35, w: 11.5, h: 1.4, fontSize: 54, bold: true, color: C.background1, valign: "bottom", align: "left", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: M, y: 3.9, w: 11.0, h: 1.0, fontSize: 24, color: C.accent1, valign: "top", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "foot", type: "body", x: M, y: 6.3, w: 11.0, h: 0.6, fontSize: 14, color: C.accent6, valign: "bottom", margin: 0 }, text: "" } },
    ],
  });
  pres.defineSlideMaster({
    title: "Section",
    background: { color: C.text2 },
    objects: [
      { placeholder: { options: { name: "num", type: "body", x: M, y: 1.7, w: 3.0, h: 1.6, fontSize: 96, bold: true, color: C.accent1, valign: "bottom", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "title", type: "title", x: M, y: 3.35, w: 11.5, h: 1.0, fontSize: 44, bold: true, color: C.background1, valign: "top", align: "left", margin: 0 }, text: "" } },
      { placeholder: { options: { name: "body", type: "body", x: M, y: 4.45, w: 10.5, h: 1.4, fontSize: 20, color: C.accent6, valign: "top", margin: 0 }, text: "" } },
    ],
    slideNumber: { x: 12.2, y: 6.95, w: 0.6, h: 0.3, fontSize: 10, color: C.accent6, align: "right" },
  });
  pres.defineSlideMaster({
    title: "Content",
    background: { color: C.background1 },
    margin: [0.4, 0.6, 0.7, 0.6],
    objects: [
      { placeholder: { options: { name: "title", type: "title", x: M, y: 0.35, w: 12.13, h: 0.75, fontSize: 30, bold: true, color: C.text1, valign: "middle", align: "left", margin: 0 }, text: "" } },
      { image: { path: meta["logo-primary"].path, x: M, y: 7.0, h: 0.22, w: 0.22 * meta["logo-primary"].w / meta["logo-primary"].h } },
      { text: { text: "Estipro CRM  |  BDE training manual", options: { x: 1.45, y: 6.97, w: 6, h: 0.28, fontSize: 10, color: C.accent5, margin: 0, valign: "middle" } } },
    ],
    slideNumber: { x: 12.13, y: 6.97, w: 0.6, h: 0.28, fontSize: 10, color: C.accent5, align: "right" },
  });

  // ---- helpers ----
  let section = "";
  const sec = (title) => { section = title; pres.addSection({ title }); };
  const content = (title) => {
    const s = pres.addSlide({ masterName: "Content", sectionTitle: section });
    s.addText(title, { placeholder: "title" });
    return s;
  };
  const divider = (num, title, body, notes) => {
    sec(title);
    const s = pres.addSlide({ masterName: "Section", sectionTitle: section });
    s.addText(num, { placeholder: "num" });
    s.addText(title, { placeholder: "title" });
    s.addText(body, { placeholder: "body" });
    s.addNotes(notes);
    return s;
  };
  const T = (s, text, o) => s.addText(text, { isTextBox: true, margin: 0, color: C.text1, fontSize: 14, valign: "top", ...o });
  function shot(s, name, x, y, maxW, maxH, { align = "left", valign = "top", frame = true } = {}) {
    const m = meta[name];
    if (!m) throw new Error("missing image " + name);
    let w = maxW, h = (maxW * m.h) / m.w;
    if (h > maxH) { h = maxH; w = (maxH * m.w) / m.h; }
    const bx = align === "center" ? x + (maxW - w) / 2 : align === "right" ? x + maxW - w : x;
    const by = valign === "middle" ? y + (maxH - h) / 2 : valign === "bottom" ? y + maxH - h : y;
    if (frame) s.addShape(pres.shapes.RECTANGLE, { x: bx, y: by, w, h, fill: { color: C.background1 }, line: { color: C.accent6, width: 0.75 }, shadow: { type: "outer", blur: 8, offset: 2, angle: 90, color: HEX.navy, opacity: 0.12 }, objectName: "Screen frame" });
    s.addImage({ path: m.path, x: bx, y: by, w, h, altText: "Screen: " + name.replace(/-/g, " "), objectName: "Screen " + name });
    if (frame) s.addShape(pres.shapes.RECTANGLE, { x: bx, y: by, w, h, fill: { type: "none" }, line: { color: C.accent6, width: 0.75 }, objectName: "Screen outline" });
    return { x: bx, y: by, w, h };
  }
  function pin(s, box, fx, fy, n) {
    const d = 0.36;
    s.addShape(pres.shapes.OVAL, { x: box.x + fx * box.w - d / 2, y: box.y + fy * box.h - d / 2, w: d, h: d, fill: { color: C.accent1 }, line: { color: C.background1, width: 1.5 }, shadow: { type: "outer", blur: 4, offset: 1, angle: 90, color: HEX.navy, opacity: 0.25 }, objectName: "Marker " + n });
    s.addText(String(n), { x: box.x + fx * box.w - d / 2, y: box.y + fy * box.h - d / 2, w: d, h: d, align: "center", valign: "middle", fontSize: 13, bold: true, color: C.background1, margin: 0, isTextBox: true });
  }
  function badge(s, x, y, n, { d = 0.36, fill = C.accent1, color = C.background1, size = 13 } = {}) {
    s.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: fill }, line: { type: "none" }, objectName: "Number " + n });
    s.addText(String(n), { x, y, w: d, h: d, align: "center", valign: "middle", fontSize: size, bold: true, color, margin: 0, isTextBox: true });
  }
  // Numbered legend that matches the markers on a screen.
  function legend(s, x, y, w, items, { gap = 0.12, title = 15, desc = 12.5, rowH } = {}) {
    let cy = y;
    items.forEach(([t, d], i) => {
      badge(s, x, cy + 0.02, i + 1, { d: 0.32, size: 12 });
      const h = rowH || (d ? 0.3 + Math.ceil((d.length * desc) / (w * 120)) * (desc / 72) * 1.25 : 0.36);
      s.addText([
        { text: t, options: { bold: true, fontSize: title, color: C.text1, breakLine: !!d } },
        ...(d ? [{ text: d, options: { fontSize: desc, color: C.accent5 } }] : []),
      ], { x: x + 0.45, y: cy, w: w - 0.45, h, margin: 0, valign: "top", isTextBox: true, paraSpaceAfter: 2 });
      cy += h + gap;
    });
    return cy;
  }
  function key(s, label, x, y, { h = 0.32, size = 12 } = {}) {
    const w = Math.max(0.34, 0.16 + 0.085 * label.length * (size / 12));
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.06, fill: { color: C.background1 }, line: { color: HEX.key, width: 1 }, shadow: { type: "outer", blur: 0, offset: 1.5, angle: 90, color: HEX.key, opacity: 0.6 }, objectName: "Key " + label });
    s.addText(label, { x, y, w, h, align: "center", valign: "middle", fontSize: size, bold: true, color: C.text1, margin: 0, isTextBox: true });
    return w;
  }
  function keys(s, list, x, y, opts = {}) {
    let cx = x;
    list.forEach((k, i) => {
      if (k === "then" || k === "or" || k === "to") {
        s.addText(k, { x: cx, y, w: 0.42, h: opts.h || 0.32, fontSize: 11, color: C.accent5, align: "center", valign: "middle", margin: 0, isTextBox: true });
        cx += 0.42;
        return;
      }
      cx += key(s, k, cx, y, opts) + 0.08;
    });
    return cx;
  }
  function card(s, x, y, w, h, { fill = C.background2, line } = {}) {
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: fill }, line: line ? { color: line, width: 1 } : { type: "none" }, objectName: "Card" });
  }
  function tip(s, x, y, w, h, label, text, { tone = "orange" } = {}) {
    const fill = tone === "orange" ? HEX.orangeTint : tone === "red" ? HEX.redTint : tone === "green" ? HEX.greenTint : HEX.blueTint;
    const ink = tone === "orange" ? "9E4A00" : tone === "red" ? HEX.red : tone === "green" ? HEX.green : HEX.blue;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: fill }, line: { type: "none" }, objectName: "Tip " + label });
    s.addText([
      { text: label + "  ", options: { bold: true, color: ink } },
      { text, options: { color: HEX.ink } },
    ], { x: x + 0.2, y, w: w - 0.4, h, fontSize: 14, valign: "middle", margin: 0, isTextBox: true });
  }
  function steps(s, x, y, w, list, { gap = 0.18, size = 15, sub = 12.5 } = {}) {
    let cy = y;
    list.forEach((it, i) => {
      const [t, d, k] = Array.isArray(it) ? it : [it];
      badge(s, x, cy, i + 1);
      const lines = Math.ceil((t.length * size) / (w * 125)) + (d ? Math.ceil((d.length * sub) / ((w - 0.5) * 125)) : 0);
      const h = Math.max(0.36, lines * (size / 72) * 1.3);
      s.addText([
        { text: t, options: { bold: true, fontSize: size, color: C.text1, breakLine: !!d } },
        ...(d ? [{ text: d, options: { fontSize: sub, color: C.accent5 } }] : []),
      ], { x: x + 0.5, y: cy - 0.01, w: w - 0.5, h, margin: 0, valign: "top", isTextBox: true });
      if (k) keys(s, k, x + w + 0.1, cy + 0.02);
      cy += h + gap;
    });
    return cy;
  }
  // A bulleted list. An item can be [bold lead, rest of the sentence].
  function bullets(s, list, o) {
    const runs = [];
    list.forEach((t, i) => {
      const last = i === list.length - 1;
      const para = { bullet: { indent: 16 }, paraSpaceAfter: 7 };
      if (Array.isArray(t)) {
        runs.push({ text: t[0] + " ", options: { ...para, bold: true } });
        runs.push({ text: t[1], options: { breakLine: !last } });
      } else runs.push({ text: t, options: { ...para, breakLine: !last } });
    });
    s.addText(runs, { isTextBox: true, margin: 0, fontSize: 15, color: C.text1, valign: "top", ...o });
  }

  // ======================= SLIDES =======================
  sec("Start");
  {
    const s = pres.addSlide({ masterName: "Title", sectionTitle: section });
    s.addText("Estipro CRM", { placeholder: "title" });
    s.addText("BDE training manual: how to work every prospect from samples to paid", { placeholder: "body" });
    s.addText("Version 2, December 2026: Dialer mode and Follow-up mode. For Estipro Global BDEs and the people who train them.", { placeholder: "foot" });
    s.addNotes("Welcome. This manual walks through the whole CRM the way a BDE uses it on a real shift. Each slide has a screen from the demo version, which uses made-up companies, so nothing here is a real client. Keep the deck open during the first week and come back to the quick reference at the end.");
  }
  {
    const s = content("What the CRM is for");
    const cards = [
      ["Never forget a prospect", "Every company that took samples has a next step. The CRM puts it in front of you on the right day."],
      ["Log faster than the sheet", "Log a call and set the next step in under 10 seconds, without touching the mouse."],
      ["Everyone sees the pipeline", "Ali and managers see where every deal is, live. Nobody has to update a sheet or send a report."],
    ];
    cards.forEach(([t, d], i) => {
      const x = M + i * 4.1;
      card(s, x, 1.55, 3.85, 3.0);
      badge(s, x + 0.35, 1.9, i + 1, { d: 0.6, size: 22 });
      T(s, t, { x: x + 0.35, y: 2.75, w: 3.2, h: 0.5, fontSize: 20, bold: true });
      T(s, d, { x: x + 0.35, y: 3.3, w: 3.2, h: 1.1, fontSize: 15, color: C.accent5 });
    });
    tip(s, M, 4.95, 12.13, 0.75, "It replaces the sheets.", "At go-live the Google Sheets follow-up and pipeline sheets retire. Every call, email, sample and next step lives in the CRM.", { tone: "blue" });
    T(s, "A company record starts when someone agrees to samples. A dialer call that gives you a name or a number goes in Dialer mode first.", { x: M, y: 5.95, w: 12.13, h: 0.5, fontSize: 14, color: C.accent5 });
    s.addNotes("Three jobs. One: nobody who took samples gets forgotten. Two: it has to be faster than the sheet, or people will not use it. Three: the founder and managers can see the pipeline without asking anyone. Stress the last line: the CRM is for prospects who agreed to samples, not for every dial.");
  }
  {
    const s = content("The one rule");
    T(s, "1", { x: M, y: 1.4, w: 2.2, h: 2.6, fontSize: 180, bold: true, color: C.accent1, valign: "middle" });
    T(s, "Every open company and every open job has exactly one next step.", { x: 3.0, y: 1.65, w: 9.6, h: 1.3, fontSize: 30, bold: true });
    T(s, "You cannot finish logging without choosing the next step. That is on purpose: it is how nothing slips.", { x: 3.0, y: 3.0, w: 9.4, h: 0.9, fontSize: 17, color: C.accent5 });
    const ex = [["Logged a call?", "Choose when and how you touch them next."], ["Snoozing?", "Pick the new date. The step moves, it never disappears."], ["Closed the last job?", "Give the company its next step before you save."]];
    ex.forEach(([t, d], i) => {
      const x = M + i * 4.1;
      card(s, x, 4.45, 3.85, 1.65);
      T(s, t, { x: x + 0.3, y: 4.7, w: 3.3, h: 0.4, fontSize: 17, bold: true });
      T(s, d, { x: x + 0.3, y: 5.15, w: 3.3, h: 0.8, fontSize: 14, color: C.accent5 });
    });
    s.addNotes("If BDEs remember one thing, it is this. The CRM will not let you save a call without the next step, and that is the point. A follow-up never vanishes: logging it creates the next one, snoozing moves it, and losing the last job asks for the company's next step.");
  }
  {
    const s = content("What this manual covers");
    const parts = [
      ["Getting started", "Sign in, set your password, find your way around"],
      ["How we sell", "The four milestones, company and job stages, cadences"],
      ["Your shift", "Today, calling hours, Dialer mode, Follow-up mode"],
      ["Working a company", "The company page, logging calls, next steps, emails and samples"],
      ["Jobs", "Record plans, send the price, won, delivered, paid, lost"],
      ["Finding and adding work", "New prospects, duplicates, lists, Pipeline, Deals, search"],
      ["Good habits", "Notes, what we never say, checklist, practice"],
    ];
    parts.forEach(([t, d], i) => {
      const col = i < 4 ? 0 : 1, row = i < 4 ? i : i - 4;
      const x = M + col * 6.2, y = 1.5 + row * 1.25;
      T(s, String(i + 1).padStart(2, "0"), { x, y, w: 0.8, h: 0.6, fontSize: 28, bold: true, color: C.accent1 });
      T(s, t, { x: x + 0.9, y: y + 0.02, w: 5.0, h: 0.4, fontSize: 19, bold: true });
      T(s, d, { x: x + 0.9, y: y + 0.45, w: 5.0, h: 0.45, fontSize: 14, color: C.accent5 });
    });
    card(s, 6.8, 5.25, 5.93, 1.3, { fill: C.background2 });
    T(s, "At the end: a daily checklist, practice drills and a one-page keyboard card.", { x: 7.1, y: 5.45, w: 5.4, h: 0.9, fontSize: 15, color: C.text1, valign: "middle" });
    s.addNotes("Seven parts. If you are training a group, parts 1 to 4 make a good first session, and parts 5 to 7 a second session with the practice drills.");
  }

  // ---- 1 Getting started ----
  divider("01", "Getting started", "Sign in for the first time, sign in every day, and find your way around the screen.", "First, everyone gets in and learns the layout.");
  {
    const s = content("Your first sign-in");
    steps(s, M, 1.55, 6.2, [
      ["Ali sends you a sign-in link on WhatsApp", "It is made just for you, right before you use it."],
      ["Open it within one hour", "The link works once. After an hour it stops working."],
      ["Click Sign in to Estipro CRM", "The button is there so phone previews do not use up your link."],
      ["Choose your password and type it again", "8 or more characters. Do not share it with anyone."],
      ["Save and open the CRM", "From now on you sign in with your email and this password."],
    ], { gap: 0.22 });
    shot(s, "choose-password", 7.4, 1.5, 5.33, 4.4, { align: "right" });
    tip(s, M, 5.95, 12.13, 0.7, "Link not working?", "It has expired or was already used. Ask Ali for a new one. It takes a few seconds.");
    s.addNotes("Walk through this live with each BDE. The most common problem is opening the link hours later: it lasts one hour. The confirm button exists because WhatsApp and email previews would otherwise open the link and use it up. After choosing the password, the link is never needed again unless they forget the password.");
  }
  {
    const s = content("Signing in every day");
    shot(s, "sign-in", M, 1.5, 5.4, 4.6);
    steps(s, 6.5, 1.55, 6.23, [
      ["Open the CRM address", "crm.estiproglobal.com. Bookmark it on your PC."],
      ["Type your email and password", "Use your company email, then click Sign in."],
      ["Forgot your password?", "Ask Ali for a sign-in link. It takes you to Choose your password again."],
      ["Turn on desktop reminders", "When the CRM asks Show desktop callback reminders?, click Enable so timed callbacks pop up."],
    ], { gap: 0.25 });
    tip(s, 6.5, 5.6, 6.23, 0.75, "Password only for now.", "An Email link tab comes back once the CRM has its own mailbox.", { tone: "blue" });
    s.addNotes("Bookmark crm.estiproglobal.com on each BDE's PC. There is only the Password tab for now; the Email link tab returns when the CRM mailbox is set up. Choose your password works only right after a sign-in link; to change a password later, the CRM asks for the current one. Make sure everyone clicks Enable on the reminders bar on their own PC; it only has to be done once per browser.");
  }
  {
    const s = content("Find your way around");
    const b = shot(s, "today", M, 1.4, 8.4, 5.35);
    const pins = [[0.121, 0.367], [0.752, 0.094], [0.896, 0.094], [0.97, 0.094], [0.45, 0.128], [0.146, 0.302], [1.0, 0.31]];
    pins.forEach(([fx, fy], i) => pin(s, b, fx, fy, i + 1));
    legend(s, 9.35, 1.45, 3.4, [
      ["Menu", "Every page. Today is home."],
      ["Search or jump to", "Find any company, contact or job. Ctrl K"],
      ["New prospect", "Add a company. N"],
      ["Notifications", "Alerts and messages for you."],
      ["Shift numbers", "Time, US zones, your shift so far."],
      ["Your queue", "Who to contact, in order."],
      ["Right side", "Dialer leads to sort, missing steps, bids due, your month."],
    ], { gap: 0.1, rowH: 0.62 });
    s.addNotes("This is Today, the home page. Point at each numbered area. The left menu stays the same on every page. Search is the fastest way to any record: press Ctrl K and type part of a name, a phone number or a reference like EP-0001.");
  }
  {
    const s = content("The menu");
    const items = [
      ["Today", ["G", "T"], "Your follow-ups for this shift, in the order to do them."],
      ["Dialer mode", ["F"], "Quick notes from dialer calls. Sort them into prospects later."],
      ["Follow-up mode", ["U"], "One follow-up at a time. Log, save, next. Your power hour."],
      ["Pipeline", ["G", "P"], "Your leads by stage and your jobs as a board."],
      ["Companies", ["G", "C"], "Every prospect and client. Views, filters, search."],
      ["Deals", ["G", "D"], "Every job as a table: price, bid date, next step."],
      ["Inbox", ["G", "I"], "Requests, redlines and alerts meant for you."],
      ["Templates", null, "The call opening, email and text templates to copy."],
      ["Settings", null, "Your email, your calling name (Ali sets it) and Sign out."],
    ];
    items.forEach(([t, k, d], i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = M + col * 6.15, y = 1.4 + row * 1.03;
      card(s, x, y, 5.95, 0.92);
      T(s, t, { x: x + 0.3, y: y + 0.12, w: 2.8, h: 0.36, fontSize: 17, bold: true });
      if (k) keys(s, k, x + 4.6, y + 0.13);
      T(s, d, { x: x + 0.3, y: y + 0.5, w: 5.4, h: 0.34, fontSize: 13.5, color: C.accent5 });
    });
    T(s, "G then a letter: press G, let go, then press the letter.", { x: M, y: 6.62, w: 8, h: 0.28, fontSize: 12, color: C.accent5 });
    s.addNotes("Read through the menu once. The two-key shortcuts work like this: press G, let go, then press T for Today, P for Pipeline and so on. Nobody has to learn these on day one, but the fast BDEs will.");
  }

  // ---- 2 How we sell ----
  divider("02", "How we sell", "The four milestones, where each one lives in the CRM, and how the CRM plans your follow-ups.", "Before the buttons, the process. The CRM is built around how Estipro Global sells.");
  {
    const s = content("The four milestones");
    const flow = [["Cold call", "Someone is interested. Get the decision maker's email.", null], ["Samples sent", "You email sample estimates or design samples.", 1], ["Plans received", "They send drawings for a real job.", 2], ["Price sent", "We give a fixed price.", 3], ["Won or lost", "They say yes, or we record why not.", 4]];
    flow.forEach(([t, d, n], i) => {
      const x = M + i * 2.48, y = 1.75;
      s.addShape(pres.shapes.CHEVRON, { x, y, w: 2.3, h: 1.1, fill: { color: n ? C.text2 : C.background2 }, line: { type: "none" }, objectName: "Step " + t });
      T(s, t, { x: x + 0.3, y, w: 1.75, h: 1.1, fontSize: 16, bold: true, color: n ? C.background1 : C.text1, valign: "middle", align: "center" });
      if (n) badge(s, x + 0.95, y - 0.55, n, { d: 0.42, size: 15 });
      T(s, d, { x: x + 0.1, y: y + 1.3, w: 2.15, h: 1.0, fontSize: 14, color: C.accent5, align: "center" });
    });
    card(s, M, 4.3, 12.13, 1.35);
    T(s, "Then the cycle repeats", { x: M + 0.3, y: 4.45, w: 5, h: 0.4, fontSize: 18, bold: true });
    T(s, "A client sends the next set of plans, and that is a new job. Repeat clients matter a lot when an average estimate is about $300.", { x: M + 0.3, y: 4.9, w: 11.5, h: 0.6, fontSize: 15, color: C.accent5 });
    T(s, "After won: delivered, then paid. A won job can still be unpaid, so the CRM tracks payment on every won job.", { x: M, y: 5.95, w: 12.13, h: 0.5, fontSize: 15 });
    s.addNotes("This is the spine of the CRM. Milestone 1, samples sent, lives on the company because there is no job yet. Milestones 2 to 4 live on the job. Remind the team that the cycle repeats: after a job is paid, the goal is the next set of plans.");
  }
  {
    const s = content("Company stages and job stages");
    const left = [["New lead", "Captured, samples not sent yet."], ["Samples sent", "Samples emailed. Set for you when you log samples."], ["Project asked", "A real conversation, and you asked for a job."], ["Awaiting project", "They promised a specific job. You record which job and when."]];
    const right = [["Plans received", "Drawings arrived for one job."], ["Price sent", "We gave a fixed price."], ["Won", "The client said yes to the price."], ["Delivered", "We sent the preview or the file."], ["Paid", "Money received and checked by a manager."], ["Lost", "With a reason, from any open job stage."]];
    T(s, "On the company: before there is a job", { x: M, y: 1.4, w: 5.8, h: 0.4, fontSize: 17, bold: true, color: C.accent1 });
    T(s, "On the job: one set of plans", { x: 6.85, y: 1.4, w: 5.8, h: 0.4, fontSize: 17, bold: true, color: C.accent1 });
    const row = (x, y, [t, d], dark) => {
      card(s, x, y, 5.85, 0.56, { fill: dark ? C.text2 : C.background2 });
      T(s, t, { x: x + 0.25, y, w: 1.9, h: 0.56, fontSize: 15, bold: true, valign: "middle", color: dark ? C.background1 : C.text1 });
      T(s, d, { x: x + 2.2, y, w: 3.55, h: 0.56, fontSize: 13, valign: "middle", color: dark ? C.accent6 : C.accent5 });
    };
    left.forEach((r, i) => row(M, 1.9 + i * 0.64, r, false));
    right.forEach((r, i) => row(6.85, 1.9 + i * 0.64, r, true));
    T(s, "Ways out, from More on the company:", { x: M, y: 4.6, w: 5.8, h: 0.35, fontSize: 14, bold: true });
    T(s, "Move to nurture (not now), Close as not a fit, Do not contact.", { x: M, y: 4.95, w: 5.8, h: 0.6, fontSize: 14, color: C.accent5 });
    tip(s, M, 6.0, 12.13, 0.6, "One company, many jobs.", "After a job is paid, the client goes back to Project asked: ask for the next one.", { tone: "blue" });
    s.addNotes("Two layers. The company carries a lead stage until plans arrive. Each set of plans is a job with its own stages. A company can have more than one job open at once. Nurture, not a fit and do not contact are in the More menu on the company page.");
  }
  {
    const s = content("Words that matter");
    const w = [
      ["Plans received", "The prospect sends drawings, or a bid invite with drawings, for a specific job. Asking for plans does not count. They have to act.", HEX.blueTint],
      ["Won", "The client said yes to the price. First jobs are usually pay after preview: we do the work, they see a preview, then they pay.", HEX.greenTint],
      ["Paid", "Money received and checked by a manager. Revenue counts money received, not jobs won.", HEX.greenTint],
      ["Lost", "A job that will not close, with a reason. Losing one job does not end the relationship.", HEX.redTint],
    ];
    w.forEach(([t, d, fill], i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = M + col * 6.15, y = 1.5 + row * 2.45;
      card(s, x, y, 5.95, 2.2, { fill });
      T(s, t, { x: x + 0.35, y: y + 0.3, w: 5.3, h: 0.5, fontSize: 22, bold: true });
      T(s, d, { x: x + 0.35, y: y + 0.9, w: 5.25, h: 1.2, fontSize: 15, color: C.text1 });
    });
    s.addNotes("Get these definitions right and the numbers stay honest. The common mistake is recording plans received when the BDE only asked for plans. Another is treating won as money in the bank: only money received and checked counts.");
  }
  {
    const s = content("The CRM plans your follow-ups");
    T(s, "A cadence is a planned series of follow-ups. It never sends anything. Each time you log, it suggests the next step. You can always change the date or the channel.", { x: M, y: 1.35, w: 12.13, h: 0.7, fontSize: 15, color: C.accent5 });
    const rows = [
      ["Samples follow-up", "Samples sent", "Day 2 call, day 5 email, day 10 call, day 20 email and text, day 35 call, then Nurture"],
      ["New lead", "Company added without samples", "Call within 1 working day"],
      ["Project asked", "Moved to Project asked", "Every 5 working days, call and email in turn"],
      ["Awaiting project", "They promised a job and a date", "Call 1 working day after the date, then every 2 working days"],
      ["Price chase", "Price sent", "Day 1 call, day 3 email, day 7 call, plus a call the day before the bid"],
      ["Payment chase", "Delivered, or won with a balance due", "Day 2 email, day 5 call, day 10 call and email"],
      ["Nurture", "Not now, or samples follow-up finished", "Every 30 days: anything you are bidding this month?"],
    ];
    const head = { bold: true, color: HEX.navy, fill: { color: HEX.wash }, fontSize: 13 };
    s.addTable([
      [{ text: "Cadence", options: head }, { text: "Starts when", options: head }, { text: "Steps", options: head }],
      ...rows.map(([a, b, c]) => [{ text: a, options: { bold: true } }, { text: b, options: { color: HEX.muted } }, { text: c }]),
    ], { x: M, y: 2.1, w: 12.13, colW: [2.4, 3.3, 6.43], fontSize: 13, color: HEX.ink, border: { type: "solid", pt: 0.75, color: HEX.rule }, rowH: 0.48, valign: "middle", margin: [0.04, 0.1, 0.04, 0.1] });
    T(s, "Dates that land on a US weekend move to Monday.", { x: M, y: 6.1, w: 12.13, h: 0.35, fontSize: 14, bold: true });
    s.addNotes("BDEs do not need to memorise this table. The CRM fills in the suggested next step for them, highlighted with an orange outline. What they need to know: the suggestion is a starting point, they can change it, and the CRM never contacts anyone by itself.");
  }

  // ---- 3 Your shift ----
  divider("03", "Your shift", "Today, the US calling hours, Dialer mode, Follow-up mode and snooze.", "Now the daily work. Today is where every shift starts.");
  {
    const s = content("A shift at a glance");
    const y0 = 2.55;
    s.addShape(pres.shapes.LINE, { x: M + 0.1, y: y0, w: 10.15, h: 0, line: { color: C.accent6, width: 2 } });
    const marks = [
      ["5:00 PM", "Shift starts", "Open Today. Fix Needs a next step. Check overdue and bids due soon."],
      ["6:00 PM", "Eastern opens", "8 AM in New York. Start Follow-up mode on Callable now."],
      ["7:00 PM", "Central opens", "8 AM in Chicago and Dallas."],
      ["8:00 PM", "Mountain opens", "8 AM in Denver and Phoenix."],
      ["9:00 PM", "Pacific opens", "8 AM in Los Angeles. All four zones open."],
      ["2:00 AM", "Shift ends", "Overdue at zero, every touch logged, tomorrow planned."],
    ];
    marks.forEach(([t, h, d], i) => {
      const x = M + 0.1 + i * 2.03;
      s.addShape(pres.shapes.OVAL, { x: x - 0.11, y: y0 - 0.11, w: 0.22, h: 0.22, fill: { color: i === 0 || i === 5 ? C.text2 : C.accent1 }, line: { type: "none" }, objectName: "Time mark" });
      T(s, t, { x: x - 0.1, y: 1.65, w: 1.95, h: 0.4, fontSize: 18, bold: true });
      T(s, h, { x: x - 0.1, y: 2.05, w: 1.95, h: 0.3, fontSize: 13, color: C.accent1, bold: true });
      T(s, d, { x: x - 0.1, y: 2.85, w: 1.9, h: 1.4, fontSize: 13, color: C.accent5 });
    });
    tip(s, M, 4.65, 12.13, 0.75, "Times are PKT in winter.", "US clocks move in March and November, so these times shift by an hour. The CRM always shows the live times for you.", { tone: "blue" });
    T(s, "Offices are callable 8 AM to 5 PM their time, Monday to Friday. Arizona does not change its clocks, and the CRM knows that.", { x: M, y: 5.65, w: 12.13, h: 0.7, fontSize: 15 });
    s.addNotes("The shift runs 5 PM to about 2 AM PKT, which covers US business hours. In winter, East Coast offices open at 6 PM PKT and the West Coast at 9 PM. The point of the first hour is to clean up: missing next steps, overdue items and bids due soon, then start calling the East Coast when it opens.");
  }
  {
    const s = content("Today: the shift numbers");
    const b = shot(s, "today-band", M, 1.4, 12.13, 1.25, { align: "center" });
    const xs = [0.07, 0.28, 0.48, 0.65, 0.78, 0.9, 0.98];
    xs.forEach((fx, i) => pin(s, b, fx, 1 + 0.2 / b.h, i + 1));
    const items = [
      ["Now", "Pakistan time."],
      ["US calling hours", "Local time in each zone. A filled dot means offices are open."],
      ["Follow-ups today", "Done out of due this shift."],
      ["Overdue", "Past due, and how old the oldest is."],
      ["Calls logged", "Calls this shift, and how many connected."],
      ["Samples sent", "Today, against your target."],
      ["Plans received", "This month, and this week."],
    ];
    items.forEach(([t, d], i) => {
      const col = i % 4, row = Math.floor(i / 4);
      const x = M + col * 3.06, y = 3.05 + row * 1.35;
      badge(s, x, y, i + 1, { d: 0.32, size: 12 });
      T(s, t, { x: x + 0.45, y: y - 0.02, w: 2.5, h: 0.35, fontSize: 15, bold: true });
      T(s, d, { x: x + 0.45, y: y + 0.36, w: 2.45, h: 0.8, fontSize: 13, color: C.accent5 });
    });
    tip(s, M, 5.95, 12.13, 0.65, "\"Today\" is the shift day:", "6 AM to 6 AM PKT. A call at 1 AM still counts for the shift that started at 5 PM.");
    s.addNotes("The band at the top of Today is the scoreboard for the shift. The orange line above Overdue is deliberate: overdue is the number to drive to zero. Explain the shift day: because the shift crosses midnight, the CRM treats 6 AM to 6 AM PKT as one day.");
  }
  {
    const s = content("Today: your queue");
    const b = shot(s, "today-queue", M + 0.15, 1.35, 6.75, 5.2);
    pin(s, b, -0.035, 0.1, 1); pin(s, b, -0.035, 0.52, 2); pin(s, b, -0.035, 0.795, 3); pin(s, b, -0.035, 0.975, 4); pin(s, b, 0.33, 1, 5); pin(s, b, 0.6, 1, 6); pin(s, b, 0.8, 1, 7);
    legend(s, 7.8, 1.4, 4.93, [
      ["Overdue", "In red. Clear these first."],
      ["Callable now", "Due today and their office is open right now."],
      ["Later today", "Timed callbacks, and offices not open yet."],
      ["Done today", "What you finished. Click to open."],
      ["Channel and purpose", "Call, email or text, and why."],
      ["Stage and what to do", "Did the samples land? Chase the price. Send samples."],
      ["Their time and due", "Their local time and city. How overdue it is."],
    ], { gap: 0.06, rowH: 0.58 });
    T(s, "On the queue:", { x: 7.8, y: 6.0, w: 1.5, h: 0.32, fontSize: 12, bold: true, valign: "middle" });
    let cx = keys(s, ["J", "K"], 9.15, 6.0); T(s, "move", { x: cx, y: 6.0, w: 0.5, h: 0.32, fontSize: 12, color: C.accent5, valign: "middle" });
    cx = keys(s, ["L"], cx + 0.55, 6.0); T(s, "log", { x: cx, y: 6.0, w: 0.4, h: 0.32, fontSize: 12, color: C.accent5, valign: "middle" });
    cx = keys(s, ["Shift S"], cx + 0.45, 6.0); T(s, "snooze", { x: cx, y: 6.0, w: 0.6, h: 0.32, fontSize: 12, color: C.accent5, valign: "middle" });
    cx = keys(s, ["Enter"], 9.15, 6.45); T(s, "open the company", { x: cx, y: 6.45, w: 1.5, h: 0.32, fontSize: 12, color: C.accent5, valign: "middle" });
    cx = keys(s, ["X"], cx + 1.55, 6.45); T(s, "select", { x: cx, y: 6.45, w: 0.6, h: 0.32, fontSize: 12, color: C.accent5, valign: "middle" });
    s.addNotes("The queue is already in the right order. Callable now puts timed items first, then hot before warm before cold, then the oldest. Overdue rows outside calling hours say when the office opens. Show J and K to move, L to log right from the queue, and Enter to open the company.");
  }
  {
    const s = content("Today: the right side");
    const b = shot(s, "today-rail", 1.15, 1.4, 3.3, 4.6);
    [0.03, 0.21, 0.405, 0.705].forEach((fy, i) => pin(s, b, -0.11, fy, i + 1));
    legend(s, 4.7, 1.4, 8.03, [
      ["Needs a next step", "A company of yours has no next step. Click Set next step and fix it before you call anyone. This should only happen after an import."],
      ["Bids due soon", "Jobs with a bid due in the next 7 days and the days left. No price yet shows in red: the bid is close and we have not priced it."],
      ["Calls to tag", "Calls from MightyCall that need an outcome. This fills in once MightyCall is connected. Until then, log calls yourself."],
      ["Your month", "Money paid and checked, money paid but waiting for a manager's check, and jobs won but not paid yet."],
    ], { gap: 0.3, rowH: 0.85 });
    s.addNotes("The right side is what needs attention beyond the queue. Bids due soon is the one to watch: a bid in two days with no price is money about to be lost. Calls to tag is empty for now because MightyCall is not connected yet. Your month shows the money paid this month and what is still owed on won jobs.");
  }
  {
    const s = content("The US calling hours chart");
    shot(s, "hours-chart", M, 1.45, 12.13, 1.4, { align: "center" });
    steps(s, M, 3.4, 6.0, [
      ["Click Show the calling hours chart", "Under the shift numbers, on the right."],
      ["Read across each zone", "The dark band is 8 AM to 5 PM in that zone, drawn on your shift from 5 PM to 3 AM PKT."],
      ["The orange line is now", "It moves every minute. Where it crosses a dark band, that zone is open."],
    ], { gap: 0.2 });
    card(s, 7.0, 3.35, 5.73, 2.6);
    T(s, "Why it matters", { x: 7.3, y: 3.55, w: 5.2, h: 0.4, fontSize: 17, bold: true });
    T(s, "A call at the wrong hour wastes a lead. The queue already sorts by open offices, and Follow-up mode skips anyone whose office is closed. The chart shows you why.", { x: 7.3, y: 4.0, w: 5.2, h: 1.8, fontSize: 15, color: C.accent5 });
    s.addNotes("Open the chart and point at the orange line. Early in the shift only Eastern is open; by 9 PM PKT all four zones are open; by about 2 AM only the West Coast is still working. Click Hide the calling hours chart to fold it away.");
  }
  {
    const s = content("Follow-up mode: your power hour");
    const b = shot(s, "followup", M, 1.35, 7.6, 4.75);
    pin(s, b, 0.36, 0.15, 1); pin(s, b, 0.34, 0.27, 2); pin(s, b, 0.55, 0.49, 3); pin(s, b, 0.92, 0.39, 4); pin(s, b, 0.875, 0.15, 5);
    legend(s, 8.55, 1.4, 4.18, [
      ["Session progress", "How many done and a timer."],
      ["The company and why", "Name, stage and the purpose of this follow-up."],
      ["The log box", "Already open on the right channel."],
      ["Open deals and script", "What is in play, and the script for this stage."],
      ["Exit follow-up mode", "Esc takes you back to Today."],
    ], { gap: 0.08, rowH: 0.62 });
    T(s, "The loop:", { x: M, y: 6.3, w: 1.0, h: 0.34, fontSize: 14, bold: true, valign: "middle" });
    let cx = keys(s, ["U"], 1.65, 6.3); T(s, "start", { x: cx, y: 6.3, w: 0.55, h: 0.34, fontSize: 13, color: C.accent5, valign: "middle" });
    cx = keys(s, ["1", "to", "7"], cx + 0.55, 6.3); T(s, "outcome", { x: cx, y: 6.3, w: 0.8, h: 0.34, fontSize: 13, color: C.accent5, valign: "middle" });
    T(s, "type notes", { x: cx + 0.85, y: 6.3, w: 1.0, h: 0.34, fontSize: 13, color: C.accent5, valign: "middle" });
    cx = keys(s, ["Ctrl Enter"], cx + 1.85, 6.3); T(s, "save, next one loads", { x: cx, y: 6.3, w: 1.9, h: 0.34, fontSize: 13, color: C.accent5, valign: "middle" });
    cx = keys(s, ["Shift S"], cx + 1.95, 6.3); T(s, "snooze", { x: cx, y: 6.3, w: 0.7, h: 0.34, fontSize: 13, color: C.accent5, valign: "middle" });
    s.addNotes("Follow-up mode is for calling hours. It is third in the menu: press U, or click Start follow-up mode above the queue. It shows one follow-up at a time with the log box ready. Pick the outcome with a number, type the notes, check the suggested next step, and press Ctrl Enter. The next follow-up loads by itself. It skips anyone whose office is closed and says so at the top.");
  }
  {
    const s = content("Dialer mode: catch every name and number");
    const b = shot(s, "dialer", M, 1.35, 7.6, 4.75);
    pin(s, b, 0.2, 0.22, 1); pin(s, b, 0.42, 0.33, 2); pin(s, b, 0.27, 0.49, 3); pin(s, b, 0.92, 0.57, 4); pin(s, b, 0.79, 0.57, 5);
    legend(s, 8.55, 1.4, 4.18, [
      ["Capture bar", "Name, company, phone, email, a short note. The time fills itself in."],
      ["Already in the CRM?", "A warning names the company and its owner, or the colleague who captured the number."],
      ["Your dialer leads", "To sort, Converted, Dropped. Newest first, by shift day."],
      ["Create prospect, Edit, Drop", "Turn it into a company when they agree to samples."],
      ["Age", "Red at 2 days. Sort it before then."],
    ], { gap: 0.08, rowH: 0.62 });
    T(s, "The loop:", { x: M, y: 6.3, w: 1.0, h: 0.34, fontSize: 14, bold: true, valign: "middle" });
    let cx = keys(s, ["F"], 1.65, 6.3); T(s, "open", { x: cx, y: 6.3, w: 0.55, h: 0.34, fontSize: 13, color: C.accent5, valign: "middle" });
    cx = keys(s, ["Tab"], cx + 0.55, 6.3); T(s, "next box", { x: cx, y: 6.3, w: 0.9, h: 0.34, fontSize: 13, color: C.accent5, valign: "middle" });
    cx = keys(s, ["Enter"], cx + 0.9, 6.3); T(s, "save, ready for the next call", { x: cx, y: 6.3, w: 2.6, h: 0.34, fontSize: 13, color: C.accent5, valign: "middle" });
    cx = keys(s, ["Esc"], cx + 2.6, 6.3); T(s, "clear", { x: cx, y: 6.3, w: 0.6, h: 0.34, fontSize: 13, color: C.accent5, valign: "middle" });
    s.addNotes("Dialer mode is for the predictive dialer. When a call gives you a name, a number, an email or a maybe, press F and type what you have. A phone number or an email is enough; everything else can wait. Enter saves it and clears the bar for the next call; Undo appears for 8 seconds. If the number or company is already in the CRM, a line says whose it is, so nobody calls a colleague's prospect.");
  }
  {
    const s = content("From capture to prospect");
    shot(s, "dialer-convert", M, 1.3, 2.85, 5.6);
    T(s, "When they agree to samples, one click makes the company", { x: 3.8, y: 1.4, w: 8.9, h: 0.4, fontSize: 17, bold: true });
    steps(s, 3.8, 1.95, 8.93, [
      ["Pick the capture", "J and K move down the list. Enter, or click Create prospect."],
      ["New prospect opens, filled in", "Company, first and last name, phone, email, time zone from the area code, source Cold call, predictive dialer."],
      ["Fix what is missing and pick the sample sets", "The same rules as any new prospect: a decision maker, an email or phone, a next step."],
      ["Create prospect", "The capture shows Converted with a link. The company's timeline starts with the capture time and your note."],
      ["Not going anywhere? Drop it", "Shift D. Pick a reason: Not interested, Wrong number, Already in the CRM, Other."],
    ], { gap: 0.12, size: 15, sub: 13 });
    tip(s, 3.8, 5.95, 8.93, 0.7, "Sort before 2 days.", "Today shows Dialer leads to sort, and turns it orange when one is 2 days old.");
    s.addNotes("A capture is a scratch note, not a company, so it has no follow-up of its own. That is why Today reminds you: sort every capture within two days. Converting keeps everything you typed. Dropped captures stay searchable and can be reopened.");
  }
  {
    const s = content("Snooze, the right way");
    shot(s, "dlg-snooze", M, 1.4, 5.6, 4.0);
    steps(s, 6.6, 1.45, 6.13, [
      ["Click Snooze, or press Shift S", "From Today, Follow-up mode or the company page."],
      ["Pick the new day", "Tomorrow is picked for you. Or In 3 days, Next Monday, or type a date in When."],
      ["Add their time if it matters", "For a promised callback, type the hour in their time."],
      ["Save snooze", "Ctrl Enter. Back to activity cancels."],
    ], { gap: 0.25 });
    tip(s, 6.6, 4.95, 6.13, 1.15, "Snooze is not a log.", "It moves the follow-up later, never earlier, without recording a touch. If you called, log the call instead. Every snooze is counted.");
    s.addNotes("Snooze is for when the follow-up cannot happen today: the client asked for next week, or you ran out of shift. It is not a way to clear the queue. If you spoke to them or left a voicemail, log it, because that is a real touch.");
  }

  // ---- 4 Working a company ----
  divider("04", "Working a company", "The company page, the stage ladder, logging calls, next steps, emails, texts and samples.", "This is where most of the work happens.");
  {
    const s = content("The company page");
    const b = shot(s, "record", M, 1.35, 8.4, 5.25);
    pin(s, b, 0.86, 0.15, 1); pin(s, b, 0.155, 0.28, 2); pin(s, b, 0.155, 0.41, 3); pin(s, b, 0.155, 0.525, 4); pin(s, b, 0.55, 0.49, 5); pin(s, b, 0.88, 0.49, 6);
    legend(s, 9.35, 1.4, 3.38, [
      ["Header actions", "Log call L, Record plans D, More."],
      ["Summary", "Owner, stage, temperature, their time, next step, paid to date."],
      ["Stage ladder", "Where it is and the next move."],
      ["People and discovery", "Contacts, answers, facts. Fold with ["],
      ["Log box and timeline", "Log here. History below."],
      ["Jobs and cadence", "Open jobs, next follow-up, cadence."],
    ], { gap: 0.08, rowH: 0.72 });
    s.addNotes("Open a company from Today, Companies, Pipeline or search. Top to bottom: the header with the main buttons, the summary row, the stage ladder, then three columns. Left is people and discovery, middle is the log box and timeline, right is jobs and the cadence. Pressing the [ key folds the left column away for a wider log box.");
  }
  {
    const s = content("The stage ladder");
    shot(s, "crop-ladder", M, 1.45, 12.13, 1.5, { align: "center" });
    const items = [
      ["Dark dot", "A stage it reached, with the date.", HEX.navy],
      ["Ringed dot and NOW", "Where it is today.", HEX.navy],
      ["Orange button", "The next move. Click it or press M.", HEX.orange],
      ["Dashed line", "Stages still ahead.", HEX.key],
    ];
    items.forEach(([t, d, col], i) => {
      const x = M + i * 3.06;
      card(s, x, 3.35, 2.9, 1.5);
      s.addShape(pres.shapes.OVAL, { x: x + 0.3, y: 3.6, w: 0.24, h: 0.24, fill: { color: i === 1 ? C.background1 : col }, line: { color: col, width: 2 }, objectName: "Ladder dot" });
      T(s, t, { x: x + 0.7, y: 3.55, w: 2.1, h: 0.35, fontSize: 15, bold: true });
      T(s, d, { x: x + 0.3, y: 4.0, w: 2.45, h: 0.75, fontSize: 13, color: C.accent5 });
    });
    bullets(s, [
      ["Left half:", "the company's lead stages. Right half: the job's stages."],
      ["When a job is open,", "the ladder follows the most active job and names it above."],
      ["Click a later stage", "and a short form opens asking only for what is missing."],
      ["Skipped", "means the company jumped that stage. That is fine."],
    ], { x: M, y: 5.15, w: 12.13, h: 1.5, fontSize: 14 });
    s.addNotes("The ladder answers two questions at a glance: where is this company, and what is the next move. The orange button changes with the stage: Log samples, Move to Project asked, Record plans, Send price, Mark won, Mark delivered, Record payment. M always presses it.");
  }
  {
    const s = content("Log a call in under 10 seconds");
    shot(s, "composer-plain", M, 1.35, 5.4, 4.8);
    T(s, "The keys", { x: 6.4, y: 1.4, w: 3, h: 0.4, fontSize: 17, bold: true });
    const rows = [[["L"], "Open the call log"], [["1", "to", "7"], "Pick the outcome"], [null, "Type your notes"], [null, "Check the next step the CRM suggests"], [["Ctrl Enter"], "Log and schedule"]];
    rows.forEach(([k, d], i) => {
      const y = 1.9 + i * 0.5;
      badge(s, 6.4, y, i + 1, { d: 0.32, size: 12 });
      let cx = 6.85;
      if (k) cx = keys(s, k, cx, y) + 0.1;
      T(s, d, { x: cx, y, w: 4.5, h: 0.32, fontSize: 14, valign: "middle" });
    });
    T(s, "The outcomes", { x: 6.4, y: 4.5, w: 3, h: 0.4, fontSize: 17, bold: true });
    const oc = ["Connected", "Gatekeeper", "Voicemail", "No answer", "Callback requested", "Not interested", "Wrong number"];
    oc.forEach((o, i) => {
      const col = i < 4 ? 0 : 1, row = i < 4 ? i : i - 4;
      const x = 6.4 + col * 3.2, y = 4.95 + row * 0.42;
      key(s, String(i + 1), x, y, { h: 0.3, size: 11 });
      T(s, o, { x: x + 0.45, y, w: 2.6, h: 0.3, fontSize: 14, valign: "middle" });
    });
    s.addNotes("This is the core loop and the reason the CRM exists. L opens the call log, a number picks the outcome, type a line of notes, check the next step, Ctrl Enter. Practise it until it is under 10 seconds. The button only works when a next step is set, which is the one rule in action. Call duration is optional and folded under the outcomes. A second no answer, voicemail or gatekeeper on the same day keeps the cadence where it is. Callback requested picks tomorrow and opens the time box.");
  }
  {
    const s = content("Set the next step");
    shot(s, "composer-typed-date", M, 1.35, 5.4, 4.8);
    T(s, "Type the date, the CRM reads it", { x: 6.4, y: 1.4, w: 6.3, h: 0.4, fontSize: 17, bold: true });
    const ex = [["tomorrow", "the next day"], ["thu", "the coming Thursday"], ["+3", "three days from now"], ["9 dec", "9 December"], ["mon 10am", "Monday, 10 AM their time"]];
    ex.forEach(([k, d], i) => {
      const y = 1.9 + i * 0.45;
      key(s, k, 6.4, y, { h: 0.32 });
      T(s, d, { x: 8.0, y, w: 4.5, h: 0.32, fontSize: 14, valign: "middle", color: C.accent5 });
    });
    bullets(s, [
      ["Channel:", "call, email or text. Click it or Tab to it and use the arrow keys."],
      ["Their time:", "the client's local time. The PKT time shows under it."],
      ["Purpose:", "say what you will do: \"Ask for the Fire Station 12 plans\", not \"Follow up\"."],
      ["Day before bid", "appears when the job has a bid date."],
    ], { x: 6.4, y: 4.3, w: 6.33, h: 1.9, fontSize: 14 });
    tip(s, M, 6.3, 12.13, 0.45, "Red date?", "The CRM could not read it, or it is over a year out. Try thu, +3, 9 dec or next week. Orange: a weekend or after hours.");
    s.addNotes("The next step row is always visible and cannot be skipped. The suggested date has an orange outline. Typing dates is the fast way: try tomorrow, thu, +3, 9 dec. A time like 10am is read as the client's local time, and the PKT time appears under it so the BDE knows when the reminder fires. An orange warning appears for a weekend, a time outside their calling hours, or a time outside the shift; it never blocks. A past day like 1 nov asks before it means next year. The purpose is what shows on Today next time, so it must say what to do.");
  }
  {
    const s = content("Move a lead while you log");
    shot(s, "crop-awaiting", M, 1.35, 5.2, 5.3);
    T(s, "After 1 Connected, a Stage row appears", { x: 6.2, y: 1.4, w: 6.5, h: 0.4, fontSize: 17, bold: true });
    const st = [["Stay", "Nothing changed. Most calls. On a New lead, Samples sent opens the sample sets."], ["Project asked", "You had a real talk and asked them for a job."], ["Awaiting project", "They promised a specific job. Write which job and the expected date."]];
    st.forEach(([t, d], i) => {
      const y = 1.95 + i * 1.0;
      card(s, 6.2, y, 6.53, 0.85);
      T(s, t, { x: 6.45, y, w: 2.0, h: 0.85, fontSize: 15, bold: true, valign: "middle" });
      T(s, d, { x: 8.5, y, w: 4.1, h: 0.85, fontSize: 14, valign: "middle", color: C.accent5 });
    });
    let cx = keys(s, ["Tab"], 6.2, 5.1); cx = keys(s, ["then"], cx, 5.1); cx = keys(s, ["Enter"], cx, 5.1);
    T(s, "accepts the stage without the mouse.", { x: cx + 0.05, y: 5.1, w: 4, h: 0.32, fontSize: 14, valign: "middle", color: C.accent5 });
    tip(s, 6.2, 5.65, 6.53, 0.9, "Awaiting project", "sets the next calls around the expected date. If no plans come 10 working days after it, set a new date or move back.", { tone: "blue" });
    s.addNotes("Moving a lead forward should not need a separate screen. When a call connects, the Stage row offers the next lead stage. Awaiting project is the important one: record the job name and the date they promised. The cadence then calls one working day after that date.");
  }
  {
    const s = content("Emails and texts");
    shot(s, "composer-email", M, 1.35, 5.4, 4.8);
    T(s, "Email: send from your mailbox, then log it here", { x: 6.4, y: 1.4, w: 6.33, h: 0.4, fontSize: 17, bold: true });
    steps(s, 6.4, 1.95, 6.33, [
      ["Press E, or click Email", null],
      ["Pick a template", "It fills in their first name, the job and the bid date."],
      ["Copy it and send it from your company mailbox", "Check for any gap the template could not fill."],
      ["Ctrl Enter to log it", "The CRM records what you sent and sets the next step."],
    ], { gap: 0.12, size: 14, sub: 12.5 });
    T(s, "Text: press X. Send the text from MightyCall, then log it the same way.", { x: 6.4, y: 5.05, w: 6.33, h: 0.6, fontSize: 14, bold: true });
    tip(s, M, 6.3, 12.13, 0.45, "For now", "the Email tab only records an email. Sending from the CRM comes later.", { tone: "blue" });
    s.addNotes("The CRM cannot send email yet; that comes in a later release. Until then, the Email tab is a log. Pick the template, copy the text into the company mailbox, send it, then come back and press Ctrl Enter. Texts are sent from MightyCall and logged with the Text tab. Templates use the BDE's calling name in the signature.");
  }
  {
    const s = content("Samples, notes and meetings");
    shot(s, "composer-samples", M, 1.35, 5.2, 5.3);
    const items = [
      ["Samples", "Pick the sample sets you emailed. The company moves to Samples sent and the samples follow-up starts by itself."],
      ["Note", "Press O. A fact worth keeping that is not a touch. A note never moves the next step."],
      ["Meeting", "A video or in-person meeting with the client."],
      ["Timeline filters", "All, Calls, Emails, Notes, System. The newest is on top, grouped by shift day."],
      ["Redline", "An orange note from a manager, pinned at the top of its day. Read it before your next call."],
    ];
    items.forEach(([t, d], i) => {
      const y = 1.4 + i * 1.0;
      card(s, 6.2, y, 6.53, 0.88, { fill: t === "Redline" ? HEX.orangeTint : C.background2 });
      T(s, t, { x: 6.45, y, w: 1.8, h: 0.88, fontSize: 15, bold: true, valign: "middle" });
      T(s, d, { x: 8.25, y, w: 4.35, h: 0.88, fontSize: 13, valign: "middle", color: C.text1 });
    });
    s.addNotes("Logging samples is what puts a company at milestone 1, so always use the Samples tab when samples go out, and pick the right sets. Notes are for facts that are not a touch. Redlines come from managers and are pinned in orange; they are instructions to read before the next call.");
  }
  {
    const s = content("People, discovery and company facts");
    shot(s, "record-left", M, 1.35, 3.3, 5.35);
    T(s, "People", { x: 4.3, y: 1.4, w: 4, h: 0.4, fontSize: 17, bold: true });
    bullets(s, [
      "DM marks the decision maker.",
      "Click a phone number to call. Copy buttons copy the number or email.",
      "Add a person or Edit one from the People heading.",
    ], { x: 4.3, y: 1.85, w: 8.4, h: 1.3, fontSize: 14 });
    T(s, "Discovery: fill it in as you learn", { x: 4.3, y: 3.2, w: 8, h: 0.4, fontSize: 17, bold: true });
    const q = ["Are you bidding new projects, or mostly referrals?", "Who handles estimating now: yourself, a team, or outside help?", "How many bids do you send out a month?", "How do you handle many deadlines at once?"];
    q.forEach((t, i) => { badge(s, 4.3, 3.7 + i * 0.48, i + 1, { d: 0.3, size: 11, fill: C.text2 }); T(s, t, { x: 4.75, y: 3.7 + i * 0.48, w: 8, h: 0.32, fontSize: 14, valign: "middle" }); });
    tip(s, 4.3, 5.75, 8.43, 0.8, "Design leads:", "ask all seven qualifying questions before any price: where, home or commercial, new or remodel, what they have, what it is for, city comments, and when.", { tone: "blue" });
    s.addNotes("Discovery answers are what make the next call specific. They are the four estimating questions from the script, plus the setup, software and objections. Click Edit discovery to fill them in. For design leads, the seven qualifying questions come before any price, and the city and state are required before a price can be sent.");
  }

  // ---- 5 Jobs ----
  divider("05", "Jobs", "From the moment plans arrive to the money in the bank, or a clear reason why not.", "A job is one set of plans. These are the buttons that move it.");
  {
    const s = content("A job, start to finish");
    const flow = [["Record plans", "D", "Job name, drawings link, bid date, next step"], ["Send the price", "M", "Price, delivery date, priced by, addenda checked"], ["Mark won", "M", "Amount and payment terms"], ["Mark delivered", "M", "The day the preview or file went out"], ["Record payment", "M", "Amount, date, method. A manager checks it"]];
    flow.forEach(([t, k, d], i) => {
      const x = M + i * 2.48, y = 1.6;
      card(s, x, y, 2.3, 2.9, { fill: i === 4 ? HEX.greenTint : C.background2 });
      badge(s, x + 0.25, y + 0.25, i + 1, { d: 0.42, size: 15 });
      key(s, k, x + 1.7, y + 0.3);
      T(s, t, { x: x + 0.25, y: y + 0.9, w: 1.9, h: 0.75, fontSize: 18, bold: true });
      T(s, d, { x: x + 0.25, y: y + 1.65, w: 1.9, h: 1.1, fontSize: 13, color: C.accent5 });
    });
    card(s, M, 4.85, 12.13, 1.0, { fill: HEX.redTint });
    T(s, "Mark lost", { x: M + 0.3, y: 4.85, w: 2.0, h: 1.0, fontSize: 18, bold: true, valign: "middle", color: HEX.red });
    T(s, "From any open job stage, with a reason. If it was the last open job, the CRM asks for the company's next step.", { x: 2.7, y: 4.85, w: 9.8, h: 1.0, fontSize: 15, valign: "middle" });
    T(s, "M always presses the orange button on the stage ladder. Each form asks only for what that stage needs.", { x: M, y: 6.1, w: 12.13, h: 0.45, fontSize: 14, color: C.accent5 });
    s.addNotes("Five steps and one exit. Each one is a short form. The rules on the next slides are the selling rules from the playbook, built into the forms so the numbers stay honest.");
  }
  {
    const s = content("Record plans");
    shot(s, "dlg-record-plans", M, 1.35, 3.7, 5.4);
    T(s, "Do it the moment drawings arrive for a specific job", { x: 4.8, y: 1.4, w: 7.9, h: 0.4, fontSize: 17, bold: true });
    steps(s, 4.8, 2.0, 7.93, [
      ["Press D, or click Record plans", "On any company, at any lead stage."],
      ["Job name", "Use the project name on the plans, like Harbor Point Medical Office."],
      ["Campaign and drawings link", "Estimating or Design, and where the files are."],
      ["Bid due", "The client's bid deadline. Design jobs ask the project city, state and design questions instead."],
      ["Next step on this job", "Usually: review the plans and send a price, tomorrow."],
    ], { gap: 0.14, size: 15, sub: 13 });
    tip(s, 4.8, 5.85, 7.93, 0.75, "The bid date drives everything:", "Bids due soon, Day before bid, and the warnings when delivery is too close.");
    s.addNotes("Recording plans is milestone 2 and creates the job. Only record plans when the client actually sends drawings, or a bid invite with drawings, for a specific job. The bid date matters most, because the reminders and warnings are built on it.");
  }
  {
    const s = content("Send the price");
    shot(s, "dlg-send-price", M, 1.35, 4.6, 4.6);
    T(s, "The scope team prices. You send it.", { x: 5.6, y: 1.4, w: 7.1, h: 0.4, fontSize: 17, bold: true });
    bullets(s, [
      ["Price, USD:", "the fixed price from the scope team."],
      ["Delivery date:", "when we deliver. It must land before the bid, with a buffer: bid due Thursday afternoon means deliver Tuesday morning."],
      ["Priced by:", "the scope team member who set the price."],
      ["Drawings, specs and addenda confirmed complete:", "missing addenda means a wrong number."],
    ], { x: 5.6, y: 1.9, w: 7.13, h: 2.7, fontSize: 15 });
    tip(s, 5.6, 4.65, 7.13, 0.85, "Orange warnings", "show what is missing. For the first month after go-live they warn and do not block. Fix them anyway.");
    tip(s, 5.6, 5.65, 7.13, 0.85, "Design jobs:", "no price and no promise until we know the project's city and state.", { tone: "blue" });
    s.addNotes("This is milestone 3. Never give a price before the scope team has reviewed the files. Delivery must be before the bid date with a buffer. The priced by and addenda fields show warnings for the first month after go-live, as decided by Ali, then they become required. After this the price chase cadence starts.");
  }
  {
    const s = content("Mark won, then delivered");
    shot(s, "dlg-mark-won", M, 1.35, 5.6, 3.5);
    shot(s, "dlg-mark-delivered", M, 5.05, 5.6, 1.6);
    T(s, "Payment terms", { x: 6.6, y: 1.4, w: 6.1, h: 0.4, fontSize: 17, bold: true });
    const terms = [["Pay after preview", "Usual for a first job. We do the work, they see a preview, then they pay."], ["Half up front", "50% now, 50% at delivery. Usual for repeat clients."], ["Deposit and milestones", "Common on design jobs."], ["Up front", "Paid before we start."]];
    terms.forEach(([t, d], i) => {
      const y = 1.9 + i * 0.78;
      card(s, 6.6, y, 6.13, 0.68);
      T(s, t, { x: 6.85, y, w: 2.3, h: 0.68, fontSize: 14, bold: true, valign: "middle" });
      T(s, d, { x: 9.15, y, w: 3.45, h: 0.68, fontSize: 12.5, valign: "middle", color: C.accent5 });
    });
    tip(s, 6.6, 5.2, 6.13, 1.3, "Pay after preview?", "When the preview goes out, press M and Mark it delivered (today or earlier). Paid on the spot? Tick Payment already received on the Won form.");
    s.addNotes("Won means the client said yes to the price; it is milestone 4. The amount defaults to the price sent. Pick the payment terms the client agreed. For pay after preview, mark it delivered on the day the preview goes out, which starts the payment chase.");
  }
  {
    const s = content("Record a payment");
    shot(s, "dlg-record-payment", M, 1.35, 5.2, 4.3);
    steps(s, 6.2, 1.45, 6.53, [
      ["Press M on the ladder, or click Record payment", null],
      ["Amount received, in USD", "Only what arrived. Part payments are fine; more than is owed is refused."],
      ["Received on", "The day the money arrived. Never a future day."],
      ["Method", "Payoneer, Stripe or Other."],
    ], { gap: 0.22 });
    card(s, 6.2, 4.4, 6.53, 1.85, { fill: HEX.greenTint });
    T(s, "Won is not paid", { x: 6.5, y: 4.6, w: 6, h: 0.4, fontSize: 18, bold: true, color: HEX.green });
    T(s, "A manager checks every payment before it counts as paid. Won only means the client said yes to the price.", { x: 6.5, y: 5.05, w: 5.95, h: 1.0, fontSize: 15 });
    s.addNotes("Record the payment as soon as it arrives. It shows as paid with the check pending on Your month until a manager confirms it.");
  }
  {
    const s = content("Mark a job lost");
    shot(s, "dlg-mark-lost", M, 1.35, 5.6, 4.27);
    T(s, "Pick the true reason", { x: 6.6, y: 1.4, w: 6.1, h: 0.4, fontSize: 17, bold: true });
    bullets(s, ["No reply after price", "Price too high", "Turnaround too slow", "Did it in-house", "Went with another estimator or designer", "Client did not bid the job, or project cancelled", "Did not like the preview", "Outside our services", "Other (add a note)"], { x: 6.6, y: 1.9, w: 6.13, h: 3.3, fontSize: 14 });
    tip(s, 6.6, 5.35, 6.13, 1.2, "Last open job?", "The form asks for the company's next step, and the company goes back to Project asked. Losing one job does not end the relationship.");
    s.addNotes("Reasons feed the loss report, so honesty matters more than looking good. No reply after price is the most common, and usually means the price chase was not followed. After the last open job is lost, the CRM makes sure the company still has a next step.");
  }

  // ---- 6 Finding and adding work ----
  divider("06", "Finding and adding work", "New prospects, the duplicate guard, the Companies list, Pipeline, Deals, search and templates.", "How to add companies and find anything fast.");
  {
    const s = content("Add a new prospect");
    shot(s, "dlg-new-prospect", M, 1.3, 2.85, 5.6);
    T(s, "Press N from anywhere. Goal: under 30 seconds.", { x: 3.8, y: 1.4, w: 8.9, h: 0.4, fontSize: 17, bold: true });
    steps(s, 3.8, 1.95, 8.93, [
      ["Company name first", "The duplicate check runs while you type."],
      ["The decision maker", "First and last name, title, and an email or a phone. Name and one contact are required."],
      ["Trades, city and state, type, source, campaigns", "Pick from the lists. State sets the time zone."],
      ["Samples sent now?", "Ticked by default. Pick at least one sample set you emailed."],
      ["Next follow-up", "Filled in: a call in 2 days, or the next working day without samples. Check the time zone and purpose."],
      ["Create prospect", "The company page opens, ready for your first log."],
    ], { gap: 0.12, size: 15, sub: 13 });
    s.addNotes("Add the prospect the moment they agree to samples, ideally while still on the call. The form is a side panel so you do not lose your place. With samples ticked, the company starts at Samples sent and the samples follow-up begins: a call in two days.");
  }
  {
    const s = content("The duplicate guard");
    shot(s, "dlg-duplicate", M, 1.4, 5.4, 2.45);
    shot(s, "read-only", M, 4.1, 5.4, 2.55, { frame: true });
    T(s, "One company, one owner", { x: 6.4, y: 1.4, w: 6.3, h: 0.4, fontSize: 17, bold: true });
    bullets(s, [
      ["Existing company found:", "the CRM stops you and shows the match and who owns it."],
      ["Open record", "to see it. Ask for it to request it from your manager."],
      ["Another BDE's company", "is read-only. You can see it, not change it, and its next step stays private."],
      ["Pool companies", "have no owner. Click Claim to take one."],
    ], { x: 6.4, y: 1.9, w: 6.33, h: 3.0, fontSize: 15 });
    tip(s, 6.4, 5.2, 6.33, 1.2, "Never add a copy", "with a slightly different name. Duplicates split the history and cause two BDEs to call the same person.", { tone: "red" });
    s.addNotes("The duplicate check compares names, websites, emails and phones. It blocks exact matches and shows who owns the company. If it belongs to someone else, use Ask for it; the request goes to management. Never work around it with a new spelling.");
  }
  {
    const s = content("The Companies list");
    const b = shot(s, "companies", M, 1.35, 8.0, 5.0);
    pin(s, b, 0.12, 0.25, 1); pin(s, b, 0.615, 0.25, 2); pin(s, b, 0.85, 0.195, 3); pin(s, b, 1.015, 0.25, 4); pin(s, b, 1.015, 0.168, 5);
    legend(s, 8.95, 1.4, 3.78, [
      ["View", "My companies, All companies, Pool, Clients, Not a fit, Recently added, No next step."],
      ["Search", "Filter the list by name."],
      ["Filters and Columns", "Narrow it down. Pick what to show."],
      ["Save view", "Keep a filter you use often."],
      ["New prospect", "Same as pressing N."],
    ], { gap: 0.1, rowH: 0.8 });
    T(s, "Red next step dates are overdue. Click a company name to open it.", { x: M, y: 6.45, w: 8, h: 0.3, fontSize: 13, color: C.accent5 });
    s.addNotes("Companies is the full list. BDEs start on My companies. No next step is a useful view to check once a shift; it should always be empty. Pool shows companies with no owner that anyone can claim.");
  }
  {
    const s = content("Pipeline");
    const b = shot(s, "pipeline", M, 1.35, 8.0, 5.0);
    pin(s, b, 0.155, 0.22, 1); pin(s, b, 0.155, 0.334, 2); pin(s, b, 0.155, 0.48, 3); pin(s, b, 0.415, 0.425, 4); pin(s, b, 0.84, 0.15, 5);
    legend(s, 8.95, 1.4, 3.78, [
      ["Leads by stage", "Count, overdue and oldest touch. Click a stage to list its companies."],
      ["The list", "Company, contact, last touch, next step."],
      ["Jobs board", "Plans received, Price sent, Won not paid, Paid this month, Lost this month."],
      ["Value and weighted", "Total value, and value times the chance to close."],
      ["Mine or Everyone", "Your work, or the whole team."],
    ], { gap: 0.1, rowH: 0.8 });
    T(s, "On the board:", { x: M, y: 6.45, w: 1.3, h: 0.32, fontSize: 12, bold: true, valign: "middle" });
    let cx = keys(s, ["J", "K"], 1.95, 6.45); T(s, "move between cards", { x: cx, y: 6.45, w: 1.7, h: 0.32, fontSize: 12, color: C.accent5, valign: "middle" });
    cx = keys(s, ["Enter"], cx + 1.7, 6.45); T(s, "open", { x: cx, y: 6.45, w: 0.5, h: 0.32, fontSize: 12, color: C.accent5, valign: "middle" });
    cx = keys(s, ["M"], cx + 0.55, 6.45); T(s, "move the stage", { x: cx, y: 6.45, w: 1.5, h: 0.32, fontSize: 12, color: C.accent5, valign: "middle" });
    s.addNotes("Pipeline is the big picture. Leads on top as a table because there are many of them; jobs below as a board. Moving a card forward opens the same short stage form. BDEs cannot drag a job backwards; that needs a manager.");
  }
  {
    const s = content("Deals: every job in one table");
    shot(s, "deals", M, 1.35, 8.0, 5.0);
    const items = [["Open jobs", "Everything still in play."], ["Bids this week", "Bid due in the next 7 days."], ["Won, not paid", "Money to collect."], ["Lost this month", "What slipped, and why."], ["All", "Every job, any stage."]];
    T(s, "Quick filters", { x: 8.95, y: 1.4, w: 3.8, h: 0.4, fontSize: 17, bold: true });
    items.forEach(([t, d], i) => {
      const y = 1.9 + i * 0.66;
      key(s, t, 8.95, y, { h: 0.34, size: 12 });
      T(s, d, { x: 8.95, y: y + 0.36, w: 3.8, h: 0.28, fontSize: 12, color: C.accent5 });
    });
    tip(s, 8.95, 5.35, 3.78, 1.0, "Score", "is the close score: how likely the job is to close. Work the high ones first.", { tone: "blue" });
    s.addNotes("Deals shows the same jobs as the Pipeline board, as a table. Bids this week and Won, not paid are the two views to check at the start of a shift. A red next step means it is overdue.");
  }
  {
    const s = content("Search or jump to");
    shot(s, "dlg-palette", M, 1.45, 6.2, 1.8);
    let cx = keys(s, ["Ctrl K"], M, 3.6, { h: 0.42, size: 15 }); cx = keys(s, ["or"], cx, 3.6, { h: 0.42 }); keys(s, ["/"], cx, 3.6, { h: 0.42, size: 15 });
    T(s, "opens search from anywhere.", { x: M, y: 4.15, w: 6, h: 0.35, fontSize: 15, color: C.accent5 });
    T(s, "What you can type", { x: 7.3, y: 1.45, w: 5.4, h: 0.4, fontSize: 17, bold: true });
    bullets(s, ["A company or contact name: Riley", "A reference: EP-0001 or D-0002", "Part of a phone number: 555 0142", "An email address, or a dialer capture", "A page: Pipeline, Dialer mode"], { x: 7.3, y: 1.95, w: 5.43, h: 2.4, fontSize: 15 });
    T(s, "Results show the owner and the stage. Use the arrow keys and Enter.", { x: 7.3, y: 4.45, w: 5.4, h: 0.6, fontSize: 14, color: C.accent5 });
    tip(s, M, 5.4, 12.13, 0.8, "A client calls back?", "Ctrl K, type the last four digits of their number, Enter. You are on their page before they finish saying hello.");
    s.addNotes("Search is the fastest way around. Companies, contacts and jobs all open the company page; a dialer capture opens Dialer mode on that capture. The phone search is the trick worth showing: inbound calls can be found by the last digits.");
  }
  {
    const s = content("Templates, Inbox and Settings");
    shot(s, "templates", M, 1.35, 6.6, 4.13);
    T(s, "Templates", { x: 7.5, y: 1.4, w: 5.2, h: 0.4, fontSize: 17, bold: true });
    T(s, "The call opening, emails and texts. Type a first name to fill it in, then Copy text. Your calling name is already in.", { x: 7.5, y: 1.85, w: 5.23, h: 1.0, fontSize: 14, color: C.accent5 });
    T(s, "Inbox and the bell", { x: 7.5, y: 3.0, w: 5.2, h: 0.4, fontSize: 17, bold: true });
    T(s, "Ownership answers, redlines and alerts meant for you. The bell shows how many are new.", { x: 7.5, y: 3.45, w: 5.23, h: 0.8, fontSize: 14, color: C.accent5 });
    T(s, "Settings", { x: 7.5, y: 4.4, w: 5.2, h: 0.4, fontSize: 17, bold: true });
    T(s, "Your email and calling name (the name clients hear; only Ali changes it), and Sign out.", { x: 7.5, y: 4.85, w: 5.23, h: 0.8, fontSize: 14, color: C.accent5 });
    tip(s, M, 5.85, 12.13, 0.7, "Shared PC?", "Always Sign out from Settings at the end of your shift.", { tone: "blue" });
    s.addNotes("Templates are the house wording, written to the copy standards. The Contractor opening is the call script. Ali sets each BDE's calling name, because it goes into every template and signature; BDEs see it in Settings but cannot change it.");
  }

  // ---- 7 Good habits ----
  divider("07", "Good habits", "Notes your team can use, what we never say, a daily checklist and practice drills.", "Last part: the habits that make the CRM worth having.");
  {
    const s = content("Write notes your team can use");
    T(s, "Weak", { x: M, y: 1.4, w: 5.9, h: 0.4, fontSize: 18, bold: true, color: HEX.red });
    T(s, "Strong", { x: 6.83, y: 1.4, w: 5.9, h: 0.4, fontSize: 18, bold: true, color: HEX.green });
    const pairs = [
      ["Notes", "called, interested", "Spoke to Robin, the estimator. Bidding Fire Station 12, due 14 Dec. Will send plans Monday. Uses Bluebeam."],
      ["Purpose", "Follow up", "Ask for the Fire Station 12 plans"],
      ["Voicemail", "vm", "Left voicemail for Alex about the drywall samples. Will try the office line Thursday."],
    ];
    pairs.forEach(([lab, bad, good], i) => {
      const y = 1.9 + i * 1.3;
      card(s, M, y, 5.9, 1.15, { fill: HEX.redTint });
      card(s, 6.83, y, 5.9, 1.15, { fill: HEX.greenTint });
      T(s, lab, { x: M + 0.25, y: y + 0.12, w: 2, h: 0.3, fontSize: 12, bold: true, color: C.accent5 });
      T(s, bad, { x: M + 0.25, y: y + 0.42, w: 5.4, h: 0.65, fontSize: 15 });
      T(s, lab, { x: 7.08, y: y + 0.12, w: 2, h: 0.3, fontSize: 12, bold: true, color: C.accent5 });
      T(s, good, { x: 7.08, y: y + 0.42, w: 5.4, h: 0.65, fontSize: 15 });
    });
    T(s, "Who you spoke to, what they said, the job and its date, what happens next. Someone else may make the next call.", { x: M, y: 5.95, w: 12.13, h: 0.6, fontSize: 15, bold: true });
    s.addNotes("The test for a good note: could another BDE pick up this company tomorrow and make a better call because of it? Name the person, the job, the date and the next action. The purpose shows on Today, so it should be an instruction.");
  }
  {
    const s = content("What we never say");
    const never = ["Never promise permit approval.", "Never say \"stamp only\".", "Never suggest we hold a license we do not hold.", "Never give a price before the scope team has seen the files.", "Never promise a delivery date the scope team has not confirmed."];
    T(s, "Never", { x: M, y: 1.4, w: 5.9, h: 0.4, fontSize: 18, bold: true, color: HEX.red });
    never.forEach((t, i) => { card(s, M, 1.9 + i * 0.78, 5.9, 0.66, { fill: HEX.redTint }); T(s, t, { x: M + 0.25, y: 1.9 + i * 0.78, w: 5.5, h: 0.66, fontSize: 15, valign: "middle" }); });
    T(s, "Always", { x: 6.83, y: 1.4, w: 5.9, h: 0.4, fontSize: 18, bold: true, color: HEX.green });
    const always = ["Use your calling name with clients.", "Short, plain sentences. Talk about bids, plans, addenda and deadlines.", "Name the job, the bid date or the sample you sent.", "Write \"Estipro Global\" with a small p.", "Aim for a reply, not a hard close."];
    always.forEach((t, i) => { card(s, 6.83, 1.9 + i * 0.78, 5.9, 0.66, { fill: HEX.greenTint }); T(s, t, { x: 7.08, y: 1.9 + i * 0.78, w: 5.5, h: 0.66, fontSize: 15, valign: "middle" }); });
    T(s, "These rules apply to calls, emails, texts and the notes you write.", { x: M, y: 5.95, w: 12.13, h: 0.4, fontSize: 14, color: C.accent5 });
    s.addNotes("These come from the design and estimating playbooks. PE stamping is coordinated with licensed engineers; we never say stamp only and never promise a permit will be approved. Prices and delivery dates come from the scope team, in writing, after file review.");
  }
  {
    const s = content("Daily checklist");
    const cols = [
      ["Start of shift", ["Sign in. Enable reminders if asked.", "Fix Needs a next step.", "Check Bids due soon: any No price yet?", "Look at Overdue and plan the order.", "Check your inbox and any redlines."]],
      ["During the shift", ["Follow-up mode (U) on Callable now.", "Log every touch right after it happens.", "Dialer calls: capture in Dialer mode (F).", "Record plans the moment drawings arrive.", "Record payments as soon as they land."]],
      ["End of shift", ["Overdue at zero.", "Every call, email and text logged.", "Dialer leads sorted: none 2 days old.", "Timed callbacks for tomorrow set in their time.", "Sign out if the PC is shared."]],
    ];
    cols.forEach(([t, list], i) => {
      const x = M + i * 4.1;
      card(s, x, 1.45, 3.9, 5.1);
      T(s, t, { x: x + 0.3, y: 1.65, w: 3.3, h: 0.45, fontSize: 19, bold: true, color: i === 2 ? C.text1 : C.text1 });
      list.forEach((it, j) => {
        s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x + 0.3, y: 2.3 + j * 0.82, w: 0.26, h: 0.26, rectRadius: 0.04, fill: { color: C.background1 }, line: { color: HEX.key, width: 1.25 }, objectName: "Checkbox" });
        T(s, it, { x: x + 0.7, y: 2.24 + j * 0.82, w: 3.0, h: 0.75, fontSize: 14 });
      });
    });
    s.addNotes("Print this slide for each desk during the first weeks. The start of shift list takes five minutes and prevents most problems. The end of shift list is how a manager knows the day is clean.");
  }
  {
    const s = content("When something goes wrong");
    const faq = [
      ["My sign-in link does not work", "It expired or was already used. Ask your admin for a new sign-in link."],
      ["I cannot edit a company", "Another BDE owns it. Click Ask for it."],
      ["Log and schedule will not save", "The next step is missing or the date is red. Fix it, then Ctrl Enter."],
      ["I moved a job too far", "BDEs cannot move a job backwards. Ask your manager."],
      ["A follow-up is not in Callable now", "Their office is closed. It is under Later today."],
      ["The company is already in the CRM", "Do not add a copy. Open it, or Ask for it."],
    ];
    faq.forEach(([q, a], i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = M + col * 6.15, y = 1.45 + row * 1.7;
      card(s, x, y, 5.95, 1.5);
      T(s, q, { x: x + 0.3, y: y + 0.2, w: 5.4, h: 0.45, fontSize: 16, bold: true });
      T(s, a, { x: x + 0.3, y: y + 0.7, w: 5.4, h: 0.65, fontSize: 14, color: C.accent5 });
    });
    s.addNotes("These are the questions that will come up in week one. If something else breaks, BDEs should take a screenshot and send it to Ali with the company name and the time.");
  }
  {
    const s = content("Coming in later releases");
    const later = [["Send email from the CRM", "Through your own company mailbox, logged by itself."], ["Email logging by BCC", "BCC a log address and the email files itself on the right company."], ["MightyCall calls", "Calls appear by themselves. You only tag the outcome."], ["Notes helper", "Turns rough notes into a clean summary and next step. You accept or change it."], ["Manager reports", "Command center, live floor, targets and reports."]];
    later.forEach(([t, d], i) => {
      const y = 1.45 + i * 0.92;
      card(s, M, y, 12.13, 0.8);
      badge(s, M + 0.25, y + 0.22, i + 1, { d: 0.36, fill: C.text2 });
      T(s, t, { x: M + 0.85, y, w: 3.6, h: 0.8, fontSize: 16, bold: true, valign: "middle" });
      T(s, d, { x: 4.6, y, w: 7.9, h: 0.8, fontSize: 14, valign: "middle", color: C.accent5 });
    });
    tip(s, M, 6.15, 12.13, 0.55, "Until then:", "log every call, email and text by hand. It takes seconds.", { tone: "blue" });
    s.addNotes("Set expectations: these are planned, not ready. Each one will come with a short update to this manual. For now, the BDE's job is to log every touch by hand, which is fast with the keyboard.");
  }
  {
    const s = content("Practice drills");
    T(s, "Practise on the demo, which uses made-up companies. Never practise on real ones.", { x: M, y: 1.35, w: 12.13, h: 0.4, fontSize: 15, color: C.accent5 });
    const drills = [
      ["Log a call in under 10 seconds", "Open Ridgeline Drywall & Acoustics. L, 1, type a note, Ctrl Enter.", "10 s"],
      ["Add a prospect in under 30 seconds", "N, company, decision maker, email, samples ticked, Create prospect.", "30 s"],
      ["Move a lead", "Open Cobalt Mechanical. Log 1 Connected, choose Awaiting project, type a job and mon.", "1 min"],
      ["Take a job to paid", "On Ridgeline: M to Mark won, M to Mark delivered, M to Record payment of 450.", "2 min"],
      ["Lose a job well", "Mark Lakeview Addition lost, pick a reason, give the company its next step.", "1 min"],
      ["Run a follow-up session", "U on Today. Clear three follow-ups without the mouse.", "3 min"],
      ["Capture and convert", "F, Tab twice, a phone number, Enter. Then J, Enter, pick a sample set, Create prospect.", "1 min"],
      ["Keep the next step", "Press O on a company, write a note, Save note. The next step does not change.", "30 s"],
    ];
    drills.forEach(([t, d, time], i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = M + col * 6.15, y = 1.9 + row * 1.15;
      card(s, x, y, 5.95, 1.03);
      badge(s, x + 0.25, y + 0.2, i + 1, { d: 0.4, size: 14 });
      T(s, t, { x: x + 0.8, y: y + 0.14, w: 4.0, h: 0.4, fontSize: 16, bold: true });
      T(s, time, { x: x + 4.85, y: y + 0.14, w: 0.85, h: 0.4, fontSize: 14, bold: true, color: C.accent1, align: "right" });
      T(s, d, { x: x + 0.8, y: y + 0.52, w: 4.9, h: 0.46, fontSize: 12.5, color: C.accent5 });
    });
    s.addNotes("Run these with each BDE, timing the first two. The demo is on Ali's PC: double-click Open CRM in browser. Anything changed in the demo stays in that browser only, so it is safe to experiment. Repeat drill 1 until everyone is under 10 seconds.");
  }
  {
    const s = content("Keyboard quick reference");
    const groups = [
      ["Anywhere", M, 1.35, [[["Ctrl K"], "Search or jump to"], [["/"], "Search"], [["N"], "New prospect"], [["F"], "Dialer mode"], [["U"], "Follow-up mode"], [["G", "T"], "Today"], [["G", "P"], "Pipeline"], [["G", "C"], "Companies"], [["G", "D"], "Deals"], [["G", "I"], "Inbox"], [["?"], "All shortcuts"], [["Esc"], "Close a dialog"]]],
      ["On Today", 4.75, 1.35, [[["J", "K"], "Move down and up"], [["Enter"], "Open the company"], [["L"], "Log"], [["Shift S"], "Snooze"], [["X"], "Select"]]],
      ["In Dialer mode", 4.75, 4.15, [[["Enter"], "Save the capture"], [["J", "K"], "Move in the list"], [["E"], "Edit"], [["Shift D"], "Drop"], [["C"], "Back to the capture bar"]]],
      ["On a company", 8.85, 1.35, [[["L"], "Call"], [["E"], "Email"], [["X"], "Text"], [["O"], "Note"], [["1", "to", "7"], "Call outcome"], [["S"], "Jump to next step"], [["Shift S"], "Snooze"], [["Ctrl Enter"], "Log and schedule"], [["D"], "Record plans"], [["M"], "Next stage"], [["["], "Fold left column"]]],
    ];
    groups.forEach(([t, x, y0, list]) => {
      T(s, t, { x, y: y0, w: 3.9, h: 0.4, fontSize: 17, bold: true, color: C.accent1 });
      list.forEach(([k, d], i) => {
        const y = y0 + 0.48 + i * 0.4;
        keys(s, k, x, y, { h: 0.3, size: 11 });
        T(s, d, { x: x + 1.55, y, w: 2.4, h: 0.3, fontSize: 13, valign: "middle" });
      });
    });
    s.addNotes("Print this one too. Nobody learns all of it at once. Week one: Ctrl K, L, 1 to 7, Ctrl Enter, F for Dialer mode, U for Follow-up mode. Week two: J and K on Today, D and M on a company.");
  }
  {
    const s = pres.addSlide({ masterName: "Title", sectionTitle: section });
    s.addText("Every prospect. Every next step. Every shift.", { placeholder: "title" });
    s.addText("Questions or problems: ask Ali.", { placeholder: "body" });
    s.addText("Estipro Global, LLC  |  (314) 877-8007  |  estiproglobal.com", { placeholder: "foot" });
    s.addNotes("Close by repeating the one rule: every open company and job has exactly one next step. Ask each BDE to sign in, set their password and complete drill 1 before the end of the session.");
  }

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT, "slides:", pres.slides.length);
}
build().catch((e) => { console.error(e); process.exit(1); });
