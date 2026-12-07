import test from 'node:test';
import assert from 'node:assert/strict';

import {
  aggregateMonthlyMetrics,
  buildCsv,
  calculateDailyMetrics,
  computeLateNightMinutes,
  escapeCsvCell,
  escapeHtml,
  formatMinutes,
  haversineMeters,
  roundPunchMinute,
  sanitizeAvatarUrl,
  stripDangerousKeys,
} from '../src/js/calc.js';
import { decodeJwtPayload, validateGoogleIdTokenClaims } from '../src/js/auth.js';
import { TRANSLATIONS } from '../src/js/i18n.js';
import { applyApprovedRequest, createSeedState, validateImportedState } from '../src/js/store.js';

const STD_PATTERN = {
  id: 'std',
  start: '09:00',
  end: '18:00',
  breakMinutes: 60,
  isOff: false,
  isStatutoryHoliday: false,
  isFlex: false,
};

const FLEX_PATTERN = {
  id: 'flex',
  start: '10:00',
  end: '19:00',
  breakMinutes: 60,
  isFlex: true,
  coreStart: '11:00',
  coreEnd: '15:00',
  isOff: false,
  isStatutoryHoliday: false,
};

const HOL_PATTERN = {
  id: 'hol',
  isOff: true,
  isStatutoryHoliday: true,
};

test('Standard 8-hour shift calculation with 60m break', () => {
  const m = calculateDailyMetrics(
    '2026-12-01',
    { clockIn: '09:00', clockOut: '18:00', breaks: [{ start: '12:00', end: '13:00' }] },
    STD_PATTERN,
    { hourlyWage: 3000 },
    '2026-12-07'
  );
  assert.equal(m.netWorkMinutes, 480);
  assert.equal(m.regularMinutes, 480);
  assert.equal(m.overtimeMinutes, 0);
  assert.equal(m.lateNightMinutes, 0);
  assert.equal(m.errors.length, 0);
  assert.equal(m.warnings.length, 0);
  assert.equal(m.laborCost, 24000);
});

test('Overtime + late-night shift (09:00 -> 23:00 with 60m lunch)', () => {
  const m = calculateDailyMetrics(
    '2026-12-02',
    { clockIn: '09:00', clockOut: '23:00', breaks: [{ start: '12:00', end: '13:00' }] },
    STD_PATTERN,
    { hourlyWage: 2000 },
    '2026-12-07'
  );
  assert.equal(m.netWorkMinutes, 780); // 13h
  assert.equal(m.regularMinutes, 480); // 8h
  assert.equal(m.overtimeMinutes, 300); // 5h
  assert.equal(m.lateNightMinutes, 60); // 22:00-23:00
  // 8*2000 + 5*2000*1.25 + 1*2000*0.25 = 16000 + 12500 + 500 = 29000
  assert.equal(m.laborCost, 29000);
});

test('Overnight shift wrap-around (22:00 -> 07:00 with midnight-crossing break 23:30 -> 00:30)', () => {
  const m = calculateDailyMetrics(
    '2026-12-03',
    { clockIn: '22:00', clockOut: '07:00', breaks: [{ start: '23:30', end: '00:30' }] },
    { id: 'night', start: '22:00', end: '07:00', breakMinutes: 60, isOff: false },
    { hourlyWage: 2000 },
    '2026-12-07'
  );
  assert.equal(m.grossMinutes, 540); // 9h
  assert.equal(m.breakMinutes, 60);
  assert.equal(m.netWorkMinutes, 480); // 8h
  // Late night 22:00-05:00 = 7h (420m) minus 60m break inside late-night = 360m (6h)
  assert.equal(m.lateNightMinutes, 360);
  assert.equal(m.overtimeMinutes, 0);
});

test('Overlapping breaks are merged instead of double-subtracted', () => {
  const m = calculateDailyMetrics(
    '2026-12-04',
    {
      clockIn: '09:00',
      clockOut: '18:00',
      breaks: [
        { start: '12:00', end: '13:00' },
        { start: '12:30', end: '13:15' },
      ],
    },
    STD_PATTERN,
    {},
    '2026-12-07'
  );
  assert.equal(m.breakMinutes, 75);
  assert.equal(m.netWorkMinutes, 465);
});

test('Statutory break compliance warnings (Labor Standards Act Art. 34)', () => {
  const short45 = calculateDailyMetrics(
    '2026-12-01',
    { clockIn: '09:00', clockOut: '16:00', breaks: [{ start: '12:00', end: '12:30' }] },
    STD_PATTERN,
    {},
    '2026-12-07'
  );
  assert.ok(short45.warnings.includes('break_short_45'));

  const short60 = calculateDailyMetrics(
    '2026-12-01',
    { clockIn: '09:00', clockOut: '18:30', breaks: [{ start: '12:00', end: '12:45' }] },
    STD_PATTERN,
    {},
    '2026-12-07'
  );
  assert.ok(short60.warnings.includes('break_short_60'));
});

test('Statutory holiday pay rate (+35%) on Sunday', () => {
  const m = calculateDailyMetrics(
    '2026-12-06',
    { clockIn: '10:00', clockOut: '15:00', breaks: [] },
    HOL_PATTERN,
    { hourlyWage: 2000 },
    '2026-12-07'
  );
  assert.equal(m.statutoryHolidayMinutes, 300);
  assert.equal(m.laborCost, Math.round(5 * 2000 * 1.35));
});

test('Flextime core-time late & early-leave checks', () => {
  const ok = calculateDailyMetrics(
    '2026-12-01',
    { clockIn: '10:45', clockOut: '16:00', breaks: [{ start: '12:00', end: '13:00' }] },
    FLEX_PATTERN,
    {},
    '2026-12-07'
  );
  assert.equal(ok.lateMinutes, 0);
  assert.equal(ok.earlyLeaveMinutes, 0);

  const late = calculateDailyMetrics(
    '2026-12-01',
    { clockIn: '11:20', clockOut: '14:40', breaks: [] },
    FLEX_PATTERN,
    {},
    '2026-12-07'
  );
  assert.equal(late.lateMinutes, 20);
  assert.equal(late.earlyLeaveMinutes, 20);
});

test('Missing clock-out triggers error on past day, working status on today', () => {
  const past = calculateDailyMetrics('2026-12-04', { clockIn: '09:00' }, STD_PATTERN, {}, '2026-12-07');
  assert.equal(past.status, 'error');
  assert.ok(past.errors.includes('missing_clock_out'));

  const today = calculateDailyMetrics('2026-12-07', { clockIn: '09:00' }, STD_PATTERN, {}, '2026-12-07');
  assert.equal(today.status, 'working');
  assert.equal(today.errors.length, 0);
});

test('Punch rounding modes', () => {
  assert.equal(roundPunchMinute(547, 15, 'in', 'none'), 547);
  assert.equal(roundPunchMinute(547, 15, 'in', 'employee-favor'), 540);
  assert.equal(roundPunchMinute(1082, 15, 'out', 'employee-favor'), 1095);
  assert.equal(roundPunchMinute(548, 15, 'in', 'nearest'), 555);
});

test('Late-night overlap early morning (01:00 -> 06:00)', () => {
  assert.equal(computeLateNightMinutes(60, 360, []), 240); // 01:00-05:00 = 4h
});

test('Consecutive work days aggregation', () => {
  const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04'].map((dk) =>
    calculateDailyMetrics(dk, { clockIn: '09:00', clockOut: '18:00', breaks: [{ start: '12:00', end: '13:00' }] }, STD_PATTERN, {}, '2026-12-07')
  );
  const agg = aggregateMonthlyMetrics(days);
  assert.equal(agg.maxConsecutiveWorkDays, 4);
  assert.equal(agg.totalWorkMinutes, 1920);
});

test('OWASP CSV formula injection protection & UTF-8 BOM', () => {
  assert.equal(escapeCsvCell('=CMD()'), "'=CMD()");
  assert.equal(escapeCsvCell('+1+1'), "'+1+1");
  assert.equal(escapeCsvCell('-2+3'), "'-2+3");
  assert.equal(escapeCsvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(escapeCsvCell('  =1'), "'  =1");
  assert.equal(escapeCsvCell('\t=1'), `"'	=1"`);
  assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');
  const csv = buildCsv(['name', 'note'], [['田中', '=HYPERLINK("http://evil")']]);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes("'=HYPERLINK"));
});

test('XSS escapeHtml & sanitizeAvatarUrl & prototype pollution guard', () => {
  assert.equal(escapeHtml('<img src=x onerror="alert(1)">'), '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
  assert.equal(sanitizeAvatarUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeAvatarUrl('data:image/svg+xml;base64,PHN2Zz4='), '');
  assert.equal(sanitizeAvatarUrl('http://insecure.example/a.png'), '');
  assert.equal(sanitizeAvatarUrl('https://lh3.googleusercontent.com/a/photo'), 'https://lh3.googleusercontent.com/a/photo');

  const evil = JSON.parse('{"__proto__":{"polluted":true},"records":{"2026-12-01":{"note":"ok"}}}');
  const cleaned = stripDangerousKeys(evil);
  assert.equal(Object.prototype.hasOwnProperty.call(cleaned, '__proto__'), false);
  assert.equal(({}).polluted, undefined);

  assert.equal(validateImportedState('not-json'), null);
  assert.equal(validateImportedState('[]'), null);
});

test('Google JWT UTF-8 decoding (CJK & Vietnamese) & claims verification', () => {
  const payload = {
    iss: 'https://accounts.google.com',
    aud: 'test-client-id',
    sub: '1082938471928374',
    name: '田中 陽介 / Nguyễn Văn A',
    email: 'test@example.com',
    exp: 2000000000,
    nbf: 1700000000,
  };
  const b64url = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const fakeJwt = `eyJhbGciOiJSUzI1NiJ9.${b64url}.sig`;
  const decoded = decodeJwtPayload(fakeJwt);
  assert.equal(decoded.name, '田中 陽介 / Nguyễn Văn A');
  assert.equal(validateGoogleIdTokenClaims(decoded, 'test-client-id', 1800000000), true);
  assert.equal(validateGoogleIdTokenClaims(decoded, 'wrong-client', 1800000000), false);
  assert.equal(validateGoogleIdTokenClaims(decoded, 'test-client-id', 2100000000), false);
  assert.equal(validateGoogleIdTokenClaims({ ...decoded, iss: 'https://evil.example' }, 'test-client-id', 1800000000), false);
});

test('Approving punch correction and leave request mutates timecard & leave balances', () => {
  const state = createSeedState(new Date(2026, 11, 7));
  const ok = applyApprovedRequest(state, {
    isMine: true,
    type: 'punch_correction',
    date: '2026-12-04',
    payload: { clockIn: '08:50', clockOut: '18:30', manualBreakMinutes: 60 },
    reason: 'Forgot clock-out',
  });
  assert.equal(ok, true);
  assert.equal(state.records['2026-12-04'].clockOut, '18:30');
  assert.equal(state.records['2026-12-04'].confirmed, true);
});

test('Haversine geofence distance and formatMinutes', () => {
  assert.equal(haversineMeters(35.681236, 139.767125, 35.681236, 139.767125), 0);
  const d = haversineMeters(35.681236, 139.767125, 35.682236, 139.767125);
  assert.ok(d > 90 && d < 130);
  assert.equal(formatMinutes(-45), '-0:45');
  assert.equal(formatMinutes(125, true), '+2:05');
});

test('All 5 languages have complete key parity with Japanese baseline', () => {
  function flattenKeys(obj, prefix = '') {
    const out = [];
    for (const [k, v] of Object.entries(obj)) {
      const p = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        out.push(...flattenKeys(v, p));
      } else {
        out.push(p);
      }
    }
    return out;
  }
  const baseKeys = flattenKeys(TRANSLATIONS.ja);
  for (const lang of ['en', 'zh', 'ko', 'vi']) {
    const keys = new Set(flattenKeys(TRANSLATIONS[lang]));
    for (const bk of baseKeys) {
      assert.ok(keys.has(bk), `Missing i18n key "${bk}" in language "${lang}"`);
    }
  }
});

// --- Adversarial Review Regression Tests ---
import { computeAutoBreakMinutes, sanitizeFilenamePart } from '../src/js/calc.js';
import { computePaidLeaveSummary } from '../src/js/store.js';

test('[C1/C2] Malicious JSON import cannot inject XSS strings or brick app with null elements / deep nesting', () => {
  const malicious = JSON.stringify({
    patterns: [
      { id: 'evil', name: 'Bad', breakMinutes: '<img src=x onerror=alert(1)>' },
      null,
      { id: 123 },
    ],
    leaveBalance: {
      compDays: '<svg onload=alert(1)>',
      expiringDays: 'Infinity',
      hourlyUsed: '<b>99</b>',
    },
    team: [null, 'bad', { name: 'Alice' }],
    requests: [null, { type: 'bad' }],
    records: {
      '2026-12-01': { clockIn: '09:00', logs: [null, { type: 'toString' }] },
      'not-a-date': { clockIn: '09:00' },
    },
    schedules: {},
    settings: { officeLat: 999, officeLng: -999, hourlyWage: 'Infinity' },
  });
  assert.equal(validateImportedState(JSON.stringify({ schedules: ['not-an-object'] })), null);
  const res = validateImportedState(malicious);
  assert.ok(res);
  assert.equal(typeof res.patterns[0].breakMinutes, 'number');
  assert.equal(res.patterns[0].breakMinutes, 0);
  assert.equal(typeof res.leaveBalance.compDays, 'number');
  assert.equal(typeof res.leaveBalance.hourlyUsed, 'number');
  assert.equal(res.team.length, 1);
  assert.equal(res.requests.length, 0);
  assert.equal(res.records['not-a-date'], undefined);
  assert.equal(res.records['2026-12-01'].logs.length, 0);
  assert.equal(res.settings.officeLat, 90);
  assert.equal(res.settings.officeLng, -180);

  // Patterns array where all entries are invalid falls back to defaults (never empty)
  const emptyPat = validateImportedState(JSON.stringify({ patterns: [{ id: 123 }] }));
  assert.ok(emptyPat.patterns.length >= 3);

  // Deep nesting (>12) rejected rather than returning raw unsanitized subtree
  let deep = { __proto__: { polluted: true } };
  for (let i = 0; i < 16; i++) deep = { a: deep };
  assert.equal(validateImportedState(JSON.stringify(deep)), null);
});

test('[H4] computeAutoBreakMinutes & autoBreakDeduction handle exact 09:00-18:00 and 361..405m with zero warnings', () => {
  assert.equal(computeAutoBreakMinutes(360), 0);
  assert.equal(computeAutoBreakMinutes(400), 40);
  assert.equal(computeAutoBreakMinutes(406), 45);
  assert.equal(computeAutoBreakMinutes(525), 45);
  assert.equal(computeAutoBreakMinutes(530), 50);
  assert.equal(computeAutoBreakMinutes(540), 60);
  assert.equal(computeAutoBreakMinutes(600), 60);

  const exact9h = calculateDailyMetrics(
    '2026-12-01',
    { clockIn: '09:00', clockOut: '18:00', breaks: [] },
    STD_PATTERN,
    { autoBreakDeduction: true },
    '2026-12-07'
  );
  assert.equal(exact9h.breakMinutes, 60);
  assert.equal(exact9h.netWorkMinutes, 480);
  assert.equal(exact9h.overtimeMinutes, 0);
  assert.equal(exact9h.warnings.length, 0);

  const sixForty = calculateDailyMetrics(
    '2026-12-01',
    { clockIn: '09:00', clockOut: '15:40', breaks: [] },
    STD_PATTERN,
    { autoBreakDeduction: true },
    '2026-12-07'
  );
  assert.equal(sixForty.breakMinutes, 40);
  assert.equal(sixForty.netWorkMinutes, 360);
  assert.equal(sixForty.warnings.length, 0);
});

test('[H5] Pure late-night manual break capped accurately & punch correction clears stale open_break', () => {
  const nightManual = calculateDailyMetrics(
    '2026-12-03',
    { clockIn: '22:00', clockOut: '05:00', manualBreakMinutes: 60, breaks: [] },
    STD_PATTERN,
    {},
    '2026-12-07'
  );
  assert.equal(nightManual.netWorkMinutes, 360);
  assert.equal(nightManual.lateNightMinutes, 360);

  const state = createSeedState(new Date(2026, 11, 7));
  state.records['2026-12-04'] = { clockIn: '09:00', clockOut: '', breaks: [{ start: '12:00', end: '' }], logs: [] };
  const applied = applyApprovedRequest(state, {
    isMine: true,
    type: 'punch_correction',
    date: '2026-12-04',
    payload: { clockIn: '09:00', clockOut: '18:00', manualBreakMinutes: 60 },
    reason: 'Fix unclosed break',
  });
  assert.equal(applied, true);
  assert.equal(state.records['2026-12-04'].breaks.length, 0);
  const after = calculateDailyMetrics('2026-12-04', state.records['2026-12-04'], STD_PATTERN, {}, '2026-12-07');
  assert.equal(after.errors.length, 0);
});

test('[H7] applyApprovedRequest respects closedMonths, blocks double-apply, and reconciles leave balances', () => {
  const state = createSeedState(new Date(2026, 11, 7));
  // 2026-11 is closed in seed data
  const blocked = applyApprovedRequest(state, {
    isMine: true,
    type: 'punch_correction',
    date: '2026-11-10',
    payload: { clockIn: '10:00', clockOut: '19:00', manualBreakMinutes: 60 },
    reason: 'Should fail on closed month',
  });
  assert.equal(blocked, false);

  const beforeComp = state.leaveBalance.compDays;
  const r1 = { isMine: true, type: 'leave', date: '2026-12-09', payload: { leaveType: 'comp' }, reason: '1', applied: false };
  assert.equal(applyApprovedRequest(state, r1), true);
  r1.applied = true;
  assert.equal(state.leaveBalance.compDays, beforeComp - 1);
  // Same request cannot apply twice
  assert.equal(applyApprovedRequest(state, r1), false);
  // Second comp request on the same date does NOT double-deduct compDays
  const r2 = { isMine: true, type: 'leave', date: '2026-12-09', payload: { leaveType: 'comp' }, reason: '2', applied: false };
  assert.equal(applyApprovedRequest(state, r2), true);
  assert.equal(state.leaveBalance.compDays, beforeComp - 1);
});

test('[M1] computePaidLeaveSummary excludes paid_hour from mandatory 5-day obligation and filters by grant year', () => {
  const state = {
    leaveBalance: { annualGranted: 0, annualUsedBase: 2, nextGrantDate: '2027-04-01' },
    records: {
      '2025-05-01': { leaveType: 'paid_full' }, // outside grant year [2026-04-01, 2027-04-01)
      '2026-06-01': { leaveType: 'paid_full' }, // +1 day (counts for both)
      '2026-07-01': { leaveType: 'paid_am' },   // +0.5 day (counts for both)
      '2026-08-01': { leaveType: 'paid_hour', paidLeaveHours: 4 }, // +0.5 total, 0 mandatory per Art. 39(7)!
    },
  };
  const sum = computePaidLeaveSummary(state);
  assert.equal(sum.granted, 0); // explicit 0 preserved, not turned into 20
  assert.equal(sum.used, 4);
  assert.equal(sum.mandatoryUsed, 3.5);
  assert.equal(sum.mandatoryShortfall, 1.5);
});

test('[M2] Weekly 40-hour statutory overtime promotes 6th-day Saturday 8h work to overtime (+25%)', () => {
  const offPat = { id: 'off', isOff: true, isStatutoryHoliday: false };
  const dates = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']; // Mon..Sat
  const daily = dates.map((dk, i) =>
    calculateDailyMetrics(
      dk,
      { clockIn: '09:00', clockOut: '18:00', breaks: [{ start: '12:00', end: '13:00' }] },
      i === 5 ? offPat : STD_PATTERN,
      { hourlyWage: 2000 },
      '2026-12-20'
    )
  );
  const agg = aggregateMonthlyMetrics(daily, { hourlyWage: 2000 });
  assert.equal(agg.weeklyOvertimeMinutes, 480);
  assert.equal(agg.overtimeMinutes, 480);
  // 40h * 2000 + 8h * 2500 = 100000
  assert.equal(agg.totalLaborCost, 100000);
});

test('[M3/M4] Reversed daytime break ignored, NaN JWT claims rejected, zero-width CSV & relative avatar blocked', () => {
  const rev = calculateDailyMetrics(
    '2026-12-01',
    { clockIn: '09:00', clockOut: '18:00', breaks: [{ start: '13:00', end: '12:00' }] },
    STD_PATTERN,
    {},
    '2026-12-07'
  );
  assert.equal(rev.breakMinutes, 0);

  assert.equal(
    validateGoogleIdTokenClaims({ iss: 'https://accounts.google.com', aud: 'cid', sub: '12345', exp: NaN }, 'cid', 100),
    false
  );
  assert.equal(
    validateGoogleIdTokenClaims({ iss: 'https://accounts.google.com', aud: 'cid', sub: '12345', exp: Infinity }, 'cid', 100),
    false
  );
  assert.equal(sanitizeAvatarUrl('/relative.png'), '');
  assert.equal(sanitizeAvatarUrl('//evil.example/a.png'), '');
  assert.equal(escapeCsvCell('\u200b=CMD()'), "'\u200b=CMD()");
  assert.equal(escapeCsvCell('|calc'), "'|calc");
  assert.equal(escapeCsvCell('\t=1'), `"'	=1"`);
  assert.equal(sanitizeFilenamePart('../evil/code!'), 'evil_code');
});
