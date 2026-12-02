using System.Globalization;
using System.Text.Json;

namespace CollabsKus.PlaywrightTests;

internal static class ExternalServiceStubs
{
   private const int PreviousMonthDays = 3;
   private const int MonthDays = 30;
   private const int NextMonthDays = 2;

   private static readonly string[] WeekdaysFull = ["आइतबार", "सोमबार", "मंगलबार", "बुधबार", "बिहिबार", "शुक्रबार", "शनिबार"];
   private static readonly string[] WeekdaysMini = ["आ", "सो", "मं", "बु", "बि", "शु", "श"];

   private static readonly JsonDocumentOptions SettingsOptions = new()
   {
      CommentHandling = JsonCommentHandling.Skip,
      AllowTrailingCommas = true
   };

   private static readonly Dictionary<string, string> CorsHeaders = new()
   {
      ["Access-Control-Allow-Origin"] = "*",
      ["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS",
      ["Access-Control-Allow-Headers"] = "*"
   };

   public static async Task InstallAsync(IBrowserContext context, string baseUrl)
   {
      using JsonDocument settings = await LoadSettingsAsync(baseUrl);
      JsonElement root = settings.RootElement;

      JsonElement api = root.GetProperty("CalendarApi");
      JsonElement logger = root.GetProperty("ApiLogger");
      TimeSpan utcOffset = TimeSpan.FromMinutes(root.GetProperty("Location").GetProperty("UtcOffsetMinutes").GetInt32());

      await RouteJsonAsync(context, api.GetProperty("TodayUrl").GetString(), () => CalendarJson(utcOffset));
      await RouteJsonAsync(context, api.GetProperty("TimeUrl").GetString(), () => TimeJson(utcOffset));
      await RouteJsonAsync(context, logger.GetProperty("NotesUrl").GetString(), () => "{}");
      await RouteJsonAsync(context, logger.GetProperty("VaultUrl").GetString(), () => "{}");
   }

   private static async Task<JsonDocument> LoadSettingsAsync(string baseUrl)
   {
      var settingsUri = new Uri(new Uri(baseUrl.TrimEnd('/') + "/"), "appsettings.json");
      using var httpClient = new HttpClient { Timeout = TimeSpan.FromSeconds(30) };
      await using Stream stream = await httpClient.GetStreamAsync(settingsUri);
      return await JsonDocument.ParseAsync(stream, SettingsOptions);
   }

   private static Task RouteJsonAsync(IBrowserContext context, string? url, Func<string> body)
   {
      if (string.IsNullOrWhiteSpace(url))
         return Task.CompletedTask;

      string endpoint = url;
      return context.RouteAsync(candidate => IsSameEndpoint(candidate, endpoint), route => FulfillAsync(route, body));
   }

   private static bool IsSameEndpoint(string candidate, string endpoint)
   {
      if (!candidate.StartsWith(endpoint, StringComparison.Ordinal))
         return false;

      return candidate.Length == endpoint.Length || candidate[endpoint.Length] is '?' or '#';
   }

   private static Task FulfillAsync(IRoute route, Func<string> body)
   {
      bool isPreflight = string.Equals(route.Request.Method, "OPTIONS", StringComparison.OrdinalIgnoreCase);
      return route.FulfillAsync(new RouteFulfillOptions
      {
         Status = isPreflight ? 204 : 200,
         Headers = CorsHeaders,
         ContentType = "application/json",
         Body = isPreflight ? string.Empty : body()
      });
   }

   private static string CalendarJson(TimeSpan utcOffset)
   {
      int dayOfMonth = Math.Min((DateTime.UtcNow + utcOffset).Day, MonthDays);
      int todayIndex = PreviousMonthDays + dayOfMonth - 1;
      var days = new List<object>();

      for (int i = 0; i < PreviousMonthDays; i++)
         days.Add(new { bs = $"{29 + i}", ad = $"{10 + i}", tag = "pre" });

      for (int i = 0; i < MonthDays; i++)
         days.Add(new { bs = $"{i + 1}", ad = $"{13 + i}", tag = PreviousMonthDays + i == todayIndex ? "today" : null });

      for (int i = 0; i < NextMonthDays; i++)
         days.Add(new { bs = $"{i + 1}", ad = $"{i + 1}", tag = "next" });

      return JsonSerializer.Serialize(new
      {
         message = "ok",
         res = new
         {
            name = "Baisakh",
            year = "2083",
            eng1 = "Apr",
            eng2 = "May",
            engYear = 2026,
            weeksNeFull = WeekdaysFull,
            weeksNeMini = WeekdaysMini,
            days
         }
      });
   }

   private static string TimeJson(TimeSpan utcOffset)
   {
      DateTime now = DateTime.UtcNow + utcOffset;
      int hour = now.Hour % 12 == 0 ? 12 : now.Hour % 12;
      return JsonSerializer.Serialize(new
      {
         hour = hour.ToString(CultureInfo.InvariantCulture),
         min = now.Minute.ToString(CultureInfo.InvariantCulture),
         sec = now.Second.ToString(CultureInfo.InvariantCulture),
         apOrPm = now.Hour < 12 ? "AM" : "PM",
         hourNE = string.Empty,
         minNE = string.Empty,
         secNE = string.Empty
      });
   }
}
