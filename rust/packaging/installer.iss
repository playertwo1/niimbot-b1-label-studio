; Inno Setup 6 script. Per-user install (no admin), Start Menu shortcut, clean uninstall.
; Build: ISCC.exe /DAppVersion=0.1.0 packaging\installer.iss   (expects `pwsh packaging/build-release.ps1` to have produced dist\stage)
; User data (%APPDATA%\niimbot\niimbot-b1-label-studio: db, backups) is NEVER touched by install/uninstall.
#ifndef AppVersion
  #define AppVersion "0.0.0-dev"
#endif
#ifndef StageDir
  #define StageDir "..\dist\stage"
#endif
#ifndef BinName
  #define BinName "label-app"
#endif

[Setup]
AppId={{6E0B7A52-3F0D-4C58-9B1E-7A3C2D1F4B90}
AppName=NIIMBOT B1 Label Studio
AppVersion={#AppVersion}
AppPublisher=NIIMBOT B1 Label Studio contributors
DefaultDirName={autopf}\NIIMBOT B1 Label Studio
DefaultGroupName=NIIMBOT B1 Label Studio
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=NiimbotB1LabelStudio-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
DisableProgramGroupPage=yes
UninstallDisplayIcon={app}\{#BinName}.exe
LicenseFile={#StageDir}\THIRD_PARTY_NOTICES.md
; Unsigned on purpose (no certificate): SmartScreen will warn.

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; Flags: unchecked

[Files]
Source: "{#StageDir}\{#BinName}.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\THIRD_PARTY_NOTICES.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#StageDir}\LICENSE.txt"; DestDir: "{app}"; Flags: ignoreversion skipifsourcedoesntexist
Source: "{#StageDir}\licenses\*"; DestDir: "{app}\licenses"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\NIIMBOT B1 Label Studio"; Filename: "{app}\{#BinName}.exe"
Name: "{autodesktop}\NIIMBOT B1 Label Studio"; Filename: "{app}\{#BinName}.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\{#BinName}.exe"; Description: "Launch NIIMBOT B1 Label Studio"; Flags: nowait postinstall skipifsilent

; No [UninstallDelete] on user data directories by design.
