// Shift rota configuration - edit these directly if your rota/office
// dates ever change. There's no settings-UI for these since they're set
// once and essentially never touched, same as the old .env values they
// replace.
const config = {
  // Fixed Mon-Fri office hours before the shift rota begins.
  preShiftStart: '2026-09-01',
  preShiftEnd: '2026-09-12',
  preShiftStartHour: 9,
  preShiftEndHour: 17,

  // The GSOC 4-on/4-off rota. shiftBlockAnchor is the START DATE of a
  // confirmed work block (a date you know for certain was day 1 of an
  // on-block), and shiftBlockAnchorType is whether THAT block was day or
  // night shift. Day/night then alternates every 8-day cycle (4 on/4 off)
  // from that anchor, in both directions. shiftStartDate is the first day
  // you actually start working the rota (may be partway through the
  // anchor's block, e.g. if the block starts before your start date).
  shiftStartDate: '2026-09-13',
  shiftBlockAnchor: '2026-09-11',
  shiftBlockAnchorType: 'night',

  // The starting role rotates by one position every 4-on block (CS -> D
  // -> Ops -> CS -> ...), independent of the day/night alternation above.
  // roleCycleAnchorBlockStart is a block start date (one of the dates the
  // rota logic itself would compute as day 1 of a 4-on block - check
  // against the rota, don't just pick a date) that's known to be
  // roleCycleOrder[0]; every other block's role is worked out forwards/
  // backwards from there, in 4-day-block steps, wrapping through the
  // cycle. Change roleCycleOrder (or its length) here if the rotation
  // itself ever changes.
  roleCycleOrder: ['CS', 'D', 'Ops'],
  roleCycleAnchorBlockStart: '2026-12-24',

  // Seed values for the pay calculator - only used the very first time
  // the app runs on a given device (see localStore.js); after that, the
  // real values live in localStorage and are edited from the app itself
  // (Today tab for hourly rate, Settings tab for tax code).
  defaultHourlyRate: 19.95,
  defaultTaxCode: '1265L',
};
