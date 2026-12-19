$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$pidFile = Join-Path $projectRoot '.secureexam-dev.pid'

if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
  throw 'Node.js and npm are required. Install Node.js 20 before starting SecureExam.'
}

$foreign = @()
$owned = @()
foreach ($port in @(4000, 5173)) {
  foreach ($listener in @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)) {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
    if ($process.CommandLine -and $process.CommandLine.Contains($projectRoot)) { $owned += $port }
    else { $foreign += $port }
  }
}
if ($foreign.Count) { throw "Port(s) $($foreign -join ', ') are used by another application. Close that application first." }
if ($owned.Count) { Write-Output "SecureExam is already running on port(s) $($owned -join ', ')."; exit 0 }

Push-Location $projectRoot
try {
  if (-not (Test-Path (Join-Path $projectRoot 'node_modules'))) {
    Write-Output 'Installing dependencies for the first run...'
    & npm.cmd install
    if ($LASTEXITCODE -ne 0) { throw 'npm install failed.' }
  }
  Write-Output 'Applying database migrations...'
  & npm.cmd run db:migrate
  if ($LASTEXITCODE -ne 0) { throw 'Database migration failed.' }

  $command = "title SecureExam-Dev && cd /d `"$projectRoot`" && npm run dev:all"
  $process = Start-Process -FilePath 'cmd.exe' -ArgumentList '/k', $command -WorkingDirectory $projectRoot -WindowStyle Normal -PassThru
  Set-Content -LiteralPath $pidFile -Value $process.Id -Encoding ascii
  Write-Output "Started SecureExam (PID $($process.Id))."
} finally { Pop-Location }
