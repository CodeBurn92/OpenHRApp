const formatters = new Map<string, Intl.DateTimeFormat>();
const minuteMs = 60 * 1000;

interface LocalDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

function getLocalParts(date: Date, timeZone: string): LocalDateTimeParts {
  const values = Object.fromEntries(
    getFormatter(timeZone)
      .formatToParts(date)
      .filter(part => part.type !== 'literal')
      .map(part => [part.type, Number(part.value)]),
  );
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second,
  };
}

function asUtcMilliseconds(parts: LocalDateTimeParts): number {
  const date = new Date(0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  date.setUTCHours(parts.hour, parts.minute, parts.second, 0);
  return date.getTime();
}

function dateKey(parts: LocalDateTimeParts): string {
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

function timeInSeconds(parts: LocalDateTimeParts): number {
  return parts.hour * 3600 + parts.minute * 60 + parts.second;
}

export function getLocalDateYmd(date: Date, timeZone: string): string {
  return dateKey(getLocalParts(date, timeZone));
}

export function addCalendarDays(date: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) throw new RangeError(`Invalid calendar date: ${date}`);

  const [year, month, day] = match.slice(1).map(Number);
  const value = new Date(0);
  value.setUTCFullYear(year, month - 1, day);
  value.setUTCHours(0, 0, 0, 0);
  if (
    value.getUTCFullYear() !== year ||
    value.getUTCMonth() !== month - 1 ||
    value.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid calendar date: ${date}`);
  }

  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

export function localDateTimeToUtcIso(date: string, time: string, timeZone: string): string {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(time);
  if (!dateMatch || !timeMatch) {
    throw new RangeError(`Invalid local date or time: ${date} ${time}`);
  }

  const [year, month, day] = dateMatch.slice(1).map(Number);
  const [hour, minute, second = '0'] = timeMatch.slice(1);
  const target: LocalDateTimeParts = {
    year,
    month,
    day,
    hour: Number(hour),
    minute: Number(minute),
    second: Number(second),
  };
  if (
    target.hour > 23 ||
    target.minute > 59 ||
    target.second > 59 ||
    addCalendarDays(date, 0) !== date
  ) {
    throw new RangeError(`Invalid local date or time: ${date} ${time}`);
  }

  const targetAsUtc = asUtcMilliseconds(target);
  let candidate = targetAsUtc;
  getFormatter(timeZone);

  for (let attempt = 0; attempt < 4; attempt++) {
    const localParts = getLocalParts(new Date(candidate), timeZone);
    const correction = targetAsUtc - asUtcMilliseconds(localParts);
    if (correction === 0) return new Date(candidate).toISOString();
    candidate += correction;
  }

  // Some time zones skip midnight during a daylight-saving transition. In that
  // case use the first representable instant on the requested local date.
  const targetSeconds = timeInSeconds(target);
  const searchStart = candidate - 3 * 60 * minuteMs;
  for (let offset = 0; offset <= 6 * 60; offset++) {
    const instant = new Date(searchStart + offset * minuteMs);
    const localParts = getLocalParts(instant, timeZone);
    if (dateKey(localParts) === date && timeInSeconds(localParts) >= targetSeconds) {
      return instant.toISOString();
    }
  }

  throw new RangeError(`Could not resolve local date and time: ${date} ${time} ${timeZone}`);
}

export function getPastSessionCheckoutAtMidnight(
  sessionDate: string,
  today: string,
  timeZone: string,
): string | null {
  if (sessionDate >= today) return null;
  return localDateTimeToUtcIso(addCalendarDays(sessionDate, 1), '00:00:00', timeZone);
}
