// Lateness/sickness tracker - depends on dateutils.js (dateKey,
// addMonths) and localStore.js (getDisciplinaryWindowStart/
// getAllIncidents). Lateness and sickness are tracked separately, each
// against its own limit, but share one rolling window - see app.js for
// how a ban is surfaced in the UI (a warning only, never a hard block -
// see the note on that in the README).

const DISCIPLINARY_WINDOW_MONTHS = 12;
const LATE_THRESHOLD = 6;
const SICK_THRESHOLD = 3;

/**
 * The currently active window as plain 'YYYY-MM-DD' strings: starts at
 * the stored base windowStart and advances in fixed 12-month steps for
 * however many have already fully elapsed by `todayStr` - so a window
 * that closed while the app wasn't opened still rolls over correctly
 * next time it is, with nothing separate to persist for "did we already
 * reset". Editing the stored windowStart (a manual correction) just
 * moves which 12-month grid this walks forward from.
 */
function getCurrentDisciplinaryWindow(todayStr = dateKey(new Date())) {
  let start = getDisciplinaryWindowStart();
  let end = dateKey(addMonths(new Date(`${start}T00:00:00`), DISCIPLINARY_WINDOW_MONTHS));
  while (todayStr >= end) {
    start = end;
    end = dateKey(addMonths(new Date(`${start}T00:00:00`), DISCIPLINARY_WINDOW_MONTHS));
  }
  return { start, end };
}

/**
 * A band for one type's count against its own limit - 'ok' (anything
 * more than one below the limit), 'warning' (exactly one below it), or
 * 'ban' (at or over it). The same shape used to describe both lateness
 * (limit 6) and sickness (limit 3) below, since the rule is the same,
 * just the limit differs.
 */
function bandFor(count, threshold) {
  if (count >= threshold) return 'ban';
  if (count >= threshold - 1) return 'warning';
  return 'ok';
}

/**
 * The tracker's full current state for the UI: both counters (late
 * against LATE_THRESHOLD, sick against SICK_THRESHOLD) for whichever
 * incidents fall in the one active window they share (date-string
 * comparison, so no timezone edge cases), plus the combined incident
 * list for display. overtimeBanned is true the moment EITHER counter
 * reaches its own limit - either one on its own is a real ban.
 */
function getDisciplinaryStatus(todayStr = dateKey(new Date())) {
  const { start, end } = getCurrentDisciplinaryWindow(todayStr);
  const incidents = getAllIncidents()
    .filter((i) => i.date >= start && i.date < end)
    .sort((a, b) => a.date.localeCompare(b.date));

  const lateCount = incidents.filter((i) => i.type === 'late').length;
  const sickCount = incidents.filter((i) => i.type === 'sick').length;
  const late = { count: lateCount, threshold: LATE_THRESHOLD, band: bandFor(lateCount, LATE_THRESHOLD) };
  const sick = { count: sickCount, threshold: SICK_THRESHOLD, band: bandFor(sickCount, SICK_THRESHOLD) };

  return {
    windowStart: start,
    windowEnd: end,
    late,
    sick,
    overtimeBanned: late.band === 'ban' || sick.band === 'ban',
    incidents,
  };
}
