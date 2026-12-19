$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$pidFile = Join-Path $projectRoot '.secureexam-dev.pid'
$stopped = @()

if (Test-Path -LiteralPath $pidFile) {
  $rootPid = [int](Get-Content -LiteralPath $pidFile -Raw)
  $rootProcess = Get-CimInstance Win32_Process -Filter "ProcessId=$rootPid" -ErrorAction SilentlyContinue
  if ($rootProcess -and $rootProcess.CommandLine -and $rootProcess.CommandLine.Contains('SecureExam-Dev')) {
    & taskkill.exe /PID $rootPid /T /F | Out-Null
    $stopped += "process tree PID $rootPid"
  }
  Remove-Item -LiteralPath $pidFile -Force
}

foreach ($port in @(4000, 5173)) {
  $listeners = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  foreach ($listener in $listeners) {
    $process = Get-CimInstance Win32_Process -Filter "ProcessId=$($listener.OwningProcess)"
    if ($process.CommandLine -and $process.CommandLine.Contains($projectRoot)) {
      Stop-Process -Id $listener.OwningProcess -Force -ErrorAction SilentlyContinue
      $stopped += "port $port (PID $($listener.OwningProcess))"
    } else {
      Write-Warning "Port $port belongs to another application and was not stopped."
    }
  }
}

if ($stopped.Count -eq 0) {
  Write-Output 'SecureExam development servers are not running.'
} else {
  Write-Output "Stopped SecureExam development process on $($stopped -join ', ')."
}
