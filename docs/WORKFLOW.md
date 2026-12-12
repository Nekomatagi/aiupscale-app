# How changes ship

Roles: **CEO** (Nekomatagi) decides and tests. **Claude** plans, writes the change and its tests, and keeps the version numbers. **GitHub Copilot** puts the change into the repo.

1. You ask Claude for a change.
2. Claude sends you **a prompt + a patch file** (`aiupscale-app-x.y.z.patch`), already tested.
3. You give both to Copilot (open a Copilot task on `Nekomatagi/aiupscale-app`, attach the patch, paste the prompt).
4. Copilot applies the patch on a branch and opens a pull request. The **Test and release** workflow runs: unit tests + a test installer must be green.
5. Merge the pull request. Because the version number is new, the workflow builds the app, the installer, `update.json`, `SHA256SUMS.txt` and a private Release.
6. Claude takes the Release, checks `SHA256SUMS.txt` and puts `update.json` + `resources.neu` in `Videos\AiUpScale\update\app`.
7. Within a minute the app sees it, checks the fingerprint and offers **Restart to update**. After the restart it checks itself (app ✓ · engine ✓ · PLAY ✓), or goes back by itself.

Rules

- Every change gets a new version (`package.json`, `neutralino.config.json`, and a `## x.y.z` line at the top of `CHANGELOG.md`). Same number in all three, or the workflow stops.
- No keys, passwords, emails or the PLAY link key in this repo (a test checks). The app reads them from the engine on your PC.
- The engine (Docker, `Videos\AiUpScale\engine`) is not in this repo. Claude installs engine updates directly (snapshot + fingerprint check), with its own version line.
