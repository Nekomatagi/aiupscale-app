# AiUpScale (Windows app)

Control the AiUpScale engine on your PC and watch your library — the same **AiUpScale PLAY** as on the iPhone — in its own window.

By **Nekomatagi**. Free for noncommercial use (PolyForm Noncommercial 1.0.0, see `LICENSE`).

## Install

1. Open the newest [release](https://github.com/Nekomatagi/aiupscale-app/releases/latest) and download `AiUpScale-Setup-x.y.z.exe`.
2. Open it. It installs for your Windows user only (no admin) into `%LOCALAPPDATA%\Programs\AiUpScale`, with a Start menu shortcut. The last page has a tick box (on) for a desktop shortcut.
3. First time only: Windows may say *Windows protected your PC*. Click **More info → Run anyway**. (The installer has no paid Microsoft certificate; see *Is this really mine?* below.)

The engine (Docker), your videos and settings stay in `Videos\AiUpScale`. Uninstalling the app never touches them.

## Watch

Press **▶ Watch** at the top. PLAY opens in its own window and plays straight from this PC.

Keys: **Space** or **K** play/pause · **← →** or **J L** 10 s · **F** full screen · **M** sound · **Esc** close.

## Updates (by themselves)

- Every 6 hours (and 30 s after start) the app reads `https://nekomatagi.github.io/aiupscale-app/update.json`.
- A newer version is downloaded next to the app and its **SHA-256 fingerprint** must match the feed. Files are only taken from Nekomatagi's GitHub Pages or this repo's Releases.
- Then the app shows **Restart to update**. It keeps the old version (`resources.neu.prev`), starts a guard, swaps and restarts.
- The new version checks itself: **app ✓ · engine ✓ · PLAY ✓**. If it doesn't pass within 2 minutes, the guard puts the old version back and tells you.
- The history is in `update.log` in the app folder.

## Is this really mine?

Every release has:

- `SHA256SUMS.txt` — fingerprints. Check a file: `certutil -hashfile AiUpScale-Setup-x.y.z.exe SHA256`
- A **build proof signed by GitHub** (Sigstore attestation) that the files were built by this repo's workflow on Nekomatagi's account. Check: `gh attestation verify AiUpScale-Setup-x.y.z.exe -R Nekomatagi/aiupscale-app`

## Making changes

See [`docs/WORKFLOW.md`](docs/WORKFLOW.md): Claude prepares the change + a prompt, GitHub Copilot opens the pull request, tests run, merge ships it.
