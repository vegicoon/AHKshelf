; AHK Shelf: custom steps for electron-builder's NSIS installer (uninstall, and the "where to install" page).
; The default uninstaller deletes the whole install folder, and auto-update runs it too.
; The user's scripts live in <install folder>\scripts, so: move them aside, remove the
; app files, then put them back. If they can't be moved aside, remove nothing.

!macro customRemoveFiles
  Var /GLOBAL keepScripts
  StrCpy $keepScripts "0"
  SetOutPath $TEMP ; step out of the folder so it can be removed

  ; Leftover from an interrupted run (normally absent). It may be the only copy of the scripts,
  ; so never delete it: put it back, or if there's a scripts folder again, keep it under another name.
  ${if} ${FileExists} "$INSTDIR.scripts-keep\*.*"
    ${if} ${FileExists} "$INSTDIR\scripts\*.*"
      StrCpy $R8 1
      ${doWhile} ${FileExists} "$INSTDIR.scripts-rescued-$R8\*.*"
        IntOp $R8 $R8 + 1
      ${loop}
      Rename "$INSTDIR.scripts-keep" "$INSTDIR.scripts-rescued-$R8"
    ${else}
      CreateDirectory "$INSTDIR"
      Rename "$INSTDIR.scripts-keep" "$INSTDIR\scripts"
    ${endif}
  ${endif}

  ${if} ${FileExists} "$INSTDIR\scripts\*.*"
    ClearErrors
    Rename "$INSTDIR\scripts" "$INSTDIR.scripts-keep"
    ${if} ${Errors}
      MessageBox MB_OK|MB_ICONEXCLAMATION "AHK Shelf couldn't move your scripts folder aside safely, so nothing was removed.$\r$\n$\r$\nClose any program using $INSTDIR\scripts and try again."
      Abort
    ${endif}
    StrCpy $keepScripts "1"
  ${endif}

  RMDir /r $INSTDIR

  ${if} $keepScripts == "1"
    ; Another program (e.g. a virus scanner) can hold the folder for a moment: try for 10 seconds
    ${for} $R8 1 40
      CreateDirectory "$INSTDIR"
      ClearErrors
      Rename "$INSTDIR.scripts-keep" "$INSTDIR\scripts"
      ${ifNot} ${Errors}
        ${exitFor}
      ${endif}
      Sleep 250
    ${next}
    ${if} ${FileExists} "$INSTDIR.scripts-keep\*.*"
      MessageBox MB_OK|MB_ICONEXCLAMATION "Your scripts are safe, but couldn't be moved back. You'll find them here:$\r$\n$INSTDIR.scripts-keep$\r$\n$\r$\nCopy them into:$\r$\n$INSTDIR\scripts" /SD IDOK
    ${endif}
  ${endif}

  !insertmacro removeStartupEntry
!macroend

; Real uninstall (not an update or reinstall): also take out the "start with Windows" entry,
; but only if it's ours, not one from a copy in another folder.
!macro removeStartupEntry
  ${ifNot} ${isUpdated}
    ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.${PRODUCT_NAME}"
    ${if} $R0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --hidden'
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.${PRODUCT_NAME}"
      DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "electron.app.${PRODUCT_NAME}"
    ${endif}
  ${endif}
!macroend

; ---- "Where to install" page ----
; The wizard always installs for the current user only (no admin rights, scripts stay writable).
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

; Default folder = %LOCALAPPDATA%\Programs\ahk-shelf, same as the old one-click installer.
; (A wizard installer would otherwise use the product name, "AHK Shelf".)
; An existing install or a /D=... switch wins, so updates stay where they are.
!macro useDefaultFolder
  !insertmacro GetDParameter $R0
  ${if} $perUserInstallationFolder == ""
  ${andIf} $R0 == ""
    ${StdUtils.GetParentPath} $R1 "$INSTDIR"
    StrCpy $INSTDIR "$R1\${APP_PACKAGE_NAME}"
  ${endif}
!macroend

!macro customInit
  !insertmacro useDefaultFolder ; silent installs never see the page
!macroend

; electron-builder's own folder page (allowToChangeInstallationDirectory) is NOT used: it would
; accept a folder that already has other files in it, and uninstall/update deletes the whole folder.
!macro customPageAfterChangeDir
  Var folderPageShown
  Var folderPicked

  Function folderPagePre
    ${if} ${isUpdated}
      Abort ; updating: keep the current folder, skip the page
    ${endif}
    ${if} $folderPageShown != "1" ; keep the user's pick when they come Back to this page
      StrCpy $folderPageShown "1"
      !insertmacro useDefaultFolder
    ${endif}
  FunctionEnd

  Function folderPageShow
    GetDlgItem $R0 $HWNDPARENT 3 ; Back button: there is no page before this one
    EnableWindow $R0 0
  FunctionEnd

  Function folderPageLeave
    ; Drop a trailing "\" (e.g. "D:\")
    StrCpy $R0 $INSTDIR 1 -1
    ${if} $R0 == "\"
      StrCpy $INSTDIR $INSTDIR -1
    ${endif}

    ${if} ${FileExists} "$INSTDIR\${UNINSTALL_FILENAME}"
      Goto folderOk ; AHK Shelf is already here: reinstall over it
    ${endif}

    ; Always use our own subfolder, so other files are never mixed in
    ${GetFileName} "$INSTDIR" $R0
    ${if} $R0 != "${APP_PACKAGE_NAME}"
      StrCpy $INSTDIR "$INSTDIR\${APP_PACKAGE_NAME}"
    ${endif}
    ${if} ${FileExists} "$INSTDIR\${UNINSTALL_FILENAME}"
      Goto folderOk
    ${endif}

    ; Refuse a folder with other files in it (a leftover "scripts" folder is fine)
    FindFirst $R1 $R2 "$INSTDIR\*.*"
    ${doWhile} $R2 != ""
      ${if} $R2 != "."
      ${andIf} $R2 != ".."
      ${andIf} $R2 != "scripts"
        FindClose $R1
        MessageBox MB_OK|MB_ICONEXCLAMATION "This folder already has other files in it:$\r$\n$INSTDIR$\r$\n$\r$\nPlease pick another folder, so they stay safe."
        Abort
      ${endif}
      FindNext $R1 $R2
    ${loop}
    FindClose $R1

    ; Can we write there? (Program Files needs admin rights)
    folderOk:
    ClearErrors
    CreateDirectory "$INSTDIR"
    FileOpen $R1 "$INSTDIR\write-test.tmp" w
    ${if} ${Errors}
      RMDir "$INSTDIR" ; only removes it if empty
      MessageBox MB_OK|MB_ICONEXCLAMATION "Windows doesn't let AHK Shelf save files here:$\r$\n$INSTDIR$\r$\n$\r$\nPlease pick another folder."
      Abort
    ${endif}
    FileClose $R1
    Delete "$INSTDIR\write-test.tmp"
    RMDir "$INSTDIR" ; only removes it if empty (the install makes it again)
    StrCpy $folderPicked $INSTDIR
  FunctionEnd

  ; NSIS puts the typed text back into $INSTDIR after folderPageLeave, so set our folder again
  ; just before installing.
  Function useFolderPicked
    ${if} $folderPicked != ""
      StrCpy $INSTDIR $folderPicked
    ${endif}
  FunctionEnd

  !define MUI_PAGE_CUSTOMFUNCTION_PRE folderPagePre
  !define MUI_PAGE_CUSTOMFUNCTION_SHOW folderPageShow
  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE folderPageLeave
  !define MUI_DIRECTORYPAGE_TEXT_TOP "AHK Shelf will be installed in the folder below. Click Browse to pick another one, or Install to keep it.$\r$\n$\r$\nIf you pick another folder, a folder called ${APP_PACKAGE_NAME} is made inside it. Your scripts are kept in there too."
  !insertmacro MUI_PAGE_DIRECTORY

  !define MUI_PAGE_CUSTOMFUNCTION_PRE useFolderPicked ; for the next page (installing)
!macroend

; Installed to a new place? Bring the scripts along and fix the "start with Windows" entry.
; $perUserInstallationFolder = where the previous version was ("" on a first install).
!macro customInstall
  ${if} $perUserInstallationFolder != ""
  ${andIf} $perUserInstallationFolder != $INSTDIR
    ${if} ${FileExists} "$perUserInstallationFolder\scripts\*.*"
      ${if} ${FileExists} "$INSTDIR\scripts\*.*"
        MessageBox MB_OK|MB_ICONINFORMATION "Both the old and the new folder have scripts, so nothing was copied.$\r$\n$\r$\nYour previous scripts are still here:$\r$\n$perUserInstallationFolder\scripts" /SD IDOK
      ${else}
        ClearErrors
        CopyFiles /SILENT "$perUserInstallationFolder\scripts" "$INSTDIR" ; a copy: the originals stay as a backup
        ${if} ${Errors}
          MessageBox MB_OK|MB_ICONEXCLAMATION "Some scripts couldn't be copied to the new folder.$\r$\n$\r$\nThe originals are still here:$\r$\n$perUserInstallationFolder\scripts" /SD IDOK
        ${endif}
      ${endif}
    ${endif}

    ReadRegStr $R0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.${PRODUCT_NAME}"
    ${if} $R0 != ""
      WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.${PRODUCT_NAME}" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --hidden'
    ${endif}
  ${endif}
!macroend
