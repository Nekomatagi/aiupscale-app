import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

// watch.js runs in the window; here it runs with a tiny stand-in page to check its rules.
const src = fs.readFileSync(fileURLToPath(new URL("../resources/js/watch.js", import.meta.url)), "utf8");
function load(url) {
  const calls = [], handlers = {}, frame = { src: "", contentWindow: {}, addEventListener() {} }, msg = { hidden: false, textContent: "" };
  const window = { addEventListener: (t, f) => (handlers[t] = f) };
  const g = { window, location: { search: "?u=" + encodeURIComponent(url) }, URLSearchParams, URL,
    document: { getElementById: (id) => (id === "tv" ? frame : msg) },
    Neutralino: { init() {}, window: { setFullScreen: async () => calls.push("full"), exitFullScreen: async () => calls.push("exit") } } };
  new Function(...Object.keys(g), src)(...Object.values(g));
  return { W: window.AiuWatch, frame, msg, calls, send: (data, origin, source = frame.contentWindow) => handlers.message({ data, origin, source }) };
}
const PLAY = "http://127.0.0.1:8765/p/tv/abc_DEF-123/?desk=1";

test("shows only the engine's PLAY page on this PC", () => {
  assert.equal(load(PLAY).frame.src, PLAY);
  for (const u of ["https://evil.example/", "http://127.0.0.1:8765/other", "http://192.168.1.5:8765/p/tv/abc/?desk=1", "javascript:alert(1)"]) {
    const w = load(u); assert.equal(w.frame.src, "", u); assert.match(w.msg.textContent, /only shows AiUpScale PLAY/);
  }
});

test("PLAY going full screen makes the whole window full screen, and back", async () => {
  const w = load(PLAY);
  w.send({ aiu: "fs", on: true }, "http://127.0.0.1:8765"); w.send({ aiu: "fs", on: false }, "http://127.0.0.1:8765");
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(w.calls, ["full", "exit"]);
});

test("nobody else can make the window full screen", async () => {
  const w = load(PLAY);
  w.send({ aiu: "fs", on: true }, "http://evil.example");
  w.send({ aiu: "fs", on: true }, "http://127.0.0.1:8765", {});
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual(w.calls, []);
});

test("the loading note never stays on top of PLAY (it caught every click in 0.19.3)", () => {
  const html = fs.readFileSync(fileURLToPath(new URL("../resources/watch.html", import.meta.url)), "utf8");
  assert.match(html, /#msg\[hidden\]\s*\{\s*display:\s*none/);
});
