// Date helpers. Every date in the app is an ISO text "YYYY-MM-DD" (no time zone, no Date objects passed around).

const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const pad = (n) => String(n).padStart(2, '0');

export function isValidYMD(y, m, d) {
  if (![y, m, d].every(Number.isInteger)) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** "YYYY-MM-DD" for a real calendar date, otherwise null. */
export function ymd(y, m, d) {
  return isValidYMD(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null;
}

export function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** A Google Sheets or Excel date serial (days since 30 Dec 1899) as an ISO date. */
export function serialToISO(n) {
  const dt = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
  return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function fromNumber(n) {
  if (!Number.isFinite(n)) return null;
  // 20220208 style: far larger than any date serial (the largest real serial is under 3 million).
  if (Number.isInteger(n) && n >= 10000000 && n <= 99991231) {
    return ymd(Math.floor(n / 10000), Math.floor(n / 100) % 100, n % 100);
  }
  // A date serial. 20000 (1954) to 80000 (2118) keeps small counts such as "6 profiles" from being read as dates.
  if (n >= 20000 && n <= 80000) return serialToISO(n);
  return null;
}

/**
 * Turns whatever a sheet cell holds into an ISO date, or null when it is blank or not a date:
 * 20220208 (number or text), a date serial such as 44600, "2022-04-03", "12/11/2026", "Fri 12/11/2026",
 * and Date objects. Anything else is null, never a guess.
 */
export function normalizeDate(value) {
  if (value == null) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : ymd(value.getFullYear(), value.getMonth() + 1, value.getDate());
  }
  if (typeof value === 'number') return fromNumber(value);
  let s = String(value).trim();
  if (!s) return null;
  s = s.replace(/^[A-Za-z]{3,9}\.?,?\s+(?=\d)/, ''); // "Fri 12/11/2026", "Friday, 12/11/2026"
  if (/^\d{8}$/.test(s)) return fromNumber(Number(s));
  if (/^\d{4,7}(\.\d+)?$/.test(s)) return fromNumber(Number(s));
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s].*)?$/.exec(s);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  if (m) return ymd(+m[3], +m[1], +m[2]);
  return null;
}

export function parseISO(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? [+m[1], +m[2], +m[3]] : null;
}

export function addDays(iso, n) {
  const [y, m, d] = parseISO(iso);
  const dt = new Date(Date.UTC(y, m - 1, d + n));
  return ymd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/** Whole calendar months, with the day cut back to the end of a shorter month (31 Mar minus 1 month is 28 Feb). */
export function addMonths(iso, n) {
  const [y, m, d] = parseISO(iso);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return ymd(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

export function diffDays(aISO, bISO) {
  const [ay, am, ad] = parseISO(aISO);
  const [by, bm, bd] = parseISO(bISO);
  return Math.round((Date.UTC(ay, am - 1, ad) - Date.UTC(by, bm - 1, bd)) / 86400000);
}

export function weekdayOf(iso) {
  const [y, m, d] = parseISO(iso);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

/** The first date on or after `iso` that falls on `weekday` (Sunday is 0). */
export function nextWeekday(iso, weekday) {
  return addDays(iso, (weekday - weekdayOf(iso) + 7) % 7);
}

/**
 * The Monday of the week being planned. Planning runs on Thursday for the following week (the live social media posts page
 * is updated on Friday for the Saturday roundup), so the week rolls over on Thursday: Thursday to Sunday give next Monday,
 * Monday to Wednesday give this Monday.
 */
export function planningMonday(iso) {
  const t = addDays(iso, 4);
  return addDays(t, -((weekdayOf(t) + 6) % 7));
}

/**
 * The date of a showcase that the G2G page should show on the day `today`. A showcase is available from the day before its post
 * day through the day after, for that same week (Tuesday's showcase: Monday, Tuesday, Wednesday). On the other days the page shows
 * the week being planned (planningMonday), so Thursday's planning of next week still works. `weekday` is Monday 1 to Friday 5.
 */
export function showcaseDate(today, weekday) {
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7));
  const post = addDays(monday, weekday - 1);
  if (today >= addDays(post, -1) && today <= addDays(post, 1)) return post;
  return addDays(planningMonday(today), weekday - 1);
}

/** "Thu 10 Dec 2026". */
export function formatDate(iso) {
  const p = parseISO(iso);
  if (!p) return '';
  return `${SHORT_DAYS[weekdayOf(iso)]} ${p[2]} ${SHORT_MONTHS[p[1] - 1]} ${p[0]}`;
}

/** "10 Dec 2026", for dates where the weekday is no help. */
export function formatShort(iso) {
  const p = parseISO(iso);
  return p ? `${p[2]} ${SHORT_MONTHS[p[1] - 1]} ${p[0]}` : '';
}

/** "7 to 13 Dec 2026" or "28 Dec 2026 to 3 Jan 2027". */
export function formatRange(startISO, endISO) {
  const a = parseISO(startISO);
  const b = parseISO(endISO);
  if (!a || !b) return '';
  if (startISO === endISO) return formatShort(startISO);
  if (a[0] === b[0] && a[1] === b[1]) return `${a[2]} to ${b[2]} ${SHORT_MONTHS[b[1] - 1]} ${b[0]}`;
  if (a[0] === b[0]) return `${a[2]} ${SHORT_MONTHS[a[1] - 1]} to ${b[2]} ${SHORT_MONTHS[b[1] - 1]} ${b[0]}`;
  return `${formatShort(startISO)} to ${formatShort(endISO)}`;
}

/** Today as an ISO date from the computer's own clock. */
export function todayISO(now = new Date()) {
  return ymd(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

function monthFromWord(word) {
  const w = word.toLowerCase();
  if (w.length < 3) return 0;
  const i = MONTH_NAMES.findIndex((name) => name.startsWith(w));
  return i + 1; // 0 when it is not a month
}

/**
 * Reads the "Week of Feature" cell in Abby's Coordinated Feature Schedule. The cell is typed by hand, so it comes in
 * several shapes: "2026 Dec 07-13", "2026 Nov 30-Dec 6", "2026 Dec 28-2027 Jan 3", "2027 Jan-18-24", "2027 Feb 10"
 * (one day) and "2027 April" (a month). Returns { start, end, precision } with precision "week", "day" or "month",
 * or null when no month and year can be found.
 */
export function parseWeekOfFeature(text) {
  if (text == null) return null;
  const years = [];
  const months = [];
  const days = [];
  const re = /(\d{4})|([A-Za-z]{3,})|(\d{1,2})/g;
  let m;
  while ((m = re.exec(String(text)))) {
    if (m[1]) years.push(Number(m[1]));
    else if (m[2]) {
      const mo = monthFromWord(m[2]);
      if (mo) months.push(mo);
    } else days.push(Number(m[3]));
  }
  if (!years.length || !months.length) return null;
  const y0 = years[0];
  const m0 = months[0];
  let start;
  let end;
  let precision;
  if (days.length === 0) {
    const em = months[months.length - 1];
    const ey = years[1] ?? (em < m0 ? y0 + 1 : y0);
    start = ymd(y0, m0, 1);
    end = ymd(ey, em, daysInMonth(ey, em));
    precision = 'month';
  } else if (days.length === 1) {
    start = end = ymd(y0, m0, days[0]);
    precision = 'day';
  } else {
    const em = months[1] ?? m0;
    const ey = years[1] ?? (em < m0 ? y0 + 1 : y0);
    start = ymd(y0, m0, days[0]);
    end = ymd(ey, em, days[1]);
    precision = 'week';
  }
  if (!start || !end || end < start) return null;
  return { start, end, precision };
}

export function inRange(iso, start, end) {
  return Boolean(iso && start && end && iso >= start && iso <= end);
}
