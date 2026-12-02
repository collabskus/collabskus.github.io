# Startup diagnostics

`wwwroot/js/boot.js` starts Blazor (`autostart="false"` in `index.html`) and explains any startup failure instead of leaving the spinner running. `wwwroot/css/boot.css` styles it with the app's purple gradient and the red-orange error colours. Both are ES5 and plain CSS so very old browsers can still show the explanation. If `boot.js` itself fails to load, an inline script in `index.html` starts Blazor directly.

## Decision order

Preflight runs before anything downloads:

| Check | Cause |
|---|---|
| `file:` protocol | `fileProtocol` |
| `WebAssembly` missing | `noWebAssembly` |
| `WebAssembly.validate` rejects the SIMD or exception-handling probe, or no Promise/fetch | `unsupportedBrowser` (with "Try anyway") |

After `Blazor.start()`, a failure (rejection, `#blazor-error-ui` shown before first render, fatal runtime message, or stall) is diagnosed from evidence. Only same-origin `_framework/*` files and `appsettings.json` count; third-party failures (telemetry SDK, calendar API) and optional files are listed in the report but never decide the cause. Failed files without a status are re-checked with a `HEAD` request (`cache: 'no-store'`).

| Priority | Evidence | Cause |
|---|---|---|
| 1 | `navigator.onLine === false` | `offline` (reloads when back online) |
| 2 | HTTP 5xx, 429 or 408 | `serverUnavailable` (auto retry) |
| 3 | HTTP 404 or 410 | `missingFiles` (refreshes cached `index.html` and loader, auto retry) |
| 4 | Any other HTTP 4xx | `blocked` |
| 5 | Integrity or digest messages | `integrity` |
| 6 | Download failed with no answer | `network` |
| 7 | Web page where a file was expected (bad WebAssembly magic number, `<` in JS or JSON) | `unexpectedContent` |
| 8 | Runtime says the engine is unsupported, `CompileError`/`LinkError`, or syntax error in `_framework` JS, with every file delivered fine | `unsupportedEngine` |
| 9 | .NET exception messages or `#blazor-error-ui` | `startup` |
| 10 | Loader script never defined `Blazor` | `bootScript` |
| 11 | No progress for 60 s (180 s while downloads are still open; hidden-tab time is ignored) | `timeout` |

HTTP evidence is checked before any engine signal, so a server error that makes the runtime compile an HTML page can never be reported as an old browser.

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

`CollabsKus.PlaywrightTests/StartupDiagnosticsTests.cs` intercepts framework requests to simulate HTTP 503, 404 and a web page in place of `dotnet.native.wasm`, a 503 for the loader script, and a browser whose `WebAssembly.validate` rejects the feature probes. Service workers are blocked in that context so routes see every request.
