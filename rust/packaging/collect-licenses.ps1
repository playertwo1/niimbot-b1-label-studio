<#
.SYNOPSIS
  Copies the real LICENSE/COPYING/NOTICE files of every external crate in the dependency graph of -Package
  (read from the local cargo registry via `cargo metadata --locked`). Writes nothing it did not find; gaps are listed in MISSING.txt.
#>
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Dest, [string]$Package = 'label-app')
$ErrorActionPreference = 'Stop'
$meta = & cargo metadata --format-version 1 --locked --filter-platform x86_64-pc-windows-msvc | ConvertFrom-Json
if ($LASTEXITCODE -ne 0) { throw 'cargo metadata failed' }
$root = $meta.packages | Where-Object { $_.name -eq $Package } | Select-Object -First 1
$node = $meta.resolve.nodes
$byId = @{}; foreach ($n in $node) { $byId[$n.id] = $n }
$seen = [System.Collections.Generic.HashSet[string]]::new()
$stack = [System.Collections.Generic.Stack[string]]::new(); $stack.Push($root.id)
while ($stack.Count) { $id = $stack.Pop(); if ($seen.Add($id)) { foreach ($d in $byId[$id].deps) { $stack.Push($d.pkg) } } }
New-Item -ItemType Directory -Force $Dest | Out-Null
$missing = @()
foreach ($p in $meta.packages | Where-Object { $seen.Contains($_.id) -and $_.source } | Sort-Object name, version) {
  $dir = Split-Path $p.manifest_path
  $files = Get-ChildItem $dir -File -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '^(LICEN[CS]E|COPYING|NOTICE|UNLICENSE|COPYRIGHT)' }
  $d = Join-Path $Dest "$($p.name)-$($p.version)"
  if ($files) {
    New-Item -ItemType Directory -Force $d | Out-Null
    $files | Copy-Item -Destination $d
    continue
  }
  # Fallback: texts fetched from the upstream repository at the pinned commit/tag, with PROVENANCE.txt (packaging/third-party-licenses).
  $up = Join-Path $PSScriptRoot "third-party-licenses/$($p.name)-$($p.version)"
  if (Test-Path -LiteralPath $up) {
    New-Item -ItemType Directory -Force $d | Out-Null
    Get-ChildItem -LiteralPath $up -File | Copy-Item -Destination $d
    $prov = Get-Content -LiteralPath (Join-Path $up 'PROVENANCE.txt') -TotalCount 1
    if ($prov -like 'UNVERIFIED*') { $missing += "UNVERIFIED: $($p.name) $($p.version) ($($p.license)) - ACCEPTED BY OWNER WITH UNVERIFIED WARNING: the shipped license text comes from a LATER upstream commit (a6e061227f47ba8798b7e828ed0ac4e25382eb15) and is NOT verified; it does not prove the license of this version (see PROVENANCE.txt)" }
    continue
  }
  $missing += "$($p.name) $($p.version) ($($p.license))"
}
if ($missing) { $missing | Set-Content (Join-Path $Dest 'MISSING.txt') -Encoding utf8 }
Write-Host "licenses: $($seen.Count - 1) crates scanned, $($missing.Count) without license file in package (see MISSING.txt)"
