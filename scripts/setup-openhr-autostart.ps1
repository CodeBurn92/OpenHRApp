$ErrorActionPreference = 'Stop'

$TaskName = 'OpenHRApp-AutoStart'
$StartScript = (Resolve-Path (Join-Path $PSScriptRoot 'start-openhr.ps1')).Path
$PowerShellExe = (Get-Command powershell.exe).Source

$action = New-ScheduledTaskAction `
    -Execute $PowerShellExe `
    -Argument ('-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "{0}"' -f $StartScript)

$trigger = New-ScheduledTaskTrigger `
    -AtLogOn `
    -User $env:USERNAME

$principal = New-ScheduledTaskPrincipal `
    -UserId $env:USERNAME `
    -LogonType Interactive

$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries `
    -DontStopIfGoingOnBatteries `
    -StartWhenAvailable `
    -MultipleInstances IgnoreNew `
    -RestartCount 3 `
    -RestartInterval (New-TimeSpan -Minutes 1)

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $action `
    -Trigger $trigger `
    -Principal $principal `
    -Settings $settings `
    -Description 'Starts Docker Desktop and the OpenHRApp Docker Compose stack after Windows logon.' `
    -Force | Out-Null

Write-Host "Registered scheduled task '$TaskName'."
Write-Host 'It will run after Windows logon.'
