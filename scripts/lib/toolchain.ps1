# Shared toolchain helpers for the build and dependency scripts.
# Dot-source this file from scripts/build.ps1 and scripts/download-dependencies.ps1.

$script:PinnedNodeVersion = '22.23.5'
$script:PinnedNodeZip = 'node-v22.23.5-win-x64.zip'
$script:PinnedNodeSha256 = '4a191082e9706866830379d577d2cc8a50c776fcd9436a8d061b063ed0d9a0e3'

function Get-PinnedNodeUrl {
    "https://nodejs.org/dist/v$($script:PinnedNodeVersion)/$($script:PinnedNodeZip)"
}

function Get-PinnedNodeRoot {
    Join-Path $env:LOCALAPPDATA 'MerlinRouterSandbox\node'
}

function Get-PinnedNodeDirectory {
    Join-Path (Get-PinnedNodeRoot) "node-v$($script:PinnedNodeVersion)-win-x64"
}

function Test-Elevated {
    try {
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
        $principal = New-Object Security.Principal.WindowsPrincipal($identity)
        return $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
    } catch {
        return $false
    }
}

function Refresh-SessionPath {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $parts = @($machine, $user) | Where-Object { -not [string]::IsNullOrEmpty($_) }
    if ($parts.Count -gt 0) {
        $env:Path = ($parts -join ';')
    }
}

function Get-NodeInfo {
    $candidates = @()
    $onPath = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($onPath) { $candidates += $onPath.Source }
    $pinned = Join-Path (Get-PinnedNodeDirectory) 'node.exe'
    if (Test-Path $pinned) { $candidates += $pinned }

    foreach ($candidate in $candidates) {
        try {
            $text = & $candidate -p "process.versions.node" 2>$null
            if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($text)) { continue }
            $version = [version]$text.Trim()
            return [pscustomobject]@{
                Path = $candidate
                Version = $version
                Major = $version.Major
            }
        } catch {
            continue
        }
    }
    return $null
}

function Get-Compiler {
    $dotnet = Get-Command dotnet.exe -ErrorAction SilentlyContinue
    if ($dotnet) {
        $sdkRoot = Join-Path $env:ProgramFiles 'dotnet\sdk'
        if (Test-Path $sdkRoot) {
            $sdkDirectories = Get-ChildItem -Path $sdkRoot -Directory | ForEach-Object {
                $parsed = $null
                if ([version]::TryParse($_.Name, [ref]$parsed)) {
                    [pscustomobject]@{ Directory = $_; Version = $parsed }
                }
            } | Sort-Object Version -Descending

            foreach ($sdk in $sdkDirectories) {
                $csc = Join-Path $sdk.Directory.FullName 'Roslyn\bincore\csc.dll'
                if (Test-Path $csc) {
                    return [pscustomobject]@{
                        Mode = 'roslyn'
                        Dotnet = $dotnet.Source
                        Csc = $csc
                        Description = "Roslyn compiler from .NET SDK $($sdk.Directory.Name)"
                    }
                }
            }
        }
    }

    $inbox = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
    if (Test-Path $inbox) {
        return [pscustomobject]@{
            Mode = 'inbox'
            Csc = $inbox
            Description = 'in-box .NET Framework compiler'
        }
    }
    return $null
}

function Install-NodeWithChocolatey {
    param([scriptblock]$Log)

    $choco = Get-Command choco.exe -ErrorAction SilentlyContinue
    if (-not $choco) {
        if ($Log) { & $Log 'Chocolatey was not found. Installing it from the official HTTPS script.' }
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $installer = (New-Object Net.WebClient).DownloadString('https://community.chocolatey.org/install.ps1')
        Invoke-Expression $installer
        Refresh-SessionPath
        $choco = Get-Command choco.exe -ErrorAction SilentlyContinue
    }
    if (-not $choco) {
        throw 'Chocolatey is not available, so the automatic Node.js install cannot run.'
    }

    if ($Log) { & $Log 'Running: choco install nodejs-lts -y --no-progress' }
    & $choco.Source install nodejs-lts -y --no-progress
    if ($LASTEXITCODE -ne 0) {
        throw "Chocolatey exited with code $LASTEXITCODE while installing nodejs-lts."
    }
    Refresh-SessionPath
}

function Install-NodeFromPinnedZip {
    param([scriptblock]$Log)

    $root = Get-PinnedNodeRoot
    $directory = Get-PinnedNodeDirectory
    New-Item -ItemType Directory -Force -Path $root | Out-Null

    $zip = Join-Path $env:TEMP $script:PinnedNodeZip
    if (-not (Test-Path $zip)) {
        if ($Log) { & $Log "Downloading $($script:PinnedNodeZip) from nodejs.org." }
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        Invoke-WebRequest -Uri (Get-PinnedNodeUrl) -OutFile $zip -UseBasicParsing
    }

    $hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($hash -ne $script:PinnedNodeSha256) {
        Remove-Item -LiteralPath $zip -Force -ErrorAction SilentlyContinue
        throw "The downloaded Node.js archive failed its pinned SHA-256 check. Expected $($script:PinnedNodeSha256) and found $hash."
    }
    if ($Log) { & $Log 'Pinned SHA-256 verified for the Node.js archive.' }

    if (Test-Path $directory) { Remove-Item -LiteralPath $directory -Recurse -Force }
    if ($Log) { & $Log "Expanding into $directory." }
    Expand-Archive -LiteralPath $zip -DestinationPath $root -Force
    if (-not (Test-Path (Join-Path $directory 'node.exe'))) {
        throw 'The Node.js archive expanded but node.exe was not found.'
    }

    $env:Path = "$directory;$env:Path"
    return $directory
}
