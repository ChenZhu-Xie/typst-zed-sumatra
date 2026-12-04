param([string]$Config = 'thesis.local.json')
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
$configPath = Join-Path $repo $Config
$settings = Get-Content -Raw -LiteralPath $configPath | ConvertFrom-Json
$clone = Join-Path $env:LOCALAPPDATA 'SumatraPDF-Zed-1'
$settings | Add-Member -Force NoteProperty sumatra (Join-Path $clone 'SumatraPDF-Zed-1.exe')
$settings | Add-Member -Force NoteProperty sumatraProfile (Join-Path $clone 'profile')
$settings | ConvertTo-Json -Depth 20 | Set-Content -LiteralPath $configPath -Encoding utf8
$zedDir = Join-Path $env:APPDATA 'Zed'
$tasksPath = Join-Path $zedDir 'tasks.json'
$label = 'Typst / Sumatra: save and jump'
$tasks = @()
if (Test-Path $tasksPath) {
  $tasks = @(Get-Content -Raw $tasksPath | ConvertFrom-Json)
  Copy-Item $tasksPath ($tasksPath+'.'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'.bak')
}
$tasks = @($tasks | Where-Object label -ne $label)
$tasks += [ordered]@{
  label=$label
  command=(Get-Command node).Source
  args=@((Join-Path $repo 'src/cli.mjs'),'jump',$configPath)
  cwd=$repo
  save='current'
  shell=@{ with_arguments=@{ program=(Join-Path $env:SystemRoot 'System32\cmd.exe'); args=@('/d') } }
  reveal='never'
  hide='on_success'
  allow_concurrent_runs=$true
}
ConvertTo-Json -InputObject $tasks -Depth 20 | Set-Content -LiteralPath $tasksPath -Encoding utf8
$keymapPath = Join-Path $zedDir 'keymap.json'
$original = [IO.File]::ReadAllText($keymapPath)
if ($original.Contains($label)) {
  $updated = $original.Replace('Editor && language == Typst','Editor && (extension == typ || extension == typst)')
  Copy-Item $keymapPath ($keymapPath+'.'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'.bak')
  [IO.File]::WriteAllText($keymapPath,$updated,[Text.UTF8Encoding]::new($false))
  Write-Output 'Task and existing binding updated'; exit
}
Copy-Item $keymapPath ($keymapPath+'.'+(Get-Date -Format 'yyyyMMdd-HHmmss')+'.bak')
$addition = @'
,
  {
    "context": "Editor && (extension == typ || extension == typst)",
    "bindings": {
      "ctrl-alt-shift-f12": ["task::Spawn", {"task_name": "Typst / Sumatra: save and jump"}]
    }
  }
]
'@
$updated = [regex]::Replace($original, '\]\s*$', $addition)
$null = ConvertFrom-Json $updated
[IO.File]::WriteAllText($keymapPath,$updated,[Text.UTF8Encoding]::new($false))
Write-Output 'Installed Typst Caps+T carrier: save current buffer, then jump. Other languages retain Save.'
