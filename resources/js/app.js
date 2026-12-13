// AiUpScale desktop app. Talks to the engine with `docker exec` (no web port needed).
// PRIVACY: only metadata is shown. No thumbnails or previews.
const VERSION = window.NL_APPVERSION || "0.0.0";   // set by the build from neutralino.config.json
const ENGINE = 'docker exec aiupscale-engine python3 /workspace/aiupscale/engine/cli.py';
let preset = null, review = null, last = null, busy = false, built = false;
let picked = new Set();
let rowPreset = new Map();   // each video keeps its own preset
let rowSet = new Map();      // ...and its own model set (normal / heavy)
let mset = "normal";
let working = null, workStart = 0, workTimer = null;   // "Reviewing…" / "Starting…" shown blinking with seconds
let shownOrder = [], folderSort = new Map(), folded = new Set();
let gameWant = null, sorting = "";                  // gaming mode on/off on its way (button blinks) · queue sort on its way (menu blinks)
const SORT_OPTS = [["", "Sort…"], ["quick", "Quickest work first"], ["slow", "Longest work first"], ["short", "Shortest video first"], ["long", "Longest video first"],
  ["small", "Smallest file first"], ["big", "Biggest file first"], ["created_old", "Recorded: oldest first"], ["created_new", "Recorded: newest first"],
  ["pc_old", "On this PC: oldest first"], ["pc_new", "On this PC: newest first"]];
const estOf = i => i.plans[pOf(i.name)].est_s[sOf(i.name)];
const recOf = i => (i.meta && i.meta.created) || "9999";       // unknown recording date sorts last
const REVIEW_SORT = {
  quick: i => estOf(i), slow: i => -estOf(i), short: i => i.length_s, long: i => -i.length_s,
  small: i => i.size_mb, big: i => -i.size_mb,
  created_old: i => recOf(i), created_new: i => recOf(i) === "9999" ? "\uffff" : String.fromCharCode(...[...recOf(i)].map(c => 200 - c.charCodeAt(0))),
  pc_old: i => i.pc_date || 0, pc_new: i => -(i.pc_date || 0)
};
// Grain (film grain added at the very end): per video, changeable until the video starts
const GRAINS = [[0, "Off"], [5, "Light"], [9, "Strong"]];
const gDef = () => (last && last.grain_default != null ? last.grain_default : 5);
const grainSeg = (cur, attrs, pendOf) => `<span class="grainrow" title="Fine film grain added at the very end (after upscale and smooth motion). Off = cleanest picture, smallest file."><span class="glbl">Grain</span><span class="mini-seg" role="group" aria-label="Grain">${GRAINS.map(([v, l]) =>
  `<button type="button" class="${v === cur ? "on" : ""}${pendOf ? pendOf(v) : ""}" ${attrs(v)}>${l}</button>`).join("")}</span></span>`;
function rowHtml(i, n, keys, s) {
  if (!i.ok) return item("bad", i.file || i.name, "", esc(i.note));
  const rp = i.plans[pOf(i.name)] ? pOf(i.name) : Object.keys(i.plans)[0], rs = sOf(i.name), p = i.plans[rp], on = picked.has(i.name);
  const ests = keys.map(k => `<button type="button" class="est${k === rp ? " on" : ""}" data-k="${k}"><b>${esc(i.plans[k].est[rs])}</b>${esc(s.presets[k])}</button>`).join("");
  const seg = "";
  return `<div class="item pick${on ? "" : " off"}" data-n="${n}"><span class="check"></span><div>
    <div class="top">${playBtn(inbDir().replace(/\\/g, "/") + "/" + i.name, i.file || i.name)}${nm(i.file || i.name)}${seg}<span class="len"><small>length</small>${esc(i.length)}</span></div>
    <div class="meta">${esc(i.src)} <span class="arr">➜</span> ${esc(p.dst)}${i.hdr ? " · HDR kept" : ""} · ~${esc(p.out_mb)} MB</div>
    <div class="ests" style="grid-template-columns:repeat(${cols()},minmax(0,1fr))">${ests}</div>
    <div class="optrow">${grainSeg(gOf(i.name), v => `data-rg="${v}"`)}</div>
    ${i.long && (!last || last.save_progress !== false) ? `<div class="splitrow">Long video · progress is saved as it goes</div>` : ""}</div></div>`;
}
function setWorking(t) {
  working = t; workStart = Date.now(); clearInterval(workTimer);
  if (t) workTimer = setInterval(showWorking, 1000);
  showWorking();
}
function showWorking() {
  const b = $("btn"); if (!working) return;
  const sec = Math.floor((Date.now() - workStart) / 1000);
  b.innerHTML = `<span class="blink">${esc(working)}</span>${sec >= 2 ? ` <small class="secs">${sec}s</small>` : ""}`; b.disabled = true;
}
const sOf = n => "normal";            // Heavy is kept in the engine but not offered in the app
const pOf = n => rowPreset.get(n) || preset;
let rowGrain = new Map();     // each reviewed video's grain (0 / 5 / 9)
const gOf = n => rowGrain.has(n) ? rowGrain.get(n) : gDef();
const $ = id => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
// Windows path of the AiUpScale folder (the exe lives in AiUpScale\app). Neutralino gives "/" slashes, Explorer needs "\".
async function root() {
  let p = String(window.NL_PATH || "").replace(/\//g, "\\").replace(/\\+$/, "");
  if (/\\app$/i.test(p)) return p.replace(/\\app$/i, "");
  const home = await Neutralino.os.getEnv("USERPROFILE");
  return `${home}\\Videos\\AiUpScale`;
}

// the app's own folder (installed: %LOCALAPPDATA%\Programs\AiUpScale; old copy: AiUpScale\app). Its PowerShell helpers live there.
async function scriptDir() { return String(window.NL_PATH || "").replace(/\//g, "\\").replace(/\\+$/, "") || (await root()) + "\\app"; }

// ---- Watch: the PLAY library in its own window (plays straight from this PC) ----
let watchWin = false;
async function openWatch() {
  const b = $("watchBtn"); if (watchWin) return; watchWin = true; b.classList.add("pend");
  try {
    const r = await engine("tv local");
    if (!r || !r.url) throw new Error("no link");
    try {
      await Neutralino.window.create(`/watch.html?u=${encodeURIComponent(r.url)}`, { title: "AiUpScale PLAY", width: 1280, height: 780, minWidth: 640, minHeight: 420, center: true,
        icon: "/resources/icons/app.png", enableInspector: false, exitProcessOnClose: true });
    } catch (e) { await openUrl(r.url); }               // no window: the default browser plays it too
  } catch (e) { $("msg").textContent = "The engine isn't answering yet, so Watch can't open. Is Docker running?"; }
  setTimeout(() => { b.classList.remove("pend"); watchWin = false; }, 1500);
}

async function engine(args) {
  const r = await Neutralino.os.execCommand(`${ENGINE} ${args}`);
  if (r.exitCode !== 0) throw new Error(r.stdErr || "engine not reachable");
  return JSON.parse(r.stdOut.trim().split("\n").pop());
}
async function openDone() { Neutralino.os.execCommand(`explorer.exe "${await root()}\\done"`, { background: true }); }
const inbDir = () => (last && last.inbox_dir) || "inbox";      // the upscaling inbox (inbox\\<profile>), from the engine
async function openInbox() { Neutralino.os.execCommand(`explorer.exe "${await root()}\\${inbDir()}"`, { background: true }); }

let builtKeys = "";
// ---- Screen check (once per start): the smoothest motion worth making = the screen's top refresh rate ----
async function checkScreen() {
  let max = 0, cur = 0;
  try {
    const r = await Neutralino.os.execCommand(`powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "${await scriptDir()}\\monitor.ps1"`);
    const j = JSON.parse((r.stdOut || "").trim().split(/\r?\n/).pop()); max = j.max || 0; cur = j.current || 0;
  } catch (_) {}
  if (!max) { try { const d = await Neutralino.computer.getDisplays(); max = cur = Math.round(Math.max(...d.map(x => x.refreshRate || 0))); } catch (_) {} }
  if (max) { try { await engine(`screen ${max} ${cur}`); builtKeys = ""; } catch (_) {} }
}
setTimeout(checkScreen, 1500);
const cols = () => Math.max(2, Math.ceil(Object.keys((last && last.presets) || {}).length / 2));   // FHD row + 2K row
function drawPresets(p) {
  const ks = Object.keys(p).join("|"); if (ks === builtKeys) return; builtKeys = ks;
  $("presets").innerHTML = ""; $("presets").style.gridTemplateColumns = `repeat(${Math.max(2, Math.ceil(Object.keys(p).length / 2))},minmax(0,1fr))`;
  for (const [k, label] of Object.entries(p)) {
    const b = document.createElement("button");
    b.className = "chip"; b.textContent = label; b.dataset.k = k;
    if (last && last.screen_fps && label.endsWith("· " + last.screen_fps)) { b.classList.add("screen"); b.title = `Your screen's top refresh rate (${last.screen_fps} Hz): the smoothest motion it can show`; }
    b.onclick = () => { preset = k; if (review) for (const n of allVids()) rowPreset.set(n, k); paint(); };   // applies to every video in the list
    $("presets").appendChild(b);
  }
}
function finAtFull(t) {                 // "13 Dec 09:09": always the date, so "updated" is clear
  const d = new Date(t * 1000);
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + " " + d.toTimeString().slice(0, 5);
}
function finAt(t) {                     // "16:01" today, "8 Dec 16:01" before
  const d = new Date(t * 1000), n = new Date(), hhmm = d.toTimeString().slice(0, 5);
  return d.toDateString() === n.toDateString() ? hhmm : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) + " " + hhmm;
}
// long file names: cut with "…", and slide sideways while the pointer is over them so the whole name can be read
const nm = t => `<span class="fname"><span class="ftxt">${esc(t)}</span></span>`;
document.addEventListener("mouseover", e => {
  const f = e.target.closest && e.target.closest(".fname"); if (!f || f.classList.contains("slide")) return;
  const over = f.scrollWidth - f.clientWidth;
  if (over <= 2) return;
  f.style.setProperty("--shift", `-${over + 6}px`);
  f.style.setProperty("--dur", `${Math.max(2, over / 45 + 1.2)}s`);     // about 45 px per second, plus pauses
  f.classList.add("slide");
  f.addEventListener("mouseleave", () => f.classList.remove("slide"), { once: true });
});
function whenAt(secs) {                 // "17:44" today, "tomorrow 07:47", or "Fri 11 Dec 07:47"
  const d = new Date(Date.now() + secs * 1000), n = new Date(), hhmm = d.toTimeString().slice(0, 5);
  const tm = new Date(n); tm.setDate(n.getDate() + 1);
  if (d.toDateString() === n.toDateString()) return `today ${hhmm}`;
  if (d.toDateString() === tm.toDateString()) return `tomorrow ${hhmm}`;
  return d.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) + " " + hhmm;
}
function hm(sec) { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60);
  return h ? `${h} h ${m} min` : m ? `${m} min` : `${sec} s`; }
function fmt(sec) { sec = Math.round(sec); const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), x = sec % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(x).padStart(2, "0")}` : `${m}:${String(x).padStart(2, "0")}`; }
function item(cls, name, time, meta, extra = "") {
  return `<div class="item ${cls}"><div class="top"><span class="name">${esc(name)}</span><span class="time">${esc(time)}</span></div><div class="meta">${meta}</div>${extra}</div>`;
}
const allVids = () => review ? review.items.filter(i => i.ok).map(i => i.name) : [];
function drawSets() {
  $("sets").hidden = true; return;
  $("sets").hidden = false;
  const ss = new Set(allVids().map(sOf)); const shown = ss.size === 1 ? [...ss][0] : (ss.size ? null : mset);
  $("sets").innerHTML = Object.entries(review.sets).map(([k, v]) =>
    `<button class="chip set${k === shown ? " on" : ""}" data-set="${k}">${esc(v.label)}<small>${esc(v.note)}</small></button>`).join("");
}
function paint() {
  let shown = preset;
  if (review) { const ps = new Set(allVids().map(pOf)); shown = ps.size === 1 ? [...ps][0] : (ps.size ? null : preset); }
  for (const b of $("presets").children) b.classList.toggle("on", b.dataset.k === shown);
  const s = last; if (!s) return;
  drawSets();
  const btn = $("btn");
  if (review) {
    const keys = Object.keys(s.presets);
    // group by folder (the last folder level that holds the files); each group can be sorted, folded, and (un)selected
    const groups = new Map();
    review.items.forEach((i, n) => { const g = i.folder || ""; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(n); });
    const multi = groups.size > 1 || [...groups.keys()][0] !== "";
    shownOrder = [];
    let html = "";
    for (const [g, idx] of groups) {
      const vids = idx.filter(n => review.items[n].ok), key = folderSort.get(g) || "";
      const sorter = REVIEW_SORT[key];
      const order = sorter ? [...vids].sort((a, b) => sorter(review.items[a]) < sorter(review.items[b]) ? -1 : sorter(review.items[a]) > sorter(review.items[b]) ? 1 : a - b) : vids;
      const rest = idx.filter(n => !review.items[n].ok);
      shownOrder.push(...order);
      const nSel = vids.filter(n => picked.has(review.items[n].name)).length;
      const st = nSel === 0 ? "" : nSel === vids.length ? " on" : " some";
      const closed = folded.has(g);
      const flen = vids.reduce((t, n) => t + (review.items[n].length_s || 0), 0);
      if (multi) html += `<div class="folder${closed ? " closed" : ""}" data-fd="${esc(g)}">
        <span class="fchk${st}" data-fall="1" title="Select / unselect every video in this folder"></span>
        <span class="ftitle" data-ffold="1"><span class="chev">${closed ? "▸" : "▾"}</span>📁 ${esc(g || "Inbox")} <span class="fto">→ done${g ? " › " + esc(g.replace(/\//g, " › ")) : ""}</span>
        <span class="fcount"><span class="flen">${hm(flen)}</span> · ${nSel} of ${vids.length} selected</span></span>
        <button class="fopen" data-fopen="1" title="Open this folder in File Explorer">Open folder</button>
        ${vids.length > 1 ? `<select class="sort fsort" data-fs="${esc(g)}" title="Sort the videos in this folder">${SORT_OPTS.map(([v, l]) => `<option value="${v}"${v === key ? " selected" : ""}>${l}</option>`).join("")}</select>` : ""}</div>`;
      if (closed) continue;
      html += [...order, ...rest].map(n => rowHtml(review.items[n], n, keys, s)).join("");
    }
    const ae = document.activeElement;
    if (!(ae && ae.classList && ae.classList.contains("fsort")) && !$("inbox").querySelector(".fname.slide")) $("inbox").innerHTML = html;
    const sel = review.items.filter(i => i.ok && picked.has(i.name));
    const tot = sel.reduce((t, i) => t + i.plans[pOf(i.name)].est_s[sOf(i.name)], 0);
    const gb = sel.reduce((t, i) => t + i.plans[pOf(i.name)].out_mb, 0) / 1000;
    const combos = {};
    for (const i of sel) { const key = `${s.presets[pOf(i.name)]}`; combos[key] = (combos[key] || 0) + 1; }
    const mix = Object.entries(combos).map(([k, c]) => `${c} × ${k}`).join(" · ");
    const fin = whenAt(tot + (s.left_s || 0));
    const fits = gb < review.free_gb;
    $("summary").innerHTML = review.count
      ? `<p class="sum">${sel.length} of ${review.count} selected · ${hm(sel.reduce((t, i) => t + (i.length_s || 0), 0))} of video · about ${hm(tot)} of work</p>
         <p class="sub">${esc(mix || s.presets[preset])} · done by ${fin} · needs ~${gb.toFixed(1)} GB of ${review.free_gb} GB free${review.calibrated ? "" : " · rough until the first video finishes"}</p>` : "";
    $("selAll").hidden = !review.count;
    $("selAll").textContent = sel.length === review.count ? "Select none" : "Select all";
    const toQueue = !!(s.current || (s.queue && s.queue.length));
    const nv = `${sel.length} video${sel.length > 1 ? "s" : ""}`;
    btn.textContent = sel.length ? (toQueue ? `Add ${nv} to queue` : `Start ${nv}`) : (toQueue ? "Select videos to add" : "Select videos to start");
    btn.disabled = busy || !sel.length || !fits;
    if (working) showWorking();
    $("msg").textContent = sel.length && !fits ? `Not enough space: the video folder budget is ${last && last.budget_gb ? last.budget_gb : 100} GB.` : "";
  } else {
    $("selAll").hidden = true;
    $("inbox").innerHTML = s.inbox
      ? `<p class="hint">${s.inbox} file${s.inbox > 1 ? "s" : ""} waiting. Press Review to see details and time.</p>`
      : `<p class="hint">Inbox is empty. Drop videos into the inbox folder.</p>`;
    $("summary").innerHTML = "";
    btn.textContent = "Review"; btn.disabled = false;
    if (working) showWorking();
  }
  let now = "";
  const at = secs => whenAt(secs);                                                       // local PC time, with the day
  let gameTxt = "";
  if (s.gaming) {
    if (s.current && s.gaming.when === "now") {
      const el = Math.floor(Date.now() / 1000 - (s.gaming.since || Date.now() / 1000));
      gameTxt = `<span class="count">Saving progress… ${Math.max(1, 20 - el)}</span>` + (el > 20 ? " (finishing the AI set-up first)" : "");
    } else if (s.current) gameTxt = "Finishing the current video, then pausing.";
    else gameTxt = "Paused. Your game has the GPU." + (s.queue.length && s.queue[0].saved_pct ? ` Saved at ${s.queue[0].saved_pct}%.` : "");
  }
  const gameLine = s.gaming ? `<div class="gline"><b>🎮 Gaming mode</b> · ${gameTxt} Tap <b>Gaming</b> at the top to resume.</div>`
    : s.paused ? `<div class="pline"><span><b>⏸ Paused</b> · ${s.current ? "the queue waits after this video." : s.queue.length ? `${esc((s.queue[0].show || s.queue[0].name))} continues from its next step.` : "Nothing new starts."}</span><button class="act${resumePend ? " pend" : ""}" id="resumeBtn">▶ Continue</button></div>` : "";
  if (s.overall) {
    const o = s.overall;
    $("overall").innerHTML = `<div class="hero${s.gaming ? " game" : ""}">${gameLine}<div class="top" style="display:flex;justify-content:space-between;align-items:flex-end">
      <div><div class="lbl2">All videos</div><div style="font-size:15px;font-weight:600;margin-top:2px">${o.done} of ${o.total} done</div></div>
      <span class="pct">${Math.floor(o.pct)}%</span></div>
      <div class="bar"><i style="width:${Math.max(o.pct, 1)}%"></i></div>
      <div class="row2" style="display:flex;justify-content:space-between;color:var(--mute)"><span>${esc(o.elapsed)} so far · about ${hm(s.left_s)} left</span><span class="when">${s.gaming ? "Paused for gaming" : s.paused ? "Paused" : "All done " + at(s.left_s)}</span></div></div>`;
  } else if (s.gaming || s.paused) $("overall").innerHTML = `<div class="hero${s.gaming ? " game" : ""} solo">${gameLine}</div>`;
  $("overallWrap").hidden = !s.overall && !s.gaming && !s.paused;
  drawGameBtn();
  if (s.current) {
    const c = s.current, enh = !String(c.phase || "").startsWith("Preparing");
    if (!c.stopping && stopReq && stopReq.n === c.name) c.stopping = stopReq.a;
    now += `<div class="prog cur"><div class="top"><span class="name nrow" style="font-weight:600">${playBtn("work/queue/" + c.name, c.show || c.name)}${nm(c.show || c.name)}${c.redo ? '<span class="tag-redo">REDOING</span>' : ""}</span>
      <span class="acts">${c.plan ? `<button class="act${pauseReq && pauseReq.n === c.name ? " pend" : ""}" data-a="pausestep" data-n="${esc(c.name)}" data-on="${c.pausing ? "off" : "on"}" ${c.stopping ? "disabled" : ""} title="${c.pausing ? "Don't pause: keep working through the queue" : "This step finishes and is kept, then everything waits until you press Continue"}">${c.pausing ? "Keep going" : "⏸ Pause after this step"}</button>` : ""}<button class="act${c.stopping === "requeue" ? " pend" : ""}" data-a="requeue" data-n="${esc(c.name)}" ${c.stopping ? "disabled" : ""}>Move to queue</button><button class="act red${c.stopping === "cancel" ? " pend" : ""}" data-a="cancel" data-n="${esc(c.name)}" ${c.stopping ? "disabled" : ""}>Cancel</button><span style="font-weight:700;margin-left:4px">${Math.floor(c.pct)}%</span></span></div>
      <div class="lbl2">${esc(c.src || "")} <span class="goal dark"><span class="arr">➜</span> ${esc(s.presets[c.preset] || c.preset)}</span></div>
      ${c.stopping || !c.plan ? `<div class="lbl2">${c.stopping ? `<span class="pend"><b>${c.stopping === "cancel" ? "Cancelling…" : c.stopping === "requeue" ? "Moving to queue…" : "Stopping…"}</b></span> saving what's done` : esc(c.phase)}</div>` : ""}
      <div class="bar"><i class="${enh ? "" : "pulse"}" style="width:${Math.max(c.pct, 2)}%"></i></div>
      ${c.parts > 1 ? `<div class="parts" title="Parts">${Array.from({ length: c.parts }, (_, k) => `<i class="${k < c.part - 1 ? "done" : k === c.part - 1 ? "now" : ""}"></i>`).join("")}</div>` : ""}
      ${!c.stopping && c.plan ? stepTrack(c) : ""}
      ${!c.stopping && c.pausing ? `<div class="lbl2 pausing">⏸ Pauses when this step ends${c.step_left ? ` · in about ${esc(c.step_left)}` : ""}. Nothing is lost.</div>` : ""}
      <div class="row2"><span>${enh && c.step_need ? `Step ${c.step_i} of ${c.plan.length} · ${(c.step_frames || 0).toLocaleString()} / ${c.step_need.toLocaleString()} frames · ${c.fps_rate} fps` : enh && c.plan && !c.step_need ? `Step ${c.step_i} of ${c.plan.length} · ${esc(c.elapsed)} so far` : enh ? `${c.frames.toLocaleString()} / ${c.total_frames.toLocaleString()} frames · ${c.fps_rate} fps` : esc(c.elapsed) + " so far"}</span><span>${esc(c.left)} left · done ${whenAt(c.left_s || 0)}</span></div>
      ${s.save_progress === false ? "" : `<div class="row2 saved"><span>💾 ${c.saved_at ? `Saved ${ago(c.saved_at)} · ${Math.floor(100 * (c.safe_frames || 0) / Math.max(c.total_frames || 1, 1))}% safe` : "Saving starts after the first few minutes"}</span></div>`}</div>`;
  }
  now += liteCard(s.lite);
  if (s.queue.length) now += `<div class="row-head" style="margin:14px 0 8px"><span class="lbl2" style="font-size:13px;color:var(--mute)">Waiting · ${s.queue.length}</span>
    ${s.queue.length > 1 ? `<select class="sort${sorting ? " pend" : ""}" id="sortSel" title="Sort the waiting videos"${sorting ? " disabled" : ""}><option value="">Sort queue…</option><option value="quick">Quickest work first</option><option value="slow">Longest work first</option><option value="short">Shortest video first</option><option value="long">Longest video first</option><option value="small">Smallest file first</option><option value="big">Biggest file first</option><option value="created_old">Recorded: oldest first</option><option value="created_new">Recorded: newest first</option><option value="pc_old">On this PC: oldest first</option><option value="pc_new">On this PC: newest first</option></select>` : ""}</div>`;
  const qDone = []; { let t = (s.current && s.current.left_s) || 0; s.queue.forEach((q, i) => { t += q.est_s || 0; qDone[i] = t; }); }
  s.queue.forEach((q, i) => {
    const seg = "";
    const pills = q.plans && Object.keys(q.plans).length ? `<div class="ests" style="grid-template-columns:repeat(${cols()},minmax(0,1fr))">${Object.keys(s.presets).map(k =>
      `<button type="button" class="est${k === q.preset ? " on" : ""}${pend(q.name, "preset", k)}" data-qe="preset" data-v="${k}" data-n="${esc(q.name)}"><b>${esc((q.plans[k] || {})["normal"] || "")}</b>${esc(s.presets[k])}</button>`).join("")}</div>` : "";
    const gq = q.grain != null ? q.grain : gDef();
    const grain = `<div class="optrow">${grainSeg(gq, v => `data-qe="grain" data-v="${v}" data-n="${esc(q.name)}"`, v => pend(q.name, "grain", String(v)))}</div>`;
    const split = q.saved_pct ? `<div class="splitrow">💾 ${q.saved_pct}% saved · continues from there</div>` : "";
    now += `<div class="item${pending.some(p => p.n === q.name && (p.a === "up" || p.a === "down")) ? " moving" : ""}"><div class="name nrow">${playBtn("work/queue/" + q.name, q.show || q.name)}${nm(q.show || q.name)}${q.redo ? '<span class="tag-redo">REDOING</span>' : ""}<span class="qdone">${s.gaming || s.paused ? "paused" : "done " + whenAt(qDone[i] || 0)}</span></div><div class="qrow">
      <div class="meta" style="min-width:0">${esc(q.src || "")} <span class="goal"><span class="arr">➜</span> ${esc(s.presets[q.preset] || q.preset)}</span></div>
      <span class="acts"><span class="w">waiting · ${esc(q.est || "")}</span>${seg}<button class="act icon${pend(q.name, "up")}" data-a="up" data-n="${esc(q.name)}" ${i === 0 ? "disabled" : ""} title="Move up">↑</button><button class="act icon${pend(q.name, "down")}" data-a="down" data-n="${esc(q.name)}" ${i === s.queue.length - 1 ? "disabled" : ""} title="Move down">↓</button><button class="act red${pend(q.name, "cancel")}" data-a="cancel" data-n="${esc(q.name)}">Cancel</button></span></div>${pills}${grain}${split}</div>`;
  });
  // don't redraw the list while the sort menu is open (it would close it)
  if (!(document.activeElement && document.activeElement.id === "sortSel") && !$("now").querySelector(".fname.slide")) { $("now").innerHTML = now; }
  $("nowWrap").hidden = !now;

  if (!$("done").querySelector(".fname.slide")) $("done").innerHTML = (s.done.length ? "" : `<p class="hint">Finished videos appear here.</p>`) + s.done.map(d =>
    `<div class="item done"><div class="qrow"><div style="min-width:0"><div class="name nrow">${playBtn("done/" + d.file, d.name)}${d.orig && !d.added ? cmpBtn("done/_originals/" + d.orig, "done/" + d.file, d.src, d.out, d.name) : ""}${quadBtn(d)}${nm(d.name)}</div>
      <div class="meta">${d.folder ? `📁 ${esc(d.folder)} · ` : ""}${esc(d.src || "")} <span class="goal"><span class="arr">➜</span> ${esc(d.out)}</span>${d.light_mb ? ` <span class="ltag2" title="Light version for streaming (same size and frame rate): Full | Light switch in PLAY">⚡ Light ${mbTxt(d.light_mb)}</span>` : ""}</div>
      <div class="meta" style="font-size:11px">${d.finished ? `Finished ${finAt(d.finished)} · ` : ""}${esc(d.config || "")} · <span style="color:var(--ok)">${esc(d.took)}</span>${d.steps ? ` · ${esc(d.steps)}` : ""}</div>
      <div class="meta okeep" style="font-size:11px">${d.star ? "★ Original kept for good" : d.orig_until ? `Original kept until ${finAt(d.orig_until)}, then trash (7 days)` : d.orig_trash ? "Original is in the trash · ★ or Redo brings it back" : ""}</div></div>
      <span class="acts"><button class="act star${d.star ? " on" : ""}${pend(d.id, "star")}" data-a="star" data-n="${esc(d.id)}" data-v="${d.star ? "off" : "on"}" title="${d.star ? "Kept: the original is never moved to the trash. Click to undo." : "Keep the original for good (never moved to the trash)"}">★</button><button class="act" data-a="open" data-f="${esc(d.file)}">Open</button><button class="act${pend(d.id, "redo")}" data-a="redo" data-n="${esc(d.id)}" title="Same settings, latest engine, end of the queue">Redo</button></span></div></div>`).join("")
    + (s.failed ? `<p class="sub" style="color:var(--warn)">${s.failed} file${s.failed > 1 ? "s" : ""} failed · see ${esc(inbDir())}\\_failed</p>` : "");
  $("doneWrap").hidden = false;
  { const pl = s.play, b = $("watchBtn");     // 0.19.5: hover the Watch button -> which PLAY is installed, and when
    b.title = pl && pl.version ? `AiUpScale PLAY ${pl.version} · updated ${pl.updated ? finAtFull(pl.updated) : "?"}` : "Watch your library on this PC"; }
  $("ver").textContent = `App ${VERSION}${s.play && s.play.version ? ` · Engine & PLAY ${s.play.version}` : ""} · Videos ${s.used_gb} of ${s.budget_gb} GB · AI models ${s.engine_gb ?? "?"} of ${s.engine_budget_gb ?? 75} GB`;
  const full = s.used_gb > s.budget_gb ? "Video folder is over its 50 GB budget. Work is paused."
    : (s.engine_gb > s.engine_budget_gb ? `Engine disk is over ${s.engine_budget_gb} GB. Work is paused.` : "");
  if (full) $("msg").textContent = full;
}
let tickBusy = false, actionSeq = 0, pointerDown = false;
let pauseReq = null;         // {n, on}: Pause after this step / Keep going pressed, until the engine shows it
let resumePend = false;      // ▶ Continue pressed, until the queue is no longer paused
let stopReq = null;          // {n, a}: Cancel / Move to queue pressed on the working card, until that video has left
let pending = [];            // changes sent to the engine and not confirmed yet: {n, qe, v} or {n, a}
const pend = (n, key, v) => pending.some(p => p.n === n && (p.qe === key || p.a === key) && (v === undefined || p.v === undefined || p.v === v)) ? " pend" : "";
document.addEventListener("pointerdown", () => { pointerDown = true; }, true);
document.addEventListener("pointerup", () => { setTimeout(() => { pointerDown = false; }, 0); }, true);
async function tick(force) {
  if (tickBusy && !force) return;                 // one status call at a time (docker exec is slow on Windows)
  if (pending.length) return;                      // a change is on its way: keep showing it (blinking) until confirmed
  tickBusy = true;
  const seq = actionSeq;
  try {
    const s = await engine("status");
    if (seq !== actionSeq || pending.length) return;   // the user changed something meanwhile: this answer is old
    if (stopReq && (!s.current || s.current.name !== stopReq.n)) stopReq = null;
    if (pauseReq && (!s.current || s.current.name !== pauseReq.n || !!s.current.pausing === pauseReq.on || (pauseReq.on && s.paused))) pauseReq = null;
    if (resumePend && !s.paused) resumePend = false;   // the video has left: stop blinking
    if (pointerDown) { last = s; return; }          // don't redraw under a press (a redraw would swallow the click)
    if (last && review && s.inbox !== last.inbox) review = null;
    last = s; drawEm(s.email); drawPresets(s.presets); if (!preset || !s.presets[preset]) preset = s.default;
    $("screenNote").textContent = s.screen_fps ? `Your screen: up to ${s.screen_fps} Hz` +
      (s.screen_fps_current && s.screen_fps_current < s.screen_fps ? ` (Windows uses ${s.screen_fps_current} Hz now: raise it in Display settings)` : "") : "";
    const g = (s.gpu || "").split(",").map(x => x.trim());
    $("dot").className = "dot on";
    $("st").textContent = `Engine ready${g[0] ? ` · ${g[0].replace("NVIDIA GeForce ", "")} · ${Math.round(parseFloat(g[4])) || "?"}°C` : ""}`;
    paint();
  } catch (e) {
    console.error("tick:", e);
    $("dot").className = "dot off";
    $("st").textContent = "Engine offline · is Docker Desktop running?";
  } finally { tickBusy = false; }
}
$("btn").onclick = async () => {
  busy = true; $("msg").textContent = ""; paint();
  try {
    if (!review) {
      if (!last || !last.inbox) { $("msg").textContent = "Inbox is empty. Drop videos into the inbox folder, then press Review."; return; }
      setWorking(`Reviewing ${last.inbox} files…`); review = await engine("review");
      if (review.error) { $("msg").textContent = review.error; review = null; }
      else { picked = new Set(review.items.filter(i => i.ok).map(i => i.name)); rowPreset = new Map([...picked].map(n => [n, preset])); rowGrain = new Map();
             mset = review.default_set || "normal"; rowSet = new Map([...picked].map(n => [n, mset]));
             folded = new Set(review.items.map(i => i.folder || "")); }        // every folder starts closed
    } else {
      setWorking(last && (last.current || (last.queue && last.queue.length)) ? "Adding to queue…" : "Starting…");
      const jobs = {};
      const ordered = [...shownOrder.map(n => review.items[n]), ...review.items.filter((_, n) => !shownOrder.includes(n))];
      for (const i of ordered) if (i.ok && picked.has(i.name)) jobs[i.name] = { preset: pOf(i.name), set: sOf(i.name), grain: gOf(i.name) };
      const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(jobs))));
      const r = await engine(`start ${review.token} ${b64}`);
      if (r.error) $("msg").textContent = r.error; review = null; await tick();
    }
  } catch (e) { $("msg").textContent = "Couldn't reach the engine."; }
  finally { busy = false; setWorking(null); paint(); }
};
$("inbox").addEventListener("click", e => {
  if (!review) return;
  const fd = e.target.closest(".folder");
  if (fd) {
    if (e.target.closest("select")) return;
    const g = fd.dataset.fd;
    if (e.target.closest("[data-fopen]")) {                    // open this inbox folder in File Explorer
      flash(e.target.closest("[data-fopen]"));
      root().then(r => Neutralino.os.execCommand(`explorer.exe "${r}\\${inbDir()}${g ? "\\" + g.replace(/\//g, "\\") : ""}"`, { background: true }));
      return;
    }
    const vids = review.items.filter(i => i.ok && (i.folder || "") === g).map(i => i.name);
    if (e.target.closest("[data-fall]")) {                     // select / unselect the whole folder
      const all = vids.every(n => picked.has(n));
      vids.forEach(n => all ? picked.delete(n) : picked.add(n));
    } else {                                                     // fold / unfold
      folded.has(g) ? folded.delete(g) : folded.add(g);
    }
    return paint();
  }
  const row = e.target.closest(".item.pick"); if (!row) return;
  const name = review.items[+row.dataset.n].name;
  if (e.target.closest("select") || e.target.closest("[data-play]")) return;   // the look menu / player have their own handlers
  const rg = e.target.closest("[data-rg]");
  if (rg) { rowGrain.set(name, +rg.dataset.rg); picked.add(name); return paint(); }
  const rsb = e.target.closest("[data-rs]");
  if (rsb) { rowSet.set(name, rsb.dataset.rs); picked.add(name); return paint(); }
  const est = e.target.closest(".est");
  if (est) { rowPreset.set(name, est.dataset.k); picked.add(name); return paint(); }
  picked.has(name) ? picked.delete(name) : picked.add(name); paint();
});
$("sets").addEventListener("click", e => {
  const b = e.target.closest("[data-set]"); if (!b || !review) return;
  mset = b.dataset.set; for (const n of allVids()) rowSet.set(n, mset); paint();
});
$("selAll").onclick = () => {
  const ok = review.items.filter(i => i.ok).map(i => i.name);
  picked = picked.size === ok.length ? new Set() : new Set(ok);
  for (const n of picked) if (!rowPreset.has(n)) rowPreset.set(n, preset); paint();
};
// ---- Live usage of the WHOLE PC (Windows side), sampled every 2 s, last 2 minutes ----
const H = { cpu: [], ram: [], gpu: [], vram: [] }, N = 60;
const A = { cpu: [], ram: [], gpu: [], vram: [] };          // AiUpScale's own share (red layer)
let aiNow = null, cpuNow = null;
let perfInfo = {};
function push(k, v, store = H) { store[k].push(Math.max(0, Math.min(100, v || 0))); if (store[k].length > N) store[k].shift(); }
function line(a) { return a.map((v, i) => `${((N - a.length + i) / (N - 1)) * 100},${34 - (v / 100) * 32}`).join(" "); }
function spark(a, ai) {
  const x0 = a.length ? ((N - a.length) / (N - 1)) * 100 : 100;
  let svg = `<svg viewBox="0 0 100 34" preserveAspectRatio="none"><polygon points="${x0},34 ${line(a)} 100,34"/><polyline points="${line(a)}"/>`;
  if (ai && ai.length) {
    const x1 = ((N - ai.length) / (N - 1)) * 100;
    svg += `<polygon class="ai" points="${x1},34 ${line(ai)} 100,34"/><polyline class="ai" points="${line(ai)}"/>`;
  }
  return svg + "</svg>";
}
function card(k, label, sub) {
  const a = H[k], v = a.length ? a[a.length - 1] : 0, ai = A[k], av = ai.length ? ai[ai.length - 1] : null;
  return `<div class="pcard"><div class="top"><span class="k">${label}</span><span><span class="v">${Math.round(v)}%</span>${av != null ? `<span class="ai-v">${Math.round(av)}% AI</span>` : ""}</span></div>${spark(a, ai)}<div class="s">${esc(sub || "")}</div></div>`;
}
async function sampleCpu() {
  if (cpuNow != null) return cpuNow;
  let r = await Neutralino.os.execCommand("wmic cpu get loadpercentage /value");
  let m = /LoadPercentage=(\d+)/.exec(r.stdOut || "");
  if (!m) {
    r = await Neutralino.os.execCommand('powershell -NoProfile -Command "(Get-CimInstance Win32_Processor | Measure-Object LoadPercentage -Average).Average"');
    m = /(\d+)/.exec(r.stdOut || "");
  }
  return m ? +m[1] : 0;
}
async function perfTick() {
  try {
    const [cpu, mem, g] = await Promise.all([
      sampleCpu(),
      Neutralino.computer.getMemoryInfo(),
      Neutralino.os.execCommand("nvidia-smi --query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu --format=csv,noheader,nounits"),
    ]);
    const tot = mem.physical.total, avail = mem.physical.available;
    const [gu, mu, mt, tc] = (g.stdOut || "").split(",").map(x => parseFloat(x));
    push("cpu", cpu); push("ram", 100 * (tot - avail) / tot); push("gpu", gu); push("vram", 100 * mu / mt);
    if (aiNow) {
      push("cpu", aiNow.ai_cpu, A); push("ram", 100 * aiNow.ai_ram / tot, A);
    }
    if (last && last.ai_gpu) {
      // GPU: measured by the engine itself inside Docker (now minus the level just before the video started).
      const eg = last && last.ai_gpu;
      const aiG = eg && eg.working ? eg.ai_util : 0, aiV = eg && eg.working ? eg.ai_used_mb : 0;
      push("gpu", Math.max(0, Math.min(aiG, gu)), A); push("vram", 100 * Math.max(0, Math.min(aiV, mu)) / mt, A);
    }
    perfInfo = { ram: `${((tot - avail) / 2 ** 30).toFixed(1)} of ${(tot / 2 ** 30).toFixed(0)} GB`,
                 vram: mt > 0 ? `${(mu / 1024).toFixed(1)} of ${(mt / 1024).toFixed(0)} GB` : "not available", temp: isNaN(tc) ? "" : `${Math.round(tc)}°C` };
    $("perf").innerHTML = card("cpu", "CPU", "Ryzen 5 2600X") + card("ram", "RAM", perfInfo.ram)
      + card("gpu", "GPU", `RTX 3050${perfInfo.temp ? " · " + perfInfo.temp : ""}`) + card("vram", "GPU memory", perfInfo.vram);
    const working = last && (last.current || (last.queue || []).length);
    $("perfHint").textContent = working ? (gu >= 85 ? "GPU at full speed" : "GPU has room to spare") : "Idle";
  } catch (e) { $("perfHint").textContent = "Can't read usage"; }
}
// one long-running PowerShell reader for the red layer (cheaper than starting a process every 2 s)
async function startAiReader() {
  const ps = `powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "${await scriptDir()}\\perf.ps1" -ParentPid ${window.NL_PID || 0}`;
  const proc = await Neutralino.os.spawnProcess(ps);
  let buf = "";
  Neutralino.events.on("spawnedProcess", e => {
    if (e.detail.id !== proc.id) return;
    if (e.detail.action === "stdOut") {
      buf += e.detail.data; const lines = buf.split(/\r?\n/); buf = lines.pop();
      for (const l of lines) { try { const j = JSON.parse(l); aiNow = j; cpuNow = j.cpu_total; } catch (_) {} }
    }
    if (e.detail.action === "exit") setTimeout(startAiReader, 5000);
  });
  Neutralino.events.on("windowClose", () => Neutralino.os.updateSpawnedProcess(proc.id, "exit"));
}
startAiReader().catch(() => {});
perfTick(); setInterval(perfTick, 2000);

const b64 = t => btoa(unescape(encodeURIComponent(t)));
document.addEventListener("click", async e => {
  const el = e.target.closest("[data-qe]"); if (!el || !last) return;
  const q = last.queue.find(x => x.name === el.dataset.n); if (!q) return;
  const cfg = { name: q.name, preset: q.preset, set: q.set || "normal", grain: q.grain };
  if (el.dataset.qe === "set") cfg.set = el.dataset.v;
  if (el.dataset.qe === "preset") cfg.preset = el.dataset.v;
  if (el.dataset.qe === "grain") cfg.grain = +el.dataset.v;
  actionSeq++;
  Object.assign(q, { preset: cfg.preset, set: cfg.set, grain: cfg.grain });   // instant feedback
  const job = { n: q.name, qe: el.dataset.qe, v: el.dataset.v };
  pending.push(job); paint();                                   // the new choice blinks until the engine confirms it
  try { const r = await engine(`edit ${b64(JSON.stringify(cfg))}`); if (r.error) $("msg").textContent = r.error; }
  catch (_) { $("msg").textContent = "Couldn't reach the engine."; }
  pending = pending.filter(p => p !== job); actionSeq++;
  if (!pending.length) await tick(true); else paint();
});
// every button that opens something (a player, a folder, a web page) blinks briefly: the press was received
const flash = (el, ms = 1600) => { if (!el) return; el.classList.add("pend"); setTimeout(() => el.classList.remove("pend"), ms); };
document.addEventListener("click", e => {
  const b = e.target.closest('[data-play],[data-compare],.act[data-a="open"],#openDone,#openInbox,#folderBtn,[data-em="apppw"],[data-ph="get"],[data-ph="tsdns"]');
  if (b) flash(b);
}, true);
document.addEventListener("click", async e => {
  if (!e.target.closest("#resumeBtn") || resumePend) return;
  resumePend = true; paint();
  try { const r = await engine("resume"); if (r.error) { $("msg").textContent = r.error; resumePend = false; } }
  catch (_) { $("msg").textContent = "Couldn't reach the engine."; resumePend = false; }
  tick(true);
});
document.addEventListener("click", async e => {
  const b = e.target.closest(".act[data-a]"); if (!b || b.disabled) return;
  const a = b.dataset.a;
  if (a === "open") return Neutralino.os.execCommand(`explorer.exe "${await root()}\\done\\${b.dataset.f.replace(/\//g, "\\")}"`, { background: true });
  b.disabled = true; actionSeq++;
  if (a === "pausestep") {                                       // blinks until the engine confirms
    pauseReq = { n: b.dataset.n, on: b.dataset.on === "on" }; paint();
    try { const r = await engine(`pausestep ${b64(b.dataset.n)} ${b.dataset.on}`); if (r.error) { $("msg").textContent = r.error; pauseReq = null; } }
    catch (_) { $("msg").textContent = "Couldn't reach the engine."; pauseReq = null; }
    return tick(true);
  }
  if ((a === "cancel" || a === "requeue") && last && last.current && last.current.name === b.dataset.n) {
    stopReq = { n: b.dataset.n, a }; paint();
    try { const r = await engine(`${a} ${b64(b.dataset.n)}`); if (r.error) { $("msg").textContent = r.error; stopReq = null; } }
    catch (_) { $("msg").textContent = "Couldn't reach the engine."; stopReq = null; }
    return tick(true);
  }
  const job = { n: b.dataset.n, a };
  if ((a === "up" || a === "down") && last) {                    // move the row at once, blink until confirmed
    const q = last.queue, i = q.findIndex(x => x.name === b.dataset.n), j = a === "up" ? i - 1 : i + 1;
    if (i >= 0 && j >= 0 && j < q.length) [q[i], q[j]] = [q[j], q[i]];
  }
  pending.push(job); paint();
  try {
    const r = await engine(`${a} ${b64(b.dataset.n)}${a === "star" ? " " + b.dataset.v : ""}`);
    $("msg").textContent = r.error || r.note || (a === "redo" ? "Added at the end of the queue." : a === "star" ? (b.dataset.v === "on" ? "★ Kept: this original is never moved to the trash." : "Star removed: the original follows the 3-day rule again.") : "");
  } catch (_) { $("msg").textContent = "Couldn't reach the engine."; }
  pending = pending.filter(p => p !== job); actionSeq++;
  if (!pending.length) await tick(true); else paint();
});
document.addEventListener("change", e => {
  if (!e.target.classList || !e.target.classList.contains("fsort")) return;
  folderSort.set(e.target.dataset.fs, e.target.value); e.target.blur(); paint();
});
document.addEventListener("change", async e => {        // the sort menu is redrawn every tick, so listen at document level
  if (e.target.id !== "sortSel" || !e.target.value) return;
  actionSeq++; e.target.blur(); sorting = e.target.value; paint();
  try { const r = await engine(`sort ${e.target.value}`); if (r.error) $("msg").textContent = r.error; } catch (_) {}
  actionSeq++; await tick(true); sorting = ""; paint();
});
function ago(t) {
  const m = Math.floor((Date.now() / 1000 - t) / 60);
  return m < 1 ? "just now" : m === 1 ? "1 min ago" : m < 60 ? m + " min ago" : Math.floor(m / 60) + " h ago";
}
// ---- Gaming mode ----
function gameDialog() {
  const s = last || {}, c = s.current;
  const opts = [];
  if (c) {
    opts.push(s.save_progress === false
      ? ["now", "Stop now", "Frees the GPU at once. Saving progress is off, so this video starts again from the beginning later."]
      : ["now", "Save and pause", "Saves every frame done so far (a few seconds), then frees the GPU. Later it continues from the same frame."]);
    opts.push(["video", "After this video", `Finishes ${c.show || c.name} (about ${c.left} left), then pauses.`]);
    opts.push(["cancel", "Cancel this video and pause", "Stops it now and puts it back in the inbox. Nothing else starts until you resume."]);
    $("gameTxt").textContent = "A video is being worked on. How should the engine step aside?";
  } else {
    opts.push(["video", "Pause the queue", "Nothing starts until you turn gaming mode off."]);
    $("gameTxt").textContent = "The engine is free. It will hold the queue while you play.";
  }
  $("gameOpts").innerHTML = opts.map(([k, t, d]) => `<button class="opt" data-g="${k}"><b>${t}</b><small>${esc(d)}</small></button>`).join("");
  $("gameDlg").hidden = false;
}
// gameWant: waiting for gaming mode to become on (true) / off (false): button blinks
function drawGameBtn() {
  const on = !!(last && last.gaming), b = $("gameBtn");
  if (gameWant !== null && on === gameWant) gameWant = null;            // the engine confirmed: stop blinking
  b.classList.toggle("on", gameWant !== null ? gameWant : on);
  b.classList.toggle("pend", gameWant !== null); b.disabled = gameWant !== null;
  b.textContent = gameWant === false ? "🎮 Resuming…" : gameWant === true ? "🎮 Pausing…" : on ? "🎮 Gaming · tap to resume" : "🎮 Gaming mode";
}
async function setGaming(want, cmd) {
  gameWant = want; drawGameBtn(); actionSeq++;
  try { const r = await engine(cmd); if (r && r.error) { $("msg").textContent = r.error; gameWant = null; } }
  catch (_) { $("msg").textContent = "Couldn't reach the engine."; gameWant = null; }
  actionSeq++; await tick(true); drawGameBtn();
}
$("watchBtn").onclick = openWatch;
$("gameBtn").onclick = () => {
  if (gameWant !== null) return;
  if (last && last.gaming) return setGaming(false, "gaming off");
  gameDialog();
};
$("gameOpts").onclick = async e => {
  const b = e.target.closest("[data-g]"); if (!b) return;
  $("gameDlg").hidden = true;
  setGaming(true, `gaming on ${b.dataset.g}`);
};
$("gameCancel").onclick = () => { $("gameDlg").hidden = true; };
$("folderBtn").onclick = openDone;
$("openDone").onclick = openDone; $("openInbox").onclick = openInbox;
Neutralino.init();
// ---- Play = Windows' default media player. Compare (◧) = AiUpScale Compare, its own window ----
const winPath = async rel => `${await root()}\\${rel.replace(/\//g, "\\")}`;
const q1 = t => String(t || "").replace(/"/g, "'");
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-play],[data-compare],[data-quad]"); if (!b) return;
  e.stopPropagation(); e.preventDefault();
  if (b.dataset.quad !== undefined) {                 // ⊞ 4-screen Compare: this result + its original, 2 free screens
    const r = await root(), [res, orig, name] = b.dataset.quad.split("|");
    flash(b); $("msg").textContent = "Opening 4-screen Compare…";
    Neutralino.os.execCommand(`cmd /c start "" "${r}\\app\\compare\\AiUpScale Compare.exe" --mode quad --root "${r}" --s1 "${q1(res)}" --n1 "${q1(name)}" --k1 "result"${orig ? ` --s2 "${q1(orig)}" --n2 "${q1(name)} · original" --k2 "original"` : ""}`, { background: true });
    setTimeout(() => { if ($("msg").textContent.startsWith("Opening 4-screen")) $("msg").textContent = ""; }, 4000);
    return;
  }
  if (b.dataset.play) return Neutralino.os.execCommand(`explorer.exe "${await winPath(b.dataset.play)}"`, { background: true });
  const [orig, res] = b.dataset.compare.split("|"), r = await root();
  $("msg").textContent = "Opening AiUpScale Compare…";
  Neutralino.os.execCommand(`cmd /c start "" "${r}\\app\\compare\\AiUpScale Compare.exe" --root "${r}" --orig "${q1(orig)}" --res "${q1(res)}" --io "${q1(b.dataset.io)}" --ir "${q1(b.dataset.ir)}" --name "${q1(b.dataset.name)}"`, { background: true });
  setTimeout(() => { if ($("msg").textContent.startsWith("Opening AiUpScale Compare")) $("msg").textContent = ""; }, 4000);
}, true);
const quadBtn = d => `<button class="play quad" data-quad="${esc("done/" + d.file)}|${esc(d.orig ? "done/_originals/" + d.orig : "")}|${esc(d.name)}" title="4-screen Compare: any 4 videos, played in sync">⊞</button>`;
// the real steps of the video now working: done ✓, the one running (filled as it goes), the ones still to come
const stepTrack = c => {
  const si = c.step_i || 1, fill = c.step_need ? Math.min(100, 100 * (c.step_frames || 0) / c.step_need) : null;
  return `<div class="steps" title="The steps of this video">${c.plan.map((p, k) => k + 1 < si ? `<span class="st ok">✓ ${esc(p)}</span>`
    : k + 1 === si ? `<span class="st now">${fill !== null ? `<i style="width:${fill.toFixed(1)}%"></i>` : '<i class="pulse" style="width:100%"></i>'}<b>${esc(p)}</b></span>`
    : `<span class="st">${esc(p)}</span>`).join("")}</div>`;
};
// Size reduction: its own lane next to upscaling (light copies, same size and fps, lower bitrate)
const mbTxt = m => m >= 1000 ? `${(m / 1000).toFixed(2)} GB` : `${Math.round(m)} MB`;
const liteCard = L => {
  if (!L) return "";
  const n = L.now, last = (L.last || []).filter(x => Date.now() / 1000 - x.at < 86400);
  if (n) return `<div class="prog lite"><div class="lhead"><span class="ltag">Size reduction</span><span class="lname" title="${esc(n.file)}">${esc(n.name)}</span>
      <span class="lmb">${mbTxt(n.src_mb)} → ~${mbTxt(n.est_mb)}</span></div>
      <div class="lbar"><i style="width:${Math.min(100, n.pct)}%"></i></div>
      <div class="row2"><span>${n.pct}% · ${n.frames.toLocaleString()} / ${n.total.toLocaleString()} frames · ${n.fps} fps · ${n.mbps} Mbit/s · same size and frame rate</span>
      <span>${n.left_s != null ? hm(n.left_s) + " left" : "starting…"}</span></div>
      ${L.waiting ? `<div class="lnext">${L.waiting} more waiting</div>` : ""}</div>`;
  if (L.waiting) return `<div class="prog lite idle"><span class="ltag">Size reduction</span> ${L.waiting} waiting · starts within 30 s</div>`;
  if (last.length) { const x = last[0];
    return `<div class="prog lite idle"><span class="ltag">Size reduction</span> Done: ${esc(x.out)} · ${mbTxt(x.src_mb)} → ${mbTxt(x.out_mb)} (${Math.round(100 * x.out_mb / x.src_mb)}%) · took ${hm(x.took)}</div>`; }
  return "";
};
const playBtn = (rel, title) => `<button class="play" data-play="${esc(rel)}" title="Play in your media player">▶</button>`;
const cmpBtn = (orig, res, io, ir, name) => `<button class="play cmp" data-compare="${esc(orig)}|${esc(res)}" data-io="${esc(io || "")}" data-ir="${esc(ir || "")}" data-name="${esc(name || "")}" title="Compare the original and the result, playing together">◧</button>`;
Neutralino.events.on("windowClose", () => Neutralino.app.exit());
tick(); setInterval(tick, 3000);

// ---- Email alerts: an email to yourself (Gmail) when a video is done, with a watch link. Text only, never pictures ----
let emWork = "";                                   // which email button is waiting for the engine (blinks)
const openUrl = u => Neutralino.os.execCommand(`explorer.exe "${u}"`, { background: true });
function drawEm(t) {
  t = t || {}; const w = k => emWork === k ? " pend" : "";
  let txt, acts;
  if (t.connected) {
    txt = `<b>Email alerts</b><span>An email to ${esc(t.address)} when a video is done or fails.</span>`;
    acts = `<span class="mini-seg${w("onoff")}" role="group" aria-label="Email alerts"><button data-em="on" class="${t.on ? "on" : ""}">On</button><button data-em="off" class="${t.on ? "" : "on"}">Off</button></span>
            <button class="act${w("test")}" data-em="test">Send test</button><button class="act red${w("disconnect")}" data-em="disconnect">Remove</button>`;
  } else {
    txt = `<b>Email alerts</b><span>Get an email on your phone when a video is done.</span>`;
    acts = `<button class="act blue" data-em="connect">Set up</button>`;
  }
  $("em").innerHTML = `<div class="tgtxt">${txt}</div><span class="acts">${acts}</span>`;
}
function emDialog() {
  $("emSteps").innerHTML = `<ol class="tgsteps">
    <li>Open <b>App passwords</b> in your Google account. <button class="link" data-em="apppw">Open App passwords</button></li>
    <li>Name it <b>AiUpScale</b> and press Create. Google shows 16 letters. Copy them.</li>
    <li>Paste them here:
      <input id="emAddr" type="email" autocomplete="email" spellcheck="false" placeholder="Your Gmail address" aria-label="Email address">
      <input id="emKey" type="password" autocomplete="off" spellcheck="false" placeholder="16-letter App password" aria-label="App password"></li></ol>
    <button class="main-btn" data-em="setup" id="emGo">Turn on email alerts</button>`;
  $("emMsg").textContent = ""; $("emDlg").hidden = false; setTimeout(() => $("emAddr").focus(), 50);
}
async function emRun(kind, args) {
  emWork = kind; drawEm(last && last.email);
  try { const r = await engine(`email ${args}`); if (last && !r.error) last.email = { ...(last.email || {}), ...r }; return r; }
  catch (_) { return { ok: false, error: "Couldn't reach the engine." }; }
  finally { emWork = ""; drawEm(last && last.email); }
}
document.addEventListener("click", async e => {
  const b = e.target.closest("[data-em]"); if (!b) return;
  const k = b.dataset.em;
  if (k === "connect") return emDialog();
  if (k === "apppw") return openUrl("https://myaccount.google.com/apppasswords");
  if (k === "setup") {
    $("emMsg").textContent = "";
    const address = ($("emAddr").value || "").trim(), password = ($("emKey").value || "").replace(/\s+/g, "");
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) { $("emMsg").textContent = "Type your email address."; return; }
    if (!/^[a-zA-Z]{16}$/.test(password)) { $("emMsg").textContent = "An App password is 16 letters. Copy all of it from Google."; return; }
    b.classList.add("pend"); b.disabled = true; b.textContent = "Sending a hello email…";
    const r = await emRun("setup", `setup ${b64(JSON.stringify({ address, password }))}`);
    b.classList.remove("pend"); b.disabled = false; b.textContent = "Turn on email alerts";
    if (r.ok) { $("emDlg").hidden = true; return; }
    $("emMsg").textContent = r.error || "Couldn't send."; return;
  }
  if (k === "on" || k === "off") { if (last && last.email && last.email.on === (k === "on")) return; return emRun("onoff", k); }
  if (k === "test") { const r = await emRun("test", "test"); $("msg").textContent = r.ok ? "Test email sent. Check your phone." : "The test email didn't go through. Set it up again."; return; }
  if (k === "disconnect") return emRun("disconnect", "disconnect");
});
$("emClose").onclick = () => { $("emDlg").hidden = true; };

// ---- Watch on your phone: Tailscale on this PC forwards :8780/p -> the engine (only your own devices can reach it) ----
const TS = '"C:\\Program Files\\Tailscale\\tailscale.exe"';
let phoneNet = { state: "checking", host: "" }, phWork = false;
function drawPhone() {
  const p = phoneNet; let txt, acts = "";
  if (p.state === "checking") txt = "Checking Tailscale…";
  else if (p.state === "ready") { txt = `All your results on your iPhone, like Netflix. Works anywhere while Tailscale is on there.`;
    acts = `<button class="act blue${phWork === "qr" ? " pend" : ""}" data-ph="qr">Show QR code</button><button class="act${phWork === "mail" ? " pend" : ""}" data-ph="mail">Email me the link</button>`;
    if (!p.https) acts += `<button class="act" data-ph="tsdns">Turn on HTTPS</button>`; }
  else if (p.state === "missing") { txt = "Install Tailscale on this PC and your iPhone to watch results from anywhere."; acts = `<button class="act" data-ph="get">Get Tailscale</button>`; }
  else if (p.state === "off") txt = "Tailscale is off on this PC. Turn it on, then press Check.";
  else txt = "Tailscale is on, but the phone link didn't answer yet.";
  acts += p.state === "ready" ? "" : `<button class="act blue${phWork === true ? " pend" : ""}" data-ph="check">Check</button>`;
  const L = phoneLink, n = phoneNat;
  const linkTxt = !L ? "" : !L.online ? `${L.name}: Tailscale is off on the phone (or it's asleep)` :
    L.direct ? `${L.name}: direct connection ✓ full speed` :
    `${L.name}: relayed through Tailscale ✗ slow (a few Mbit/s). Fix: turn on UPnP in your router, or forward UDP port 41641 to this PC.`;
  const natTxt = n ? `Router: ${n.portmap ? "lets Tailscale open a port (" + n.portmap + ") ✓" : "doesn't let Tailscale open a port"}${n.hard ? " · strict NAT" : ""}` : "";
  $("ph").innerHTML = `<div class="tgtxt"><b>AiUpScale PLAY</b><span>${esc(txt)}</span>${p.state === "ready" ? `<span class="phhost">${esc(p.host)}</span>` : ""}
    ${p.state === "ready" ? `<span class="phlink ${p.https ? "ok" : "bad"}">${p.https ? "Secure link (https) ✓ downloads to iPhone + Save to Photos work" : p.certOn ? "Secure link (https): Tailscale HTTPS is on but the link didn't answer yet" : "Secure link (https) ✗ off: needed for downloads to iPhone + Save to Photos. Press Turn on HTTPS, then Enable under HTTPS Certificates."}</span>` : ""}
    ${p.state === "ready" && linkTxt ? `<span class="phlink ${L && L.online && L.direct ? "ok" : "bad"}">${esc(linkTxt)}</span>` : ""}${p.state === "ready" && natTxt ? `<span class="phnat">${esc(natTxt)}</span>` : ""}</div><span class="acts">${acts}</span>`;
}
// ---- How the iPhone reaches this PC: direct (full speed) or relayed by Tailscale (slow). Logged to the engine when it changes ----
let phoneLink = null, phoneNat = null, natAt = 0, servedOnce = false;
async function checkLink(j) {
  try {
    if (!j) { const r = await Neutralino.os.execCommand(`${TS} status --json`); j = JSON.parse(r.stdOut || "{}"); }
    const phones = Object.values(j.Peer || {}).filter(p => /ios|iphone/i.test((p.OS || "") + " " + (p.HostName || "")));
    phones.sort((a, b) => (b.Online ? 1 : 0) - (a.Online ? 1 : 0) || String(b.LastHandshake || "").localeCompare(String(a.LastHandshake || "")));
    const p = phones[0];
    phoneLink = p ? { name: (!p.HostName || p.HostName === "localhost") ? "iPhone" : p.HostName, online: !!p.Online, direct: !!p.CurAddr, relay: p.Relay || "" } : null;
    if (Date.now() - natAt > 10 * 60e3) {
      natAt = Date.now();
      const n = (await Neutralino.os.execCommand(`${TS} netcheck`)).stdOut || "";
      const pm = (n.match(/PortMapping:[ \t]*([^\n\r]*)/) || [])[1] || "";
      phoneNat = { portmap: pm.trim(), hard: /MappingVariesByDestIP:\s*true/i.test(n), udp: !/UDP:\s*false/i.test(n) };
    }
    const desc = !phoneLink ? "no iPhone in Tailscale" : !phoneLink.online ? `${phoneLink.name} offline` :
      phoneLink.direct ? `${phoneLink.name} DIRECT` : `${phoneLink.name} RELAY via ${phoneLink.relay || "?"} (slow)`;
    const nat = phoneNat ? ` | router port mapping: ${phoneNat.portmap || "none"}${phoneNat.hard ? ", strict NAT" : ""}${phoneNat.udp ? "" : ", UDP blocked"}` : "";
    if (desc + nat !== checkLink.last) { checkLink.last = desc + nat; engine(`net ${b64(JSON.stringify({ phone_link: desc + nat }))}`).catch(() => {}); }
  } catch (_) {}
  drawPhone();
}
setInterval(() => { if (phoneNet.state === "ready" && !phWork) checkLink(); }, 30e3);
async function setupPhone() {
  phWork = true; drawPhone();
  let host = "", state = "missing", note = "", https = false, certOn = false;
  try {
    const r = await Neutralino.os.execCommand(`${TS} status --json`);
    const j = JSON.parse(r.stdOut || "{}");
    if (j.BackendState) state = j.BackendState === "Running" ? "blocked" : "off";
    if (j.BackendState === "Running" && j.Self) host = (j.Self.DNSName || "").replace(/\.$/, "") || (j.Self.TailscaleIPs || [])[0] || "";
    if (host) checkLink(j);
    certOn = Array.isArray(j.CertDomains) && j.CertDomains.length > 0;      // HTTPS certificates switched on in the Tailscale account
  } catch (_) {}
  if (host) {
    const sv = await Neutralino.os.execCommand(`${TS} serve --bg --http=8780 --set-path=/p http://127.0.0.1:8765/p`);
    const c = await Neutralino.os.execCommand(`curl.exe -s -m 10 http://${host}:8780/p/ping`);
    if ((c.stdOut || "").includes("AiUpScale phone OK")) state = "ready";
    if (certOn) {                                   // secure link: needed on the iPhone for offline downloads + Save to Photos
      await Neutralino.os.execCommand(`${TS} serve --bg --https=443 --set-path=/p http://127.0.0.1:8765/p`);
      const hs = await Neutralino.os.execCommand(`curl.exe -s -m 25 https://${host}/p/ping`);
      https = (hs.stdOut || "").includes("AiUpScale phone OK");
      if (!https) note = `https check: ${(hs.stdOut || hs.stdErr || "no answer").trim().slice(0, 160)}`;
    }
    else note = `serve: ${(sv.stdErr || sv.stdOut || "").trim().slice(0, 200)} | check: ${(c.stdOut || c.stdErr || "no answer").trim().slice(0, 120)}`;
  }
  phoneNet = { state, host, https, certOn };
  try { await engine(`net ${b64(JSON.stringify({ tz_min: -new Date().getTimezoneOffset(), phone_host: state === "ready" ? host : "", note, phone_https: state === "ready" && https }))}`); } catch (_) {}
  phWork = false; drawPhone();
}
document.addEventListener("click", e => {
  const b = e.target.closest("[data-ph]"); if (!b) return;
  if (b.dataset.ph === "get") return openUrl("https://tailscale.com/download");
  if (b.dataset.ph === "tsdns") { setTimeout(() => { if (!phWork) setupPhone(); }, 60e3); return openUrl("https://login.tailscale.com/admin/dns"); }
  if (b.dataset.ph === "qr") {
    if (phWork) return; phWork = "qr"; drawPhone();
    engine("tv link").then(r => { if (r && r.url) showQr(r.url); else $("msg").textContent = "The phone link isn't ready yet. Press Check."; })
      .catch(() => { $("msg").textContent = "Couldn't reach the engine."; }).finally(() => { phWork = false; drawPhone(); });
    return;
  }
  if (b.dataset.ph === "mail") {
    if (!(last && last.email && last.email.connected)) { $("msg").textContent = "Set up Email alerts first, then press this again."; return; }
    if (phWork) return; phWork = "mail"; drawPhone();
    engine("tv email").then(r => { $("msg").textContent = r.ok ? `Sent to ${last.email.address}. Open it on your iPhone, then Share > Add to Home Screen.` : "Couldn't send the email. Try Send test above."; })
      .catch(() => { $("msg").textContent = "Couldn't reach the engine."; }).finally(() => { phWork = false; drawPhone(); });
    return;
  }
  if (!phWork) setupPhone();
});
setTimeout(setupPhone, 1500);
function showQr(u) {                              // dark squares on the ice-blue card: the iPhone camera reads it best this way
  const q = qrcode(0, "M"); q.addData(u); q.make();
  const n = q.getModuleCount(); let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  $("qrBox").innerHTML = `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges" role="img" aria-label="QR code"><path d="${d}" fill="#1a1c1e"/></svg>`;
  $("qrUrl").textContent = u; $("qrCopy").textContent = "Copy link"; $("qrDlg").hidden = false;
}
$("qrClose").onclick = () => { $("qrDlg").hidden = true; };
$("qrCopy").onclick = () => { const b = $("qrCopy"); b.classList.add("pend");
  Neutralino.clipboard.writeText($("qrUrl").textContent).then(() => { b.textContent = "Copied ✓"; }).catch(() => { b.textContent = "Couldn't copy. Select the link above."; }).finally(() => b.classList.remove("pend")); };
let phLast = Date.now(); setInterval(() => { if (phWork) return; const every = phoneNet.state === "ready" ? 600e3 : 60e3; if (Date.now() - phLast >= every) { phLast = Date.now(); setupPhone(); } }, 15e3);


// ---- Devices (app 0.19.3): who may use PLAY. New ones wait here; only this PC can let them in. ----
let devWork = "";
function devAgo(t) { if (!t) return "never"; const s = Date.now() / 1000 - t; return s < 90 ? "just now" : s < 5400 ? `${Math.round(s / 60)} min ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} days ago`; }
async function devices() {
  let r; try { r = await engine("devices"); } catch (e) { return; }
  const list = (r && r.devices) || [], box = $("devs");
  if (!list.length) { box.innerHTML = `<p class="hint">No phone or other device has used PLAY yet.</p>`; return; }
  box.innerHTML = list.map((d) => {
    const c = d.counts || {}, st = d.state, k = esc(d.ip);
    const tag = st === "allowed" ? `<span class="dtag ok">Allowed</span>` : st === "blocked" ? `<span class="dtag no">Blocked</span>` : `<span class="dtag wait">Waiting for you</span>`;
    const btn = (a, label, blue) => `<button class="act${blue ? " blue" : ""}${devWork === a + k ? " pend" : ""}" data-dev="${a}" data-ip="${k}">${label}</button>`;
    return `<div class="item dev ${st}"><div class="dl"><b>${esc(d.name || "Device")}</b> ${tag}
      <span class="hint">${k} · ${esc(d.ua || "?")}${d.login ? " · " + esc(d.login) : ""} · last ${devAgo(d.last)}</span>
      <span class="hint">looked ${c.look || 0} · played ${c.use || 0} · copied ${c.copy || 0}</span></div>
      <div class="da">${st !== "allowed" ? btn("allow", "Allow", true) : ""}${st !== "blocked" ? btn("block", "Block") : ""}</div></div>`;
  }).join("");
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-dev]"); if (!b) return;
  const a = b.dataset.dev, ip = b.dataset.ip; devWork = a + ip; b.classList.add("pend");
  try { await engine(`devices ${a} ${ip}`); } catch (e2) {}
  devWork = ""; devices();
});
setTimeout(devices, 3000); setInterval(devices, 30e3);
