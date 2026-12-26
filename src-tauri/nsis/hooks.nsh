!macro NSIS_HOOK_POSTINSTALL
  SetOutPath "$INSTDIR"
  File /a "/oname=DirectML.dll" "..\..\DirectML.dll"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  Delete "$INSTDIR\DirectML.dll"
!macroend
