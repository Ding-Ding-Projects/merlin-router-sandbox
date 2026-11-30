[CmdletBinding()]
param(
    [switch]$Run,
    [switch]$SkipTests
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'lib\toolchain.ps1')

$script:step = 0
$script:references = @(
    'mscorlib.dll',
    'System.dll',
    'System.Core.dll',
    'System.Drawing.dll',
    'System.Windows.Forms.dll',
    'System.Runtime.Serialization.dll',
    'System.Management.dll',
    'System.Xml.dll'
) | ForEach-Object { Join-Path $env:WINDIR "Microsoft.NET\Framework64\v4.0.30319\$_" }

function Write-Step {
    param([string]$Title)
    $script:step++
    Write-Host ''
    Write-Host ("[{0}] {1}" -f $script:step, $Title) -ForegroundColor Cyan
}

function Write-Ok {
    param([string]$Text)
    Write-Host ("     OK   {0}" -f $Text) -ForegroundColor Green
}

function Write-Info {
    param([string]$Text)
    Write-Host ("     ..   {0}" -f $Text) -ForegroundColor DarkGray
}

function Write-Warn {
    param([string]$Text)
    Write-Host ("     WARN {0}" -f $Text) -ForegroundColor Yellow
}

function Write-Fail {
    param([string]$Text)
    Write-Host ("     FAIL {0}" -f $Text) -ForegroundColor Red
}

function Stop-Build {
    param([string]$Text)
    Write-Fail $Text
    Write-Host ''
    Write-Host 'Build failed. The messages above name the failing step.' -ForegroundColor Red
    exit 1
}

function Restart-Elevated {
    param([string[]]$Forward)

    $shell = Join-Path $PSHOME 'powershell.exe'
    $arguments = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ('"{0}"' -f $PSCommandPath))
    if ($Forward) { $arguments += $Forward }

    Write-Info 'Administrator rights are required to install Node.js. Requesting the standard Windows prompt.'
    try {
        $child = Start-Process -FilePath $shell -ArgumentList $arguments -Verb RunAs -Wait -PassThru
    } catch {
        Write-Host ''
        Write-Fail 'Administrator rights were declined, so Node.js could not be installed.'
        Write-Fail 'Nothing was changed. Install Node.js 22 or later, or run download-dependencies.bat, then run build.bat again.'
        Write-Host ''
        Write-Host 'Build failed.' -ForegroundColor Red
        exit 1
    }

    Write-Info ("The elevated build finished with exit code {0}." -f $child.ExitCode)
    exit $child.ExitCode
}

function Build-Companion {
    param(
        [string]$Label,
        [string]$Manifest,
        [string]$OutputDirectory,
        [string]$OutputName,
        [string[]]$Sources,
        $Compiler
    )

    $stage = Join-Path $OutputDirectory '.stage'
    if (Test-Path $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
    New-Item -ItemType Directory -Force -Path $stage | Out-Null
    New-Item -ItemType Directory -Force -Path $OutputDirectory | Out-Null

    $staged = Join-Path $stage $OutputName
    $referenceArguments = $script:references | ForEach-Object { "/r:$_" }

    if ($Compiler.Mode -eq 'roslyn') {
        & $Compiler.Dotnet exec $Compiler.Csc /nologo /noconfig /nostdlib+ /target:winexe /platform:anycpu /optimize+ /deterministic+ "/out:$staged" "/win32manifest:$Manifest" "/pathmap:$root=/_/" @referenceArguments @Sources
    } else {
        & $Compiler.Csc /nologo /target:winexe /platform:anycpu /optimize+ "/out:$staged" "/win32manifest:$Manifest" @referenceArguments @Sources
    }

    if ($LASTEXITCODE -ne 0 -or -not (Test-Path $staged)) {
        Stop-Build ("Compiling {0} failed with exit code {1}." -f $Label, $LASTEXITCODE)
    }

    $target = Join-Path $OutputDirectory $OutputName
    $published = $target
    try {
        Move-Item -LiteralPath $staged -Destination $target -Force
    } catch {
        $published = $target + '.new'
        Move-Item -LiteralPath $staged -Destination $published -Force
        Write-Warn ("{0} is running, so the rebuilt file was written to {1}" -f $target, $published)
    }

    Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
    $hash = (Get-FileHash -LiteralPath $published -Algorithm SHA256).Hash.ToLowerInvariant()
    Write-Ok ("{0}: {1}" -f $Label, $published)
    Write-Info ("SHA-256 {0}" -f $hash)
}

Write-Host ''
Write-Host 'Merlin Router Sandbox build' -ForegroundColor White
Write-Host ("Repository: {0}" -f $root) -ForegroundColor DarkGray

Write-Step 'Node.js 22 or later'
$node = Get-NodeInfo
if ($node -and $node.Major -ge 22) {
    Write-Ok ("Node {0} at {1}" -f $node.Version, $node.Path)
} else {
    if ($node) { Write-Warn ("Node {0} is older than 22." -f $node.Version) }
    else { Write-Warn 'Node.js was not found.' }

    if (-not (Test-Elevated)) {
        $forward = @()
        if ($SkipTests) { $forward += '-SkipTests' }
        if ($Run) { $forward += '-Run' }
        Restart-Elevated -Forward $forward
    }

    $installed = $false
    try {
        Install-NodeWithChocolatey -Log { param($message) Write-Info $message }
        $node = Get-NodeInfo
        if ($node -and $node.Major -ge 22) {
            $installed = $true
            Write-Ok ("Node {0} installed at {1}" -f $node.Version, $node.Path)
        }
    } catch {
        Write-Warn ("Chocolatey install did not finish: {0}" -f $_.Exception.Message)
    }

    if (-not $installed) {
        Write-Info 'Falling back to the pinned Node.js archive from nodejs.org.'
        try {
            $directory = Install-NodeFromPinnedZip -Log { param($message) Write-Info $message }
            Write-Ok ("Node {0} unpacked at {1}" -f $script:PinnedNodeVersion, $directory)
            $node = Get-NodeInfo
        } catch {
            Stop-Build ("Node.js could not be installed: {0}" -f $_.Exception.Message)
        }
    }
}

$node = Get-NodeInfo
if (-not $node) { Stop-Build 'Node.js 22 or later is still not available.' }

Write-Step 'Tests'
if ($SkipTests) {
    Write-Warn 'Skipped because -SkipTests was passed. No test result is claimed.'
} else {
    $tests = Join-Path $root 'tests'
    if (-not (Test-Path $tests)) {
        Stop-Build 'The tests directory does not exist, so tests cannot run. Pass -SkipTests to build without tests.'
    }
    Push-Location $root
    try {
        & $node.Path --test tests/
        $testExit = $LASTEXITCODE
    } finally {
        Pop-Location
    }
    if ($testExit -ne 0) { Stop-Build ("node --test exited with code {0}." -f $testExit) }
    Write-Ok 'Tests passed.'
}

Write-Step 'Desktop companions'
$compiler = Get-Compiler
if (-not $compiler) {
    Stop-Build 'No C# compiler was found. The in-box .NET Framework compiler is normally at %WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe.'
}
Write-Info ("Compiler: {0}" -f $compiler.Description)

$sharedSources = @(Join-Path $root 'desktop\shared\Common.cs')
$buildSources = @(Get-ChildItem -Path (Join-Path $root 'desktop\build-gui\src') -Filter '*.cs' | Sort-Object Name | ForEach-Object { $_.FullName })
$deploySources = @(Get-ChildItem -Path (Join-Path $root 'desktop\deploy-gui\src') -Filter '*.cs' | Sort-Object Name | ForEach-Object { $_.FullName })

Build-Companion -Label 'Build companion' `
    -Manifest (Join-Path $root 'desktop\build-gui\app.manifest') `
    -OutputDirectory (Join-Path $root 'desktop\build-gui\bin') `
    -OutputName 'MerlinRouterSandboxBuild.exe' `
    -Sources ($sharedSources + $buildSources) `
    -Compiler $compiler

Build-Companion -Label 'Deploy companion' `
    -Manifest (Join-Path $root 'desktop\deploy-gui\app.manifest') `
    -OutputDirectory (Join-Path $root 'desktop\deploy-gui\bin') `
    -OutputName 'MerlinRouterSandboxDeploy.exe' `
    -Sources ($sharedSources + $deploySources) `
    -Compiler $compiler

if ($Run) {
    Write-Step 'Starting the server'
    if (-not $env:PORT) { $env:PORT = '8791' }
    if (-not $env:BIND_ADDRESS) { $env:BIND_ADDRESS = '0.0.0.0' }
    if (-not $env:APP_VERSION) {
        $package = Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json
        if ($package.version) { $env:APP_VERSION = [string]$package.version }
    }
    Write-Info ("Command: node server/index.mjs (PORT={0}, BIND_ADDRESS={1})" -f $env:PORT, $env:BIND_ADDRESS)
    Write-Info 'Press Ctrl+C to stop the server.'
    Push-Location $root
    try {
        & $node.Path server/index.mjs
        $serverExit = $LASTEXITCODE
    } finally {
        Pop-Location
    }
    if ($serverExit -ne 0) { Stop-Build ("The server exited with code {0}." -f $serverExit) }
} else {
    Write-Step 'Starting the server'
    Write-Info 'Not requested. Pass -Run to start the server after the build.'
}

Write-Host ''
Write-Host 'Build complete.' -ForegroundColor Green
Write-Host '  Build companion:  desktop\build-gui\bin\MerlinRouterSandboxBuild.exe' -ForegroundColor DarkGray
Write-Host '  Deploy companion: desktop\deploy-gui\bin\MerlinRouterSandboxDeploy.exe' -ForegroundColor DarkGray
exit 0
