Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
projectDir = fso.GetParentFolderName(scriptDir)
dataDir = projectDir & "\data"

If Not fso.FolderExists(dataDir) Then
    fso.CreateFolder(dataDir)
End If

' Check if port 3456 is already running
checkCmd = "powershell -NoProfile -WindowStyle Hidden -Command ""try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri 'http://127.0.0.1:3456/api/health'; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"""
exitCode = shell.Run(checkCmd, 0, True)

If exitCode <> 0 Then
    shell.CurrentDirectory = projectDir
    cmd = "cmd /c node """ & projectDir & "\server\index.js"" >> """ & dataDir & "\server.log"" 2>&1"
    shell.Run cmd, 0, False
End If
