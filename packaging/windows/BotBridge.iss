#define MyAppName "BotBridge"
#define MyAppVersion GetEnv("BOTBRIDGE_VERSION")
#define PayloadDir GetEnv("BOTBRIDGE_PAYLOAD")
#define OutDir GetEnv("BOTBRIDGE_OUT")

[Setup]
AppName={#MyAppName}
AppVersion={#MyAppVersion}
DefaultDirName={localappdata}\BotBridge
DisableProgramGroupPage=yes
OutputDir={#OutDir}
OutputBaseFilename=BotBridge-Setup
Compression=lzma
SolidCompression=yes
PrivilegesRequired=lowest
ArchitecturesInstallIn64BitMode=x64
UninstallDisplayName=BotBridge
CloseApplications=no
RestartIfNeededByRun=no

[Files]
Source: "{#PayloadDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\BotBridge"; Filename: "{sys}\wscript.exe"; Parameters: """{app}\open.vbs"""

[Run]
Filename: "powershell.exe"; Parameters: "-ExecutionPolicy Bypass -File ""{app}\install.ps1"""; Flags: runhidden waituntilterminated

[UninstallRun]
Filename: "{app}\botbridge.cmd"; Parameters: "setup --undo"; Flags: runhidden; RunOnceId: "Undo"
Filename: "{app}\botbridge.cmd"; Parameters: "uninstall-autostart"; Flags: runhidden; RunOnceId: "Autostart"
Filename: "{app}\botbridge.cmd"; Parameters: "stop"; Flags: runhidden; RunOnceId: "Stop"
