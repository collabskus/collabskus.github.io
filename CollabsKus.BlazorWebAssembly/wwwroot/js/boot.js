(function () {
    'use strict';

    var APP_NAME = 'Kathmandu Calendar & Time';
    var ISSUES_URL = 'https://github.com/collabskus/collabskus.github.io/issues/new';
    var RETRY_KEY = 'collabskus:boot-retry';
    var RETRY_DELAYS_MS = [5000, 15000, 30000];
    var RETRY_RESET_MS = 600000;
    var STALL_TIMEOUT_MS = 60000;
    var DOWNLOAD_TIMEOUT_MS = 180000;
    var SLOW_HINT_MS = 12000;
    var FATAL_GRACE_MS = 1500;
    var PROBE_TIMEOUT_MS = 8000;
    var MAX_PROBES = 4;
    var MAX_LOG_ENTRIES = 80;
    var MAX_REQUEST_ENTRIES = 120;
    var MAX_ISSUE_BODY = 6000;

    var WASM_SIMD_PROBE = [0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11];
    var WASM_EXNREF_PROBE = [0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 16, 1, 14, 0, 2, 105, 31, 64, 1, 3, 0, 0, 11, 0, 11, 26, 11];
    var TRAILING_PUNCTUATION = '.,:;\'"`)]}>';

    var RE_INTEGRITY = /integrity|digest|subresource/i;
    var RE_NOT_APP_CONTENT = /magic (word|number)|expected magic|at byte 0\b|@\+0\b|HTTP status code is not ok|Unexpected token '?<|expected expression, got '<'|is not valid JSON/i;
    var RE_ENGINE = /(browser|engine)[^\n]{0,20}(doesn't|does not) support|Please use a modern version|CompileError|LinkError/i;
    var RE_FRAMEWORK_SYNTAX = /SyntaxError[^\n]*_framework\//;
    var RE_FATAL = /CompileError|LinkError|(browser|engine)[^\n]{0,20}(doesn't|does not) support|Please use a modern version/i;
    var RE_STARTUP = /Failed to start platform|Unhandled exception|crit:|ManagedError|System\.\w+Exception|Microsoft\.[\w.]+Exception/i;
    var RE_URL = /https?:\/\/[^\s'"`()<>,]+/g;
    var RE_OPTIONAL_ASSET = /\.(?:pdb|map|symbols)$/i;
    var RE_ASSET_PATH = /\.(?:m?js|wasm|json|dat|css)$/i;

    var CAUSES = {
        noWebAssembly: {
            title: 'Your browser can’t run this app',
            summary: 'This app is a .NET application compiled to WebAssembly, and WebAssembly is not available in this browser.',
            explanation: APP_NAME + ' runs entirely inside your browser using Blazor WebAssembly. Your browser either does not support WebAssembly at all, or it has been switched off. Apple’s Lockdown Mode, Microsoft Edge’s enhanced security mode, workplace policies and some privacy extensions can disable it.',
            steps: [
                'Update your browser to its latest version, or open this page in a current version of Firefox, Chrome, Edge or Safari.',
                'If you use Lockdown Mode or Edge’s enhanced security mode, add an exception for this site or try a different browser.',
                'On a work or school device, ask your administrator whether WebAssembly is blocked by policy.'
            ]
        },
        unsupportedBrowser: {
            title: 'Your browser is too old for this app',
            summary: 'WebAssembly works here, but this browser reported that it is missing features the .NET runtime needs.',
            explanation: 'The .NET WebAssembly runtime needs WebAssembly SIMD and the current form of WebAssembly exception handling (exnref). Chrome and Edge 137, Firefox 131 and Safari 18.4 or later have both; on iPhone and iPad that means iOS or iPadOS 18.4 or later. Some devices never get them, for example older iPhones that stop at iOS 16 and older 32-bit Android phones. This browser was tested before anything was downloaded, and it reported at least one of them as unavailable, so starting the runtime would fail.',
            steps: [
                'Update your browser to its latest version, or on iPhone and iPad update iOS or iPadOS.',
                'If updates are not possible on this device (for example an older phone or tablet), try another device.',
                'If you believe your browser is up to date, choose “Try anyway” and send us the technical details if it still fails.'
            ],
            canTryAnyway: true
        },
        unsupportedEngine: {
            title: 'Your browser could not run the app',
            summary: 'Every app file downloaded correctly, but this browser’s WebAssembly engine refused to run the .NET runtime.',
            explanation: 'The server delivered the files without errors, so this is not a connection or hosting problem. The browser itself reported that it cannot compile or start the runtime, which happens when a browser or operating system is older than the WebAssembly features .NET uses. On iPhone and iPad this depends on the iOS or iPadOS version, not on the browser app.',
            steps: [
                'Update your browser, or on iPhone and iPad update iOS or iPadOS.',
                'Choose “Clear cached files and reload” in case a damaged copy of a file was stored.',
                'Try another browser or another device.'
            ]
        },
        fileProtocol: {
            title: 'This page was opened as a local file',
            summary: 'Browsers do not allow WebAssembly applications to load from file:// addresses.',
            explanation: 'The app has to be served over HTTP or HTTPS so the browser can download the .NET runtime and application files.',
            steps: [
                'Run the app with “dotnet run --project CollabsKus.BlazorWebAssembly”.',
                'Or serve the published wwwroot folder with any static web server.'
            ]
        },
        offline: {
            title: 'You are offline',
            summary: 'The browser reports that there is no network connection, and the app files are not stored on this device yet.',
            explanation: 'After one successful visit the app works offline. This visit needs a connection to download the .NET runtime and application files first.',
            steps: [
                'Connect to the internet. The page reloads automatically when the connection returns.',
                'If you are connected, turn airplane mode off and on, or switch between Wi-Fi and mobile data.'
            ]
        },
        serverUnavailable: {
            title: 'The site is temporarily unavailable',
            summary: 'GitHub Pages, which hosts this app, answered with a server error instead of the app files.',
            explanation: 'This is a problem on the hosting side, not with your browser or device. Errors like HTTP 503 usually clear up within a few minutes.',
            steps: [
                'Wait a moment. The page tries again automatically.',
                'If it keeps happening, check githubstatus.com for a GitHub Pages incident and come back later.'
            ],
            autoRetry: true
        },
        missingFiles: {
            title: 'Some app files were not found',
            summary: 'The server answered “not found” for files this version of the app needs.',
            explanation: 'This usually means a new version of the app was being published while you visited, or your browser kept an older copy of the page that points to files which no longer exist.',
            steps: [
                'Wait a moment. The page refreshes its copy and tries again automatically.',
                'Choose “Clear cached files and reload” if it keeps happening.'
            ],
            autoRetry: true,
            refreshShell: true
        },
        blocked: {
            title: 'The server refused to send some app files',
            summary: 'A request for an app file was rejected.',
            explanation: 'A firewall, proxy, content filter or browser extension between you and the site may be blocking these downloads.',
            steps: [
                'Temporarily disable ad, script or privacy blockers for this site.',
                'On a work, school or public network, try another network or ask the administrator.',
                'Reload the page.'
            ]
        },
        network: {
            title: 'Some app files could not be downloaded',
            summary: 'The connection failed while downloading the .NET runtime or the application files.',
            explanation: 'The app downloads several megabytes before it can start. At least one of those downloads failed before the server answered, which is usually caused by an unstable connection, a blocker or firewall, or a network that requires signing in.',
            steps: [
                'Check your internet connection and reload the page.',
                'Temporarily disable ad, script or privacy blockers for this site.',
                'On public Wi-Fi, open any other website first in case the network asks you to sign in.'
            ]
        },
        integrity: {
            title: 'Downloaded files failed a security check',
            summary: 'At least one app file did not match the fingerprint recorded when the app was built, so the browser refused to run it.',
            explanation: 'Every file the app downloads is checked against a hash computed at build time. A mismatch happens when a cached copy from an older version is mixed with a newer one, when a proxy, antivirus or “speed-up” service rewrites files, or when files were modified after publishing.',
            steps: [
                'Choose “Clear cached files and reload”.',
                'Try a private window, or disable extensions that modify pages.',
                'Maintainers: nothing may edit the published _framework folder after dotnet publish.'
            ]
        },
        unexpectedContent: {
            title: 'The app received a web page instead of its files',
            summary: 'A download that should have been part of the app contained a web page.',
            explanation: 'Networks that require signing in (hotel, airport or café Wi-Fi), content filters and some proxies replace downloads with their own pages. A stale cached copy can also cause this.',
            steps: [
                'Open any other website first in case the network asks you to sign in, then reload.',
                'Choose “Clear cached files and reload”.',
                'Try another network.'
            ]
        },
        bootScript: {
            title: 'The application loader did not run',
            summary: 'The script that starts the app (_framework/blazor.webassembly.js) did not load or did not run.',
            explanation: 'The server answered normally when checked again, so the script was most likely stopped inside the browser by an ad, script or privacy blocker, or the connection dropped at that moment.',
            steps: [
                'Reload the page.',
                'Temporarily disable ad, script or privacy blockers for this site.',
                'Choose “Clear cached files and reload”.'
            ]
        },
        startup: {
            title: 'The application crashed while starting',
            summary: 'The .NET runtime started, but the application threw an error before it could show the first page.',
            explanation: 'This is almost always a bug in the app rather than a problem with your browser. The technical details contain the error the application reported.',
            steps: [
                'Reload the page.',
                'Choose “Clear cached files and reload”.',
                'If it keeps happening, report the problem and include the technical details.'
            ]
        },
        timeout: {
            title: 'The application stopped making progress',
            summary: 'Loading has not advanced for a long time.',
            explanation: 'The app may be waiting for a download that never finishes, or the device may be too slow or too low on memory to start the .NET runtime.',
            steps: [
                'Check your internet connection and reload the page.',
                'Close other tabs or apps to free memory, then reload.',
                'Choose “Clear cached files and reload”, or try another browser.'
            ]
        },
        unknown: {
            title: 'Something went wrong while starting',
            summary: 'The application could not start, and the reason did not match any known pattern.',
            explanation: 'The technical details contain everything the browser reported while loading.',
            steps: [
                'Reload the page.',
                'Choose “Clear cached files and reload”, or try another browser.',
                'If it keeps happening, report the problem and include the technical details.'
            ]
        }
    };

    var originPrefix = window.location.protocol + '//' + window.location.host;
    var originalFetch = typeof window.fetch === 'function' ? window.fetch : null;
    var resolver = document.createElement('a');

    var state = {
        startedAt: Date.now(),
        ready: false,
        failed: false,
        diagnosing: false,
        started: false,
        cause: null,
        detail: '',
        log: [],
        requests: [],
        probes: [],
        pending: 0,
        features: null,
        progress: '',
        lastActivity: Date.now(),
        watchdog: null,
        fatalTimer: null,
        retryTimer: null
    };

    function now() {
        return Date.now();
    }

    function touch() {
        state.lastActivity = now();
    }

    function elapsed() {
        return ((now() - state.startedAt) / 1000).toFixed(1) + 's';
    }

    function absolute(url) {
        resolver.href = url;
        return resolver.href;
    }

    function isLocal(url) {
        if (!url) {
            return false;
        }
        var full = absolute(url);
        return full === originPrefix || full.indexOf(originPrefix + '/') === 0;
    }

    function localPath(url) {
        return absolute(url).slice(originPrefix.length).split('?')[0].split('#')[0];
    }

    function isCritical(url) {
        if (!isLocal(url)) {
            return false;
        }
        var path = localPath(url);
        if (RE_OPTIONAL_ASSET.test(path)) {
            return false;
        }
        return path.indexOf('/_framework/') !== -1
            || /\/appsettings\.json$/i.test(path)
            || /\/(js|css)\/[^\/]+\.(js|css)$/i.test(path)
            || /\.styles\.css$/i.test(path);
    }

    function shortUrl(url) {
        var full = absolute(url);
        return full.indexOf(originPrefix) === 0 ? full.slice(originPrefix.length) || '/' : full;
    }

    function describe(value) {
        if (value === null || value === undefined) {
            return String(value);
        }
        if (value instanceof Error) {
            return (value.name || 'Error') + ': ' + value.message + (value.stack ? '\n' + value.stack : '');
        }
        if (typeof value === 'object') {
            try {
                return JSON.stringify(value);
            } catch (e) {
                return Object.prototype.toString.call(value);
            }
        }
        return String(value);
    }

    function describeShort(value) {
        if (value instanceof Error) {
            return (value.name || 'Error') + ': ' + value.message;
        }
        return String(value);
    }

    function record(level, message) {
        state.log.push('[' + elapsed() + '] ' + level + ': ' + message);
        if (state.log.length > MAX_LOG_ENTRIES) {
            state.log.shift();
        }
        if (!state.ready && !state.failed && state.started && (level === 'error' || level === 'rejection') && RE_FATAL.test(message)) {
            scheduleFatal();
        }
    }

    function captureConsole(level) {
        var original = window.console && window.console[level];
        if (typeof original !== 'function') {
            return;
        }
        window.console[level] = function () {
            try {
                record(level, Array.prototype.map.call(arguments, describe).join(' '));
            } catch (e) {
                record(level, '(unserializable console message)');
            }
            return original.apply(window.console, arguments);
        };
    }

    function isThenable(value) {
        return value !== null && value !== undefined && typeof value.then === 'function';
    }

    function trackRequest(url, method, source) {
        var entry = { url: url, method: method, source: source, status: null, error: null, contentType: '', settled: false };
        state.requests.push(entry);
        if (state.requests.length > MAX_REQUEST_ENTRIES) {
            state.requests.shift();
        }
        return entry;
    }

    function requestUrl(input) {
        if (typeof input === 'string') {
            return input;
        }
        if (input && typeof input.url === 'string') {
            return input.url;
        }
        return String(input);
    }

    function requestMethod(input, init) {
        if (init && init.method) {
            return String(init.method).toUpperCase();
        }
        if (input && typeof input === 'object' && input.method) {
            return String(input.method).toUpperCase();
        }
        return 'GET';
    }

    function responseType(response) {
        try {
            var value = response.headers ? response.headers.get('content-type') : null;
            return value ? String(value).toLowerCase() : '';
        } catch (e) {
            return '';
        }
    }

    function wrapFetch() {
        if (!originalFetch) {
            return;
        }
        window.fetch = function (input, init) {
            var result = originalFetch.apply(window, arguments);
            if (state.ready || !isThenable(result)) {
                return result;
            }
            var entry = trackRequest(requestUrl(input), requestMethod(input, init), 'fetch');
            state.pending++;
            touch();
            var settle = function (status, error, contentType) {
                if (entry.settled) {
                    return;
                }
                entry.settled = true;
                entry.status = status;
                entry.error = error;
                entry.contentType = contentType;
                state.pending--;
                touch();
            };
            result.then(function (response) {
                settle(response.status, null, responseType(response));
            }, function (error) {
                settle(0, describeShort(error), '');
            });
            return result;
        };
    }

    function storageAvailable() {
        try {
            window.sessionStorage.setItem(RETRY_KEY + ':probe', '1');
            window.sessionStorage.removeItem(RETRY_KEY + ':probe');
            return true;
        } catch (e) {
            return false;
        }
    }

    function readRetry() {
        try {
            var raw = window.sessionStorage.getItem(RETRY_KEY);
            if (!raw) {
                return { count: 0, at: 0 };
            }
            var parsed = JSON.parse(raw);
            if (!parsed || typeof parsed.count !== 'number' || typeof parsed.at !== 'number' || now() - parsed.at > RETRY_RESET_MS) {
                return { count: 0, at: 0 };
            }
            return parsed;
        } catch (e) {
            return { count: 0, at: 0 };
        }
    }

    function writeRetry(value) {
        try {
            window.sessionStorage.setItem(RETRY_KEY, JSON.stringify(value));
        } catch (e) {
            record('boot', 'Could not store retry count: ' + describeShort(e));
        }
    }

    function clearRetry() {
        try {
            window.sessionStorage.removeItem(RETRY_KEY);
        } catch (e) {
            record('boot', 'Could not clear retry count: ' + describeShort(e));
        }
    }

    function validates(bytes) {
        try {
            return WebAssembly.validate(new Uint8Array(bytes));
        } catch (e) {
            return false;
        }
    }

    function compiles(bytes) {
        if (typeof WebAssembly.Module !== 'function') {
            return false;
        }
        try {
            return new WebAssembly.Module(new Uint8Array(bytes)) instanceof WebAssembly.Module;
        } catch (e) {
            return false;
        }
    }

    function detectFeatures() {
        var wasm = typeof WebAssembly === 'object' && typeof WebAssembly.validate === 'function';
        var storage = false;
        try {
            window.localStorage.setItem('collabskus:boot-probe', '1');
            window.localStorage.removeItem('collabskus:boot-probe');
            storage = true;
        } catch (e) {
            storage = false;
        }
        return {
            webAssembly: wasm,
            webAssemblySimd: wasm && validates(WASM_SIMD_PROBE),
            webAssemblyExceptions: wasm && compiles(WASM_EXNREF_PROBE),
            promise: typeof Promise === 'function',
            fetch: originalFetch !== null,
            localStorage: storage,
            sessionStorage: storageAvailable(),
            cacheStorage: typeof window.caches === 'object',
            serviceWorker: !!navigator.serviceWorker,
            serviceWorkerControlled: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
            secureContext: window.isSecureContext === true,
            online: navigator.onLine !== false,
            deviceMemoryGb: navigator.deviceMemory || 'unknown',
            cpuCores: navigator.hardwareConcurrency || 'unknown',
            language: navigator.language || 'unknown',
            viewport: window.innerWidth + 'x' + window.innerHeight
        };
    }

    function missingRequirements(features) {
        var missing = [];
        if (!features.promise) {
            missing.push('JavaScript promises');
        }
        if (!features.fetch) {
            missing.push('the Fetch API');
        }
        if (!features.webAssemblySimd) {
            missing.push('WebAssembly SIMD');
        }
        if (!features.webAssemblyExceptions) {
            missing.push('WebAssembly exception handling');
        }
        return missing;
    }

    function readProgress() {
        try {
            return window.getComputedStyle(document.documentElement).getPropertyValue('--blazor-load-percentage').trim();
        } catch (e) {
            return '';
        }
    }

    function blazorScriptUrl() {
        var scripts = document.getElementsByTagName('script');
        for (var i = 0; i < scripts.length; i++) {
            var src = scripts[i].getAttribute('src');
            if (src && src.indexOf('blazor.webassembly') !== -1) {
                return absolute(src);
            }
        }
        return absolute('_framework/blazor.webassembly.js');
    }

    function latestRequests() {
        var map = {};
        var order = [];
        for (var i = 0; i < state.requests.length; i++) {
            var entry = state.requests[i];
            if (!isLocal(entry.url)) {
                continue;
            }
            var key = absolute(entry.url);
            if (!Object.prototype.hasOwnProperty.call(map, key)) {
                order.push(key);
            }
            map[key] = entry;
        }
        var result = [];
        for (var j = 0; j < order.length; j++) {
            result.push(map[order[j]]);
        }
        return result;
    }

    function isFailure(entry) {
        if (entry.source === 'element') {
            return true;
        }
        if (!entry.settled) {
            return false;
        }
        return entry.status >= 400 || (entry.status === 0 && entry.error !== null);
    }

    function resourceTimingFailures(known) {
        var failures = [];
        if (!window.performance || typeof window.performance.getEntriesByType !== 'function') {
            return failures;
        }
        var entries;
        try {
            entries = window.performance.getEntriesByType('resource');
        } catch (e) {
            return failures;
        }
        var latest = {};
        var order = [];
        for (var i = 0; i < entries.length; i++) {
            var item = entries[i];
            if (typeof item.responseStatus !== 'number' || !isLocal(item.name)) {
                continue;
            }
            var key = absolute(item.name);
            if (!Object.prototype.hasOwnProperty.call(latest, key)) {
                order.push(key);
            }
            latest[key] = item.responseStatus;
        }
        for (var j = 0; j < order.length; j++) {
            if (!Object.prototype.hasOwnProperty.call(known, order[j]) && latest[order[j]] >= 400) {
                failures.push({ url: order[j], method: 'GET', source: 'timing', status: latest[order[j]], error: null, settled: true });
            }
        }
        return failures;
    }

    function collectFailures() {
        var latest = latestRequests();
        var known = {};
        var failures = [];
        for (var i = 0; i < latest.length; i++) {
            known[absolute(latest[i].url)] = true;
            if (isFailure(latest[i])) {
                failures.push({
                    url: absolute(latest[i].url),
                    method: latest[i].method,
                    source: latest[i].source,
                    status: latest[i].status,
                    error: latest[i].error,
                    settled: true
                });
            }
        }
        return failures.concat(resourceTimingFailures(known));
    }

    function isWebPageInstead(url, status, contentType) {
        return status >= 200 && status < 300 && typeof contentType === 'string' && contentType.indexOf('text/html') === 0 && isCritical(url);
    }

    function containsUrl(entries, url) {
        var target = absolute(url);
        for (var i = 0; i < entries.length; i++) {
            if (absolute(entries[i].url) === target) {
                return true;
            }
        }
        return false;
    }

    function webPageResponses() {
        var latest = latestRequests();
        var result = [];
        for (var i = 0; i < latest.length; i++) {
            var entry = latest[i];
            if (entry.settled && isWebPageInstead(entry.url, entry.status, entry.contentType)) {
                result.push(entry);
            }
        }
        for (var j = 0; j < state.probes.length; j++) {
            var probe = state.probes[j];
            if (isWebPageInstead(probe.url, probe.status, probe.contentType) && !containsUrl(result, probe.url)) {
                result.push({ url: probe.url, method: 'HEAD', status: probe.status, contentType: probe.contentType });
            }
        }
        return result;
    }

    function criticalOnly(failures) {
        var result = [];
        for (var i = 0; i < failures.length; i++) {
            if (isCritical(failures[i].url)) {
                result.push(failures[i]);
            }
        }
        return result;
    }

    function isDigits(text) {
        if (text.length === 0) {
            return false;
        }
        for (var i = 0; i < text.length; i++) {
            var code = text.charCodeAt(i);
            if (code < 48 || code > 57) {
                return false;
            }
        }
        return true;
    }

    function trimTrailingPunctuation(text) {
        var end = text.length;
        while (end > 0 && TRAILING_PUNCTUATION.indexOf(text.charAt(end - 1)) !== -1) {
            end--;
        }
        return text.slice(0, end);
    }

    function stripLineAndColumn(text) {
        var result = text;
        for (var pass = 0; pass < 2; pass++) {
            var colon = result.lastIndexOf(':');
            if (colon <= 0 || !isDigits(result.slice(colon + 1))) {
                break;
            }
            result = result.slice(0, colon);
        }
        return result;
    }

    function cleanLogUrl(raw) {
        var text = raw;
        var wasmFrame = text.indexOf(':wasm-function');
        if (wasmFrame !== -1) {
            text = text.slice(0, wasmFrame);
        }
        return trimTrailingPunctuation(stripLineAndColumn(trimTrailingPunctuation(text)));
    }

    function urlsFromLog() {
        var urls = [];
        var text = state.log.join('\n');
        var match = text.match(RE_URL) || [];
        for (var i = 0; i < match.length; i++) {
            var url = cleanLogUrl(match[i]);
            if (isCritical(url) && RE_ASSET_PATH.test(localPath(url))) {
                addUnique(urls, absolute(url));
            }
        }
        return urls;
    }

    function addUnique(list, url) {
        for (var i = 0; i < list.length; i++) {
            if (list[i] === url) {
                return;
            }
        }
        list.push(url);
    }

    function probeTargets(failures) {
        var targets = [];
        for (var i = 0; i < failures.length; i++) {
            if (!(failures[i].status >= 400)) {
                addUnique(targets, failures[i].url);
            }
        }
        var fromLog = urlsFromLog();
        for (var j = 0; j < fromLog.length; j++) {
            addUnique(targets, fromLog[j]);
        }
        if (failures.length === 0) {
            addUnique(targets, blazorScriptUrl());
        }
        return targets.slice(0, MAX_PROBES);
    }

    function probeUrl(url) {
        return new Promise(function (resolve) {
            var done = false;
            var finish = function (status, error, contentType) {
                if (done) {
                    return;
                }
                done = true;
                resolve({ url: url, status: status, error: error, contentType: contentType });
            };
            var timer = window.setTimeout(function () {
                finish(0, 'no answer within ' + Math.round(PROBE_TIMEOUT_MS / 1000) + ' s', '');
            }, PROBE_TIMEOUT_MS);
            originalFetch.call(window, url, { method: 'HEAD', cache: 'no-store', credentials: 'same-origin' }).then(function (response) {
                window.clearTimeout(timer);
                finish(response.status, null, responseType(response));
            }, function (error) {
                window.clearTimeout(timer);
                finish(0, describeShort(error), '');
            });
        });
    }

    function probeAll(urls) {
        if (!originalFetch || typeof Promise !== 'function' || urls.length === 0) {
            return null;
        }
        var probes = [];
        for (var i = 0; i < urls.length; i++) {
            probes.push(probeUrl(urls[i]));
        }
        return Promise.all(probes);
    }

    function mergeProbes(failures, results) {
        var byUrl = {};
        for (var i = 0; i < failures.length; i++) {
            byUrl[failures[i].url] = failures[i];
        }
        for (var j = 0; j < results.length; j++) {
            var result = results[j];
            state.probes.push(result);
            var existing = byUrl[result.url];
            if (existing) {
                existing.probeStatus = result.status;
                existing.probeError = result.error;
                if (result.status >= 400) {
                    existing.status = result.status;
                }
            } else if (result.status >= 400) {
                var added = { url: result.url, method: 'HEAD', source: 'probe', status: result.status, error: null, settled: true, probeStatus: result.status, probeError: null };
                failures.push(added);
                byUrl[result.url] = added;
            }
        }
        return failures;
    }

    function firstWithStatus(failures, test) {
        for (var i = 0; i < failures.length; i++) {
            if (failures[i].status >= 400 && test(failures[i].status)) {
                return failures[i];
            }
        }
        return null;
    }

    function countWithStatus(failures, test) {
        var count = 0;
        for (var i = 0; i < failures.length; i++) {
            if (failures[i].status >= 400 && test(failures[i].status)) {
                count++;
            }
        }
        return count;
    }

    function statusDetail(failures, test) {
        var first = firstWithStatus(failures, test);
        var others = countWithStatus(failures, test) - 1;
        return 'The server answered HTTP ' + first.status + ' for ' + shortUrl(first.url) +
            (others > 0 ? ' and ' + others + (others === 1 ? ' other file' : ' other files') : '') + '.';
    }

    function missingFeatureDetail() {
        var missing = state.features ? missingRequirements(state.features) : [];
        return missing.length > 0 ? 'Missing: ' + missing.join(', ') + '.' : '';
    }

    function webPageDetail(pages) {
        var others = pages.length - 1;
        return 'The server sent a web page instead of ' + shortUrl(pages[0].url) +
            (others > 0 ? ' and ' + others + (others === 1 ? ' other file' : ' other files') : '') + '.';
    }

    function decide(reason, failures) {
        var text = state.log.join('\n');
        var pages = webPageResponses();
        var isServerError = function (status) { return status >= 500 || status === 429 || status === 408; };
        var isMissing = function (status) { return status === 404 || status === 410; };
        var isOther = function () { return true; };

        if (navigator.onLine === false) {
            return { cause: 'offline', detail: '' };
        }
        if (firstWithStatus(failures, isServerError)) {
            return { cause: 'serverUnavailable', detail: statusDetail(failures, isServerError) };
        }
        if (pages.length > 0) {
            return { cause: 'unexpectedContent', detail: webPageDetail(pages) };
        }
        if (firstWithStatus(failures, isMissing)) {
            return { cause: 'missingFiles', detail: statusDetail(failures, isMissing) };
        }
        if (firstWithStatus(failures, isOther)) {
            return { cause: 'blocked', detail: statusDetail(failures, isOther) };
        }
        if (RE_INTEGRITY.test(text)) {
            return { cause: 'integrity', detail: '' };
        }
        if (failures.length > 0) {
            var first = failures[0];
            return {
                cause: 'network',
                detail: 'The download of ' + shortUrl(first.url) + ' failed' + (first.error ? ' (' + first.error + ')' : '') + '.'
            };
        }
        if (RE_NOT_APP_CONTENT.test(text)) {
            return { cause: 'unexpectedContent', detail: '' };
        }
        if (RE_ENGINE.test(text) || RE_FRAMEWORK_SYNTAX.test(text)) {
            return { cause: 'unsupportedEngine', detail: missingFeatureDetail() };
        }
        if (RE_STARTUP.test(text) || reason === 'blazorError') {
            return { cause: 'startup', detail: '' };
        }
        if (reason === 'bootScript') {
            return { cause: 'bootScript', detail: '' };
        }
        if (reason === 'timeout') {
            return {
                cause: 'timeout',
                detail: state.pending > 0
                    ? 'Still waiting for ' + state.pending + (state.pending === 1 ? ' download' : ' downloads') + ' after ' + Math.round(DOWNLOAD_TIMEOUT_MS / 1000) + ' s.'
                    : 'Nothing has happened for ' + Math.round(STALL_TIMEOUT_MS / 1000) + ' s.'
            };
        }
        return { cause: 'unknown', detail: '' };
    }

    function report() {
        var cause = state.cause ? CAUSES[state.cause] : null;
        var retry = readRetry();
        var lines = [
            APP_NAME + ' startup report',
            'Status: ' + status(),
            'Cause: ' + (cause ? cause.title + ' (' + state.cause + ')' : 'none'),
            'Detail: ' + (state.detail || 'none'),
            'Time: ' + new Date().toISOString(),
            'Elapsed: ' + elapsed(),
            'URL: ' + window.location.href,
            'User agent: ' + navigator.userAgent,
            'Load progress: ' + (state.progress || readProgress() || 'not reported'),
            'Automatic retries this session: ' + retry.count,
            '',
            'Browser capabilities:'
        ];
        var features = state.features || detectFeatures();
        for (var key in features) {
            if (Object.prototype.hasOwnProperty.call(features, key)) {
                lines.push('  ' + key + ': ' + features[key]);
            }
        }
        lines.push('', 'Failed requests:');
        var failures = collectFailures();
        if (failures.length === 0) {
            lines.push('  (none)');
        } else {
            for (var i = 0; i < failures.length; i++) {
                var f = failures[i];
                lines.push('  ' + f.method + ' ' + shortUrl(f.url) + ' -> ' + (f.status ? 'HTTP ' + f.status : 'no response') + (f.error ? ' (' + f.error + ')' : '') + ' [' + f.source + ']');
            }
        }
        var pages = webPageResponses();
        if (pages.length > 0) {
            lines.push('', 'Web pages received instead of app files:');
            for (var w = 0; w < pages.length; w++) {
                lines.push('  ' + pages[w].method + ' ' + shortUrl(pages[w].url) + ' -> HTTP ' + pages[w].status + ' (' + pages[w].contentType + ')');
            }
        }
        lines.push('', 'Checks made after the failure:');
        if (state.probes.length === 0) {
            lines.push('  (none)');
        } else {
            for (var p = 0; p < state.probes.length; p++) {
                var probe = state.probes[p];
                lines.push('  HEAD ' + shortUrl(probe.url) + ' -> ' + (probe.status ? 'HTTP ' + probe.status : 'no response') + (probe.contentType ? ' [' + probe.contentType + ']' : '') + (probe.error ? ' (' + probe.error + ')' : ''));
            }
        }
        lines.push('', 'Messages captured while loading:');
        if (state.log.length === 0) {
            lines.push('  (none)');
        } else {
            for (var m = 0; m < state.log.length; m++) {
                lines.push('  ' + state.log[m]);
            }
        }
        return lines.join('\n');
    }

    function element(tag, className, text) {
        var node = document.createElement(tag);
        if (className) {
            node.className = className;
        }
        if (text !== undefined) {
            node.textContent = text;
        }
        return node;
    }

    function button(label, className, onClick) {
        var node = element('button', className, label);
        node.type = 'button';
        node.addEventListener('click', onClick);
        return node;
    }

    function setHidden(node, hidden) {
        if (!node) {
            return;
        }
        if (hidden) {
            node.setAttribute('hidden', '');
        } else {
            node.removeAttribute('hidden');
        }
    }

    function refreshShell() {
        if (!originalFetch || typeof Promise !== 'function') {
            return null;
        }
        var urls = [absolute(document.baseURI || './'), window.location.href, blazorScriptUrl()];
        var unique = [];
        for (var i = 0; i < urls.length; i++) {
            addUnique(unique, urls[i]);
        }
        var tasks = [];
        for (var j = 0; j < unique.length; j++) {
            tasks.push(originalFetch.call(window, unique[j], { cache: 'reload', credentials: 'same-origin' }).then(null, function () { return null; }));
        }
        return Promise.all(tasks);
    }

    function reloadPage() {
        window.location.reload();
    }

    function reload(refresh) {
        var pending = refresh ? refreshShell() : null;
        if (pending === null) {
            reloadPage();
            return;
        }
        pending.then(reloadPage, reloadPage);
    }

    function clearCachesAndReload() {
        if (typeof Promise !== 'function') {
            reloadPage();
            return;
        }
        var tasks = [];
        if (window.caches && typeof window.caches.keys === 'function') {
            tasks.push(window.caches.keys().then(function (keys) {
                return Promise.all(keys.map(function (key) { return window.caches['delete'](key); }));
            }));
        }
        if (navigator.serviceWorker && typeof navigator.serviceWorker.getRegistrations === 'function') {
            tasks.push(navigator.serviceWorker.getRegistrations().then(function (registrations) {
                return Promise.all(registrations.map(function (registration) { return registration.unregister(); }));
            }));
        }
        var shell = refreshShell();
        if (shell !== null) {
            tasks.push(shell);
        }
        Promise.all(tasks).then(reloadPage, reloadPage);
    }

    function copyReport(trigger, textArea) {
        var text = report();
        var done = function () {
            trigger.textContent = 'Copied';
            window.setTimeout(function () { trigger.textContent = 'Copy details'; }, 2000);
        };
        var fallback = function () {
            textArea.value = text;
            textArea.focus();
            textArea.select();
            try {
                if (document.execCommand('copy')) {
                    done();
                    return;
                }
            } catch (e) {
                record('boot', 'Copy failed: ' + describeShort(e));
            }
            trigger.textContent = 'Select the text below and copy it';
        };
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(text).then(done, fallback);
        } else {
            fallback();
        }
    }

    function issueUrl(cause) {
        var body = report();
        if (body.length > MAX_ISSUE_BODY) {
            body = body.slice(0, MAX_ISSUE_BODY) + '\n… (truncated)';
        }
        return ISSUES_URL + '?title=' + encodeURIComponent('App failed to start: ' + cause.title) +
            '&body=' + encodeURIComponent('```\n' + body + '\n```');
    }

    function stopRetry() {
        if (state.retryTimer !== null) {
            window.clearInterval(state.retryTimer);
            state.retryTimer = null;
        }
    }

    function retryPanel(cause) {
        var panel = element('div', 'boot-error-retry');
        panel.setAttribute('aria-live', 'polite');
        if (!storageAvailable()) {
            panel.appendChild(element('p', null, 'Reload the page in a minute or two.'));
            return panel;
        }
        var retry = readRetry();
        if (retry.count >= RETRY_DELAYS_MS.length) {
            panel.appendChild(element('p', null, 'Automatic retries stopped after ' + RETRY_DELAYS_MS.length + ' attempts. Please try again later.'));
            return panel;
        }
        var remaining = Math.round(RETRY_DELAYS_MS[retry.count] / 1000);
        var message = element('p', null, '');
        var update = function () {
            message.textContent = 'Trying again automatically in ' + remaining + ' s (attempt ' + (retry.count + 1) + ' of ' + RETRY_DELAYS_MS.length + ').';
        };
        update();
        panel.appendChild(message);
        var stop = button('Stop retrying', 'boot-btn boot-btn-small', function () {
            stopRetry();
            message.textContent = 'Automatic retry stopped.';
            if (stop.parentNode) {
                stop.parentNode.removeChild(stop);
            }
        });
        panel.appendChild(stop);
        stopRetry();
        state.retryTimer = window.setInterval(function () {
            remaining--;
            if (remaining > 0) {
                update();
                return;
            }
            stopRetry();
            message.textContent = 'Trying again…';
            writeRetry({ count: retry.count + 1, at: now() });
            reload(cause.refreshShell === true);
        }, 1000);
        return panel;
    }

    function removeErrorScreen() {
        stopRetry();
        var existing = document.getElementById('boot-error');
        if (existing && existing.parentNode) {
            existing.parentNode.removeChild(existing);
        }
    }

    function renderErrorScreen(causeKey, extraSummary, onTryAnyway) {
        removeErrorScreen();
        var cause = CAUSES[causeKey] || CAUSES.unknown;
        var root = element('div', 'boot-error');
        root.id = 'boot-error';
        root.setAttribute('role', 'alert');
        root.setAttribute('data-cause', causeKey);

        var card = element('div', 'boot-error-card');
        var head = element('div', 'boot-error-head');
        head.appendChild(element('div', 'boot-error-icon', '!'));
        head.appendChild(element('p', 'boot-error-brand', APP_NAME));
        head.appendChild(element('h1', 'boot-error-title', cause.title));
        head.appendChild(element('p', 'boot-error-summary', cause.summary + (extraSummary ? ' ' + extraSummary : '')));
        card.appendChild(head);

        var body = element('div', 'boot-error-body');
        if (cause.autoRetry) {
            body.appendChild(retryPanel(cause));
        }
        body.appendChild(element('h2', null, 'What happened'));
        body.appendChild(element('p', null, cause.explanation));
        body.appendChild(element('h2', null, 'What you can try'));
        var list = element('ol', 'boot-error-steps');
        for (var i = 0; i < cause.steps.length; i++) {
            list.appendChild(element('li', null, cause.steps[i]));
        }
        body.appendChild(list);

        var actions = element('div', 'boot-error-actions');
        actions.appendChild(button('Reload', 'boot-btn boot-btn-primary', function () {
            stopRetry();
            reload(cause.refreshShell === true);
        }));
        actions.appendChild(button('Clear cached files and reload', 'boot-btn', function () {
            stopRetry();
            clearCachesAndReload();
        }));
        if (cause.canTryAnyway && typeof onTryAnyway === 'function') {
            actions.appendChild(button('Try anyway', 'boot-btn', onTryAnyway));
        }
        body.appendChild(actions);

        var details = element('details', 'boot-error-details');
        details.appendChild(element('summary', null, 'Technical details'));
        var textArea = element('textarea', 'boot-error-report');
        textArea.readOnly = true;
        textArea.rows = 14;
        textArea.value = report();
        textArea.setAttribute('aria-label', 'Startup report');
        var detailActions = element('div', 'boot-error-actions');
        var copyButton = button('Copy details', 'boot-btn', function () { copyReport(copyButton, textArea); });
        detailActions.appendChild(copyButton);
        var reportLink = element('a', 'boot-btn', 'Report this problem');
        reportLink.href = issueUrl(cause);
        reportLink.target = '_blank';
        reportLink.rel = 'noopener noreferrer';
        detailActions.appendChild(reportLink);
        details.appendChild(textArea);
        details.appendChild(detailActions);
        body.appendChild(details);

        body.appendChild(element('p', 'boot-error-footnote', 'Your saved calendar data and settings are kept when you reload or clear cached files.'));
        card.appendChild(body);
        root.appendChild(card);
        document.body.appendChild(root);
    }

    function stopWatchdog() {
        if (state.watchdog !== null) {
            window.clearInterval(state.watchdog);
            state.watchdog = null;
        }
    }

    function clearFatal() {
        if (state.fatalTimer !== null) {
            window.clearTimeout(state.fatalTimer);
            state.fatalTimer = null;
        }
    }

    function scheduleFatal() {
        if (state.fatalTimer !== null) {
            return;
        }
        state.fatalTimer = window.setTimeout(function () {
            state.fatalTimer = null;
            diagnose('fatal');
        }, FATAL_GRACE_MS);
    }

    function fail(causeKey, detail, onTryAnyway) {
        if (state.ready || state.failed) {
            return;
        }
        state.failed = true;
        state.diagnosing = false;
        state.cause = causeKey;
        state.detail = detail || '';
        stopWatchdog();
        clearFatal();
        renderErrorScreen(causeKey, state.detail, onTryAnyway);
        if (causeKey === 'offline') {
            window.addEventListener('online', function () {
                if (!state.ready && state.cause === 'offline') {
                    reload(false);
                }
            });
        }
    }

    function diagnose(reason, error) {
        if (error !== undefined) {
            record('fatal', describe(error));
        }
        if (state.ready || state.failed || state.diagnosing) {
            return;
        }
        state.diagnosing = true;
        stopWatchdog();
        clearFatal();

        var failures = criticalOnly(collectFailures());
        var pending = navigator.onLine === false ? null : probeAll(probeTargets(failures));
        var conclude = function (results) {
            if (state.ready) {
                state.diagnosing = false;
                return;
            }
            var verdict = decide(reason, results ? mergeProbes(failures, results) : failures);
            fail(verdict.cause, verdict.detail);
        };
        if (pending === null) {
            conclude(null);
            return;
        }
        pending.then(conclude, function () { conclude(null); });
    }

    function markReady() {
        if (state.ready) {
            return;
        }
        state.ready = true;
        state.failed = false;
        state.diagnosing = false;
        stopWatchdog();
        clearFatal();
        removeErrorScreen();
        clearRetry();
    }

    function watchForFirstRender() {
        var app = document.getElementById('app');
        if (!app || typeof MutationObserver !== 'function') {
            return;
        }
        var observer = new MutationObserver(function () {
            if (!document.getElementById('boot-loading')) {
                observer.disconnect();
                markReady();
            }
        });
        observer.observe(app, { childList: true, subtree: true });
    }

    function watchBlazorErrorUi() {
        var errorUi = document.getElementById('blazor-error-ui');
        if (!errorUi || typeof MutationObserver !== 'function') {
            return;
        }
        var observer = new MutationObserver(function () {
            if (state.ready) {
                observer.disconnect();
                return;
            }
            if (errorUi.style.display && errorUi.style.display !== 'none') {
                observer.disconnect();
                diagnose('blazorError');
            }
        });
        observer.observe(errorUi, { attributes: true, attributeFilter: ['style', 'class'] });
    }

    function startWatchdog() {
        var hint = document.getElementById('boot-hint');
        stopWatchdog();
        touch();
        state.watchdog = window.setInterval(function () {
            var progress = readProgress();
            if (progress !== state.progress) {
                state.progress = progress;
                touch();
            }
            if (hint && hint.hasAttribute('hidden') && now() - state.startedAt > SLOW_HINT_MS) {
                setHidden(hint, false);
            }
            if (document.hidden) {
                touch();
                return;
            }
            var limit = state.pending > 0 ? DOWNLOAD_TIMEOUT_MS : STALL_TIMEOUT_MS;
            if (now() - state.lastActivity > limit) {
                diagnose('timeout');
            }
        }, 1000);
    }

    function startBlazor() {
        state.started = true;
        if (typeof window.Blazor === 'undefined' || typeof window.Blazor.start !== 'function') {
            diagnose('bootScript');
            return;
        }
        try {
            var started = window.Blazor.start();
            if (isThenable(started)) {
                started.then(null, function (error) { diagnose('startRejected', error); });
            }
        } catch (error) {
            diagnose('startThrew', error);
        }
    }

    function tryAnyway() {
        removeErrorScreen();
        state.failed = false;
        state.cause = null;
        state.detail = '';
        record('boot', 'User chose to try anyway.');
        startWatchdog();
        startBlazor();
    }

    function start() {
        watchForFirstRender();
        watchBlazorErrorUi();

        if (window.location.protocol === 'file:') {
            fail('fileProtocol');
            return;
        }

        state.features = detectFeatures();
        if (!state.features.webAssembly) {
            fail('noWebAssembly');
            return;
        }

        var missing = missingRequirements(state.features);
        if (missing.length > 0) {
            record('boot', 'Missing browser features: ' + missing.join(', '));
            fail('unsupportedBrowser', 'Missing: ' + missing.join(', ') + '.', tryAnyway);
            return;
        }

        startWatchdog();
        startBlazor();
    }

    function status() {
        if (state.ready) {
            return 'ready';
        }
        if (state.failed) {
            return 'failed';
        }
        return state.diagnosing ? 'diagnosing' : 'loading';
    }

    captureConsole('error');
    captureConsole('warn');
    wrapFetch();

    window.addEventListener('error', function (event) {
        var target = event.target;
        if (target && target !== window && (target.src || target.href)) {
            var url = target.src || target.href;
            record('resource', 'Failed to load ' + url);
            if (!state.ready) {
                var entry = trackRequest(url, 'GET', 'element');
                entry.settled = true;
                entry.status = 0;
                entry.error = 'element failed to load';
            }
            return;
        }
        var where = event.filename ? ' (' + event.filename + ':' + event.lineno + ':' + event.colno + ')' : '';
        var stack = event.error && event.error.stack ? '\n' + event.error.stack : '';
        record('error', (event.message || 'Script error') + where + stack);
    }, true);

    window.addEventListener('unhandledrejection', function (event) {
        record('rejection', describe(event.reason));
    });

    document.addEventListener('visibilitychange', function () {
        if (!document.hidden) {
            touch();
        }
    });

    window.collabsBoot = {
        report: report,
        status: status,
        cause: function () {
            return state.cause;
        }
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start);
    } else {
        start();
    }
}());
