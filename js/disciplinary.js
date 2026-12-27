// Lateness/sickness tracker - depends on dateutils.js (dateKey,
// addMonths) and localStore.js (getDisciplinaryWindowStart/
// getAllIncidents). Three incidents within the current window triggers
// an overtime ban - see app.js for how that's surfaced in the UI (a
// warning only, never a hard block - see the note on that in the README).

const DISCIPLINARY_WINDOW_MONTHS = 3;
const OVERTIME_BAN_THRESHOLD = 3;

/**
 * The currently active window as plain 'YYYY-MM-DD' strings: starts at
 * the stored base windowStart and advances in fixed 3-month steps for
 * however many have already fully elapsed by `todayStr` - so a window
 * that closed while the app wasn't opened still rolls over correctly
 * next time it is, with nothing separate to persist for "did we already
 * reset". Editing the stored windowStart (a manual correction) just
 * moves which 3-month grid this walks forward from.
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
 * The tracker's full current state for the UI: which incidents fall in
 * the active window (date-string comparison, so no timezone edge cases),
 * the resulting count, and a band - 'ok' (0-1), 'warning' (2), or 'ban'
 * (OVERTIME_BAN_THRESHOLD or more) - overtimeBanned mirrors band==='ban'
 * as a plain boolean for callers that just need a yes/no.
 */
function getDisciplinaryStatus(todayStr = dateKey(new Date())) {
  const { start, end } = getCurrentDisciplinaryWindow(todayStr);
  const incidents = getAllIncidents()
    .filter((i) => i.date >= start && i.date < end)
    .sort((a, b) => a.date.localeCompare(b.date));
  const count = incidents.length;
  const band = count >= OVERTIME_BAN_THRESHOLD ? 'ban' : count >= 2 ? 'warning' : 'ok';
  return {
    windowStart: start,
    windowEnd: end,
    count,
    threshold: OVERTIME_BAN_THRESHOLD,
    band,
    overtimeBanned: band === 'ban',
    incidents,
  };
}
