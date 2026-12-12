// CI only: writes the release version into neutralino.config.json before `neu build`.
//   APP_VERSION  e.g. 0.19.1 (from package.json)
import fs from "node:fs";

const file = new URL("../neutralino.config.json", import.meta.url);
const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
const version = (process.env.APP_VERSION || cfg.version).replace(/^v/, "");
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Bad version: ${version}`);
cfg.version = version;
fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
console.log(`Prepared build ${version}.`);
