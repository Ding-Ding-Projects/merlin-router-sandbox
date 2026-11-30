# Build companion

A small WinForms window that runs the repository's real build entrypoints and shows their
real output. It is compiled by `build.bat` with the C# compiler that ships with Windows, so
it needs no Electron download and no runtime installation.

## Three actions

| Button | Runs |
| --- | --- |
| Build | `build.bat` |
| Build and run | `build.bat -Run` |
| Build installer | `build-installer.bat` |

Each action starts the batch file from the repository root, streams standard output and
standard error into the window, and shows the real exit code and elapsed time. Failures are
shown in red and the window stays open. Buttons are disabled while an action runs. Closing
the window during an action asks before stopping it.

The window finds the repository by walking up from its own folder until it finds `build.bat`
and `package.json` together. If it cannot, it says so and disables the buttons.

## Build

```
build.bat -SkipTests
```

Output: `desktop/build-gui/bin/MerlinRouterSandboxBuild.exe`.

The build is byte-for-byte reproducible when the Roslyn compiler from a .NET SDK is present.
Without the SDK, `build.ps1` falls back to the in-box compiler and prints a note; that
compiler embeds a random module id, so its output is not byte-identical between builds.

## Rebuilding while the companion is running

Windows locks a running executable. If a build tries to replace this companion while the
companion itself is the process running it, `build.ps1` writes the new binary next to it as
`MerlinRouterSandboxBuild.exe.new`, prints the warning, and keeps the running copy. Close
the companion and run the build again to move the new file into place.

## Headless checks

The companion supports two hidden modes used by the build verification:

```
MerlinRouterSandboxBuild.exe --probe <capture.png> [receipt.txt]
MerlinRouterSandboxBuild.exe --action build|run|installer [receipt.txt]
```

`--probe` creates the real window off screen, captures it with `PrintWindow`, and reports
the button inventory and repository resolution. It does not touch the visible desktop.

`--action` runs one of the three actions through the same code path the button uses, off
screen, and writes the streamed log and exit code to the receipt file.

## Limits

- The Build action runs the test suite. If `tests/` is missing, the build fails with a
  message instead of silently passing. Use `build.bat -SkipTests` from a terminal for a
  build without tests.
- Build installer runs the whole packaging pipeline, including the NuGet and Squirrel
  downloads on first use.
