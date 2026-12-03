[CmdletBinding()]
param([string]$SumatraProfile = '', [string]$Python = '', [string]$PdfToText = '', [string]$Zed = '')
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$tools = Join-Path $repo '.tools'
$runtime = Join-Path $repo '.runtime'
New-Item -ItemType Directory -Path $tools,$runtime -Force | Out-Null
$binary = Join-Path $tools 'tinymist.exe'
$expected = '45ca50a789a992c4e2dce71b3096c97c781f3fc787b272544e61a91b39631799'
if (-not (Test-Path -LiteralPath $binary)) {
    Invoke-WebRequest 'https://github.com/Myriad-Dreamin/tinymist/releases/download/v0.14.20/tinymist-win32-x64.exe' -OutFile $binary
}
if ((Get-FileHash -LiteralPath $binary).Hash.ToLowerInvariant() -ne $expected) { throw 'Tinymist checksum mismatch' }
if (-not $Python) { $Python = (Get-Command python -ErrorAction Stop).Source }
if (-not $PdfToText) { $PdfToText = (Get-Command pdftotext -ErrorAction Stop).Source }
if (-not $Zed) { $Zed = (Get-Command zed -ErrorAction Stop).Source }
$node = (Get-Command node -ErrorAction Stop).Source
$csc = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$launcher = Join-Path $runtime 'InverseSearch.exe'
& $csc /nologo /target:winexe "/out:$launcher" (Join-Path $repo 'windows/InverseSearch.cs')
if ($LASTEXITCODE -ne 0) { throw 'C# launcher compilation failed' }
[IO.File]::WriteAllLines((Join-Path $runtime 'launcher.txt'), @($node,(Join-Path $repo 'src/cli.mjs')), [Text.UTF8Encoding]::new($true))
$demo = Join-Path $repo 'demo.local.json'
if (-not (Test-Path -LiteralPath $demo)) {
    @{root=(Join-Path $repo 'examples');input=(Join-Path $repo 'examples/main.typ');output=(Join-Path $runtime 'demo/main.pdf');tinymist=$binary;python=$Python;pdftotext=$PdfToText;zed=$Zed} | ConvertTo-Json | Set-Content -LiteralPath $demo -Encoding utf8
}
if ($SumatraProfile) {
    $settings = Join-Path $SumatraProfile 'SumatraPDF-settings.txt'
    if (-not (Test-Path -LiteralPath $settings)) { throw "Profile does not exist: $settings" }
    $backup = Join-Path $runtime ('Sumatra-settings-' + (Get-Date -Format 'yyyyMMdd-HHmmssfff') + '.bak')
    Copy-Item -LiteralPath $settings -Destination $backup
    $text = [IO.File]::ReadAllText($settings)
    $values = @{InverseSearchCmdLine=('"' + $launcher + '" "%f" %l');EnableTeXEnhancements='true';ReloadModifiedDocuments='true'}
    foreach ($key in $values.Keys) {
        $line = $key + ' = ' + $values[$key]
        $pattern = '(?m)^' + $key + '\s*=.*$'
        if ([regex]::IsMatch($text,$pattern)) { $text = [regex]::Replace($text,$pattern,[System.Text.RegularExpressions.MatchEvaluator]{param($m) $line}) }
        else { $text = $line + [Environment]::NewLine + $text }
    }
    [IO.File]::WriteAllText($settings,$text,[Text.UTF8Encoding]::new($true))
    Write-Output "Configured profile: $SumatraProfile"
    Write-Output "Backup: $backup"
}
Write-Output "Ready. Run: node src/cli.mjs watch demo.local.json"
