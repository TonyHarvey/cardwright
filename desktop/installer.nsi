; Windows installer. Build after "npm run package": makensis -DVERSION=x.y.z desktop/installer.nsi
; Installs for the current user, so it needs no administrator rights.
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
Name "Cardwright"
OutFile "..\release\Cardwright-Setup.exe"
InstallDir "$LOCALAPPDATA\Programs\Cardwright"
InstallDirRegKey HKCU "Software\Cardwright" "Dir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Cardwright"
VIAddVersionKey "FileDescription" "Cardwright setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "MIT licence"
!define MUI_ICON "icon.ico"
!define UN "Software\Microsoft\Windows\CurrentVersion\Uninstall\Cardwright"
; Started through Explorer, so that Cardwright never inherits administrator rights from the installer.
; A copy running as administrator cannot take files dragged in from other windows.
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Open Cardwright"
!define MUI_FINISHPAGE_RUN_FUNCTION Launch
!insertmacro MUI_PAGE_LICENSE "..\LICENSE"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
Function Launch
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\Cardwright.exe"'
FunctionEnd
Section
  ; Unpack beside the old version first, then swap. A failure while unpacking leaves the old version working.
  RMDir /r "$INSTDIR\.new"
  SetOutPath "$INSTDIR\.new"
  ClearErrors
  File /r "..\release\Cardwright-win32-x64\*.*"
  ${If} ${Errors}
    SetOutPath "$TEMP"
    RMDir /r "$INSTDIR\.new"
    MessageBox MB_ICONSTOP "Cardwright could not be unpacked. Check that there is enough free disk space." /SD IDOK
    Abort
  ${EndIf}
  SetOutPath "$INSTDIR"
  ; A running copy keeps its program file locked. An automatic update waits for it to finish closing; otherwise ask.
  StrCpy $1 0
  StrCpy $3 "new"
  retry:
  ${If} ${FileExists} "$INSTDIR\Cardwright.exe"
    StrCpy $3 "update"
    ClearErrors
    FileOpen $0 "$INSTDIR\Cardwright.exe" a
    ${If} ${Errors}
      ${If} ${Silent}
        IntOp $1 $1 + 1
        ${If} $1 < 80
          Sleep 500
          Goto retry
        ${EndIf}
        SetOutPath "$TEMP"
        RMDir /r "$INSTDIR\.new"
        Abort
      ${EndIf}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Cardwright is open. Save your work and close it, then press Retry." IDRETRY retry
      SetOutPath "$TEMP"
      RMDir /r "$INSTDIR\.new"
      Abort
    ${EndIf}
    FileClose $0
    Delete "$INSTDIR\Cardwright.exe" ; first, so that nothing can start a half-swapped copy
  ${EndIf}
  FindFirst $0 $2 "$INSTDIR\.new\*.*"
  ${DoWhile} $2 != ""
    ${If} $2 != "."
    ${AndIf} $2 != ".."
    ${AndIf} $2 != "Cardwright.exe"
      ${If} ${FileExists} "$INSTDIR\$2\*.*"
        RMDir /r "$INSTDIR\$2"
      ${Else}
        Delete "$INSTDIR\$2"
      ${EndIf}
      Rename "$INSTDIR\.new\$2" "$INSTDIR\$2"
    ${EndIf}
    FindNext $0 $2
  ${Loop}
  FindClose $0
  Rename "$INSTDIR\.new\Cardwright.exe" "$INSTDIR\Cardwright.exe"
  RMDir /r "$INSTDIR\.new"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortCut "$SMPROGRAMS\Cardwright.lnk" "$INSTDIR\Cardwright.exe"
  ${If} $3 == "new"
    CreateShortCut "$DESKTOP\Cardwright.lnk" "$INSTDIR\Cardwright.exe"
  ${EndIf}
  WriteRegStr HKCU "Software\Cardwright" "Dir" "$INSTDIR"
  ; Cardwright designs open with a double-click. cardPresso files only gain an "Open with" entry, so cardPresso stays in charge of them.
  WriteRegStr HKCU "Software\Classes\Cardwright.Design" "" "Cardwright design"
  WriteRegStr HKCU "Software\Classes\Cardwright.Design\DefaultIcon" "" "$INSTDIR\Cardwright.exe,0"
  WriteRegStr HKCU "Software\Classes\Cardwright.Design\shell\open\command" "" '"$INSTDIR\Cardwright.exe" "%1"'
  WriteRegStr HKCU "Software\Classes\.cardw" "" "Cardwright.Design"
  WriteRegStr HKCU "Software\Classes\.card\OpenWithProgids" "Cardwright.Design" ""
  WriteRegStr HKCU "Software\Classes\.cardTemplate\OpenWithProgids" "Cardwright.Design" ""
  WriteRegStr HKCU "${UN}" "DisplayName" "Cardwright"
  WriteRegStr HKCU "${UN}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UN}" "DisplayIcon" "$INSTDIR\Cardwright.exe"
  WriteRegStr HKCU "${UN}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UN}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UN}" "NoModify" 1
  WriteRegDWORD HKCU "${UN}" "NoRepair" 1
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ; /RUN: started by the app to update itself, so open it again.
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/RUN" $1
  ${IfNot} ${Errors}
    Call Launch
  ${EndIf}
SectionEnd
Section "Uninstall"
  ; Only remove a folder that really is Cardwright. Saved designs and settings live elsewhere and are left alone.
  IfFileExists "$INSTDIR\Cardwright.exe" 0 skip
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\*.dat"
  Delete "$INSTDIR\*.json"
  Delete "$INSTDIR\LICENSE*"
  Delete "$INSTDIR\README.md"
  Delete "$INSTDIR\THIRD-PARTY.txt"
  Delete "$INSTDIR\version"
  Delete "$INSTDIR\Cardwright.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  skip:
  Delete "$SMPROGRAMS\Cardwright.lnk"
  Delete "$DESKTOP\Cardwright.lnk"
  DeleteRegKey HKCU "${UN}"
  DeleteRegKey HKCU "Software\Cardwright"
  DeleteRegKey HKCU "Software\Classes\Cardwright.Design"
  DeleteRegKey HKCU "Software\Classes\.cardw"
  DeleteRegValue HKCU "Software\Classes\.card\OpenWithProgids" "Cardwright.Design"
  DeleteRegValue HKCU "Software\Classes\.cardTemplate\OpenWithProgids" "Cardwright.Design"
SectionEnd
