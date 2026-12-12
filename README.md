# AiUpScale (Windows app)

Control the AiUpScale engine on your PC and watch your library — the same **AiUpScale PLAY** as on the iPhone — in its own window.

By **Nekomatagi**. Free for noncommercial use (PolyForm Noncommercial 1.0.0, see `LICENSE`).

## Install (first time)

1. Claude puts `AiUpScale-Setup-x.y.z.exe` from the newest (private) release in `Videos\AiUpScale\installers`, checked against its `SHA256SUMS.txt`.
2. Open it. It installs for your Windows user only (no admin) into `%LOCALAPPDATA%\Programs\AiUpScale`, with a Start menu shortcut; the last page has a tick box for a desktop shortcut.
3. First time only: Windows may say *Windows protected your PC*. Click **More info → Run anyway** (there is no paid Microsoft certificate).

The engine (Docker), your videos and settings stay in `Videos\AiUpScale`. Uninstalling the app never touches them.

## Watch

Press **▶ Watch** at the top. PLAY opens in its own window and plays straight from this PC.

Keys: **Space** or **K** play/pause · **← →** or **J L** 10 s · **F** full screen · **M** sound · **Esc** close.

## Updates (the Buyee Watch way)

The repo is private, so nothing comes from the internet.

- A merged new version builds a private GitHub Release: installer, `resources.neu`, `update.json`, `SHA256SUMS.txt`.
- Claude takes it, checks the fingerprints, and puts `update.json` + `resources.neu` in `Videos\AiUpScale\update\app`.
- Every minute the app looks there. It copies the new file, checks its **SHA-256** against `update.json`, then shows **Restart to update**.
- It keeps the old version (`resources.neu.prev`), starts a guard, swaps and restarts. The new version checks itself: **app ✓ · engine ✓ · PLAY ✓**. If it doesn't pass within 2 minutes, the guard puts the old version back and tells you.
- Afterwards the drop folder moves to `update\_installed\app-x.y.z`. The history is in `update.log` in the app folder.

## Making changes

See [`docs/WORKFLOW.md`](docs/WORKFLOW.md): Claude prepares the change + a prompt, GitHub Copilot opens the pull request, tests run, merge ships it.
