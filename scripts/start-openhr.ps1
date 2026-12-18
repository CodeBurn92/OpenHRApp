$ErrorActionPreference = 'Stop'

$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$LogFile = Join-Path $env:TEMP 'OpenHRApp-autostart.log'

function Write-Log {
    param([string]$Message)
    $timestamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    Add-Content -LiteralPath $LogFile -Value "[$timestamp] $Message"
}

try {
    Write-Log "Starting OpenHRApp auto-start"

    $dockerExe = (Get-Command docker.exe -ErrorAction SilentlyContinue).Source
    if (-not $dockerExe) {
        $dockerCandidate = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\resources\bin\docker.exe'
        if (Test-Path -LiteralPath $dockerCandidate) {
            $dockerExe = $dockerCandidate
        }
    }
    if (-not $dockerExe) {
        throw 'Docker CLI was not found.'
    }

    $dockerDesktopCandidates = @(
        (Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe'),
        'C:\Program Files\Docker\Docker\Docker Desktop.exe'
    )
    $dockerDesktop = $dockerDesktopCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1

    $dockerProcess = Get-CimInstance Win32_Process -Filter "Name='Docker Desktop.exe'" -ErrorAction SilentlyContinue
    if (-not $dockerProcess) {
        if (-not $dockerDesktop) {
            throw 'Docker Desktop executable was not found.'
        }
        Write-Log "Launching Docker Desktop from $dockerDesktop"
        Start-Process -FilePath $dockerDesktop
    }

    $deadline = (Get-Date).AddMinutes(3)
    do {
        & $dockerExe info *> $null
        if ($LASTEXITCODE -eq 0) {
            break
        }
        if ((Get-Date) -ge $deadline) {
            throw 'Docker engine did not become ready within 3 minutes.'
        }
        Start-Sleep -Seconds 5
    } while ($true)

    Write-Log "Docker engine is ready"
    Push-Location $ProjectRoot
    try {
        & $dockerExe compose up -d
        if ($LASTEXITCODE -ne 0) {
            throw 'docker compose up -d failed.'
        }
    }
    finally {
        Pop-Location
    }

    Write-Log "OpenHRApp containers started"
}
catch {
    Write-Log "ERROR: $($_.Exception.Message)"
    exit 1
}
