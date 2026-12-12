// After `neu build --release`: stages the Windows app, writes fingerprints and the update feed.
//   release/AiUpScale/            -> what the installer puts on the PC
//   release/resources.neu         -> the update file (also attached to the GitHub Release)
//   site/update.json + resources.neu -> GitHub Pages update feed (version, address, SHA-256, size)
// The installer itself is made next by makensis; SHA256SUMS.txt is written after that (see the workflow).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const cfg = JSON.parse(fs.readFileSync(path.join(root, "neutralino.config.json"), "utf8"));
const dist = path.join(root, "dist", cfg.cli.binaryName);
const pagesBase = (process.env.PAGES_BASE || "https://nekomatagi.github.io/aiupscale-app").replace(/\/$/, "");
const out = path.join(root, "release"), site = path.join(root, "site"), stage = path.join(out, "AiUpScale");
for (const d of [out, site]) fs.rmSync(d, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true }); fs.mkdirSync(site, { recursive: true });

const sha256 = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
fs.copyFileSync(path.join(dist, `${cfg.cli.binaryName}-win_x64.exe`), path.join(stage, "AiUpScale.exe"));
fs.copyFileSync(path.join(dist, "resources.neu"), path.join(stage, "resources.neu"));
for (const f of ["monitor.ps1", "perf.ps1", "update-guard.ps1"]) fs.copyFileSync(path.join(root, "windows", f), path.join(stage, f));
for (const f of ["LICENSE", "THIRD-PARTY-NOTICES.md"]) fs.copyFileSync(path.join(root, f), path.join(stage, f));
fs.writeFileSync(path.join(stage, "README.txt"),
  `AiUpScale ${cfg.version} by Nekomatagi\r\n\r\n` +
  "Control the AiUpScale engine (Docker) and watch your library on this PC.\r\n" +
  "Updates come from github.com/Nekomatagi/aiupscale-app by themselves: the app checks each file's SHA-256 fingerprint\r\n" +
  "before using it, and goes back to the old version if a new one doesn't pass its check.\r\n");

const neu = path.join(dist, "resources.neu");
fs.copyFileSync(neu, path.join(out, "resources.neu"));
fs.copyFileSync(neu, path.join(site, "resources.neu"));
const notes = (fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8").split(/\n## /)[1] || "").split("\n").slice(1).join(" ").replace(/\s+/g, " ").trim().slice(0, 300);
const feed = { app: "AiUpScale", publisher: "Nekomatagi", version: cfg.version, resourcesURL: `${pagesBase}/resources.neu`,
  sha256: sha256(neu), size: fs.statSync(neu).size, released: new Date().toISOString(), notes,
  setupURL: `https://github.com/Nekomatagi/aiupscale-app/releases/download/v${cfg.version}/AiUpScale-Setup-${cfg.version}.exe` };
fs.writeFileSync(path.join(site, "update.json"), JSON.stringify(feed, null, 2));
fs.writeFileSync(path.join(site, "index.html"), `<!doctype html><meta charset="utf-8"><title>AiUpScale updates</title><p>AiUpScale update feed · version ${cfg.version} · SHA-256 ${feed.sha256}</p>`);
console.log("Packaged", cfg.version, "resources.neu sha256", feed.sha256);
