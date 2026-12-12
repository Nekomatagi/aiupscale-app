import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const U = require("../resources/js/update-core.js");

const SHA = "a".repeat(64);
const feed = (o = {}) => ({ version: "0.19.1", resourcesURL: "https://nekomatagi.github.io/aiupscale-app/resources.neu", sha256: SHA, size: 170000, ...o });

test("versions compare as numbers", () => {
  assert.equal(U.isNewer("0.19.10", "0.19.9"), true);
  assert.equal(U.isNewer("0.19.0", "0.19.0"), false);
  assert.equal(U.isNewer("v1.0.0", "0.99.99"), true);
  assert.equal(U.isNewer("0.18.9", "0.19.0"), false);
});

test("a good feed gives an update", () => {
  const r = U.checkFeed(feed(), "0.19.0");
  assert.equal(r.ok, true);
  assert.equal(r.update.version, "0.19.1");
  assert.equal(r.update.sha256, SHA);
});

test("same or older version: nothing to do", () => {
  assert.deepEqual(U.checkFeed(feed({ version: "0.19.0" }), "0.19.0"), { ok: false, why: "up to date" });
});

test("files only from Nekomatagi's GitHub", () => {
  for (const url of ["http://nekomatagi.github.io/aiupscale-app/resources.neu", "https://evil.example/resources.neu",
    "https://nekomatagi.github.io.evil.example/aiupscale-app/resources.neu", "https://github.com/someone/aiupscale-app/releases/download/v0.19.1/resources.neu",
    "https://nekomatagi.github.io/other-app/resources.neu"]) {
    assert.equal(U.checkFeed(feed({ resourcesURL: url }), "0.19.0").ok, false, url);
  }
  assert.equal(U.checkFeed(feed({ resourcesURL: "https://github.com/Nekomatagi/aiupscale-app/releases/download/v0.19.1/resources.neu" }), "0.19.0").ok, true);
});

test("no fingerprint or odd size: refused", () => {
  assert.equal(U.checkFeed(feed({ sha256: "" }), "0.19.0").why, "no fingerprint");
  assert.equal(U.checkFeed(feed({ sha256: "z".repeat(64) }), "0.19.0").why, "no fingerprint");
  assert.equal(U.checkFeed(feed({ size: 5 }), "0.19.0").why, "bad size");
  assert.equal(U.checkFeed(feed({ version: "latest" }), "0.19.0").why, "bad version");
  assert.equal(U.checkFeed(null, "0.19.0").ok, false);
});

test("reads certutil's SHA-256 (old Windows prints spaces between bytes)", () => {
  const hex = "0123456789abcdef".repeat(4);
  assert.equal(U.parseCertutil(`SHA256 hash of C:\\x\\resources.neu.download:\r\n${hex}\r\nCertUtil: -hashfile command completed successfully.\r\n`), hex);
  const spaced = hex.toUpperCase().match(/../g).join(" ");
  assert.equal(U.parseCertutil(`SHA256 hash of file x:\r\n${spaced}\r\nCertUtil: -hashfile command completed successfully.`), hex);
  assert.equal(U.parseCertutil("CertUtil: -hashfile command FAILED"), "");
});

test("install plan: download, fingerprint, backup, guard, swap - in that order", () => {
  const p = U.installPlan({ appDir: "C:/Users/x/AppData/Local/Programs/AiUpScale/", url: "https://nekomatagi.github.io/aiupscale-app/resources.neu", sha256: SHA, version: "0.19.1" });
  assert.deepEqual(p.map((s) => s.step), ["download", "fingerprint", "backup", "guard", "swap"]);
  assert.match(p[0].cmd, /^curl\.exe .*--fail .*-o "C:\\Users\\x\\AppData\\Local\\Programs\\AiUpScale\\resources\.neu\.download"/);
  assert.equal(p[1].expect, SHA);
  assert.match(p[2].cmd, /copy \/Y ".*\\resources\.neu" ".*\\resources\.neu\.prev"/);
  assert.match(p[3].cmd, /update-guard\.ps1" -AppDir "C:\\Users\\x\\AppData\\Local\\Programs\\AiUpScale" -Want "0\.19\.1"$/);
  assert.equal(p[3].background, true);
  assert.match(p[4].cmd, /move \/Y ".*resources\.neu\.download" ".*\\resources\.neu"$/);
});

test("after an update: app + page decide; engine/PLAY only reported", () => {
  assert.equal(U.passed({ app: true, page: true, engine: false, play: false }), true);
  assert.equal(U.passed({ app: true, page: false, engine: true, play: true }), false);
  assert.equal(U.checkLine({ app: true, page: true, engine: true, play: false }), "app ✓ · engine ✓ · PLAY ✗");
});
