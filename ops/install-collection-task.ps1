[CmdletBinding()]
param(
    [string] $PythonPath = (Join-Path $PSScriptRoot '..\venv\Scripts\python.exe'),
    [string] $TaskName = 'TrendPulse YouTube collection'
)

$ErrorActionPreference = 'Stop'
$projectDir = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$python = (Resolve-Path -LiteralPath $PythonPath).Path
$manage = Join-Path $projectDir 'manage.py'
$action = New-ScheduledTaskAction -Execute $python -Argument ('"{0}" collection_tick' -f $manage) -WorkingDirectory $projectDir
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 10)
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
$user = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
$principal = New-ScheduledTaskPrincipal -UserId $user -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Description "Capture YouTube India observations and resume pending index and watchlist work."
