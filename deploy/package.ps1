# Builds the site and packs it for Namecheap. Run from the project root:
#   powershell -File deploy/package.ps1            # app code only
#   powershell -File deploy/package.ps1 -WithDeps  # also Linux node_modules (first deploy, or after package-lock changes)
param([switch]$WithDeps)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$out = Join-Path $root 'deploy/out'
New-Item -ItemType Directory -Force $out | Out-Null

npm run build
if ($LASTEXITCODE) { throw 'Build failed' }

$app = Join-Path $out "mgm-fun-app-$stamp.tar.gz"
tar -czf $app dist server.cjs package.json package-lock.json migrations scripts/lib public
Write-Host "App:  $app"

if ($WithDeps) {
  $tmp = Join-Path $out "deps-$stamp"
  New-Item -ItemType Directory -Force $tmp | Out-Null
  Copy-Item package.json, package-lock.json $tmp
  Push-Location $tmp
  npm ci --omit=dev --os=linux --cpu=x64 --libc=glibc --ignore-scripts
  if ($LASTEXITCODE) { Pop-Location; throw 'npm ci failed' }
  $deps = Join-Path $out "mgm-fun-deps-$stamp.tar.gz"
  tar -czf $deps node_modules
  Pop-Location
  Remove-Item -Recurse -Force $tmp
  Write-Host "Deps: $deps"
}
