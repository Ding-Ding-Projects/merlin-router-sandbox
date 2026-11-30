# Reports every dependency this repository needs on Windows, and installs Node.js
# when it is missing. Only missing pieces are downloaded. A downloaded Node.js
# archive is checked against a pinned SHA-256 before it is used.

[CmdletBinding()]
param(
    [switch]$InstallNode
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'lib\toolchain.ps1')

$script:missing = 0

function Write-Title {
    param([string]$Text)
    Write-Host ''
    Write-Host $Text -ForegroundColor Cyan
}

function Write-Present {
    param([string]$Name, [string]$Detail)
    Write-Host ("  OK       {0,-22} {1}" -f $Name, $Detail) -ForegroundColor Green
}

function Write-Absent {
    param([string]$Name, [string]$Detail, [switch]$Required)
    Write-Host ("  MISSING  {0,-22} {1}" -f $Name, $Detail) -ForegroundColor $(if ($Required) { 'Red' } else { 'Yellow' })
    if ($Required) { $script:missing++ }
}

Write-Host ''
Write-Host 'Merlin Router Sandbox dependency check' -ForegroundColor White

Write-Title 'Required to build'
$node = Get-NodeInfo
if ($node -and $node.Major -ge 22) {
    Write-Present 'Node.js 22 or later' ("{0} at {1}" -f $node.Version, $node.Path)
} else {
    $detail = 'not found on PATH'
    if ($node) { $detail = "found {0}, which is older than 22" -f $node.Version }
    Write-Absent 'Node.js 22 or later' $detail -Required
}

$compiler = Get-Compiler
if ($compiler) {
    Write-Present 'C# compiler' $compiler.Description
} else {
    Write-Absent 'C# compiler' 'neither the .NET SDK nor the in-box compiler was found' -Required
}

Write-Title 'Used by the deployment companion (optional)'
$dockerCommand = Get-Command docker.exe -ErrorAction SilentlyContinue
if ($dockerCommand) {
    $dockerText = (& $dockerCommand.Source --version 2>$null) -join ' '
    Write-Present 'Docker CLI' $dockerText.Trim()
} else {
    Write-Absent 'Docker CLI' 'not found; hosting on this computer will be unavailable'
}

$vbox = $null
$vboxCommand = Get-Command VBoxManage.exe -ErrorAction SilentlyContinue
if ($vboxCommand) { $vbox = $vboxCommand.Source }
elseif (Test-Path (Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe')) {
    $vbox = Join-Path $env:ProgramFiles 'Oracle\VirtualBox\VBoxManage.exe'
}
if ($vbox) { Write-Present 'VirtualBox' $vbox } else { Write-Absent 'VirtualBox' 'not found; VirtualBox import will be unavailable' }

$ovftool = $null
$ovfCommand = Get-Command ovftool.exe -ErrorAction SilentlyContinue
if ($ovfCommand) { $ovftool = $ovfCommand.Source }
else {
    $candidates = @(
        (Join-Path $env:ProgramFiles 'VMware\VMware Workstation\OVFTool\ovftool.exe'),
        (Join-Path ${env:ProgramFiles(x86)} 'VMware\VMware Workstation\OVFTool\ovftool.exe')
    )
    foreach ($candidate in $candidates) {
        if ($candidate -and (Test-Path $candidate)) { $ovftool = $candidate; break }
    }
}
if ($ovftool) { Write-Present 'VMware OVF Tool' $ovftool } else { Write-Absent 'VMware OVF Tool' 'not found; VMware import will be unavailable' }

Write-Title 'Pinned Node.js archive'
Write-Host ("  version  {0}" -f $script:PinnedNodeVersion) -ForegroundColor DarkGray
Write-Host ("  url      {0}" -f (Get-PinnedNodeUrl)) -ForegroundColor DarkGray
Write-Host ("  sha256   {0}" -f $script:PinnedNodeSha256) -ForegroundColor DarkGray

if ($script:missing -gt 0 -and $InstallNode) {
    Write-Title 'Installing Node.js'
    if (Test-Elevated) {
        try {
            Write-Host '  Chocolatey route (administrator rights are already available).' -ForegroundColor DarkGray
            Install-NodeWithChocolatey -Log { param($message) Write-Host ("  ..       {0}" -f $message) -ForegroundColor DarkGray }
            $node = Get-NodeInfo
            if ($node -and $node.Major -ge 22) { Write-Present 'Node.js 22 or later' ("{0} at {1}" -f $node.Version, $node.Path) }
        } catch {
            Write-Host ("  WARN     Chocolatey did not finish: {0}" -f $_.Exception.Message) -ForegroundColor Yellow
        }
    } else {
        Write-Host '  Not elevated, so the pinned archive is used instead of Chocolatey.' -ForegroundColor DarkGray
    }

    $node = Get-NodeInfo
    if (-not ($node -and $node.Major -ge 22)) {
        $directory = Install-NodeFromPinnedZip -Log { param($message) Write-Host ("  ..       {0}" -f $message) -ForegroundColor DarkGray }
        Write-Present 'Node.js 22 or later' ("{0} at {1}" -f $script:PinnedNodeVersion, $directory)
    }
    $script:missing = 0
    if (-not (Get-NodeInfo)) { $script:missing++ }
    if (-not (Get-Compiler)) { $script:missing++ }
}

Write-Host ''
if ($script:missing -eq 0) {
    Write-Host 'All required dependencies are present.' -ForegroundColor Green
    exit 0
}

Write-Host 'Required dependencies are missing. Run download-dependencies.bat -InstallNode, or install Node.js 22 or later yourself.' -ForegroundColor Red
exit 1
