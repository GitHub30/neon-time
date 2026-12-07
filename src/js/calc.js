import { APP_CONFIG } from './config.js';
import { getDayType, pad2, parseDateKey } from './holidays.js';

const { laborLaw } = APP_CONFIG;

/** Strict HTML escaping for XSS safety */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Check plain non-null, non-array object */
export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** Coerce finite numeric value clamped to [min, max], returning fallback if non-finite */
export function finiteNumber(value, fallback = 0, min = -Infinity, max = Infinity) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean') {
    return fallback;
  }
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Sanitize safe filename slug (no path traversal or control chars) */
export function sanitizeFilenamePart(value, fallback = 'export') {
  const clean = String(value ?? '')
    .replace(/[^a-zA-Z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 40);
  return clean || fallback;
}

/** Validate strictly explicit HTTPS avatar URLs (rejects relative paths, protocol-relative, javascript:, data:, http:) */
export function sanitizeAvatarUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!/^https:\/\//i.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname) return '';
    return parsed.href;
  } catch {
    return '';
  }
}

/**
 * Recursively strip __proto__, constructor, and prototype keys to prevent prototype pollution.
 * Rejects structures exceeding maxDepth (returns `undefined` instead of returning raw unsanitized subtrees).
 */
export function stripDangerousKeys(value, depth = 0, maxDepth = 12) {
  if (depth > maxDepth) {
    throw new RangeError('JSON nesting depth limit exceeded');
  }
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value.map((item) => stripDangerousKeys(item, depth + 1, maxDepth));
  }
  const clean = {};
  for (const key of Object.keys(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    clean[key] = stripDangerousKeys(value[key], depth + 1, maxDepth);
  }
  return clean;
}

/** Parse "HH:MM" (00:00–23:59) or extended "HH:MM" (up to 35:59 for overnight) into minutes */
export function parseTimeToMinutes(timeStr) {
  if (!timeStr || typeof timeStr !== 'string') return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isInteger(hh) || !Number.isInteger(mm) || hh < 0 || hh > 35 || mm < 0 || mm > 59) {
    return null;
  }
  return hh * 60 + mm;
}

/** Format minutes into "H:MM" (e.g. 510 -> "8:30", -30 -> "-0:30") */
export function formatMinutes(mins, showSign = false) {
  if (!Number.isFinite(mins)) return '0:00';
  const rounded = Math.round(mins);
  const sign = rounded < 0 ? '-' : showSign && rounded > 0 ? '+' : '';
  const abs = Math.abs(rounded);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `${sign}${h}:${pad2(m)}`;
}

/** Format minutes as compact hours decimal e.g. "12.5h" */
export function formatHoursDecimal(mins) {
  if (!Number.isFinite(mins)) return '0.0h';
  return `${(mins / 60).toFixed(1)}h`;
}

/**
 * Apply punch rounding unit (1, 5, 10, 15 minutes).
 * mode:
 *   - 'none': exact 1-minute precision (recommended under Japan Labor Standards Act)
 *   - 'employee-favor': floor clock-in, ceil clock-out (never underpays employee)
 *   - 'nearest': nearest unit
 */
export function roundPunchMinute(mins, unit = 1, kind = 'in', mode = 'none') {
  if (mins === null || !Number.isFinite(mins)) return mins;
  const step = [1, 5, 10, 15].includes(Number(unit)) ? Number(unit) : 1;
  if (step === 1 || mode === 'none') return Math.round(mins);
  if (mode === 'employee-favor') {
    return kind === 'in' ? Math.floor(mins / step) * step : Math.ceil(mins / step) * step;
  }
  return Math.round(mins / step) * step;
}

/** Compute overlap between two intervals [aStart, aEnd] and [bStart, bEnd] */
export function intervalOverlap(aStart, aEnd, bStart, bEnd) {
  const s = Math.max(aStart, bStart);
  const e = Math.min(aEnd, bEnd);
  return e > s ? e - s : 0;
}

/**
 * Compute late-night minutes (22:00–05:00) within [start, end] (supports overnight > 1440),
 * subtracting any break intervals overlapping late-night windows.
 */
export function computeLateNightMinutes(start, end, normalizedBreaks = []) {
  if (end <= start) return 0;
  const windows = [
    [0, 300],
    [1320, 1740],
    [2760, 3180],
  ];
  let total = 0;
  for (const [ws, we] of windows) {
    total += intervalOverlap(start, end, ws, we);
    for (const [bs, be] of normalizedBreaks) {
      const cbs = Math.max(bs, start);
      const cbe = Math.min(be, end);
      if (cbe > cbs) {
        total -= intervalOverlap(cbs, cbe, ws, we);
      }
    }
  }
  return Math.max(0, total);
}

/** Merge overlapping/adjacent [start, end] intervals */
function mergeIntervals(intervals) {
  if (intervals.length <= 1) return intervals;
  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);
  const merged = [sorted[0].slice()];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr[0] <= prev[1]) {
      prev[1] = Math.max(prev[1], curr[1]);
    } else {
      merged.push(curr.slice());
    }
  }
  return merged;
}

/**
 * Compute compliant automatic statutory break deduction (Labor Standards Act Art. 34)
 * with zero boundary gaps:
 *   - gross <= 360m (6h): 0m
 *   - 360m < gross <= 405m: gross - 360m (leaves exact 6h00m net)
 *   - 405m < gross <= 525m: 45m
 *   - 525m < gross <= 540m: gross - 480m (e.g. exact 09:00-18:00 = 540m deducts 60m -> 480m net, 0 OT!)
 *   - gross > 540m: 60m
 */
export function computeAutoBreakMinutes(grossMinutes) {
  if (!Number.isFinite(grossMinutes) || grossMinutes <= laborLaw.breakThreshold6h) return 0;
  const t6 = laborLaw.breakThreshold6h; // 360
  const b6 = laborLaw.breakMinFor6h;    // 45
  const t8 = laborLaw.breakThreshold8h; // 480
  const b8 = laborLaw.breakMinFor8h;    // 60
  if (grossMinutes <= t6 + b6) return grossMinutes - t6;
  if (grossMinutes <= t8 + b6) return b6;
  if (grossMinutes <= t8 + b8) return grossMinutes - t8;
  return b8;
}

/** Normalize raw break entries against [workStart, workEnd] without corrupting reversed daytime breaks */
function normalizeBreaksForWindow(breaksList, workStart, workEnd) {
  const isOvernight = workEnd > 1440;
  const out = [];
  let hasOpenBreak = false;
  for (const br of breaksList) {
    if (!br || typeof br !== 'object') continue;
    let bs = parseTimeToMinutes(br.start);
    let be = parseTimeToMinutes(br.end);
    if (bs !== null && be === null) {
      hasOpenBreak = true;
      continue;
    }
    if (bs === null || be === null) continue;

    if (be < bs) {
      if (isOvernight) {
        be += 1440; // Break crosses midnight (e.g. 23:30 -> 00:30)
      } else {
        // Reversed daytime break typo (e.g. 13:00 -> 12:00): do not add phantom 24h wrap
        continue;
      }
    } else if (isOvernight && be <= workStart) {
      // Both endpoints fall strictly before overnight shift start -> next morning (e.g. 02:00 -> 03:00 on 22:00-07:00)
      bs += 1440;
      be += 1440;
    }

    const clippedS = Math.max(bs, workStart);
    const clippedE = Math.min(be, workEnd);
    if (clippedE > clippedS) {
      out.push([clippedS, clippedE]);
    }
  }
  return { intervals: mergeIntervals(out), hasOpenBreak };
}

/** Get ISO week key (Monday-based YYYY-MM-DD of the Monday) for weekly 40h rollup */
function getMondayKey(dateKey) {
  const dt = parseDateKey(dateKey);
  if (!dt) return dateKey;
  const offset = (dt.getDay() + 6) % 7; // Mon=0..Sun=6
  const mon = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() - offset);
  return `${mon.getFullYear()}-${pad2(mon.getMonth() + 1)}-${pad2(mon.getDate())}`;
}

/**
 * Calculate comprehensive daily attendance metrics matching KING OF TIME rules.
 */
export function calculateDailyMetrics(dateKey, record, pattern, settings = {}, todayKey = '') {
  const dayType = getDayType(dateKey);
  const isPast = todayKey ? dateKey < todayKey : false;
  const isToday = todayKey ? dateKey === todayKey : false;

  const isOffPattern = pattern ? Boolean(pattern.isOff) : dayType !== 'weekday';
  const isStatutoryHoliday = pattern
    ? Boolean(pattern.isStatutoryHoliday)
    : dayType === 'sunday';

  const rec = isPlainObject(record) ? record : {};
  const leaveType = typeof rec.leaveType === 'string' ? rec.leaveType : '';
  const paidLeaveHours = finiteNumber(rec.paidLeaveHours, 0, 0, 7);

  let scheduledMinutes = 0;
  let schedStart = null;
  let schedEnd = null;
  if (pattern && !pattern.isOff) {
    schedStart = parseTimeToMinutes(pattern.start);
    schedEnd = parseTimeToMinutes(pattern.end);
    if (schedStart !== null && schedEnd !== null) {
      if (schedEnd < schedStart) schedEnd += 1440;
      scheduledMinutes = Math.max(0, schedEnd - schedStart - finiteNumber(pattern.breakMinutes, 0, 0, 720));
    }
  }

  const rawIn = parseTimeToMinutes(rec.clockIn);
  const rawOut = parseTimeToMinutes(rec.clockOut);
  const roundingUnit = finiteNumber(settings?.roundingUnit, 1, 1, 15);
  const roundingMode = typeof settings?.roundingMode === 'string' ? settings.roundingMode : 'none';

  const errors = [];
  const warnings = [];
  let hasOpenBreak = false;

  if (rawIn === null && rawOut !== null) {
    errors.push('missing_clock_in');
  }
  if (rawIn !== null && rawOut === null && isPast) {
    errors.push('missing_clock_out');
  }

  const breaksList = Array.isArray(rec.breaks) ? rec.breaks : [];
  let normBreaks = [];

  const workStart = rawIn !== null ? roundPunchMinute(rawIn, roundingUnit, 'in', roundingMode) : null;
  let workEnd = rawOut !== null ? roundPunchMinute(rawOut, roundingUnit, 'out', roundingMode) : null;

  if (workStart !== null && workEnd !== null) {
    if (workEnd < workStart) {
      workEnd += 1440;
    }
    const res = normalizeBreaksForWindow(breaksList, workStart, workEnd);
    normBreaks = res.intervals;
    hasOpenBreak = res.hasOpenBreak;
  } else if (rawIn !== null && rawOut === null) {
    for (const br of breaksList) {
      if (br && parseTimeToMinutes(br.start) !== null && parseTimeToMinutes(br.end) === null) {
        hasOpenBreak = true;
      }
    }
  }

  // Flag unclosed break on completed shift OR on a past day (even if clockOut is also missing)
  if (hasOpenBreak && (rawOut !== null || isPast)) {
    errors.push('open_break');
  }

  let grossMinutes = 0;
  let breakMinutes = 0;
  let explicitBreakMinutes = 0;
  for (const [bs, be] of normBreaks) {
    explicitBreakMinutes += be - bs;
  }

  const hasManualBreak =
    rec.manualBreakMinutes !== undefined &&
    rec.manualBreakMinutes !== null &&
    rec.manualBreakMinutes !== '';
  const manualBreak = hasManualBreak ? Math.round(finiteNumber(rec.manualBreakMinutes, 0, 0, 720)) : null;

  let usedExplicitIntervals = false;
  if (workStart !== null && workEnd !== null) {
    grossMinutes = Math.max(0, workEnd - workStart);
    if (manualBreak !== null) {
      breakMinutes = Math.min(grossMinutes, manualBreak);
      usedExplicitIntervals = explicitBreakMinutes === breakMinutes && normBreaks.length > 0;
    } else if (explicitBreakMinutes > 0) {
      breakMinutes = Math.min(grossMinutes, explicitBreakMinutes);
      usedExplicitIntervals = true;
    } else if (settings?.autoBreakDeduction) {
      breakMinutes = Math.min(grossMinutes, computeAutoBreakMinutes(grossMinutes));
    }
  }

  const netWorkMinutes = Math.max(0, grossMinutes - breakMinutes);

  // Statutory break compliance check (Labor Standards Act Art. 34)
  if (workStart !== null && workEnd !== null) {
    if (netWorkMinutes > laborLaw.breakThreshold8h && breakMinutes < laborLaw.breakMinFor8h) {
      warnings.push('break_short_60');
    } else if (netWorkMinutes > laborLaw.breakThreshold6h && breakMinutes < laborLaw.breakMinFor6h) {
      warnings.push('break_short_45');
    }
  }

  // Late-night minutes (22:00–05:00) consistent with manual/auto break overrides
  let lateNightMinutes = 0;
  if (workStart !== null && workEnd !== null && netWorkMinutes > 0) {
    if (usedExplicitIntervals) {
      lateNightMinutes = computeLateNightMinutes(workStart, workEnd, normBreaks);
    } else {
      const rawLateNight = computeLateNightMinutes(workStart, workEnd, []);
      const daytimeMinutes = Math.max(0, grossMinutes - rawLateNight);
      // Allocate unscheduled break to daytime first (employee-favorable) and never exceed netWorkMinutes
      const breakInLateNight = Math.max(0, breakMinutes - daytimeMinutes);
      lateNightMinutes = Math.max(0, Math.min(netWorkMinutes, rawLateNight - breakInLateNight));
    }
  }

  // Regular, overtime, and statutory holiday separation (daily Art. 32/37 rule)
  let regularMinutes = 0;
  let overtimeMinutes = 0;
  let statutoryHolidayMinutes = 0;
  let nonStatutoryHolidayMinutes = 0;

  if (netWorkMinutes > 0) {
    if (isStatutoryHoliday) {
      statutoryHolidayMinutes = netWorkMinutes;
    } else if (isOffPattern) {
      if (netWorkMinutes > laborLaw.dailyStatutoryMinutes) {
        nonStatutoryHolidayMinutes = laborLaw.dailyStatutoryMinutes;
        overtimeMinutes = netWorkMinutes - laborLaw.dailyStatutoryMinutes;
      } else {
        nonStatutoryHolidayMinutes = netWorkMinutes;
      }
    } else {
      const cap = laborLaw.dailyStatutoryMinutes;
      if (netWorkMinutes > cap) {
        regularMinutes = cap;
        overtimeMinutes = netWorkMinutes - cap;
      } else {
        regularMinutes = netWorkMinutes;
      }
    }
  }

  // Late arrival / early departure (overnight & flex core-time aware)
  let lateMinutes = 0;
  let earlyLeaveMinutes = 0;
  const fullLeaveTypes = ['paid_full', 'comp', 'sub', 'special'];
  const isFullLeave = fullLeaveTypes.includes(leaveType);

  if (!isOffPattern && !isFullLeave && schedStart !== null && schedEnd !== null && schedEnd > schedStart) {
    const isOvernightSched = schedEnd > 1440;
    const compareStart =
      pattern?.isFlex && pattern?.coreStart ? parseTimeToMinutes(pattern.coreStart) : schedStart;
    let compareEnd =
      pattern?.isFlex && pattern?.coreEnd ? parseTimeToMinutes(pattern.coreEnd) : schedEnd;

    if (compareStart !== null && compareEnd !== null && compareEnd <= compareStart && isOvernightSched) {
      compareEnd += 1440;
    }

    let adjIn = rawIn;
    if (adjIn !== null && isOvernightSched && adjIn < schedStart - 360) {
      adjIn += 1440; // Arrived after midnight for overnight shift (e.g. 00:15 on 22:00-07:00)
    }

    if (adjIn !== null && leaveType !== 'paid_am' && compareStart !== null && adjIn > compareStart) {
      lateMinutes = adjIn - compareStart;
    }
    if (rawOut !== null && leaveType !== 'paid_pm' && compareEnd !== null) {
      if (adjIn !== null || !isOvernightSched) {
        let adjOut = rawOut;
        if (adjIn !== null && adjOut < adjIn) adjOut += 1440;
        else if (isOvernightSched && adjOut < schedStart - 360) adjOut += 1440;
        if (adjOut < compareEnd) {
          earlyLeaveMinutes = compareEnd - adjOut;
        }
      }
    }
  }

  // Detect unrecorded past scheduled workday
  if (isPast && !isOffPattern && !leaveType && rawIn === null && rawOut === null) {
    errors.push('missing_attendance');
  }

  let status = 'off';
  if (errors.length > 0) {
    status = 'error';
  } else if (isFullLeave) {
    status = 'leave';
  } else if (leaveType === 'absence') {
    status = 'absence';
  } else if (rawIn !== null && rawOut === null) {
    status = hasOpenBreak ? 'on_break' : 'working';
  } else if (rawIn !== null && rawOut !== null) {
    status = rec.confirmed ? 'confirmed' : 'completed';
  } else if (!isOffPattern) {
    status = isToday ? 'not_started' : 'scheduled';
  }

  let paidLeaveUsedDays = 0;
  if (leaveType === 'paid_full') paidLeaveUsedDays = 1;
  else if (leaveType === 'paid_am' || leaveType === 'paid_pm') paidLeaveUsedDays = 0.5;
  else if (leaveType === 'paid_hour' && paidLeaveHours > 0) {
    paidLeaveUsedDays = Number((paidLeaveHours / 8).toFixed(3));
  }

  const hourly = finiteNumber(settings?.hourlyWage, 0, 0, 100000);
  const perMin = hourly / 60;
  const laborCost = Math.round(
    (regularMinutes + nonStatutoryHolidayMinutes) * perMin +
      overtimeMinutes * perMin * laborLaw.overtimeRate +
      statutoryHolidayMinutes * perMin * laborLaw.statutoryHolidayRate +
      lateNightMinutes * perMin * laborLaw.lateNightExtraRate
  );

  return {
    dateKey,
    dayType,
    isPast,
    isToday,
    isOffPattern,
    isStatutoryHoliday,
    scheduledMinutes,
    rawIn,
    rawOut,
    workStart,
    workEnd,
    grossMinutes,
    breakMinutes,
    netWorkMinutes,
    regularMinutes,
    overtimeMinutes,
    statutoryHolidayMinutes,
    nonStatutoryHolidayMinutes,
    lateNightMinutes,
    lateMinutes,
    earlyLeaveMinutes,
    leaveType,
    paidLeaveUsedDays,
    hasOpenBreak,
    errors,
    warnings,
    status,
    laborCost,
  };
}

/**
 * Aggregate monthly metrics including Labor Standards Act Art. 32 weekly 40-hour statutory overtime promotion.
 * @param {Array} dailyMetrics
 * @param {object} [options] - { hourlyWage, leadingWorkStreak }
 */
export function aggregateMonthlyMetrics(dailyMetrics, options = {}) {
  const agg = {
    scheduledDays: 0,
    workedDays: 0,
    holidayWorkedDays: 0,
    paidLeaveDays: 0,
    specialLeaveDays: 0,
    absenceDays: 0,
    lateCount: 0,
    earlyLeaveCount: 0,
    errorCount: 0,
    warningCount: 0,
    scheduledMinutes: 0,
    totalWorkMinutes: 0,
    regularMinutes: 0,
    overtimeMinutes: 0,
    weeklyOvertimeMinutes: 0,
    statutoryHolidayMinutes: 0,
    nonStatutoryHolidayMinutes: 0,
    lateNightMinutes: 0,
    breakMinutes: 0,
    totalLaborCost: 0,
    maxConsecutiveWorkDays: 0,
  };

  let streak = finiteNumber(options.leadingWorkStreak, 0, 0, 366);
  const weekBase = Object.create(null);

  for (const d of dailyMetrics) {
    if (!d.isOffPattern) {
      agg.scheduledDays += 1;
      agg.scheduledMinutes += d.scheduledMinutes;
    }
    const didWork = d.netWorkMinutes > 0 || d.status === 'working' || d.status === 'on_break';
    if (didWork) {
      agg.workedDays += 1;
      if (d.isOffPattern) agg.holidayWorkedDays += 1;
      streak += 1;
      if (streak > agg.maxConsecutiveWorkDays) agg.maxConsecutiveWorkDays = streak;
    } else {
      streak = 0;
    }

    agg.paidLeaveDays += d.paidLeaveUsedDays;
    if (d.leaveType === 'special' || d.leaveType === 'comp' || d.leaveType === 'sub') {
      agg.specialLeaveDays += 1;
    }
    if (d.leaveType === 'absence') agg.absenceDays += 1;
    if (d.lateMinutes > 0) agg.lateCount += 1;
    if (d.earlyLeaveMinutes > 0) agg.earlyLeaveCount += 1;
    if (d.errors.length > 0) agg.errorCount += d.errors.length;
    if (d.warnings.length > 0) agg.warningCount += d.warnings.length;

    agg.totalWorkMinutes += d.netWorkMinutes;
    agg.regularMinutes += d.regularMinutes;
    agg.overtimeMinutes += d.overtimeMinutes;
    agg.statutoryHolidayMinutes += d.statutoryHolidayMinutes;
    agg.nonStatutoryHolidayMinutes += d.nonStatutoryHolidayMinutes;
    agg.lateNightMinutes += d.lateNightMinutes;
    agg.breakMinutes += d.breakMinutes;
    agg.totalLaborCost += d.laborCost;

    // Weekly 40h statutory rollup (excludes daily >8h OT and Sunday statutory holiday work)
    const wk = getMondayKey(d.dateKey);
    const prev = weekBase[wk] || 0;
    const baseAdd = d.regularMinutes + d.nonStatutoryHolidayMinutes;
    if (baseAdd > 0) {
      const next = prev + baseAdd;
      if (next > laborLaw.weeklyStatutoryMinutes) {
        const weeklyExtra = next - Math.max(prev, laborLaw.weeklyStatutoryMinutes);
        agg.weeklyOvertimeMinutes += weeklyExtra;
        // Promote excess out of non-statutory holiday first, then regular
        const fromNonStat = Math.min(weeklyExtra, agg.nonStatutoryHolidayMinutes);
        agg.nonStatutoryHolidayMinutes -= fromNonStat;
        agg.regularMinutes -= weeklyExtra - fromNonStat;
        agg.overtimeMinutes += weeklyExtra;
      }
      weekBase[wk] = next;
    }
  }

  const hourly = finiteNumber(options.hourlyWage, 0, 0, 100000);
  if (agg.weeklyOvertimeMinutes > 0 && hourly > 0) {
    agg.totalLaborCost += Math.round((agg.weeklyOvertimeMinutes / 60) * hourly * (laborLaw.overtimeRate - 1));
  }

  agg.paidLeaveDays = Number(agg.paidLeaveDays.toFixed(2));
  agg.varianceMinutes = agg.totalWorkMinutes - agg.scheduledMinutes;
  return agg;
}

/**
 * Escape a single CSV cell per RFC 4180 + hardened OWASP CSV formula-injection defense.
 * Checks leading control characters, Unicode zero-width/bidi format chars, whitespace, and triggers (=, +, -, @, |).
 */
export function escapeCsvCell(value) {
  let str = String(value ?? '');
  const strippedLead = str.replace(/^[\s\u0000-\u001f\u200b-\u200f\u202a-\u202e\ufeff]+/, '');
  if (/^[\t\r\u0000-\u0008\u000e-\u001f]/.test(str) || /^[=+\-@|]/.test(strippedLead)) {
    str = `'${str}`;
  }
  if (/[",\t\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Build UTF-8 BOM CSV string for seamless Excel import */
export function buildCsv(headers, rows) {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** Haversine distance in meters between two valid lat/lng coordinates */
export function haversineMeters(lat1, lng1, lat2, lng2) {
  const la1 = finiteNumber(lat1, NaN, -90, 90);
  const lo1 = finiteNumber(lng1, NaN, -180, 180);
  const la2 = finiteNumber(lat2, NaN, -90, 90);
  const lo2 = finiteNumber(lng2, NaN, -180, 180);
  if (!Number.isFinite(la1) || !Number.isFinite(lo1) || !Number.isFinite(la2) || !Number.isFinite(lo2)) {
    return 0;
  }
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(la2 - la1);
  const dLng = toRad(lo2 - lo1);
  const rawA =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(la1)) * Math.cos(toRad(la2)) * Math.sin(dLng / 2) ** 2;
  const a = Math.min(1, Math.max(0, rawA));
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/** Compute live elapsed working minutes for an active (working / on_break) shift */
export function computeLiveElapsedMinutes(record, nowDate = new Date()) {
  if (!record || !record.clockIn) return { work: 0, break: 0 };
  const inMin = parseTimeToMinutes(record.clockIn);
  if (inMin === null) return { work: 0, break: 0 };
  let nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  if (record.clockOut) {
    const outMin = parseTimeToMinutes(record.clockOut);
    if (outMin !== null) nowMin = outMin;
  }
  if (nowMin < inMin) nowMin += 1440;
  const gross = Math.max(0, nowMin - inMin);

  if (
    record.manualBreakMinutes !== undefined &&
    record.manualBreakMinutes !== null &&
    record.manualBreakMinutes !== ''
  ) {
    const mb = Math.min(gross, Math.round(finiteNumber(record.manualBreakMinutes, 0, 0, 720)));
    return { work: Math.max(0, gross - mb), break: mb };
  }

  const rawIntervals = [];
  const breaks = Array.isArray(record.breaks) ? record.breaks : [];
  const isOvernight = nowMin > 1440;
  for (const br of breaks) {
    if (!br || typeof br !== 'object') continue;
    let bs = parseTimeToMinutes(br.start);
    if (bs === null) continue;
    let be = br.end ? parseTimeToMinutes(br.end) : nowMin;
    if (be === null) continue;
    if (be < bs) {
      if (isOvernight) be += 1440;
      else continue;
    } else if (isOvernight && be <= inMin) {
      bs += 1440;
      be += 1440;
    }
    const cs = Math.max(bs, inMin);
    const ce = Math.min(be, nowMin);
    if (ce > cs) rawIntervals.push([cs, ce]);
  }
  const merged = mergeIntervals(rawIntervals);
  const breakSum = merged.reduce((sum, [s, e]) => sum + (e - s), 0);
  const clamped = Math.min(gross, breakSum);
  return { work: Math.max(0, gross - clamped), break: clamped };
}
