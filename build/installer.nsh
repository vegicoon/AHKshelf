; AHK Canvas: custom uninstall step for electron-builder's NSIS installer.
; The default uninstaller deletes the whole install folder, and auto-update runs it too.
; The user's scripts live in <install folder>\scripts, so: move them aside, remove the
; app files, then put them back. If they can't be moved aside, remove nothing.

!macro customRemoveFiles
  Var /GLOBAL keepScripts
  StrCpy $keepScripts "0"
  SetOutPath $TEMP ; step out of the folder so it can be removed

  ${if} ${FileExists} "$INSTDIR\scripts\*.*"
    RMDir /r "$INSTDIR.scripts-keep" ; leftover from an interrupted run (normally absent)
    ClearErrors
    Rename "$INSTDIR\scripts" "$INSTDIR.scripts-keep"
    ${if} ${Errors}
      MessageBox MB_OK|MB_ICONEXCLAMATION "AHK Canvas couldn't move your scripts folder aside safely, so nothing was removed.$\r$\n$\r$\nClose any program using $INSTDIR\scripts and try again."
      Abort
    ${endif}
    StrCpy $keepScripts "1"
  ${endif}

  RMDir /r $INSTDIR

  ${if} $keepScripts == "1"
    CreateDirectory "$INSTDIR"
    Rename "$INSTDIR.scripts-keep" "$INSTDIR\scripts"
  ${endif}
!macroend
