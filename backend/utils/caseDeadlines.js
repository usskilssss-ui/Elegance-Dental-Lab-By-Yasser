/**
 * One definition of "when is this case due" and "is it late / stuck", shared by
 * the alerts endpoint, the operations report and the scheduled summary.
 */
const { cairoDateTimeToUtc, cairoParts } = require('./cairoTime');

const META = '__META__\n';
const STUCK_HOURS = 48;
/** Lab rule: a case still in the lab after this many working days (Friday off) is flagged. */
const LATE_WORKING_DAYS = 2;
const SOON_HOURS = 24;

const pad2 = (n) => String(n).padStart(2, '0');

/** 'YYYY-MM-DD' of tomorrow in Cairo (Friday → Saturday). */
function cairoTomorrowKey(now = new Date()) {
  const p = cairoParts(now);
  const t = new Date(Date.UTC(p.year, p.month - 1, p.day + 1));
  return `${t.getUTCFullYear()}-${pad2(t.getUTCMonth() + 1)}-${pad2(t.getUTCDate())}`;
}

function metaOf(doc) {
  const notes = String(doc?.notes || '');
  if (!notes.startsWith(META)) return {};
  try {
    return JSON.parse(notes.slice(META.length)) || {};
  } catch {
    return {};
  }
}

/**
 * Delivery deadline: the form's delivery date (+ time) in Cairo time.
 * A date with no time is due at 23:59 Cairo that day.
 */
function caseDueAt(doc) {
  const meta = metaOf(doc);
  if (meta.deliveryDate) {
    const at = cairoDateTimeToUtc(meta.deliveryDate, meta.deliveryTime || '23:59');
    if (at) return at;
  }
  // dueDate is NOT used: the client and print flow fill it with now+7d when no delivery
  // date was chosen (and re-slide it on every edit), so it is not a real promise to a doctor.
  return null;
}

/** Cairo calendar day of an instant as a UTC-midnight Date (for day arithmetic). */
function cairoDay(d) {
  const p = cairoParts(d);
  return new Date(Date.UTC(p.year, p.month - 1, p.day));
}

/**
 * Working days that passed since the case was received, Fridays not counted.
 * The day it came in does not count: received Sunday → Tuesday = 2; received Thursday → Sunday = 2.
 */
function workingDaysSince(start, now = new Date()) {
  const s = start ? new Date(start) : null;
  if (!s || Number.isNaN(s.getTime())) return null;
  const day = cairoDay(s);
  const end = cairoDay(now);
  let n = 0;
  for (let t = day.getTime() + 86400000; t <= end.getTime(); t += 86400000) {
    if (new Date(t).getUTCDay() !== 5) n += 1; // 5 = Friday
  }
  return n;
}

/** When the case entered its current stage (falls back to creation time). */
function stageEnteredAt(doc) {
  const ts = doc?.stageTimestamps || {};
  const raw = ts[doc?.currentStage] || doc?.updatedAt || doc?.createdAt;
  const d = raw ? new Date(raw) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

/**
 * Classify a case for alerts/reports. Exited cases return null.
 * Ready (completed) cases are "readyWaiting", never "overdue": the lab finished them.
 */
function classifyCase(doc, now = new Date()) {
  const stage = String(doc?.currentStage || '');
  if (stage === 'exited' || doc?.status === 'exited') return null;
  const due = caseDueAt(doc);
  const ready = stage === 'completed';
  const entered = stageEnteredAt(doc);
  const hoursInStage = entered ? Math.floor((now.getTime() - entered.getTime()) / 3600000) : null;
  const msLeft = due ? due.getTime() - now.getTime() : null;
  // "Due tomorrow": the delivery date is tomorrow's Cairo date (whatever the hour)
  const dueKey = due ? (() => { const p = cairoParts(due); return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`; })() : null;
  return {
    due,
    readyWaiting: ready,
    overdue: !ready && msLeft !== null && msLeft < 0,
    dueSoon: !ready && dueKey !== null && dueKey === cairoTomorrowKey(now),
    // "Still in the lab": received 2+ working days ago (Fridays off) and not ready / delivered yet
    stuck: !ready && (workingDaysSince(doc?.createdAt, now) ?? -1) >= LATE_WORKING_DAYS,
    workingDays: workingDaysSince(doc?.createdAt, now),
    hoursOverdue: msLeft !== null && msLeft < 0 ? Math.floor(-msLeft / 3600000) : 0,
    hoursInStage,
  };
}

module.exports = { caseDueAt, classifyCase, metaOf, cairoTomorrowKey, workingDaysSince, STUCK_HOURS, SOON_HOURS, LATE_WORKING_DAYS };
