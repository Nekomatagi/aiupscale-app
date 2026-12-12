// AiUpScale self-update: the pure parts (no Neutralino), so Node tests can run them.
// The feed (update.json on GitHub Pages) says which version is newest, where its resources.neu is,
// and its SHA-256 fingerprint. The app only takes files from Nekomatagi's own GitHub addresses,
// and only swaps them in when the downloaded file's fingerprint matches the feed.
(function (root) {
  const C = {};

  C.REPO = "Nekomatagi/aiupscale-app";
  // Files may only come from these addresses (https, Nekomatagi's GitHub Pages or this repo's Releases).
  C.ALLOWED = [
    /^https:\/\/nekomatagi\.github\.io\/aiupscale-app\/[\w.\-\/]+$/i,
    /^https:\/\/github\.com\/Nekomatagi\/aiupscale-app\/releases\/download\/v\d+\.\d+\.\d+\/[\w.\-]+$/i
  ];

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

  C.allowedUrl = (u) => C.ALLOWED.some((re) => re.test(String(u || "")));

  // Checks the feed. Returns { ok: true, update } or { ok: false, why }.
  C.checkFeed = function (feed, local) {
    if (!feed || typeof feed !== "object") return { ok: false, why: "no feed" };
    const version = String(feed.version || "");
    if (!/^\d+\.\d+\.\d+$/.test(version)) return { ok: false, why: "bad version" };
    if (!C.isNewer(version, local)) return { ok: false, why: "up to date" };
    if (!C.allowedUrl(feed.resourcesURL)) return { ok: false, why: "file address not on Nekomatagi's GitHub" };
    const sha256 = String(feed.sha256 || "").toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(sha256)) return { ok: false, why: "no fingerprint" };
    const size = Number(feed.size);
    if (!(size > 10e3 && size < 200e6)) return { ok: false, why: "bad size" };
    return { ok: true, update: { version, url: feed.resourcesURL, sha256, size, notes: String(feed.notes || "").slice(0, 300), released: feed.released || "" } };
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

  // The Windows commands of one update, in order. Each must exit 0; the hash step is compared too.
  C.installPlan = function ({ appDir, url, sha256, version }) {
    const d = C.winDir(appDir), part = `${d}\\resources.neu.download`;
    return [
      { step: "download", cmd: `curl.exe -sSL --fail --max-time 300 -o "${part}" "${url}"` },
      { step: "fingerprint", cmd: `certutil -hashfile "${part}" SHA256`, expect: sha256 },
      { step: "backup", cmd: `cmd /c copy /Y "${d}\\resources.neu" "${d}\\resources.neu.prev"` },
      { step: "guard", cmd: `cmd /c start "" /min powershell -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "${d}\\update-guard.ps1" -AppDir "${d}" -Want "${version}"`, background: true },
      { step: "swap", cmd: `cmd /c move /Y "${part}" "${d}\\resources.neu"` }
    ];
  };

  // After a restart: did this version come from an update, and did it pass?
  // checks = { app: bool, page: bool, engine: bool, play: bool }. Only app + page decide a roll back:
  // the engine (Docker) or PLAY being off is not the app's fault, it is only reported.
  C.passed = (checks) => !!(checks && checks.app && checks.page);
  C.checkLine = (checks) => ["app", "engine", "play"].map((k) => `${k === "play" ? "PLAY" : k} ${checks[k] ? "✓" : "✗"}`).join(" · ");

  if (typeof module !== "undefined" && module.exports) module.exports = C;
  else root.AiuUpdateCore = C;
})(typeof window !== "undefined" ? window : globalThis);
