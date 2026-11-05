/* MIT License. MMM-DailyHolidays. Inspired by MMM-FunnyHolidays by Matti Lehtinen. */
const NodeHelper = require("node_helper");
const ical = require("node-ical");

function dateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

module.exports = NodeHelper.create({
  start() {
    this.cache = null;
    this.pending = null;
  },

  async loadCalendar(timeZone, today) {
    const key = `${timeZone}:${today}`;
    if (this.cache?.key === key && Date.now() - this.cache.loaded < 12 * 60 * 60 * 1000) {
      return this.cache.days;
    }
    if (this.pending?.key === key) return this.pending.promise;
    const promise = (async () => {
      const url = new URL("https://api.checkiday.com/ical");
      url.searchParams.set("tz", timeZone);
      const response = await fetch(url, {signal: AbortSignal.timeout(20000)});
      if (!response.ok) throw new Error(`Checkiday HTTP ${response.status}`);
      const body = await response.text();
      if (!body.trimStart().startsWith("BEGIN:VCALENDAR")) throw new Error("Checkiday did not return a calendar");
      const events = await ical.async.parseICS(body);
      const days = {};
      for (const event of Object.values(events)) {
        if (event.type !== "VEVENT" || event.datetype !== "date" || !(event.start instanceof Date)) continue;
        // node-ical represents VALUE=DATE in the server's local timezone; do not convert to UTC.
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
    if (notification !== "DAILY_HOLIDAYS_REQUEST") return;
    if (!payload || !Array.isArray(payload.dates) || payload.dates.length !== 2 ||
        !payload.dates.every(date => /^\d{4}-\d{2}-\d{2}$/.test(date))) return;
    try {
      const timeZone = payload.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;
      new Intl.DateTimeFormat("en", {timeZone}); // Validate before using it in the feed URL.
      const days = await this.loadCalendar(timeZone, payload.dates[0]);
      const holidays = payload.dates.map(date => days[date] || []);
      this.sendSocketNotification("DAILY_HOLIDAYS_RESULT", {dates: payload.dates, holidays});
    } catch (error) {
      console.error(`[MMM-DailyHolidays] ${error.message}`);
      this.sendSocketNotification("DAILY_HOLIDAYS_RESULT", {dates: payload.dates, error: true});
    }
  }
});
