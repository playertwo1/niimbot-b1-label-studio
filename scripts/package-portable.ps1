[CmdletBinding()]
param()

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$repoRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$frontendDir = Join-Path $repoRoot 'frontend'
$distDir = Join-Path $frontendDir 'dist'
$artifactsDir = Join-Path $repoRoot 'artifacts'
$packageDir = Join-Path $artifactsDir 'NiimbotLabelStudio-portable'
$zipPath = Join-Path $artifactsDir 'NiimbotLabelStudio-portable-win-x64.zip'
$checksumsPath = Join-Path $artifactsDir 'SHA256SUMS.txt'
$projectPath = Join-Path $repoRoot 'launcher\NiimbotLabelStudio.csproj'
$backendDir = Join-Path $repoRoot 'backend'
$daemonBuildDir = Join-Path $artifactsDir 'daemon-build'
$daemonWorkDir = Join-Path $artifactsDir 'daemon-work'

foreach ($tool in @('node', 'npm', 'dotnet', 'uv')) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "Required tool is not available in PATH: $tool"
    }
}

if (-not (Test-Path -LiteralPath $projectPath)) {
    throw "Launcher project not found: $projectPath"
}
if (-not (Test-Path -LiteralPath (Join-Path $repoRoot 'assets\icon.ico'))) {
    throw 'Windows icon not found: assets\icon.ico'
}

$artifactsPrefix = [IO.Path]::GetFullPath($artifactsDir).TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
$resolvedPackageDir = [IO.Path]::GetFullPath($packageDir)
$resolvedZipPath = [IO.Path]::GetFullPath($zipPath)
$resolvedChecksumsPath = [IO.Path]::GetFullPath($checksumsPath)
if (-not $resolvedPackageDir.StartsWith($artifactsPrefix, [StringComparison]::OrdinalIgnoreCase) -or
    -not $resolvedZipPath.StartsWith($artifactsPrefix, [StringComparison]::OrdinalIgnoreCase) -or
    -not $resolvedChecksumsPath.StartsWith($artifactsPrefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw 'Output paths must stay inside the project artifacts folder.'
}

New-Item -ItemType Directory -Path $artifactsDir -Force | Out-Null
if (Test-Path -LiteralPath $resolvedPackageDir) {
    Remove-Item -LiteralPath $resolvedPackageDir -Recurse -Force
}
if (Test-Path -LiteralPath $resolvedZipPath) {
    Remove-Item -LiteralPath $resolvedZipPath -Force
}
if (Test-Path -LiteralPath $resolvedChecksumsPath) {
    Remove-Item -LiteralPath $resolvedChecksumsPath -Force
}

Push-Location $frontendDir
try {
    npm ci
    if ($LASTEXITCODE -ne 0) { throw "npm ci failed with exit code $LASTEXITCODE." }

    npm run build
    if ($LASTEXITCODE -ne 0) { throw "npm run build failed with exit code $LASTEXITCODE." }
}
finally {
    Pop-Location
}

# The daemon is the FastAPI print relay (backend/), frozen with PyInstaller (onedir, no console window).
foreach ($dir in @($daemonBuildDir, $daemonWorkDir)) {
    $resolved = [IO.Path]::GetFullPath($dir)
    if (-not $resolved.StartsWith($artifactsPrefix, [StringComparison]::OrdinalIgnoreCase)) {
        throw "Daemon build path must stay inside the project artifacts folder: $resolved"
    }
    if (Test-Path -LiteralPath $resolved) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
Push-Location $backendDir
try {
    uv sync --frozen --group packaging
    if ($LASTEXITCODE -ne 0) { throw "uv sync failed with exit code $LASTEXITCODE." }

    uv run --frozen --group packaging pyinstaller --noconfirm --clean --onedir --noconsole `
        --name niimbot-daemon --icon (Join-Path $repoRoot 'assets\icon.ico') `
        --collect-submodules uvicorn --collect-submodules websockets --hidden-import multipart `
        --distpath $daemonBuildDir --workpath $daemonWorkDir --specpath $daemonWorkDir daemon.py
    if ($LASTEXITCODE -ne 0) { throw "PyInstaller failed with exit code $LASTEXITCODE." }
}
finally {
    Pop-Location
}
if (-not (Test-Path -LiteralPath (Join-Path $daemonBuildDir 'niimbot-daemon\niimbot-daemon.exe'))) {
    throw 'The daemon build did not produce niimbot-daemon.exe.'
}

dotnet publish $projectPath --configuration Release --runtime win-x64 --self-contained true --output $resolvedPackageDir
if ($LASTEXITCODE -ne 0) {
    throw "dotnet publish failed with exit code $LASTEXITCODE."
}

$webRoot = Join-Path $resolvedPackageDir 'wwwroot'
New-Item -ItemType Directory -Path $webRoot -Force | Out-Null
Copy-Item -Path (Join-Path $distDir '*') -Destination $webRoot -Recurse -Force
if (-not (Test-Path -LiteralPath (Join-Path $webRoot 'index.html'))) {
    throw 'The frontend build did not produce wwwroot\index.html.'
}

$daemonTarget = Join-Path $resolvedPackageDir 'daemon'
New-Item -ItemType Directory -Path $daemonTarget -Force | Out-Null
Copy-Item -Path (Join-Path $daemonBuildDir 'niimbot-daemon\*') -Destination $daemonTarget -Recurse -Force

Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [IO.Compression.ZipFile]::Open($resolvedZipPath, [IO.Compression.ZipArchiveMode]::Create)
try {
    $packagePrefix = $resolvedPackageDir.TrimEnd([IO.Path]::DirectorySeparatorChar) + [IO.Path]::DirectorySeparatorChar
    foreach ($file in Get-ChildItem -LiteralPath $resolvedPackageDir -File -Recurse) {
        $relativePath = $file.FullName.Substring($packagePrefix.Length).Replace('\', '/')
        $entryName = 'NiimbotLabelStudio-portable/' + $relativePath
        [IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
            $archive,
            $file.FullName,
            $entryName,
            [IO.Compression.CompressionLevel]::Optimal
        ) | Out-Null
    }
}
finally {
    $archive.Dispose()
}

if (-not (Test-Path -LiteralPath $resolvedZipPath)) {
    throw 'The portable ZIP was not created.'
}

$archive = [IO.Compression.ZipFile]::OpenRead($resolvedZipPath)
try {
    foreach ($entryName in @(
        'NiimbotLabelStudio-portable/NiimbotLabelStudio.exe',
        'NiimbotLabelStudio-portable/wwwroot/index.html',
        'NiimbotLabelStudio-portable/daemon/niimbot-daemon.exe'
    )) {
        if (-not $archive.GetEntry($entryName)) {
            throw "The portable ZIP is missing $entryName."
        }
    }
}
finally {
    $archive.Dispose()
}

$zipHash = (Get-FileHash -LiteralPath $resolvedZipPath -Algorithm SHA256).Hash.ToLowerInvariant()
$zipFileName = [IO.Path]::GetFileName($resolvedZipPath)
$checksumLine = "$zipHash  $zipFileName`n"
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[IO.File]::WriteAllText($resolvedChecksumsPath, $checksumLine, $utf8NoBom)

$zipInfo = Get-Item -LiteralPath $resolvedZipPath
Write-Host "Portable package folder: $resolvedPackageDir"
Write-Host "Portable ZIP: $($zipInfo.FullName) ($([math]::Round($zipInfo.Length / 1MB, 1)) MB)"
Write-Host "SHA-256 checksums: $resolvedChecksumsPath ($zipHash)"
