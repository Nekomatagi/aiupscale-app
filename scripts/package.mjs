// After `neu build --release`: stages the Windows app and writes the update note.
//   release/AiUpScale/     -> what the installer puts on the PC
//   release/resources.neu  -> the update file
//   release/update.json    -> version, SHA-256, size (Claude copies it + resources.neu into <AiUpScale>\update\app)
// The repo is private: everything stays in its GitHub Release. The installer is made next by makensis;
// SHA256SUMS.txt is written after that (see the workflow).
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const cfg = JSON.parse(fs.readFileSync(path.join(root, "neutralino.config.json"), "utf8"));
const dist = path.join(root, "dist", cfg.cli.binaryName);
const out = path.join(root, "release"), stage = path.join(out, "AiUpScale");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });

const sha256 = (f) => crypto.createHash("sha256").update(fs.readFileSync(f)).digest("hex");
fs.copyFileSync(path.join(dist, `${cfg.cli.binaryName}-win_x64.exe`), path.join(stage, "AiUpScale.exe"));
fs.copyFileSync(path.join(dist, "resources.neu"), path.join(stage, "resources.neu"));
for (const f of ["monitor.ps1", "perf.ps1", "update-guard.ps1"]) fs.copyFileSync(path.join(root, "windows", f), path.join(stage, f));
for (const f of ["LICENSE", "THIRD-PARTY-NOTICES.md"]) fs.copyFileSync(path.join(root, f), path.join(stage, f));
fs.writeFileSync(path.join(stage, "README.txt"),
  `AiUpScale ${cfg.version} by Nekomatagi\r\n\r\n` +
  "Control the AiUpScale engine (Docker) and watch your library on this PC.\r\n" +
  "Updates arrive in Videos\\AiUpScale\\update\\app (Claude puts them there). The app checks each file's SHA-256\r\n" +
  "fingerprint before using it, and goes back to the old version if a new one doesn't pass its check.\r\n");

const neu = path.join(dist, "resources.neu");
fs.copyFileSync(neu, path.join(out, "resources.neu"));
const notes = (fs.readFileSync(path.join(root, "CHANGELOG.md"), "utf8").split(/\n## /)[1] || "").split("\n").slice(1).join(" ").replace(/\s+/g, " ").trim().slice(0, 300);
const feed = { app: "AiUpScale", publisher: "Nekomatagi", version: cfg.version, file: "resources.neu",
  sha256: sha256(neu), size: fs.statSync(neu).size, released: new Date().toISOString(), notes };
fs.writeFileSync(path.join(out, "update.json"), JSON.stringify(feed, null, 2));
console.log("Packaged", cfg.version, "resources.neu sha256", feed.sha256);
