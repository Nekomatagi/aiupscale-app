import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const U = require("../resources/js/update-core.js");

const SHA = "a".repeat(64);
const feed = (o = {}) => ({ app: "AiUpScale", publisher: "Nekomatagi", version: "0.19.1", file: "resources.neu", sha256: SHA, size: 170000, ...o });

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

test("only an AiUpScale release by Nekomatagi", () => {
  assert.equal(U.checkFeed(feed({ app: "Other" }), "0.19.0").ok, false);
  assert.equal(U.checkFeed(feed({ publisher: "someone" }), "0.19.0").ok, false);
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

test("install plan: take from the drop folder, fingerprint, backup, guard, swap - in that order", () => {
  const p = U.installPlan({ appDir: "C:/Users/x/AppData/Local/Programs/AiUpScale/", dropDir: "C:\\Users\\x\\Videos\\AiUpScale\\update\\app", sha256: SHA, version: "0.19.1" });
  assert.deepEqual(p.map((s) => s.step), ["take", "fingerprint", "backup", "guard", "swap"]);
  assert.match(p[0].cmd, /^cmd \/c copy \/Y "C:\\Users\\x\\Videos\\AiUpScale\\update\\app\\resources\.neu" "C:\\Users\\x\\AppData\\Local\\Programs\\AiUpScale\\resources\.neu\.download"$/);
  assert.equal(p[1].expect, SHA);
  assert.match(p[2].cmd, /copy \/Y ".*\\resources\.neu" ".*\\resources\.neu\.prev"/);
  assert.match(p[3].cmd, /update-guard\.ps1" -AppDir "C:\\Users\\x\\AppData\\Local\\Programs\\AiUpScale" -Want "0\.19\.1"$/);
  assert.equal(p[3].background, true);
  assert.match(p[4].cmd, /move \/Y ".*resources\.neu\.download" ".*\\resources\.neu"$/);
  for (const s of p) assert.doesNotMatch(s.cmd, /curl|http/i, "nothing from the internet");
});

test("after it passed, the drop folder is filed away (update\\_installed\\app-x.y.z)", () => {
  assert.equal(U.fileAway({ dropDir: "C:/V/AiUpScale/update/app", version: "0.19.1" }),
    'cmd /c (if not exist "C:\\V\\AiUpScale\\update\\_installed" mkdir "C:\\V\\AiUpScale\\update\\_installed") & move /Y "C:\\V\\AiUpScale\\update\\app" "C:\\V\\AiUpScale\\update\\_installed\\app-0.19.1"');
});

test("after an update: app + page decide; engine/PLAY only reported", () => {
  assert.equal(U.passed({ app: true, page: true, engine: false, play: false }), true);
  assert.equal(U.passed({ app: true, page: false, engine: true, play: true }), false);
  assert.equal(U.checkLine({ app: true, page: true, engine: true, play: false }), "app ✓ · engine ✓ · PLAY ✗");
});
