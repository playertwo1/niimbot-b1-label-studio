<#
.SYNOPSIS
  Reproducible Windows release build: cargo build --locked, SHA-256, manifest, staging dir for the installer.
.EXAMPLE
  pwsh packaging/build-release.ps1                      # builds package label-app (bin label-app)
  pwsh packaging/build-release.ps1 -Package label-app -Bin label-app -OutDir dist
#>
[CmdletBinding()]
param(
  [string]$Package = 'label-app',
  [string]$Bin = 'label-app',
  [string]$OutDir = 'dist',
  [switch]$Offline,
  [switch]$SkipLicenses
)
$ErrorActionPreference = 'Stop'
$rustRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
Set-Location $rustRoot
$out = Join-Path $rustRoot $OutDir

# Remove machine-specific paths from the binary (workspace, cargo registry, rustup sysroot) and make the PE timestamp deterministic.
$cargoHome = if ($env:CARGO_HOME) { $env:CARGO_HOME } else { Join-Path $HOME '.cargo' }
$sysroot = (& rustc --print sysroot).Trim()
$flags = @(
  "--remap-path-prefix=$rustRoot=/src",
  "--remap-path-prefix=$cargoHome=/cargo",
  "--remap-path-prefix=$sysroot=/rustc",
  '-C', 'link-arg=/Brepro'
)
$env:RUSTFLAGS = $flags -join ' '
$env:CARGO_INCREMENTAL = '0'
$env:CARGO_TARGET_DIR = Join-Path $rustRoot 'target'

$cargoArgs = @('build', '--release', '--locked', '-p', $Package, '--bin', $Bin)
if ($Offline) { $cargoArgs += '--offline' }
Write-Host "cargo $($cargoArgs -join ' ')"
& cargo @cargoArgs
if ($LASTEXITCODE -ne 0) { throw "cargo build failed ($LASTEXITCODE)" }

$exeSrc = Join-Path $rustRoot "target/release/$Bin.exe"
if (-not (Test-Path $exeSrc)) { throw "missing $exeSrc" }
$stage = Join-Path $out 'stage'
if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
New-Item -ItemType Directory -Force $stage | Out-Null
Copy-Item $exeSrc (Join-Path $stage "$Bin.exe")
Copy-Item (Join-Path $rustRoot 'THIRD_PARTY_NOTICES.md') $stage
Copy-Item (Join-Path $rustRoot '../LICENSE') (Join-Path $stage 'LICENSE.txt') -ErrorAction SilentlyContinue
if (-not $SkipLicenses) {
  & (Join-Path $PSScriptRoot 'collect-licenses.ps1') -Dest (Join-Path $stage 'licenses') -Package $Package
}
# Repo-owned license texts (icons, fonts, protocol) travel with the binary too.
$repoLic = Join-Path $stage 'licenses/workspace'
New-Item -ItemType Directory -Force $repoLic | Out-Null
Get-ChildItem (Join-Path $rustRoot 'crates') -Recurse -File |
  Where-Object { $_.FullName -match '[\\/]licenses[\\/]' -or $_.Name -eq 'NOTICES.md' } |
  ForEach-Object {
    $rel = [IO.Path]::GetRelativePath((Join-Path $rustRoot 'crates'), $_.FullName).Replace([string][char]92, '__').Replace('/', '__')
    Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $repoLic $rel)
  }

$exe = Join-Path $stage "$Bin.exe"
$hash = (Get-FileHash $exe -Algorithm SHA256).Hash.ToLower()
$commit = (& git rev-parse HEAD).Trim()
$dirty = [bool](& git status --porcelain -- . | Select-Object -First 1)
$manifest = [ordered]@{
  package        = $Package
  bin            = $Bin
  commit         = $commit
  dirty          = $dirty
  rustc          = (& rustc --version).Trim()
  cargo_lock_sha256 = (Get-FileHash (Join-Path $rustRoot 'Cargo.lock') -Algorithm SHA256).Hash.ToLower()
  rustflags      = $env:RUSTFLAGS -replace [regex]::Escape($rustRoot), '<workspace>' -replace [regex]::Escape($cargoHome), '<cargo_home>' -replace [regex]::Escape($sysroot), '<sysroot>'
  files          = @(Get-ChildItem $stage -Recurse -File | Sort-Object FullName | ForEach-Object {
      [ordered]@{ path = $_.FullName.Substring($stage.Length + 1) -replace '\\', '/'; bytes = $_.Length; sha256 = (Get-FileHash $_.FullName -Algorithm SHA256).Hash.ToLower() }
    })
}
# No build timestamp on purpose: the manifest is reproducible for the same commit + toolchain.
$manifest | ConvertTo-Json -Depth 5 | Set-Content (Join-Path $out 'manifest.json') -Encoding utf8
"$hash  $Bin.exe" | Set-Content (Join-Path $out "$Bin.exe.sha256") -Encoding ascii
Write-Host "exe: $exe"
Write-Host "size: $((Get-Item $exe).Length) bytes"
Write-Host "sha256: $hash"
