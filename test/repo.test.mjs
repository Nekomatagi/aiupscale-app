// Release hygiene: versions agree, the app may use what it needs, nothing private is in the repo.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));   // works on Windows too (no "/C:/..." path)
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const cfg = JSON.parse(read("neutralino.config.json"));
const pkg = JSON.parse(read("package.json"));

test("one version everywhere", () => {
  assert.equal(pkg.version, cfg.version);
  assert.match(read("CHANGELOG.md"), new RegExp(`^## ${cfg.version.replace(/\./g, "\\.")}\\b`, "m"));
});

test("the app may do what the updater and Watch need (and no more)", () => {
  for (const a of ["window.create", "window.setFullScreen", "window.exitFullScreen", "app.restartProcess", "filesystem.readFile", "filesystem.writeFile", "filesystem.appendFile", "os.execCommand"]) {
    assert.ok(cfg.nativeAllowList.includes(a), a);
  }
  assert.ok(!cfg.nativeAllowList.some((a) => a.endsWith(".*")), "no wildcards");
  assert.equal(cfg.modes.window.enableInspector, false);
});

test("private repo: no public update address anywhere", () => {
  assert.equal(cfg.globalVariables, undefined);
  for (const f of ["resources/js/update.js", "resources/js/update-core.js", "scripts/package.mjs", ".github/workflows/release.yml"]) {
    assert.doesNotMatch(read(f), /github\.io|attest|deploy-pages/, f);
  }
});

test("the page loads the updater after app.js", () => {
  const html = read("resources/index.html");
  const a = html.indexOf("js/app.js"), c = html.indexOf("js/update-core.js"), u = html.indexOf("js/update.js");
  assert.ok(a > 0 && c > a && u > c);
  assert.match(html, /id="watchBtn"/);
  assert.match(html, /id="upd"/);
});

test("installer ships the guard and helpers", () => {
  for (const f of ["windows/update-guard.ps1", "windows/monitor.ps1", "windows/perf.ps1", "scripts/app.ico"]) assert.ok(fs.existsSync(path.join(root, f)), f);
  assert.match(read("scripts/package.mjs"), /update-guard\.ps1/);
});

test("nothing private in the repo (no keys, passwords, personal email, PLAY key)", () => {
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) {
    if ([".git", "node_modules", "bin", "dist", "release", "site"].includes(e.name)) continue;
    const p = path.join(d, e.name); e.isDirectory() ? walk(p) : /\.(js|mjs|json|html|css|md|ps1|nsi|yml|txt)$/.test(e.name) && files.push(p);
  } };
  walk(".");
  for (const f of files) {
    const s = read(f);
    assert.doesNotMatch(s, /[\w.+-]+@gmail\.com/i, f);
    assert.doesNotMatch(s, /tv_key"\s*:\s*"[\w-]{10,}/, f);
    assert.doesNotMatch(s, /(api[_-]?key|password)\s*[:=]\s*["'][^"'\s]{8,}/i, f);
  }
});

test("Watch window: PLAY inside a frame that may go full screen", () => {
  const html = read("resources/watch.html");
  assert.match(html, /<iframe[^>]+allow="fullscreen/);
  assert.match(read("resources/js/app.js"), /window\.create\(`\/watch\.html\?u=\$\{encodeURIComponent\(r\.url\)\}`/);
});

test("0.19.5: version line sits at the top; Watch button tooltip names the PLAY version and update time", () => {
  const html = read("resources/index.html");
  assert.ok(html.indexOf('id="ver"') > 0 && html.indexOf('id="ver"') < html.indexOf('id="upd"'), "version line must come before the update bar");
  assert.ok(html.indexOf('id="ver"') < html.indexOf('This PC'), "version line must come before the This PC card");
  const js = read("resources/js/app.js");
  assert.match(js, /AiUpScale PLAY \$\{pl\.version\} · updated/);
  assert.match(js, /\$\("watchBtn"\)/);
  assert.match(js, /App \$\{VERSION\}.*Engine & PLAY \$\{s\.play\.version\}/);
});
