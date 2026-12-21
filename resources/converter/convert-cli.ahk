; AHK Canvas wrapper: convert one v1 file to v2, no windows.
; Usage: AutoHotkey64.exe convert-cli.ahk "<v1 input>" "<v2 output>"
#Requires AutoHotkey v2.0
#NoTrayIcon
#SingleInstance Off
global gQCV2_Test := false   ; tells the converter not to show its progress window
global gFilePath := ""
#Include ConvertFuncs.ahk
code := FileRead(A_Args[1])
out := FileOpen(A_Args[2], "w", "UTF-8")
out.Write(Convert(code))
out.Close()
ExitApp 0
