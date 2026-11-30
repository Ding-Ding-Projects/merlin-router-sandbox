# Updater

## Current state

The repository does produce a genuine Squirrel.Windows package. `build-installer.bat`
runs `scripts/build-installer.ps1`, which:

1. Rebuilds both desktop companions through `scripts/build.ps1 -SkipTests`.
2. Downloads NuGet 6.11.0 into `.tools/` (SHA-256 pinned) and installs the
   `Squirrel.Windows` 2.0.1 package from nuget.org.
3. Packs `MerlinRouterSandbox.<version>.nupkg` from the two companion executables.
4. Runs `Squirrel.exe --releasify` and writes:

```
dist/installer/squirrel/release/Setup.exe
dist/installer/squirrel/release/Setup.msi
dist/installer/squirrel/release/RELEASES
dist/installer/squirrel/release/MerlinRouterSandbox-<version>-full.nupkg
```

The Squirrel package was verified by running `Setup.exe --silent`, checking that both
companions were installed under `%LOCALAPPDATA%\MerlinRouterSandbox\app-<version>`
with the same SHA-256 as the build output, checking the Start Menu shortcuts and the
uninstall entry, then running `Update.exe --uninstall`.

The installer is unsigned. Windows SmartScreen will warn about it.

`build-installer.bat` also produces an unsigned self-contained fallback:

```
dist/installer/MerlinRouterSandbox-<version>-Setup-unsigned.exe
dist/installer/MerlinRouterSandbox-<version>-unsigned.zip
```

The setup executable installs both companions for the current user under
`%LOCALAPPDATA%\MerlinRouterSandbox\app-<version>`, creates Start Menu shortcuts, and
registers an uninstall entry. It is not a Squirrel package and has no update mechanism.

## How an update would be delivered

Squirrel.Windows updates work through the `RELEASES` file and `Update.exe`, not through
a self-updating executable:

1. `Setup.exe` installs the application and places `Update.exe` in the application root.
2. A future version of the companions would call Squirrel's `UpdateManager` with a feed
   URL, for example a static HTTPS directory that serves `RELEASES` and the `.nupkg`
   files. `UpdateManager.CheckForUpdate()` downloads `RELEASES`, compares versions, and
   downloads the newest package.
3. `UpdateManager.ApplyReleases()` stages the new `app-<version>` folder and rewrites the
   launcher stubs. The new version starts on the next launch. Squirrel keeps the previous
   version folder so a rollback is possible.
4. Delta packages (`*-delta.nupkg`) reduce download size when the previous version is
   known. `Squirrel.exe --releasify` can produce them with `--delta`.

The feed must be HTTPS, must not require authentication for the package files, and must
serve `RELEASES` with a content type that does not trigger proxies to rewrite it.

## What is missing

Updates are not delivered today. Specifically:

- The companions do not reference Squirrel's `UpdateManager` and never check for updates.
  They handle the Squirrel lifecycle arguments (`--squirrel-install`, `--squirrel-firstrun`,
  `--squirrel-updated`, `--squirrel-uninstall`, `--squirrel-obsolete`) by exiting quietly,
  so an install or update does not force a window open.
- No update feed is hosted anywhere, and no release has been published.
- No delta packages are produced yet.
- No code signing certificate is configured, so neither `Setup.exe` nor the companions are
  signed.
- There is no in-app update button, progress surface, or version check.

Do not describe any of these as working until they are implemented and verified.

## Reproducibility

`scripts/build-installer.ps1` prints the path and SHA-256 of every artifact and writes the
same list to `dist/installer/SHA256SUMS.txt`.

Repeat builds on the same machine with the same compiler produce byte-identical:

- `desktop/build-gui/bin/MerlinRouterSandboxBuild.exe`
- `desktop/deploy-gui/bin/MerlinRouterSandboxDeploy.exe`
- `MerlinRouterSandbox-<version>-unsigned.zip`
- `MerlinRouterSandbox-<version>-Setup-unsigned.exe`

The Squirrel outputs (`Setup.exe`, `Setup.msi`, `RELEASES`, and the full `.nupkg`) are not
byte-identical between builds. NuGet and Squirrel embed build timestamps and rewrite the
package during `--releasify`. Their hashes are printed for each build, but they should not
be compared across builds as a reproducibility check.

## Manual update today

To move an installed copy to a newer build:

1. Build the new version with `build-installer.bat`.
2. Give the person the new `Setup.exe` (Squirrel) or the new unsigned setup executable.
3. Running it installs the new version beside the old one. Squirrel switches the launcher
   stubs to the new `app-<version>` folder.

The unsigned fallback overwrites the files in `app-<version>` and does not keep a previous
version.
