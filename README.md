# MMM-DailyHolidays

A MagicMirror² module that displays **today's and tomorrow's holidays** using
[Checkiday's public iCal feed](https://www.checkiday.com/updates.php#ical).
No account or API key is required.

Built as an alternative to [MMM-FunnyHolidays](https://github.com/mattileh/MMM-FunnyHolidays),
whose WebCal.fi data source is retired. This is an independent project, with credit
to the original module's author, Matti Lehtinen. It is not an official Checkiday module.

## Features

- Separate today and tomorrow lines, with holiday names rendered safely as text.
- Local calendar dates, including midnight and year rollover.
- Twelve-hour feed caching and shared in-flight requests.
- Automatic retries after outages; previously loaded data remains visible with a warning.
- Checkiday attribution and no API keys or tracking added by this module.

## Requirements

- MagicMirror² with Node.js **22 or later**. Tested with MagicMirror² 2.38.0.
- Internet access to `https://api.checkiday.com`.
- `node-ical` is installed as this module's own dependency.

**Feed usage:** Checkiday labels its public calendar feed **for personal use only**.
Contact Checkiday for other uses. This project's MIT license covers the code;
it does not grant rights to Checkiday's holiday data. Feed availability and the
range of dates offered are controlled by Checkiday. The iCal feed includes upcoming
dates; the RSS feed only supplies the current day.

## Installation

From your MagicMirror installation:

```sh
cd modules
git clone https://github.com/jasonmce/MMM-DailyHolidays.git
cd MMM-DailyHolidays
npm ci --omit=dev
```

Add this entry to the `modules` array in `config/config.js`, then restart MagicMirror:

```js
{
  module: "MMM-DailyHolidays",
  position: "top_left",
  config: {
    updateInterval: 60 * 60 * 1000,
    retryInterval: 5 * 60 * 1000
  }
},
```

The configuration properties are optional; the values shown are the defaults.
Place the entry after your calendar module to display it below that calendar.

## Configuration

| Option | Default | Meaning |
| --- | --- | --- |
| `updateInterval` | `3600000` | Display refresh interval in milliseconds. Successful feed downloads are cached for twelve hours. |
| `retryInterval` | `300000` | Retry interval in milliseconds after a failed request. |

The display requests its local timezone from Checkiday and refreshes at local
midnight even when the regular refresh interval has not elapsed. All-day dates
are preserved as calendar dates, not converted through UTC. Set the correct
system timezone on your mirror. A failed refresh retains the same day's previous
results with a warning; a date change clears the old results. An empty day shows
“No holidays listed,” while a failed initial request shows “Temporarily unavailable.”

## Migrating from MMM-FunnyHolidays

1. Install this module using the commands above.
2. Change `module: "MMM-FunnyHolidays"` to `module: "MMM-DailyHolidays"`.
3. Keep the same position and module order. Remove `showSourceLogo`; Checkiday
   attribution is always shown as a text link.
4. Restart MagicMirror. Keep the old module folder if you want a rollback copy;
   it is no longer loaded once its configuration entry is removed.

Do not install this module into a directory named `MMM-FunnyHolidays`.

## Updating

```sh
cd ~/MagicMirror/modules/MMM-DailyHolidays
git pull --ff-only
npm ci --omit=dev
```

Restart MagicMirror after updating. Adapt the path if your installation is elsewhere.

## Development

```sh
npm ci
npm run check
npm test
```

Tests use local fixtures and mocked requests; they do not call Checkiday.
They cover calendar parsing, year rollover, duplicate titles, caching, network
and malformed-feed failures, safe rendering, and preserving data during retries.

## Credits and license

MIT; see [LICENSE](LICENSE). Inspired by MMM-FunnyHolidays by Matti Lehtinen.
Holiday data is supplied by [Checkiday.com](https://www.checkiday.com/).
