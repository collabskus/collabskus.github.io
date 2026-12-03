# Startup diagnostics

`wwwroot/js/boot.js` starts Blazor (`autostart="false"` in `index.html`) and explains any startup failure instead of leaving the spinner running. `wwwroot/css/boot.css` styles it with the app's purple gradient and the red-orange error colours. Both are ES5 and plain CSS so very old browsers can still show the explanation. If `boot.js` itself fails to load, an inline script in `index.html` starts Blazor directly.

## Decision order

Preflight runs before anything downloads:

| Check | Cause |
|---|---|
| `file:` protocol | `fileProtocol` |
| `WebAssembly` missing | `noWebAssembly` |
| `WebAssembly.validate` rejects the SIMD probe, the exnref exception-handling probe does not compile, or no Promise/fetch | `unsupportedBrowser` (with "Try anyway") |

The probes match the checks the .NET runtime makes before it starts (`wasm-feature-detect` `simd` and `exceptionsFinal`). The runtime needs exnref exception handling (Chrome/Edge 137, Firefox 131, Safari 18.4), not the older `try`/`catch` form, so a browser with only the older form is reported before anything downloads instead of failing inside the runtime.

After `Blazor.start()`, a failure (rejection, `#blazor-error-ui` shown before first render, fatal runtime message, or stall) is diagnosed from evidence. Only same-origin `_framework/*` files, `appsettings.json`, `js/*.js`, `css/*.css` and the scoped `*.styles.css` count; third-party failures (telemetry SDK, calendar API) and optional debug files (`.pdb`, `.map`, `.symbols`) are listed in the report but never decide the cause. Failed files without a status, and app files named in error messages (after removing line and column numbers, wasm frame suffixes and trailing punctuation), are re-checked with a `HEAD` request (`cache: 'no-store'`). The fetch wrapper and the `HEAD` re-checks record each response's content type, so an app file that comes back as `text/html` with a 2xx status is direct evidence. The re-check matters because the .NET loader fetches its files with an `integrity` hash: a web page in place of `dotnet.native.wasm` fails that check and the browser rejects the fetch with no status, so only the re-check sees what the server actually sent.

| Priority | Evidence | Cause |
|---|---|---|
| 1 | `navigator.onLine === false` | `offline` (reloads when back online) |
| 2 | HTTP 5xx, 429 or 408 | `serverUnavailable` (auto retry) |
| 3 | An app file answered 2xx with `text/html`, while loading or in the `HEAD` re-check | `unexpectedContent` |
| 4 | HTTP 404 or 410 | `missingFiles` (refreshes cached `index.html` and loader, auto retry) |
| 5 | Any other HTTP 4xx | `blocked` |
| 6 | Integrity or digest messages | `integrity` |
| 7 | Download failed with no answer | `network` |
| 8 | Web page where a file was expected (bad WebAssembly magic number, `<` in JS or JSON) | `unexpectedContent` |
| 9 | Runtime says the engine is unsupported, `CompileError`/`LinkError`, or syntax error in `_framework` JS, with every file delivered fine | `unsupportedEngine` (detail lists features the preflight found missing, e.g. after "Try anyway") |
| 10 | .NET exception messages or `#blazor-error-ui` | `startup` |
| 11 | Loader script never defined `Blazor` | `bootScript` |
| 12 | No progress for 60 s (180 s while downloads are still open; hidden-tab time is ignored) | `timeout` |

HTTP evidence is checked before any engine signal, so a server error that makes the runtime compile an HTML page can never be reported as an old browser. A web page received in place of an app file ranks above 404s: the loader got far enough to use that file, so any 404 seen alongside it was for a file it could do without.

## Automatic retry

`serverUnavailable` and `missingFiles` reload after 5 s, 15 s and 30 s. The attempt count lives in `sessionStorage` (`collabskus:boot-retry`), resets after 10 minutes and clears on a successful start. Without `sessionStorage` there is no automatic retry. Users can stop it from the error screen.

## Error screen

Each cause shows what happened, steps to try, **Reload**, **Clear cached files and reload** (deletes Cache Storage, unregisters the service worker, refetches `index.html` and the loader; `localStorage` calendar data is kept) and a technical report that can be copied or filed as a GitHub issue. The root element is `#boot-error` with `data-cause` set to the cause key.

## Console API

```js
window.collabsBoot.status()  // 'loading' | 'diagnosing' | 'ready' | 'failed'
window.collabsBoot.cause()   // cause key or null
window.collabsBoot.report()  // full startup report text
```

## Tests

`CollabsKus.PlaywrightTests/StartupDiagnosticsTests.cs` intercepts framework requests to simulate HTTP 503, 404 and a web page in place of `dotnet.native.wasm`, a 404 for optional `.pdb` files alongside that web page, a 503 for the loader script, a browser whose `WebAssembly.validate` rejects the feature probes, and a browser without exnref exception handling. Service workers are blocked in that context so routes see every request.

## Device results

| Device | Browser | Preflight | Result |
|---|---|---|---|
| Nexus 6 (Android 11, 32-bit ARM) | Firefox 162 | `webAssemblySimd: false` | `unsupportedBrowser`; after "Try anyway" the runtime asserts on SIMD and the screen becomes `unsupportedEngine` with `Missing: WebAssembly SIMD.` |
| iPhone 8 Plus (iOS 16.7) | Safari 16.6 | `webAssemblyExceptions: false` (no exnref) | `unsupportedBrowser`. Before the exnref probe, the older exception-handling probe passed and the runtime failed with `unsupportedEngine` |

Screenshots: [Nexus 6](llm/nexus6.png), [iPhone 8 Plus](llm/iphoneeightplus.png).
