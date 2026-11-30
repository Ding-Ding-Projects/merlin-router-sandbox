# Security policy

## Reporting

Open a private security advisory on this repository, or open an issue if the report contains no
sensitive detail. Please do not include real credentials, router passwords or machine addresses.

## Scope

The sandbox is designed never to reach a real router. Reports that matter most:

- Any path that lets the engine make a network request to a router or to the internet.
- A way to reach the API without an owner session.
- A way to escape the data directory or to write outside it.
- A personal wording file that reaches the server, a log or an export.
- A destructive export that omits the warning a person needs before running it.

## Not in scope

- The simulated devices, addresses and traffic are synthetic by design.
- The sandbox accepts any value the firmware accepts, including unsafe ones. Choosing a DMZ target
  is a feature, not a vulnerability.

## Supported versions

Only the latest release is supported.
