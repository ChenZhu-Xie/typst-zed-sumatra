param([string]$Config = 'demo.local.json')
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$settings = Get-Content -Raw -LiteralPath (Join-Path $repo $Config) | ConvertFrom-Json
if (-not (Test-Path -LiteralPath $settings.output)) { throw 'Start the watcher and wait for READY first.' }
$clone = Join-Path $env:LOCALAPPDATA 'SumatraPDF-Zed-1'
$exe = Join-Path $clone 'SumatraPDF-Zed-1.exe'
if (-not (Test-Path -LiteralPath $exe)) { throw 'Configure a dedicated SumatraPDF copy/profile first; see README.' }
$start = [Diagnostics.ProcessStartInfo]::new()
$start.FileName = $exe
$start.UseShellExecute = $false
$start.ArgumentList.Add('-appdata')
$start.ArgumentList.Add((Join-Path $clone 'profile'))
$start.ArgumentList.Add($settings.output)
[Diagnostics.Process]::Start($start) | Out-Null
