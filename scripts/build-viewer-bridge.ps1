$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $csc /nologo /target:winexe ('/out:' + (Join-Path $repo '.runtime\ViewerBridge.exe')) (Join-Path $repo 'windows\ViewerBridge.cs')
if ($LASTEXITCODE) { throw 'Bridge compilation failed' }
