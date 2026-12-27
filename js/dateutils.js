// Shared constants/helpers used by more than one of the other plain
// scripts - defined once here (loaded first) rather than repeated, since
// a top-level `const`/`let` redeclared in a later classic script is a
// hard SyntaxError that breaks every script after it, not just a harmless
// shadow (unlike `function`, which silently tolerates it).

const DAY_MS = 24 * 60 * 60 * 1000;

function round2(n) {
  return Math.round(n * 100) / 100;
}

// Local (not UTC) 'YYYY-MM-DD' key - the single shared format every other
// module uses to key overrides/hours-overrides and to compare dates.
// Accepts a Date or anything new Date() accepts (an ISO string, etc).
function dateKey(date) {
  const d = date instanceof Date ? date : new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

// Adds `n` calendar months to `date`, clamping the day-of-month if the
// target month is shorter (e.g. 31 Jan + 1 month -> 28/29 Feb, not
// rolling over to 2/3 Mar). Used by the lateness/sickness tracker's
// rolling 3-month window.
function addMonths(date, n) {
  const d = new Date(date);
  const day = d.getDate();
  d.setDate(1); // avoid month-rollover surprises while adding months
  d.setMonth(d.getMonth() + n);
  const daysInTarget = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, daysInTarget));
  return d;
}
