!macro customCheckAppRunning
  ; Close an older copy, if one is open, before files are replaced
  nsExec::Exec 'taskkill /F /T /IM "JohnsVideoConverter.exe"'
  Pop $R0
  Sleep 500
!macroend
