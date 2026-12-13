# Changelog (AiUpScale Windows app)

## 0.19.5
The version line (app, videos, engine disk) is now at the top of the window. The line now reads "App x · Engine & PLAY y · Videos … · AI models …", so the two version numbers are clearly named. Hover the Watch button to see which AiUpScale PLAY version is installed and when it was updated.

## 0.19.4
Fix: the Watch window no longer freezes on "Opening your library…". "Updated in N s" now shows the real restart time.

## 0.19.3
New Devices card: who may use PLAY, with Allow and Block (new devices wait there until you allow them). An update waiting when the app starts installs itself right away. The Watch window shows the app version.

## 0.19.2
A pop-up tells you when an update is ready: what's new, how long it takes, Install now or Later. Watch: full screen now fills the whole screen. After an update, the app says how many seconds it took.

## 0.19.1
First release. The repo stays private, so updates work the Buyee Watch way: Claude takes each release from GitHub, checks `SHA256SUMS.txt`, and puts `update.json` + `resources.neu` in `Videos\AiUpScale\update\app`. The app looks there every minute, checks the SHA-256 again, shows **Restart to update**, keeps the old version, checks itself after the restart (app, engine, PLAY) and goes back by itself if the check fails. No public web pages, no downloads from the internet. Also in this version: **▶ Watch** (PLAY in its own window) and the one-file installer (Start menu shortcut, desktop shortcut ticked on the last page).

## 0.19.0
Never released (the release step needed a public repo).

## 0.17.8
Last version installed by hand (in `Videos\AiUpScale\app`): Size reduction card, light-copy tag, inbox per profile.
