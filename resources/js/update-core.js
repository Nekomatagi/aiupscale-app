// AiUpScale self-update: the pure parts (no Neutralino), so Node tests can run them.
// The Buyee Watch way: the repo is private, so nothing is downloaded from the internet.
// Claude puts a released version in the drop folder  <AiUpScale>\update\app\  (update.json + resources.neu),
// after checking it against the release's SHA256SUMS. The app notices it, checks the fingerprint again,
// keeps the old version, swaps, restarts and checks itself; the guard goes back if the check fails.
(function (root) {
  const C = {};

  // "0.19.10" > "0.19.9"
  C.isNewer = function (remote, local) {
    const a = String(remote || "0").replace(/^v/, "").split(".").map(Number);
    const b = String(local || "0").replace(/^v/, "").split(".").map(Number);
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const x = a[i] || 0, y = b[i] || 0;
      if (x !== y) return x > y;
    }
    return false;
  };

  // Checks update\app\update.json. Returns { ok: true, update } or { ok: false, why }.
  C.checkFeed = function (feed, local) {
    if (!feed || typeof feed !== "object") return { ok: false, why: "no feed" };
    if (feed.app !== "AiUpScale" || feed.publisher !== "Nekomatagi") return { ok: false, why: "not an AiUpScale release by Nekomatagi" };
    const version = String(feed.version || "");
    if (!/^\d+\.\d+\.\d+$/.test(version)) return { ok: false, why: "bad version" };
    if (!C.isNewer(version, local)) return { ok: false, why: "up to date" };
    const sha256 = String(feed.sha256 || "").toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(sha256)) return { ok: false, why: "no fingerprint" };
    const size = Number(feed.size);
    if (!(size > 10e3 && size < 200e6)) return { ok: false, why: "bad size" };
    return { ok: true, update: { version, sha256, size, notes: String(feed.notes || "").slice(0, 300), released: feed.released || "" } };
  };

  // certutil -hashfile <f> SHA256  ->  "SHA256 hash of <f>:\r\n<hex, maybe with spaces>\r\nCertUtil: ... successfully."
  C.parseCertutil = function (out) {
    for (const line of String(out || "").split(/\r?\n/)) {
      const hex = line.replace(/\s+/g, "").toLowerCase();
      if (/^[0-9a-f]{64}$/.test(hex)) return hex;
    }
    return "";
  };

  C.winDir = (p) => String(p || "").replace(/\//g, "\\").replace(/\\+$/, "");

  // The Windows commands of one update, in order. Each must exit 0; the fingerprint step is compared too.
  C.installPlan = function ({ appDir, dropDir, sha256, version }) {
    const d = C.winDir(appDir), src = C.winDir(dropDir), part = `${d}\\resources.neu.download`;
    return [
      { step: "take", cmd: `cmd /c copy /Y "${src}\\resources.neu" "${part}"` },
      { step: "fingerprint", cmd: `certutil -hashfile "${part}" SHA256`, expect: sha256 },
      { step: "backup", cmd: `cmd /c copy /Y "${d}\\resources.neu" "${d}\\resources.neu.prev"` },
      { step: "guard", cmd: `cmd /c start "" /min powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "${d}\\update-guard.ps1" -AppDir "${d}" -Want "${version}"`, background: true },
      { step: "swap", cmd: `cmd /c move /Y "${part}" "${d}\\resources.neu"` }
    ];
  };

  // After it passed: the drop folder is filed away so it isn't offered again.
  C.fileAway = ({ dropDir, version }) => {
    const src = C.winDir(dropDir), done = src.replace(/\\app$/i, "\\_installed");
    return `cmd /c (if not exist "${done}" mkdir "${done}") & move /Y "${src}" "${done}\\app-${version}"`;
  };

  // After a restart: did this version come from an update, and did it pass?
  // checks = { app, page, engine, play }. Only app + page decide a roll back:
  // the engine (Docker) or PLAY being off is not the app's fault, it is only reported.
  C.passed = (checks) => !!(checks && checks.app && checks.page);
  C.checkLine = (checks) => ["app", "engine", "play"].map((k) => `${k === "play" ? "PLAY" : k} ${checks[k] ? "✓" : "✗"}`).join(" · ");

  if (typeof module !== "undefined" && module.exports) module.exports = C;
  else root.AiuUpdateCore = C;
})(typeof window !== "undefined" ? window : globalThis);
