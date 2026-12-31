/* MIT License. MMM-DailyHolidays. Inspired by MMM-FunnyHolidays by Matti Lehtinen. */
const NodeHelper = require("node_helper");
const ical = require("node-ical");

const CALENDAR_URL = "https://api.checkiday.com/ical";
const CALENDAR_TIMEOUT_MS = 20000;
const CACHE_TTL_MS = 12 * 60 * 60 * 1000;

/**
 * Convert a JavaScript Date to the same YYYY-MM-DD key used by the frontend.
 * This keeps the server-side holiday map aligned with the UI cache.
 */
function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

module.exports = NodeHelper.create({
  start() {
    // Cache the latest all-day holiday map and track a single in-flight request per day.
    this.cache = null;
    this.pending = null;
  },

  async loadCalendar(timeZone, today) {
    const key = `${timeZone}:${today}`;
    // Reuse recent holiday data for up to 12 hours to avoid redundant network calls.
    if (this.cache?.key === key && Date.now() - this.cache.loaded < CACHE_TTL_MS) {
      return this.cache.days;
    }
    // If another request for the same date is already in flight, share that promise.
    if (this.pending?.key === key) return this.pending.promise;
    const promise = (async () => {
      const url = new URL(CALENDAR_URL);
      url.searchParams.set("tz", timeZone);
      const response = await fetch(url, {
        headers: {Accept: "text/calendar"},
        signal: AbortSignal.timeout(CALENDAR_TIMEOUT_MS)
      });
      if (!response.ok) throw new Error(`Checkiday HTTP ${response.status}`);
      const body = await response.text();
      if (!body.trimStart().startsWith("BEGIN:VCALENDAR")) throw new Error("Checkiday did not return a calendar");
      const events = await ical.async.parseICS(body);
      const days = {};
      for (const event of Object.values(events)) {
        if (event.type !== "VEVENT" || event.datetype !== "date" || !(event.start instanceof Date)) continue;
        // node-ical can represent VALUE=DATE in the server's local timezone, so keep the
        // date as-is instead of converting it to UTC and shifting the day.
        const key = dateKey(event.start);
        const title = typeof event.summary === "string" ? event.summary.trim() : "";
        if (!title) continue;
        if (!days[key]) days[key] = [];
        if (!days[key].includes(title)) days[key].push(title);
      }
      if (!Object.keys(days).length) throw new Error("Checkiday returned no all-day holidays");
      this.cache = {key, days, loaded: Date.now()};
      return days;
    })();
    this.pending = {key, promise};
    try {
      return await promise;
    } finally {
      if (this.pending?.promise === promise) this.pending = null;
    }
  },

  async socketNotificationReceived(notification, payload) {
    // The frontend asks for holiday names for a specific two-day window.
    if (notification !== "DAILY_HOLIDAYS_REQUEST") return;
    if (!payload || !Array.isArray(payload.dates) || payload.dates.length !== 2 ||
        !payload.dates.every(date => /^\d{4}-\d{2}-\d{2}$/.test(date))) return;
    try {
      const timeZone = payload.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
      new Intl.DateTimeFormat("en", {timeZone}); // Validate the timezone before using it in the API call.
      const days = await this.loadCalendar(timeZone, payload.dates[0]);
      const holidays = payload.dates.map(date => days[date] || []);
      this.sendSocketNotification("DAILY_HOLIDAYS_RESULT", {dates: payload.dates, holidays});
    } catch (error) {
      console.error(`[MMM-DailyHolidays] ${error.message}`);
      this.sendSocketNotification("DAILY_HOLIDAYS_RESULT", {dates: payload.dates, error: true});
    }
  }
});
