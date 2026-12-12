; One-file installer for AiUpScale (Windows, this user only, no admin).
; Built on GitHub (ubuntu): makensis -DVERSION=x.y.z -DSRC=<abs>/release/AiUpScale -DICON=<abs>/scripts/app.ico -DOUT=<abs>/release/AiUpScale-Setup-x.y.z.exe scripts/installer.nsi
; Installs into %LOCALAPPDATA%\Programs\AiUpScale, which stays writable so the app can update itself.
; The engine, your videos and the Compare player stay where they are (Videos\AiUpScale).

Unicode true
SetCompressor /SOLID lzma

!define APPNAME "AiUpScale"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\AiUpScale"

Name "${APPNAME} ${VERSION}"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\AiUpScale"
RequestExecutionLevel user
BrandingText "${APPNAME} ${VERSION} · Nekomatagi"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APPNAME}"
VIAddVersionKey "CompanyName" "Nekomatagi"
VIAddVersionKey "LegalCopyright" "Copyright 2026 Nekomatagi"
VIAddVersionKey "FileDescription" "${APPNAME} installer"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"

!include "MUI2.nsh"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_FINISHPAGE_RUN "$INSTDIR\AiUpScale.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Open ${APPNAME}"
; second tick box on the last page: desktop shortcut (ticked by default). The Start menu shortcut is always made.
!define MUI_FINISHPAGE_SHOWREADME ""
!define MUI_FINISHPAGE_SHOWREADME_TEXT "Put a shortcut on the desktop"
!define MUI_FINISHPAGE_SHOWREADME_FUNCTION DesktopShortcut
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Section "Install"
  ; a running copy would hold its files; the engine keeps working (it runs in Docker)
  nsExec::Exec 'taskkill /IM AiUpScale.exe /F'
  Sleep 800
  SetOutPath "$INSTDIR"
  File /r "${SRC}/*.*"
  File "/oname=app.ico" "${ICON}"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$INSTDIR\AiUpScale.exe" "" "$INSTDIR\app.ico"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "Publisher" "Nekomatagi"
  WriteRegStr HKCU "${REGKEY}" "URLInfoAbout" "https://github.com/Nekomatagi/aiupscale-app"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\app.ico"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
SectionEnd

Function DesktopShortcut
  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\AiUpScale.exe" "" "$INSTDIR\app.ico"
FunctionEnd

Section "Uninstall"
  nsExec::Exec 'taskkill /IM AiUpScale.exe /F'
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  Delete "$INSTDIR\AiUpScale.exe"
  Delete "$INSTDIR\resources.neu"
  Delete "$INSTDIR\resources.neu.prev"
  Delete "$INSTDIR\resources.neu.download"
  Delete "$INSTDIR\monitor.ps1"
  Delete "$INSTDIR\perf.ps1"
  Delete "$INSTDIR\update-guard.ps1"
  Delete "$INSTDIR\update-*.json"
  Delete "$INSTDIR\update.log"
  Delete "$INSTDIR\README.txt"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\THIRD-PARTY-NOTICES.md"
  Delete "$INSTDIR\app.ico"
  RMDir /r "$INSTDIR\.tmp"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${REGKEY}"
  ; your videos, the engine and its settings (Videos\AiUpScale) are not touched
SectionEnd
