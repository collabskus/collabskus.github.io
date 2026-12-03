namespace CollabsKus.PlaywrightTests;

public class StartupDiagnosticsTests
{
   private static readonly bool ShouldManageServer =
       string.IsNullOrEmpty(Environment.GetEnvironmentVariable("BASE_URL"));

   private static string BaseUrl =>
       Environment.GetEnvironmentVariable("BASE_URL") ?? TestServerManager.DefaultBaseUrl;

   private const int TimeoutMs = 60_000;

   private const string ExhaustAutomaticRetriesScript =
       "sessionStorage.setItem('collabskus:boot-retry', JSON.stringify({ count: 3, at: Date.now() }));";

   private const string ErrorPageHtml =
       "<!DOCTYPE html><html><body><h1>Service Unavailable</h1></body></html>";

   private static IPlaywright _playwright = null!;
   private static IBrowser _browser = null!;
   private static IBrowserContext _sharedContext = null!;

   private IPage _page = null!;

   [Before(Class)]
   public static async Task StartInfrastructure()
   {
      if (ShouldManageServer)
         await TestServerManager.AcquireAsync();

      _playwright = await Playwright.CreateAsync();
      _browser = await _playwright.Chromium.LaunchAsync(new BrowserTypeLaunchOptions { Headless = true });
      _sharedContext = await _browser.NewContextAsync(new BrowserNewContextOptions
      {
         Permissions = [],
         ServiceWorkers = ServiceWorkerPolicy.Block
      });
      await ExternalServiceStubs.InstallAsync(_sharedContext, BaseUrl);
   }

   [After(Class)]
   public static async Task StopInfrastructure()
   {
      await _sharedContext.CloseAsync();
      await _browser.CloseAsync();
      _playwright.Dispose();

      if (ShouldManageServer)
         await TestServerManager.ReleaseAsync();
   }

   [Before(Test)]
   public async Task SetupPage()
   {
      _page = await _sharedContext.NewPageAsync();
      _page.SetDefaultTimeout(TimeoutMs);
      await _page.AddInitScriptAsync(ExhaustAutomaticRetriesScript);
   }

   [After(Test)]
   public async Task TeardownPage()
   {
      await _page.CloseAsync();
   }

   [Test]
   public async Task NormalLoad_IsReadyWithoutErrorScreen()
   {
      await GotoAsync();
      await _page.Locator(".time-display").WaitForAsync(new LocatorWaitForOptions
      {
         State = WaitForSelectorState.Visible
      });

      await Assert.That(await _page.EvaluateAsync<string>("() => window.collabsBoot.status()")).IsEqualTo("ready");
      await Assert.That(await _page.Locator("#boot-error").CountAsync()).IsEqualTo(0);
   }

   [Test]
   public async Task RuntimeWasm503_IsReportedAsServerProblemNotOldBrowser()
   {
      await RespondWithStatusAsync("**/_framework/dotnet.native*.wasm", 503);

      await AssertCauseAsync("serverUnavailable");
      string? title = await _page.Locator("#boot-error .boot-error-title").TextContentAsync();

      await Assert.That(title!.Contains("too old", StringComparison.OrdinalIgnoreCase)).IsFalse();
   }

   [Test]
   public async Task LoaderScript503_IsReportedAsServerProblem()
   {
      await RespondWithStatusAsync("**/_framework/blazor.webassembly*.js", 503);

      await AssertCauseAsync("serverUnavailable");
   }

   [Test]
   public async Task RuntimeWasm404_IsReportedAsMissingFiles()
   {
      await RespondWithStatusAsync("**/_framework/dotnet.native*.wasm", 404);

      await AssertCauseAsync("missingFiles");
   }

   [Test]
   public async Task RuntimeWasmReplacedByWebPage_IsReportedAsUnexpectedContent()
   {
      await RespondWithStatusAsync("**/_framework/dotnet.native*.wasm", 200);

      await AssertCauseAsync("unexpectedContent");
   }

   [Test]
   public async Task MissingWasmFeatures_ShowsTooOldScreenWithTryAnyway()
   {
      await _page.AddInitScriptAsync("WebAssembly.validate = function () { return false; };");

      await AssertCauseAsync("unsupportedBrowser");
      int tryAnyway = await _page.Locator("#boot-error button", new PageLocatorOptions { HasText = "Try anyway" }).CountAsync();

      await Assert.That(tryAnyway).IsEqualTo(1);
   }

   [Test]
   public async Task MissingExnrefExceptionHandling_ShowsTooOldScreen()
   {
      await _page.AddInitScriptAsync("WebAssembly.Module = function () { throw new WebAssembly.CompileError('exnref is not supported'); };");

      await AssertCauseAsync("unsupportedBrowser");
      string? summary = await _page.Locator("#boot-error .boot-error-summary").TextContentAsync();

      await Assert.That(summary!.Contains("exception handling", StringComparison.Ordinal)).IsTrue();
   }

   [Test]
   public async Task OptionalDebugFile404_DoesNotDecideCause()
   {
      await RespondWithStatusAsync("**/_framework/*.pdb", 404);
      await RespondWithStatusAsync("**/_framework/dotnet.native*.wasm", 200);

      await AssertCauseAsync("unexpectedContent");
   }

   private Task GotoAsync() =>
      _page.GotoAsync(BaseUrl, new PageGotoOptions
      {
         WaitUntil = WaitUntilState.DOMContentLoaded,
         Timeout = TimeoutMs
      });

   private Task RespondWithStatusAsync(string pattern, int status) =>
      _page.RouteAsync(pattern, route => route.FulfillAsync(new RouteFulfillOptions
      {
         Status = status,
         ContentType = "text/html",
         Body = ErrorPageHtml
      }));

   private async Task<string> WaitForErrorScreenAsync()
   {
      await GotoAsync();
      var screen = _page.Locator("#boot-error");
      await screen.WaitForAsync(new LocatorWaitForOptions { State = WaitForSelectorState.Visible });
      return await screen.GetAttributeAsync("data-cause") ?? string.Empty;
   }

   private async Task AssertCauseAsync(string expected)
   {
      string cause = await WaitForErrorScreenAsync();
      if (!string.Equals(cause, expected, StringComparison.Ordinal))
      {
         string report = await _page.EvaluateAsync<string>("() => window.collabsBoot ? window.collabsBoot.report() : ''");
         throw new InvalidOperationException($"Expected startup cause \"{expected}\" but got \"{cause}\".{Environment.NewLine}{report}");
      }

      await Assert.That(cause).IsEqualTo(expected);
   }
}
