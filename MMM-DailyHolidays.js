/* MIT License. MMM-DailyHolidays. Inspired by MMM-FunnyHolidays by Matti Lehtinen. */
Module.register("MMM-DailyHolidays", {
  defaults: {updateInterval: 60 * 60 * 1000, retryInterval: 5 * 60 * 1000},

  start() {
    this.holidays = null;
    this.dates = [];
    this.failed = false;
  },

  dateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  },

  requestHolidays() {
    clearTimeout(this.timer);
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dates = [this.dateKey(today), this.dateKey(tomorrow)];
    if (dates[0] !== this.dates[0]) this.holidays = null;
    this.dates = dates;
    this.sendSocketNotification("DAILY_HOLIDAYS_REQUEST", {
      dates, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
    });
    // Also retry if the helper never responds.
    this.schedule(this.config.retryInterval);
  },

  schedule(interval) {
    clearTimeout(this.timer);
    const midnight = new Date();
    midnight.setDate(midnight.getDate() + 1);
    midnight.setHours(0, 0, 1, 0);
    const delay = Math.min(Math.max(1000, interval), midnight.getTime() - Date.now());
    this.timer = setTimeout(() => this.requestHolidays(), delay);
  },

  notificationReceived(notification) {
    if (notification === "DOM_OBJECTS_CREATED") this.requestHolidays();
  },

  socketNotificationReceived(notification, payload) {
    if (notification !== "DAILY_HOLIDAYS_RESULT" || !payload ||
        JSON.stringify(payload.dates) !== JSON.stringify(this.dates)) return;
    this.failed = Boolean(payload.error);
    if (!this.failed) this.holidays = payload.holidays;
    this.updateDom();
    this.schedule(this.failed ? this.config.retryInterval : this.config.updateInterval);
  },

  suspend() { clearTimeout(this.timer); },
  resume() { this.requestHolidays(); },

  getDom() {
    const wrapper = document.createElement("div");
    wrapper.style.maxWidth = "400px";
    wrapper.style.whiteSpace = "normal";
    ["TODAY", "TOMORROW"].forEach((label, index) => {
      const line = document.createElement("div");
      line.className = index === 0 ? "small bright" : "xsmall dimmed";
      const titles = this.holidays?.[index];
      const text = titles ? (titles.length ? titles.join(", ") : "No holidays listed") :
        (this.failed ? "Temporarily unavailable" : "Loading…");
      line.textContent = `${this.translate(label)}: ${text}`;
      wrapper.appendChild(line);
    });
    const source = document.createElement("div");
    source.className = "xsmall dimmed";
    const link = document.createElement("a");
    link.href = "https://www.checkiday.com/";
    link.textContent = "Checkiday.com";
    source.appendChild(link);
    if (this.failed) {
      const status = document.createElement("span");
      status.textContent = this.holidays ? " · Last update unavailable; retrying" : " · Retrying";
      source.appendChild(status);
    }
    wrapper.appendChild(source);
    return wrapper;
  }
});
