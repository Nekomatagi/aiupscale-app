// AiUpScale self-update (Neutralino side). Pure rules live in update-core.js.
// 1. Every 6 h (and 30 s after start): read the feed on Nekomatagi's GitHub Pages.
// 2. A newer version: download it next to the app and check its SHA-256 fingerprint. Only then show "Restart to update".
// 3. Restart to update: keep the old version as resources.neu.prev, start the guard, swap, restart.
// 4. The new version checks itself (app + page, then engine + PLAY) and writes update-ok.json.
//    No ok within 2 minutes -> the guard puts the old version back.
(function () {
  const U = window.AiuUpdateCore;
  const APP_DIR = () => U.winDir(window.NL_PATH || "");
  const FS_DIR = () => String(window.NL_PATH || "").replace(/\\/g, "/").replace(/\/+$/, "");
  const feedUrl = () => (window.NL_UPDATE_URL || "").trim();
  const st = { found: null, ready: null, busy: "", note: "" };
  const $u = () => document.getElementById("upd");

  async function sh(cmd, opts) { return Neutralino.os.execCommand(cmd, opts || {}); }
  async function readJson(name) {
    try { return JSON.parse(await Neutralino.filesystem.readFile(`${FS_DIR()}/${name}`)); } catch (e) { return null; }
  }
  async function writeJson(name, obj) { await Neutralino.filesystem.writeFile(`${FS_DIR()}/${name}`, JSON.stringify(obj)); }
  async function log(line) {
    try { await Neutralino.filesystem.appendFile(`${FS_DIR()}/update.log`, `[${new Date().toISOString().slice(0, 19).replace("T", " ")}] ${line}\r\n`); } catch (e) { /* log is only a help */ }
  }

  function paint() {
    const b = $u(); if (!b) return;
    let h = "";
    if (st.busy === "install") h = `<span>Updating to ${esc(st.ready.version)}…</span>`;
    else if (st.ready) h = `<span><b>Version ${esc(st.ready.version)} is ready</b> · fingerprint checked</span><button class="act blue${st.busy ? " pend" : ""}" data-upd="install">Restart to update</button>`;
    else if (st.busy === "get") h = `<span class="pend">Getting version ${esc(st.found.version)}…</span>`;
    else if (st.note) h = `<span>${st.note}</span><button class="act" data-upd="hide">OK</button>`;
    b.innerHTML = h; b.hidden = !h;
  }

  // ---- 1 + 2: look for a newer version, fetch it, check its fingerprint ----
  async function check() {
    if (!feedUrl() || st.busy || st.ready) return;
    try {
      const r = await sh(`curl.exe -sSL --fail --max-time 20 "${feedUrl()}?t=${Date.now()}"`);
      if (r.exitCode !== 0) return;
      const c = U.checkFeed(JSON.parse(r.stdOut || "{}"), VERSION);
      if (!c.ok) { if (c.why !== "up to date") log(`feed refused: ${c.why}`); return; }
      st.found = c.update; st.busy = "get"; paint();
      const plan = U.installPlan({ appDir: APP_DIR(), url: c.update.url, sha256: c.update.sha256, version: c.update.version });
      for (const p of plan.slice(0, 2)) {
        const x = await sh(p.cmd);
        if (x.exitCode !== 0) throw new Error(`${p.step} failed`);
        if (p.expect && U.parseCertutil(x.stdOut) !== p.expect) throw new Error("fingerprint doesn't match the feed - file not used");
      }
      st.ready = c.update; log(`${c.update.version} downloaded, fingerprint ${c.update.sha256.slice(0, 12)}… matches`);
    } catch (e) { log(`update ${st.found && st.found.version} not used: ${e.message}`); st.found = null; }
    st.busy = ""; paint();
  }

  // ---- 3: swap in, guarded ----
  async function install() {
    if (!st.ready || st.busy) return;
    st.busy = "install"; paint();
    const u = st.ready, plan = U.installPlan({ appDir: APP_DIR(), url: u.url, sha256: u.sha256, version: u.version });
    try {
      await writeJson("update-ok.json", { version: "none" });
      await writeJson("update-pending.json", { from: VERSION, to: u.version, at: Date.now() });
      for (const p of plan.slice(2)) {
        const x = await sh(p.cmd, p.background ? { background: true } : {});
        if (!p.background && x.exitCode !== 0) throw new Error(`${p.step} failed`);
      }
      await log(`installing ${u.version} (was ${VERSION}); guard started`);
      await Neutralino.app.restartProcess();
    } catch (e) {
      await writeJson("update-pending.json", {});
      log(`install of ${u.version} stopped: ${e.message}`);
      st.busy = ""; st.ready = null; st.note = `Couldn't update (${esc(e.message)}). Still on ${VERSION}.`; paint();
    }
  }

  // ---- 4: right after an update, check this version ----
  async function afterStart() {
    const failed = await readJson("update-failed.json");
    if (failed && failed.version) {
      st.note = `Version ${esc(failed.version)} didn't pass its check, so the app went back to ${VERSION}.`;
      await writeJson("update-failed.json", {}); paint();
    }
    const pend = await readJson("update-pending.json");
    if (!pend || !pend.to) return;
    if (pend.to !== VERSION) return;                    // not the new version (the guard already went back)
    const checks = { app: true, page: !!document.getElementById("presets"), engine: false, play: false };
    try { checks.engine = !!(await engine("status")); } catch (e) {}
    try {
      const t = await engine("tv local");
      const r = await sh(`curl.exe -s -o NUL -w "%{http_code}" --max-time 10 "${t.url}"`);
      checks.play = (r.stdOut || "").trim() === "200";
    } catch (e) {}
    if (!U.passed(checks)) { log(`${VERSION} check failed: ${JSON.stringify(checks)}`); return; }   // the guard will roll back
    await writeJson("update-ok.json", { version: VERSION, at: Date.now(), checks });
    await writeJson("update-pending.json", {});
    log(`${VERSION} passed its check: ${U.checkLine(checks)}`);
    st.note = `Updated to ${VERSION} · ${U.checkLine(checks)}`; paint();
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-upd]"); if (!b) return;
    if (b.dataset.upd === "install") { b.classList.add("pend"); install(); }
    if (b.dataset.upd === "hide") { st.note = ""; paint(); }
  });
  window.AiuUpdate = { check, install, afterStart, state: st };
  setTimeout(afterStart, 1500);
  setTimeout(check, 30e3); setInterval(check, 6 * 3600e3);
})();
