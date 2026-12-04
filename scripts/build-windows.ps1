$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
Set-Location $repo

# The bundler cannot replace a running executable.
Get-Process knotdoku -ErrorAction SilentlyContinue | Stop-Process -Force

$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
if (-not (Test-Path $vswhere)) {
  throw "vswhere not found. Install Visual Studio Build Tools with the C++ workload."
}
$vs = & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
if (-not $vs) {
  throw "Visual Studio Build Tools with the C++ workload not found."
}
$vcvars = Join-Path $vs 'VC\Auxiliary\Build\vcvars64.bat'
$envLines = cmd /c "call `"$vcvars`" >nul && set"
foreach ($line in $envLines) {
  if ($line -match '^([^=]+)=(.*)$') {
    [Environment]::SetEnvironmentVariable($matches[1], $matches[2], 'Process')
  }
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  $portable = Get-ChildItem "$env:USERPROFILE\Tools" -Directory -Filter 'node-*' -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending | Select-Object -First 1
  if (-not $portable) {
    throw "Node.js not found. Install Node or place it under %USERPROFILE%\Tools\node-*."
  }
  $env:Path = "$($portable.FullName);$env:Path"
}
$cargoBin = Join-Path $env:USERPROFILE '.cargo\bin'
if (Test-Path (Join-Path $cargoBin 'cargo.exe')) {
  $env:Path = "$cargoBin;$env:Path"
}

Write-Host '=== Windows versions ==='
node -v
npm -v
rustc -V
where.exe link

Write-Host '=== npm install ==='
npm install
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host '=== tauri build ==='
npm run tauri:build
exit $LASTEXITCODE
