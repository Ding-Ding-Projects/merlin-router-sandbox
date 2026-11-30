[CmdletBinding()]
param(
    [switch]$SkipSquirrel
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'lib\toolchain.ps1')

$dist = Join-Path $root 'dist\installer'
$manifestPath = Join-Path $PSScriptRoot 'installer\setup.manifest'
$bootstrapSource = Join-Path $PSScriptRoot 'installer\SetupBootstrap.cs'

function Write-Step {
    param([string]$Title)
    Write-Host ''
    Write-Host $Title -ForegroundColor Cyan
}

function Write-Ok { param([string]$Text) Write-Host ("  OK   {0}" -f $Text) -ForegroundColor Green }
function Write-Info { param([string]$Text) Write-Host ("  ..   {0}" -f $Text) -ForegroundColor DarkGray }
function Write-Warn { param([string]$Text) Write-Host ("  WARN {0}" -f $Text) -ForegroundColor Yellow }
function Write-Fail { param([string]$Text) Write-Host ("  FAIL {0}" -f $Text) -ForegroundColor Red }

function Stop-Installer {
    param([string]$Text)
    Write-Fail $Text
    Write-Host ''
    Write-Host 'Installer build failed. The message above names the failing step.' -ForegroundColor Red
    exit 1
}

function Get-PackageVersion {
    $package = Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
    if (-not $package.version) { throw 'package.json has no version field.' }
    return [string]$package.version
}

function Invoke-CompanionBuild {
    $shell = Join-Path $PSHOME 'powershell.exe'
    & $shell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'build.ps1') -SkipTests
    if ($LASTEXITCODE -ne 0) { Stop-Installer ("build.ps1 exited with code {0}." -f $LASTEXITCODE) }
}

function Get-Artifact {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path)) { return $null }
    $item = Get-Item -LiteralPath $Path
    [pscustomobject]@{
        Path = $item.FullName
        Sha256 = (Get-FileHash -LiteralPath $item.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        Size = $item.Length
    }
}

function Write-Artifact {
    param($Artifact)
    if ($null -eq $Artifact) { return }
    Write-Host ("  {0}" -f $Artifact.Path) -ForegroundColor White
    Write-Host ("    sha256 {0}" -f $Artifact.Sha256) -ForegroundColor DarkGray
    Write-Host ("    size   {0} bytes" -f $Artifact.Size) -ForegroundColor DarkGray
}

function Set-DeterministicPackageTimestamps {
    param([string]$Path)

    Add-Type -AssemblyName System.IO.Compression | Out-Null
    Add-Type -AssemblyName System.IO.Compression.FileSystem | Out-Null

    $temporary = $Path + '.det'
    if (Test-Path -LiteralPath $temporary) { Remove-Item -LiteralPath $temporary -Force }
    $fixed = New-Object System.DateTimeOffset(1980, 1, 1, 0, 0, 0, ([TimeSpan]::Zero))

    $source = [System.IO.Compression.ZipFile]::OpenRead($Path)
    try {
        $destination = [System.IO.Compression.ZipFile]::Open($temporary, [System.IO.Compression.ZipArchiveMode]::Create)
        try {
            $names = @($source.Entries | ForEach-Object { $_.FullName } | Sort-Object)
            foreach ($name in $names) {
                $entry = $source.GetEntry($name)
                $copy = $destination.CreateEntry($name, [System.IO.Compression.CompressionLevel]::Optimal)
                $copy.LastWriteTime = $fixed
                $input = $entry.Open()
                $output = $copy.Open()
                try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
            }
        } finally { $destination.Dispose() }
    } finally { $source.Dispose() }

    Move-Item -LiteralPath $temporary -Destination $Path -Force
}

function New-DeterministicZip {    param([string]$ZipPath, [string[]]$Files)

    Add-Type -AssemblyName System.IO.Compression | Out-Null
    Add-Type -AssemblyName System.IO.Compression.FileSystem | Out-Null
    if (Test-Path -LiteralPath $ZipPath) { Remove-Item -LiteralPath $ZipPath -Force }
    $fixed = New-Object System.DateTimeOffset(1980, 1, 1, 0, 0, 0, ([TimeSpan]::Zero))
    $archive = [System.IO.Compression.ZipFile]::Open($ZipPath, [System.IO.Compression.ZipArchiveMode]::Create)
    try {
        foreach ($file in ($Files | Sort-Object)) {
            $name = Split-Path -Leaf $file
            $entry = $archive.CreateEntry($name, [System.IO.Compression.CompressionLevel]::Optimal)
            $entry.LastWriteTime = $fixed
            $input = [System.IO.File]::OpenRead($file)
            $output = $entry.Open()
            try {
                $input.CopyTo($output)
            } finally {
                $output.Dispose()
                $input.Dispose()
            }
        }
    } finally {
        $archive.Dispose()
    }
}

Write-Host ''
Write-Host 'Merlin Router Sandbox installer' -ForegroundColor White
Write-Host ("Repository: {0}" -f $root) -ForegroundColor DarkGray

$version = Get-PackageVersion
Write-Info ("Version: {0}" -f $version)

Write-Step 'Step 1: build the companions'
Invoke-CompanionBuild

$buildExe = Join-Path $root 'desktop\build-gui\bin\MerlinRouterSandboxBuild.exe'
$deployExe = Join-Path $root 'desktop\deploy-gui\bin\MerlinRouterSandboxDeploy.exe'
if (-not (Test-Path $buildExe)) { Stop-Installer "Missing $buildExe" }
if (-not (Test-Path $deployExe)) { Stop-Installer "Missing $deployExe" }

New-Item -ItemType Directory -Force -Path $dist | Out-Null

$artifacts = New-Object System.Collections.ArrayList
$companionArtifacts = @((Get-Artifact $buildExe), (Get-Artifact $deployExe))
Write-Ok 'Companions are built.'
foreach ($artifact in $companionArtifacts) { [void]$artifacts.Add($artifact) }

Write-Step 'Step 2: Squirrel.Windows package'
$squirrelReport = 'not attempted'
$squirrelOk = $false
$squirrelSetup = $null

if ($SkipSquirrel) {
    $squirrelReport = 'Skipped because -SkipSquirrel was passed.'
    Write-Warn $squirrelReport
} else {
    try {
        $tools = Join-Path $root 'dist\tools'
        New-Item -ItemType Directory -Force -Path $tools | Out-Null

        $nuget = Join-Path $tools 'nuget.exe'
        $nugetSha = '133b9c1efdc8d86bdccae9e296c9e4bc45a6d6472368611aa96b51b3e75fd2e3'
        if (-not (Test-Path -LiteralPath $nuget)) {
            Write-Info 'Downloading nuget.exe 6.11.0.'
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest -Uri 'https://dist.nuget.org/win-x86-commandline/v6.11.0/nuget.exe' -OutFile $nuget -UseBasicParsing
        }
        $actual = (Get-FileHash -LiteralPath $nuget -Algorithm SHA256).Hash.ToLowerInvariant()
        if ($actual -ne $nugetSha) {
            Remove-Item -LiteralPath $nuget -Force -ErrorAction SilentlyContinue
            throw "nuget.exe failed its pinned SHA-256 check. Expected $nugetSha and found $actual."
        }
        Write-Info 'nuget.exe pinned SHA-256 verified.'

        $squirrelRoot = Join-Path $tools 'squirrel'
        $squirrelExe = Join-Path $squirrelRoot 'squirrel.windows.2.0.1\tools\Squirrel.exe'
        if (-not (Test-Path -LiteralPath $squirrelExe)) {
            Write-Info 'Installing the Squirrel.Windows 2.0.1 package from nuget.org.'
            & $nuget install Squirrel.Windows -Version 2.0.1 -OutputDirectory $squirrelRoot -Source 'https://api.nuget.org/v3/index.json' -NonInteractive -Verbosity quiet
            if ($LASTEXITCODE -ne 0) { throw "nuget install exited with code $LASTEXITCODE." }
        }
        if (-not (Test-Path -LiteralPath $squirrelExe)) { throw 'Squirrel.exe was not found after the package install.' }

        $stage = Join-Path $dist 'squirrel\stage'
        $lib = Join-Path $stage 'lib\net45'
        if (Test-Path -LiteralPath (Join-Path $dist 'squirrel')) {
            Remove-Item -LiteralPath (Join-Path $dist 'squirrel') -Recurse -Force
        }
        New-Item -ItemType Directory -Force -Path $lib | Out-Null
        Copy-Item -LiteralPath $buildExe -Destination (Join-Path $lib 'MerlinRouterSandboxBuild.exe')
        Copy-Item -LiteralPath $deployExe -Destination (Join-Path $lib 'MerlinRouterSandboxDeploy.exe')

        $nuspec = @"
<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://schemas.microsoft.com/packaging/2013/05/nuspec.xsd">
  <metadata>
    <id>MerlinRouterSandbox</id>
    <version>$version</version>
    <authors>Merlin Router Sandbox</authors>
    <description>Merlin Router Sandbox</description>
    <summary>Build and deployment companions for the Merlin Router Sandbox.</summary>
  </metadata>
  <files>
    <file src="lib\net45\**" target="lib\net45" />
  </files>
</package>
"@
        $nuspecPath = Join-Path $stage 'MerlinRouterSandbox.nuspec'
        Set-Content -LiteralPath $nuspecPath -Value $nuspec -Encoding UTF8

        Write-Info 'Packing the NuGet package.'
        & $nuget pack $nuspecPath -OutputDirectory $stage -NonInteractive -Verbosity quiet
        if ($LASTEXITCODE -ne 0) { throw "nuget pack exited with code $LASTEXITCODE." }

        $nupkg = Join-Path $stage ("MerlinRouterSandbox.{0}.nupkg" -f $version)
        if (-not (Test-Path -LiteralPath $nupkg)) { throw "Expected package not found: $nupkg" }
        Set-DeterministicPackageTimestamps -Path $nupkg

        $release = Join-Path $dist 'squirrel\release'
        New-Item -ItemType Directory -Force -Path $release | Out-Null
        Write-Info 'Running Squirrel --releasify.'
        & $squirrelExe --releasify $nupkg --releaseDir $release
        if ($LASTEXITCODE -ne 0) { throw "Squirrel --releasify exited with code $LASTEXITCODE." }

        $squirrelSetup = Join-Path $release 'Setup.exe'
        # Squirrel copies its 223 KB template and then patches it up to the final
        # size, so wait until the size stops changing before trusting the file.
        $deadline = (Get-Date).AddSeconds(90)
        $lastSize = -1
        $stableChecks = 0
        while ((Get-Date) -lt $deadline) {
            if (Test-Path -LiteralPath $squirrelSetup) {
                $size = (Get-Item -LiteralPath $squirrelSetup).Length
                if ($size -eq $lastSize -and $size -gt 0) { $stableChecks++ } else { $stableChecks = 0; $lastSize = $size }
                if ($stableChecks -ge 4) { break }
            }
            Start-Sleep -Milliseconds 500
        }
        if (-not (Test-Path -LiteralPath $squirrelSetup)) { throw 'Squirrel did not produce Setup.exe.' }
        if ($stableChecks -lt 4) { throw 'Squirrel Setup.exe never reached a stable size.' }

        $squirrelOk = $true
        $squirrelReport = "Produced with Squirrel.Windows 2.0.1."
        Write-Ok ("Squirrel package: {0}" -f $release)
    } catch {
        $squirrelReport = "Squirrel.Windows packaging did not complete: " + $_.Exception.Message
        Write-Warn $squirrelReport
        Write-Warn 'Falling back to the unsigned self-contained bundle. Nothing Squirrel-related will be claimed.'
    }
}

if ($squirrelOk) {
    foreach ($name in @('Setup.exe', 'Setup.msi', 'RELEASES', ("MerlinRouterSandbox-{0}-full.nupkg" -f $version))) {
        $artifact = Get-Artifact (Join-Path $dist ("squirrel\release\{0}" -f $name))
        if ($artifact) { [void]$artifacts.Add($artifact) }
    }
}

Write-Step 'Step 3: unsigned self-contained bundle'
$bundleStage = Join-Path $dist 'bundle'
if (Test-Path -LiteralPath $bundleStage) { Remove-Item -LiteralPath $bundleStage -Recurse -Force }
New-Item -ItemType Directory -Force -Path $bundleStage | Out-Null

$bundleReadme = @"
Merlin Router Sandbox $version
================================

This package contains the two desktop companions for the Merlin Router Sandbox.

  MerlinRouterSandboxBuild.exe    Build, Build and run, Build installer
  MerlinRouterSandboxDeploy.exe   Host, appliance import, disk flashing, instances

The setup program installs both companions for the current user under
%LOCALAPPDATA%\MerlinRouterSandbox. It creates Start Menu shortcuts and an
uninstall entry. No administrator rights are needed and nothing is downloaded.

This build is unsigned. Windows may show a SmartScreen warning. The SHA-256 of
every file is printed by the build and recorded in SHA256SUMS.txt.

This package is not a Squirrel.Windows package. It is a plain self-contained
bundle produced by scripts\build-installer.ps1.

To remove the companions, use the Start Menu entry "Uninstall Merlin Router
Sandbox", or run this setup program with --uninstall.
"@
Set-Content -LiteralPath (Join-Path $bundleStage 'README.txt') -Value $bundleReadme -Encoding UTF8
Set-Content -LiteralPath (Join-Path $bundleStage 'version.txt') -Value $version -Encoding ASCII

$bundleFiles = @(
    $buildExe,
    $deployExe,
    (Join-Path $bundleStage 'README.txt'),
    (Join-Path $bundleStage 'version.txt')
)

$zipPath = Join-Path $dist ("MerlinRouterSandbox-{0}-unsigned.zip" -f $version)
New-DeterministicZip -ZipPath $zipPath -Files $bundleFiles
Write-Ok ("Bundle zip: {0}" -f $zipPath)
[void]$artifacts.Add((Get-Artifact $zipPath))

Write-Step 'Step 4: self-contained setup executable'
$compiler = Get-Compiler
if (-not $compiler) { Stop-Installer 'No C# compiler was found for the setup executable.' }

$setupExe = Join-Path $dist ("MerlinRouterSandbox-{0}-Setup-unsigned.exe" -f $version)
$stageSetup = Join-Path $bundleStage 'setup-stage'
New-Item -ItemType Directory -Force -Path $stageSetup | Out-Null
$stagedSetup = Join-Path $stageSetup ("MerlinRouterSandbox-{0}-Setup-unsigned.exe" -f $version)

$framework = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319'
$references = @('mscorlib.dll', 'System.dll', 'System.Core.dll', 'System.Drawing.dll', 'System.Windows.Forms.dll') |
    ForEach-Object { "/r:" + (Join-Path $framework $_) }

$resources = @(
    "/resource:$buildExe,payload.MerlinRouterSandboxBuild.exe",
    "/resource:$deployExe,payload.MerlinRouterSandboxDeploy.exe",
    ("/resource:" + (Join-Path $bundleStage 'README.txt') + ",payload.README.txt"),
    ("/resource:" + (Join-Path $bundleStage 'version.txt') + ",payload.version.txt")
)

if ($compiler.Mode -eq 'roslyn') {
    & $compiler.Dotnet exec $compiler.Csc /nologo /noconfig /nostdlib+ /target:winexe /platform:anycpu /optimize+ /deterministic+ "/out:$stagedSetup" "/win32manifest:$manifestPath" "/pathmap:$root=/_/" @references @resources $bootstrapSource
} else {
    & $compiler.Csc /nologo /target:winexe /platform:anycpu /optimize+ "/out:$stagedSetup" "/win32manifest:$manifestPath" @references @resources $bootstrapSource
}
if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $stagedSetup)) {
    Stop-Installer ("Compiling the setup executable failed with exit code {0}." -f $LASTEXITCODE)
}
Move-Item -LiteralPath $stagedSetup -Destination $setupExe -Force
Remove-Item -LiteralPath $stageSetup -Recurse -Force -ErrorAction SilentlyContinue
Write-Ok ("Unsigned setup: {0}" -f $setupExe)
[void]$artifacts.Add((Get-Artifact $setupExe))

Write-Step 'Artifacts'
$sums = New-Object System.Collections.ArrayList
foreach ($artifact in $artifacts) {
    if ($null -eq $artifact) { continue }
    Write-Artifact $artifact
    $relative = $artifact.Path
    if ($relative.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) {
        $relative = $relative.Substring($root.Length).TrimStart('\')
    }
    [void]$sums.Add(("{0}  {1}" -f $artifact.Sha256, $relative))
}
$sumsPath = Join-Path $dist 'SHA256SUMS.txt'
Set-Content -LiteralPath $sumsPath -Value ($sums -join [Environment]::NewLine) -Encoding ASCII
Write-Host ("  checksums: {0}" -f $sumsPath) -ForegroundColor DarkGray

Write-Host ''
Write-Host 'Packaging summary' -ForegroundColor White
Write-Host ("  Squirrel.Windows: {0}" -f $(if ($squirrelOk) { 'produced' } else { 'not produced' })) -ForegroundColor $(if ($squirrelOk) { 'Green' } else { 'Yellow' })
Write-Host ("  Reason: {0}" -f $squirrelReport) -ForegroundColor DarkGray
Write-Host '  Unsigned bundle: produced' -ForegroundColor Green
Write-Host ''
Write-Host 'Installer build complete.' -ForegroundColor Green
exit 0
