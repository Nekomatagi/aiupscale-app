// The Watch window: AiUpScale PLAY (served by the engine on this PC) inside a frame,
// so full screen in the player can make this whole window full screen (title bar and taskbar gone).
(function () {
  const W = (window.AiuWatch = {});
  // only the engine's own PLAY page on this PC may be shown here
  W.allowed = (u) => /^http:\/\/127\.0\.0\.1:\d{2,5}\/p\/tv\/[\w-]+\/\?desk=1$/.test(String(u || ""));
  W.full = async (on) => {
    try { if (on) await Neutralino.window.setFullScreen(); else await Neutralino.window.exitFullScreen(); } catch (e) { /* stays a window */ }
  };
  try { Neutralino.init(); } catch (e) {}
  const u = new URLSearchParams(location.search).get("u");
  const f = document.getElementById("tv"), msg = document.getElementById("msg");
  const ver = /^\d+\.\d+\.\d+$/.test(window.NL_APPVERSION || "") ? `&app=${window.NL_APPVERSION}` : "";   // PLAY shows the app's version too
  if (W.allowed(u)) { f.src = u + ver; f.addEventListener("load", () => { msg.hidden = true; }); }
  else msg.textContent = "This window only shows AiUpScale PLAY from this PC.";
  window.addEventListener("message", (e) => {
    if (!W.allowed(u) || e.source !== f.contentWindow || e.origin !== new URL(u).origin) return;   // only PLAY may ask
    const d = e.data || {};
    if (d.aiu === "fs") W.full(!!d.on);
  });
})();
