// The few date calls the desktop's report screens use, on top of date-fns.
import { add, differenceInCalendarDays, endOfDay, endOfMonth, format, setHours, setMinutes, startOfDay, startOfMonth, startOfYear, sub } from 'date-fns';
import { parseDate } from '@/lib/customerAccount';

const PATTERN = { YYYY: 'yyyy', dddd: 'EEEE', ddd: 'EEE', DD: 'dd', D: 'd', A: 'a' };
const START = { day: startOfDay, month: startOfMonth, year: startOfYear };
const END = { day: endOfDay, month: endOfMonth };
/** "2026-12-23" is that day here in the shop, not midnight in London. */
const read = (v) => (v == null ? new Date() : v instanceof Date ? v : /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00`) : parseDate(v) || new Date(NaN));

export default function date(value) {
  const d = read(value);
  return {
    toDate: () => d,
    format: (f) => (Number.isNaN(d.getTime()) ? '—' : format(d, f.replace(/YYYY|dddd|ddd|DD|D|A/g, (k) => PATTERN[k]))),
    startOf: (u) => date(START[u](d)), endOf: (u) => date(END[u](d)),
    add: (n, u) => date(add(d, { [`${u}s`]: n })), subtract: (n, u) => date(sub(d, { [`${u}s`]: n })),
    hour: (h) => date(setHours(d, h)), minute: (m) => date(setMinutes(d, m)),
    diff: (other) => differenceInCalendarDays(d, other.toDate()),
    isValid: () => !Number.isNaN(d.getTime()),
    year: () => d.getFullYear(), toISOString: () => d.toISOString(),
  };
}
