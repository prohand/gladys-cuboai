# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-12-11

### Added

- First version of the CuboAi integration, created from the Gladys JavaScript template.
- Sign-in to the CuboAi cloud with the app account (AWS Cognito SRP), with two-factor codes (SMS or authenticator app); the session is kept under `/data`.
- One device per CuboAi camera: status, last alert, alerts of the last 24 hours, temperature of the last temperature alert, photo of the last alert.
- Scene triggers "CuboAi alert" (filtered by camera and alert type) and "Baby monitor online or offline".
- Scene actions "Refresh CuboAi" and "Read the last CuboAi alert".
- Dashboard widget "CuboAi baby monitor": connection, last alert and its photo, alerts of the day, subscription, refresh button.
- "Test the connection" button in the configuration.
- Documentation in English, French, German and Spanish, and a cover image.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1).

### Removed

- The example code of the template (demo devices, Open-Meteo weather station) and its tests.

[Unreleased]: https://github.com/prohand/gladys-cuboai/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-cuboai/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-cuboai/releases/tag/v1.1.0
