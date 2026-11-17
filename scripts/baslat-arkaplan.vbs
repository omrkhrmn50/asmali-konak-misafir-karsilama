' Konsol penceresi acmadan sunucuyu baslatir (zamanlanmis gorev tarafindan kullanilir)
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
sh.CurrentDirectory = root
Do
  sh.Run "cmd /c node server\index.js >> data\sunucu.log 2>&1", 0, True
  WScript.Sleep 5000
Loop
