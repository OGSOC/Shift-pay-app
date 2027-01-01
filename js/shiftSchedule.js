// Shift rota computation - depends on config.js, dateutils.js,
// bankHolidays.js, and localStore.js (getOverride/getHoursOverride) -
// load all of those first.

const BLOCK_CYCLE_DAYS = 8; // 4 days on, 4 days off

function atMidnight(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function withTime(date, hours, minutes = 0) {
  const d = new Date(date);
  d.setHours(hours, minutes, 0, 0);
  return d;
}

function addDays(date, n) {
  return new Date(date.getTime() + n * DAY_MS);
}

function mod(n, m) {
  return ((n % m) + m) % m;
}

function isWeekday(date) {
  const day = date.getDay();
  return day >= 1 && day <= 5;
}

/**
 * A manually added overtime shift or a day blocked off as leave, keyed by
 * calendar date and stored via localStore.js - always takes priority over
 * the computed office/rota schedule for that date.
 */
function getOverrideShift(date) {
  const override = getOverride(dateKey(date));
  if (!override) return null;

  if (override.type === 'leave') {
    return { shiftType: 'leave', source: 'override' };
  }

  const day = atMidnight(date);
  if (override.shiftType === 'night') {
    const next = addDays(day, 1);
    return { shiftType: 'night', start: withTime(day, 19, 0), end: withTime(next, 7, 0), source: 'override' };
  }
  return { shiftType: 'day', start: withTime(day, 7, 0), end: withTime(day, 19, 0), source: 'override' };
}

/**
 * Fixed Mon-Fri office hours before the shift rota begins
 * (config.preShiftStart .. config.preShiftEnd, inclusive).
 */
function getPreShiftDay(date) {
  const day = atMidnight(date);
  const start = atMidnight(new Date(config.preShiftStart));
  const end = atMidnight(new Date(config.preShiftEnd));
  if (day < start || day > end) return null;
  if (!isWeekday(day)) return null;

  return {
    shiftType: 'office',
    start: withTime(day, config.preShiftStartHour, 0),
    end: withTime(day, config.preShiftEndHour, 0),
    source: 'preshift',
  };
}

/**
 * The GSOC rota repeats every 8 days (4 on, 4 off), with day/night
 * alternating on every on-block. Given any date, finds which 8-day cycle
 * it falls in relative to config.shiftBlockAnchor and, if it's within the
 * first 4 days of that cycle, returns the on-block's start date and
 * shift type (day/night).
 */
function getBlockForDate(date) {
  const day = atMidnight(date);
  const anchor = atMidnight(new Date(config.shiftBlockAnchor));

  const diffDays = Math.round((day - anchor) / DAY_MS);
  const cycleIndex = Math.floor(diffDays / BLOCK_CYCLE_DAYS);
  const dayInCycle = mod(diffDays, BLOCK_CYCLE_DAYS);

  if (dayInCycle > 3) return null; // off day

  const blockStart = addDays(anchor, cycleIndex * BLOCK_CYCLE_DAYS);
  const isAnchorType = mod(cycleIndex, 2) === 0;
  const shiftType = isAnchorType ? config.shiftBlockAnchorType : (config.shiftBlockAnchorType === 'night' ? 'day' : 'night');

  return { blockStart, shiftType };
}

/**
 * The starting role (CS / D / Ops / ...) for the 4-on block that starts
 * on `blockStart`, per config.roleCycleOrder - rotates by one position
 * every block, independent of the day/night alternation. Only ever
 * called with an actual rota block-start date (see getScheduledShiftForDate
 * below), so it has no notion of overtime or leave - those never advance
 * or otherwise affect this cycle.
 */
function getRoleForBlockStart(blockStart) {
  const anchor = atMidnight(new Date(config.roleCycleAnchorBlockStart));
  const diffDays = Math.round((atMidnight(blockStart) - anchor) / DAY_MS);
  const blockOffset = Math.round(diffDays / BLOCK_CYCLE_DAYS);
  const order = config.roleCycleOrder;
  return order[mod(blockOffset, order.length)];
}

/**
 * The office/day/night shift the rota alone would give for this date, as
 * if no manual override existed - an office day, a day shift, a night
 * shift, or null (off day / before the rota starts). Used both by
 * getShiftForDate (which layers any override on top) and, separately, by
 * getHoursForDate to work out what a day taken as annual leave would
 * otherwise have paid (leave is paid as a normal day, not as 0 hours).
 */
function getScheduledShiftForDate(date) {
  const day = atMidnight(date);

  const preShift = getPreShiftDay(day);
  if (preShift) return preShift;

  const shiftStart = atMidnight(new Date(config.shiftStartDate));
  if (day < shiftStart) return null; // before the rota starts, and not a pre-shift office day

  const block = getBlockForDate(day);
  if (!block) return null; // off day

  // The block the rota starts in may already be underway (e.g. the rota's
  // anchor block starts before your actual first shift day) - clamp the
  // "effective" first day of that block to shiftStartDate so day-count
  // labels reflect what you actually work, not the full nominal block.
  const effectiveBlockStart = block.blockStart < shiftStart ? shiftStart : block.blockStart;
  const onDayNumber = Math.round((day - effectiveBlockStart) / DAY_MS) + 1;

  // The starting role is a property of the block itself, not of each day
  // in it - only attached when `day` IS the block's first day, so the UI
  // can use its mere presence to decide whether to show the label at all.
  const role = onDayNumber === 1 ? getRoleForBlockStart(block.blockStart) : null;

  if (block.shiftType === 'night') {
    const next = addDays(day, 1);
    return {
      shiftType: 'night',
      onDayNumber,
      role,
      start: withTime(day, 19, 0),
      end: withTime(next, 7, 0),
      source: 'rota',
    };
  }

  return {
    shiftType: 'day',
    onDayNumber,
    role,
    start: withTime(day, 7, 0),
    end: withTime(day, 19, 0),
    source: 'rota',
  };
}

/**
 * Returns the shift instance (if any) that STARTS on the given calendar
 * date: a manual override (leave or an added overtime shift), an office
 * day, a day shift, a night shift, or null (day off / no rota data yet).
 */
function getShiftForDate(date) {
  const day = atMidnight(date);

  const override = getOverrideShift(day);
  if (override) return override;

  return getScheduledShiftForDate(day);
}

/**
 * Returns { date, onShift, isLeave, shift, bankHoliday } for `days`
 * consecutive calendar days starting `from`. A 'leave' override counts as
 * a day off (onShift is false) but is flagged separately so the UI can
 * label it as leave rather than a plain rota off-day. bankHoliday is the
 * England & Wales bank holiday name for that date, or null - independent
 * of onShift/isLeave, since a bank holiday can be worked, taken as leave,
 * or simply an off day like any other.
 */
function getScheduleWindow(days = 16, from = new Date()) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(atMidnight(from), i);
    const shift = getShiftForDate(date);
    const isLeave = shift?.shiftType === 'leave';
    const onShift = Boolean(shift) && !isLeave;
    out.push({ date, onShift, isLeave, shift: onShift ? shift : null, bankHoliday: getBankHolidayName(date) });
  }
  return out;
}

function getTodayStatus(from = new Date()) {
  const bankHoliday = getBankHolidayName(from);
  const shift = getShiftForDate(from);
  if (!shift) return { onShift: false, bankHoliday };
  if (shift.shiftType === 'leave') return { onShift: false, isLeave: true, bankHoliday };
  return { onShift: true, ...shift, bankHoliday };
}

/** Hours between two 'HH:mm' clock times, assuming an overnight span if end <= start. */
function hoursBetweenTimes(startStr, endStr) {
  const [sh, sm] = startStr.split(':').map(Number);
  const [eh, em] = endStr.split(':').map(Number);
  let startMin = sh * 60 + sm;
  let endMin = eh * 60 + em;
  if (endMin <= startMin) endMin += 24 * 60;
  return (endMin - startMin) / 60;
}

/**
 * Turns two 'HH:mm' clock times, anchored to `day`, into actual start/end
 * Date objects - assuming an overnight span (end rolls into the next
 * calendar day) if end <= start, the same rule hoursBetweenTimes uses.
 * Needed to work out which portion of an exact-times hours override
 * falls on a bank holiday, the same way a computed night shift's own
 * start/end already can (see splitBankHolidayHours below).
 */
function timesToRange(day, startStr, endStr) {
  const [sh, sm] = startStr.split(':').map(Number);
  const [eh, em] = endStr.split(':').map(Number);
  const start = withTime(day, sh, sm);
  let end = withTime(day, eh, em);
  if (end <= start) end = addDays(end, 1);
  return { start, end };
}

/**
 * How many of the hours in [start, end) actually fall on a UK bank
 * holiday, split by calendar day - not just whether the shift STARTS on
 * one. A night shift spans two calendar dates, and only the hours that
 * occur on whichever of those two is the bank holiday are paid at double
 * rate (see payCalc.js): e.g. a night shift starting on an ordinary day
 * and running past midnight into a bank holiday only owes double rate
 * for the hours after midnight, not the whole shift - and the reverse,
 * a night shift STARTING on a bank holiday, only owes it for the hours
 * before midnight, not the hours that have by then rolled into the next,
 * ordinary day. Walks in day-sized steps so it handles a span of any
 * length, though in practice a shift here is at most ~13h and crosses at
 * most one midnight.
 */
function splitBankHolidayHours(start, end) {
  let bankHolidayHours = 0;
  let cursor = new Date(start);
  while (cursor < end) {
    const dayStart = atMidnight(cursor);
    const nextMidnight = addDays(dayStart, 1);
    const segmentEnd = nextMidnight < end ? nextMidnight : end;
    const segmentHours = (segmentEnd.getTime() - cursor.getTime()) / 3600000;
    if (getBankHolidayName(dayStart)) {
      bankHolidayHours += segmentHours;
    }
    cursor = segmentEnd;
  }
  return bankHolidayHours;
}

/**
 * Working hours for one date, for the pay calculator: computed from the
 * scheduled shift (office/day/night/overtime) by default, or from a
 * manual hours override if one is set for that date (either exact clock
 * times or a flat total).
 *
 * A day marked as leave is paid as a normal day, not as 0 hours: full pay
 * for whatever the rota would otherwise have scheduled that day (office
 * hours, a day shift, or a night shift), via getScheduledShiftForDate -
 * an off day in the rota still pays 0, since there's no "normal day" to
 * be paid for. An hours override still takes priority over that, so a
 * partial/half day of leave can still be logged manually.
 *
 * bankHoliday is the England & Wales bank holiday name for THIS calendar
 * date specifically, or null - shown in the UI, but NOT what pay uses
 * for a night shift (see bankHolidayHours below), since a night shift's
 * actual hours can span into a different calendar date than the one
 * it's keyed under.
 *
 * bankHolidayHours is how many of effectiveHours are actually paid at
 * double rate (payCalc.js) - leave never earns it, an exact-times hours
 * override is split the same way a computed shift's own start/end is
 * (see splitBankHolidayHours), and a flat total-hours override - with no
 * times recorded to split by - falls back to this calendar date's own
 * bank-holiday status applied to the whole total, same as before this
 * distinction existed.
 */
function getHoursForDate(date) {
  const day = atMidnight(date);
  const shift = getShiftForDate(day);
  const isLeave = shift?.shiftType === 'leave';

  let computedHours;
  if (isLeave) {
    const scheduled = getScheduledShiftForDate(day);
    computedHours = scheduled ? (scheduled.end.getTime() - scheduled.start.getTime()) / 3600000 : 0;
  } else {
    computedHours = shift ? (shift.end.getTime() - shift.start.getTime()) / 3600000 : 0;
  }

  const override = getHoursOverride(dateKey(day));
  const overrideHours = override
    ? (override.mode === 'total' ? override.hours : hoursBetweenTimes(override.start, override.end))
    : null;

  const effectiveHours = overrideHours != null ? overrideHours : computedHours;

  let bankHolidayHours;
  if (isLeave) {
    bankHolidayHours = 0;
  } else if (override?.mode === 'times') {
    const range = timesToRange(day, override.start, override.end);
    bankHolidayHours = splitBankHolidayHours(range.start, range.end);
  } else if (override?.mode === 'total') {
    bankHolidayHours = getBankHolidayName(day) ? overrideHours : 0;
  } else if (shift) {
    bankHolidayHours = splitBankHolidayHours(shift.start, shift.end);
  } else {
    bankHolidayHours = 0;
  }

  return {
    date: day,
    shift,
    isLeave,
    computedHours,
    override,
    overrideHours,
    effectiveHours,
    bankHolidayHours,
    bankHoliday: getBankHolidayName(day),
  };
}

/**
 * Full picture for one date - computed shift (or leave/off), computed
 * hours, and any active hours override - what the day-edit sheet needs to
 * show current state before you change anything. Mirrors what used to be
 * the server's GET /api/shift/day/:date response shape.
 */
function getDayInfo(dateStr) {
  const date = new Date(`${dateStr}T00:00:00`);
  const info = getHoursForDate(date);
  return {
    date: dateStr,
    onShift: Boolean(info.shift) && !info.isLeave,
    isLeave: info.isLeave,
    shiftType: info.shift?.shiftType ?? null,
    shiftSource: info.shift?.source ?? null,
    start: info.shift?.start ?? null,
    end: info.shift?.end ?? null,
    computedHours: round2(info.computedHours),
    hoursOverride: info.override,
    effectiveHours: round2(info.effectiveHours),
    bankHoliday: info.bankHoliday,
    bankHolidayHours: round2(info.bankHolidayHours),
  };
}
