// CI only: writes the release version and the update feed address into neutralino.config.json before `neu build`.
//   APP_VERSION  e.g. 0.19.1 (from package.json)
//   UPDATE_URL   https://<owner>.github.io/<repo>/update.json
import fs from "node:fs";

const file = new URL("../neutralino.config.json", import.meta.url);
const cfg = JSON.parse(fs.readFileSync(file, "utf8"));
const version = (process.env.APP_VERSION || cfg.version).replace(/^v/, "");
const updateUrl = (process.env.UPDATE_URL || "").trim();
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`Bad version: ${version}`);
if (updateUrl && !/^https:\/\/nekomatagi\.github\.io\/aiupscale-app\/update\.json$/i.test(updateUrl)) throw new Error(`Update feed must be Nekomatagi's GitHub Pages: ${updateUrl}`);
cfg.version = version;
cfg.globalVariables = { ...cfg.globalVariables, UPDATE_URL: updateUrl };
fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + "\n");
console.log(`Prepared build ${version}; updates ${updateUrl || "off"}.`);
