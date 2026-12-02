[![Quality gate status](https://sonarcloud.io/api/project_badges/measure?project=collabskus_collabskus.github.io&metric=alert_status)](https://sonarcloud.io/summary/new_code?id=collabskus_collabskus.github.io)

[Tiny Tool Town](https://www.tinytooltown.com/tools/kathmandu-time/)!

# Kathmandu Calendar & Time

Blazor WebAssembly (.NET 11) app for Kathmandu, Nepal: live Nepal time, Bikram Sambat calendar, moon phase with tithi/paksha, and a sun tracker. Hosted for free on GitHub Pages at https://collabskus.github.io and installable as an offline-capable PWA.

## Features

- Live clock in Nepal time with Devanagari digits
- Bikram Sambat month grid; tap a day for its sunrise and sunset
- Moon phase, illumination, age, tithi and paksha (Meeus, computed locally)
- Sun altitude, azimuth, sunrise, sunset, golden hours for Kathmandu and, with permission, your location
- Blog rendered from Markdown
- Works offline after the first visit

## Offline and resilience

| Data | Source | Offline behaviour |
|------|--------|-------------------|
| App shell, assets, blog | Service worker cache (`service-worker.published.js`) | Served from cache; a banner offers reload when a new version is deployed (the worker accepts `SKIP_WAITING` only from its own origin) |
| Calendar month | Calendar API, cached in `localStorage` per Kathmandu date | Saved month is reused; "today" is advanced locally while inside the same month, otherwise the saved month is shown with a notice |
| Clock offset | Time API, cached in `localStorage` (`CalendarApi:ClockOffsetCacheMinutes`) | Falls back to the fixed UTC offset from `Location:UtcOffsetMinutes` |
| Moon and sun | Calculated in C# | Always available |

`localStorage` is checked before any API request. Connectivity changes, tab visibility and Kathmandu midnight trigger a refresh. The footer shows an Offline badge when the browser is offline.

## Startup diagnostics

`index.html` loads `js/boot.js` before `blazor.webassembly.js` (`autostart="false"`); `boot.js` starts Blazor and replaces a frozen spinner with a full-page explanation when startup fails. See [docs/startup-diagnostics.md](docs/startup-diagnostics.md).

- "Too old" is only ever concluded from WebAssembly feature probes run before anything downloads.
- After startup begins, HTTP evidence wins: a 503 from GitHub Pages is reported as a temporary hosting problem with automatic retries, never as an old browser.
- `window.collabsBoot.report()` returns the startup report from the browser console.

## Browser support

The .NET 11 WebAssembly runtime needs WebAssembly SIMD and exnref exception handling: Chrome and Edge 137+, Firefox 131+, Safari 18.4+ (iOS/iPadOS 18.4+). Older browsers get the "too old" screen before anything downloads.

| Device | Browser | Outcome |
|--------|---------|---------|
| Nexus 6, Android 11 (32-bit ARM) | Firefox 162 | No WebAssembly SIMD on this CPU, so the app cannot run. Reported as too old; "Try anyway" fails in the runtime and the report lists `Missing: WebAssembly SIMD.` |
| iPhone 8 Plus, iOS 16.7 | Safari 16.6 | No exnref exception handling, and iOS 16 is the last version for this phone, so the app cannot run. Reported as too old |

<img src="docs/llm/nexus6.png" alt="Error screen on Nexus 6" width="240"> <img src="docs/llm/iphoneeightplus.png" alt="Error screen on iPhone 8 Plus" width="240">

Both screenshots were taken before the exnref check was added, when these devices still reached the runtime and saw "Your browser could not run the app".

## Configuration

Every tunable value lives in `CollabsKus.BlazorWebAssembly/wwwroot/appsettings.json` and is bound to a validated options class in `Settings/`:

| Section | Class | Purpose |
|---------|-------|---------|
| `Location` | `LocationOptions` | Home location name, coordinates, UTC offset |
| `CalendarApi` | `CalendarApiOptions` | API URLs, request timeout, clock offset cache lifetime |
| `Refresh` | `RefreshOptions` | Clock tick (ms), clock sync and calendar check intervals |
| `LocalStorage` | `LocalStorageOptions` | Key prefix and schema version (bump to invalidate saved data) |
| `Geolocation` | `GeolocationOptions` | Browser geolocation settings and label |
| `ApiLogger` | `ApiLoggerOptions` | Request logging endpoints and limits |
| `Blog` | `BlogOptions` | Blog paths and manifest cache time |
| `ApplicationInsights` | `TelemetryOptions` | Connection string, SDK URL, cloud role, queue size |

Invalid configuration fails fast on first use, except telemetry which disables itself. `AppSettingsTests` validates the real `appsettings.json` in CI.

## Project layout

```
CollabsKus.BlazorWebAssembly/
├── Components/   CalendarGrid, DateCards, MoonDisplay, Sundisplay, TimeDisplay
├── Layout/       MainLayout
├── Models/       API models, CalendarSnapshot, GeoLocation, MoonPhase, SolarPosition
├── Pages/        Home, BlogList, BlogDetail, NotFound
├── Services/     KathmanduCalendarService, LocalCache, ClockOffsetCalculator, CalendarProjection,
│                 MoonPhaseService, SolarPositionService, GeolocationService, ApiLoggerService,
│                 BlogService, TelemetryService, NepaliNumerals
├── Settings/     Options classes and validation
└── wwwroot/      appsettings.json, index.html, css/app.css, css/boot.css, js/boot.js, js/interop.js,
                  js/pwa.js, js/telemetry.js, service-worker(.published).js, manifest.webmanifest, blog/
CollabsKus.Tests/            TUnit unit tests
CollabsKus.PlaywrightTests/  Playwright end-to-end tests
```

## Commands

```bash
dotnet run --project CollabsKus.BlazorWebAssembly
dotnet test CollabsKus.Tests/CollabsKus.Tests.csproj
dotnet test CollabsKus.PlaywrightTests/CollabsKus.PlaywrightTests.csproj
```

The dev server listens on http://localhost:5267 and https://localhost:7212. The development service worker is a no-op; offline support only applies to published builds.

Playwright tests start the dev server themselves unless `BASE_URL` is set. The calendar API, time API and request logger are stubbed in every test context (`ExternalServiceStubs`, URLs read from the served `appsettings.json`), so the tests do not depend on third-party services. The `dotnet` host is resolved to an absolute path from `DOTNET_HOST_PATH`, the running host, `DOTNET_ROOT`, the runtime directory or `PATH`.

## Deployment

`.github/workflows/deploy.yml` builds, publishes and deploys to GitHub Pages on push to `main`/`master`, rewriting `<base href>` for project sites. Permissions are granted per job: `build` gets `contents: read`, `deploy` gets `pages: write` and `id-token: write`; the workflow default is none. The service worker derives its base path from its registration scope.

## Notes

- Sunrise and sunset are astronomical (flat horizon, standard refraction); valley terrain makes visible times differ.
- Calendar projection assumes the API tags days outside the current month as `pre`/`next` and the current day as `today`.
