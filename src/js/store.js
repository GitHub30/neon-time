import { APP_CONFIG } from './config.js';
import { finiteNumber, isPlainObject, stripDangerousKeys } from './calc.js';
import { getDayType, getMonthDates, parseDateKey, shiftMonthKey, toDateKey, toMonthKey } from './holidays.js';

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_KEY_RE = /^\d{4}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const VALID_LOCS = new Set(['', 'office', 'remote', 'direct', 'trip']);
const VALID_LEAVES = new Set(['', 'paid_full', 'paid_am', 'paid_pm', 'paid_hour', 'comp', 'sub', 'special', 'absence']);
const VALID_REQ_TYPES = new Set(['punch_correction', 'overtime', 'leave', 'shift_change', 'direct']);
const VALID_REQ_STATUS = new Set(['pending', 'approved', 'rejected', 'cancelled']);
const VALID_TEAM_STATUS = new Set(['not_started', 'working', 'on_break', 'completed', 'confirmed', 'leave', 'absence', 'error']);
const VALID_LOG_TYPES = new Set(['in', 'out', 'break_start', 'break_end']);
const MAX_RECORDS = 2000;
const MAX_SCHEDULES = 2000;
const MAX_PATTERNS = 40;
const MAX_REQUESTS = 500;
const MAX_TEAM = 200;

export const DEFAULT_PATTERNS = [
  {
    id: 'std',
    name: { ja: '通常勤務', en: 'Standard', zh: '标准班', ko: '표준근무', vi: 'Ca chuẩn' },
    start: '09:00',
    end: '18:00',
    breakMinutes: 60,
    isFlex: false,
    isOff: false,
    isStatutoryHoliday: false,
    color: 'emerald',
  },
  {
    id: 'early',
    name: { ja: '早番', en: 'Early Shift', zh: '早班', ko: '오전조', vi: 'Ca sớm' },
    start: '07:30',
    end: '16:30',
    breakMinutes: 60,
    isFlex: false,
    isOff: false,
    isStatutoryHoliday: false,
    color: 'sky',
  },
  {
    id: 'late',
    name: { ja: '遅番', en: 'Late Shift', zh: '晚班', ko: '오후조', vi: 'Ca muộn' },
    start: '11:00',
    end: '20:00',
    breakMinutes: 60,
    isFlex: false,
    isOff: false,
    isStatutoryHoliday: false,
    color: 'amber',
  },
  {
    id: 'flex',
    name: { ja: 'フレックス', en: 'Flextime', zh: '弹性班', ko: '유연근무', vi: 'Linh hoạt' },
    start: '10:00',
    end: '19:00',
    breakMinutes: 60,
    isFlex: true,
    coreStart: '11:00',
    coreEnd: '15:00',
    isOff: false,
    isStatutoryHoliday: false,
    color: 'teal',
  },
  {
    id: 'night',
    name: { ja: '夜勤シフト', en: 'Night Shift', zh: '夜班', ko: '야간교대', vi: 'Ca đêm' },
    start: '22:00',
    end: '07:00',
    breakMinutes: 60,
    isFlex: false,
    isOff: false,
    isStatutoryHoliday: false,
    color: 'slate',
  },
  {
    id: 'off',
    name: { ja: '所定休日', en: 'Scheduled Off', zh: '公休日', ko: '소정휴일', vi: 'Nghỉ tuần' },
    start: '',
    end: '',
    breakMinutes: 0,
    isFlex: false,
    isOff: true,
    isStatutoryHoliday: false,
    color: 'neutral',
  },
  {
    id: 'hol',
    name: { ja: '法定休日', en: 'Statutory Hol.', zh: '法定休日', ko: '법정휴일', vi: 'Nghỉ luật' },
    start: '',
    end: '',
    breakMinutes: 0,
    isFlex: false,
    isOff: true,
    isStatutoryHoliday: true,
    color: 'crimson',
  },
];

export function getPatternLabel(pattern, lang) {
  if (!pattern || typeof pattern !== 'object') return '-';
  if (typeof pattern.name === 'string') return pattern.name || pattern.id || '-';
  if (isPlainObject(pattern.name)) {
    return String(pattern.name[lang] || pattern.name.ja || pattern.name.en || pattern.id || '-');
  }
  return String(pattern.id || '-');
}

function addDaysKey(date, days) {
  const dt = new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  return toDateKey(dt);
}

export function createSeedState(now = new Date()) {
  const todayKey = toDateKey(now);
  const currentMonth = toMonthKey(now);
  const prevMonth = shiftMonthKey(currentMonth, -1);

  const records = {};
  const schedules = {};

  const sampleIn = ['08:52', '08:57', '09:00', '08:48', '08:55', '09:04', '08:50', '08:59'];
  const sampleOut = ['18:15', '19:30', '18:05', '20:10', '18:45', '19:15', '18:02', '21:20', '18:30'];
  const sampleLoc = ['office', 'office', 'remote', 'office', 'remote', 'direct', 'office', 'trip'];

  const prevDates = getMonthDates(prevMonth);
  let pIdx = 0;
  for (const dk of prevDates) {
    const dt = getDayType(dk);
    if (dt === 'sunday') {
      schedules[dk] = 'hol';
      continue;
    }
    if (dt !== 'weekday') {
      schedules[dk] = 'off';
      continue;
    }
    schedules[dk] = pIdx % 5 === 2 ? 'flex' : 'std';
    if (pIdx === 7) {
      records[dk] = { leaveType: 'paid_full', note: 'Refresh leave / リフレッシュ有休', confirmed: true, logs: [] };
    } else {
      const ci = sampleIn[pIdx % sampleIn.length];
      const co = sampleOut[pIdx % sampleOut.length];
      const loc = sampleLoc[pIdx % sampleLoc.length];
      records[dk] = {
        clockIn: ci,
        clockOut: co,
        breaks: [{ start: '12:00', end: '13:00' }],
        location: loc,
        project: pIdx % 3 === 0 ? 'PRJ-CORE' : 'PRJ-CLOUD',
        note: '',
        confirmed: true,
        logs: [
          { type: 'in', time: ci, location: loc },
          { type: 'break_start', time: '12:00', location: loc },
          { type: 'break_end', time: '13:00', location: loc },
          { type: 'out', time: co, location: loc },
        ],
      };
    }
    pIdx += 1;
  }

  const curDates = getMonthDates(currentMonth);
  const pastWeekdays = [];
  for (const dk of curDates) {
    const dt = getDayType(dk);
    if (dt === 'sunday') schedules[dk] = 'hol';
    else if (dt !== 'weekday') schedules[dk] = 'off';
    else schedules[dk] = 'std';
    if (dk < todayKey && dt === 'weekday') {
      pastWeekdays.push(dk);
    }
  }

  let errorDate = '';
  pastWeekdays.forEach((dk, idx) => {
    if (pastWeekdays.length >= 2 && idx === pastWeekdays.length - 1) {
      errorDate = dk;
      records[dk] = {
        clockIn: '08:56',
        clockOut: '',
        breaks: [{ start: '12:05', end: '13:05' }],
        location: 'office',
        project: 'PRJ-CORE',
        note: '',
        confirmed: false,
        logs: [
          { type: 'in', time: '08:56', location: 'office' },
          { type: 'break_start', time: '12:05', location: 'office' },
          { type: 'break_end', time: '13:05', location: 'office' },
        ],
      };
      return;
    }
    if (pastWeekdays.length >= 4 && idx === 1) {
      records[dk] = {
        leaveType: 'paid_full',
        note: 'Paid leave / 有給休暇',
        confirmed: true,
        logs: [],
      };
      return;
    }
    const ci = sampleIn[(idx + 1) % sampleIn.length];
    const co = idx === 2 ? '22:35' : sampleOut[(idx + 2) % sampleOut.length];
    const loc = sampleLoc[(idx + 2) % sampleLoc.length];
    records[dk] = {
      clockIn: ci,
      clockOut: co,
      breaks: [{ start: '12:00', end: '13:00' }],
      location: loc,
      project: idx % 2 === 0 ? 'PRJ-CORE' : 'PRJ-APP',
      note: idx === 2 ? 'Release window / リリース対応' : '',
      confirmed: idx < 2,
      logs: [
        { type: 'in', time: ci, location: loc },
        { type: 'break_start', time: '12:00', location: loc },
        { type: 'break_end', time: '13:00', location: loc },
        { type: 'out', time: co, location: loc },
      ],
    };
  });

  // 10 prior months (-11 .. -2) so rolling 12-month Art. 36 total & 6-month chart are both genuine
  const historicalOvertime = {};
  const histVals = [
    14 * 60 + 10,
    16 * 60 + 40,
    21 * 60 + 15,
    19 * 60 + 0,
    15 * 60 + 50,
    22 * 60 + 5,
    18 * 60 + 20,
    26 * 60 + 45,
    38 * 60 + 10,
    24 * 60 + 30,
  ];
  for (let i = 11; i >= 2; i--) {
    historicalOvertime[shiftMonthKey(currentMonth, -i)] = histVals[11 - i];
  }

  const futureWeekday =
    curDates.find((dk) => dk > todayKey && getDayType(dk) === 'weekday') || addDaysKey(now, 1);
  const futureLeaveDate = addDaysKey(now, 5);

  const requests = [
    {
      id: 'req-101',
      type: 'punch_correction',
      date: errorDate || todayKey,
      applicant: '田中 陽介',
      applicantCode: 'EMP-001',
      isMine: true,
      status: 'pending',
      applied: false,
      payload: { clockIn: '08:56', clockOut: '18:42', manualBreakMinutes: 60, location: 'office' },
      reason: '退勤時の打刻を失念したため修正申請します。',
      approverComment: '',
      createdAt: `${todayKey}T09:15`,
    },
    {
      id: 'req-102',
      type: 'overtime',
      date: futureWeekday,
      applicant: '鈴木 健太',
      applicantCode: 'EMP-004',
      isMine: false,
      status: 'pending',
      applied: false,
      payload: { overtimeMinutes: 120 },
      reason: '四半期リリース前の負荷試験対応のため（2時間予定）。',
      approverComment: '',
      createdAt: `${todayKey}T10:02`,
    },
    {
      id: 'req-103',
      type: 'leave',
      date: futureLeaveDate,
      applicant: 'Nguyễn Minh Anh',
      applicantCode: 'EMP-006',
      isMine: false,
      status: 'pending',
      applied: false,
      payload: { leaveType: 'paid_full' },
      reason: '家族来日のため年次有給休暇を取得希望。',
      approverComment: '',
      createdAt: `${todayKey}T08:40`,
    },
    {
      id: 'req-100',
      type: 'direct',
      date: pastWeekdays[0] || todayKey,
      applicant: '田中 陽介',
      applicantCode: 'EMP-001',
      isMine: true,
      status: 'approved',
      applied: true,
      payload: { location: 'direct' },
      reason: '大手町クライアント先へ直行のため。',
      approverComment: 'Approved / 承認済',
      createdAt: `${prevMonth}-28T16:20`,
    },
  ];

  const team = [
    { code: 'EMP-001', name: '田中 陽介', dept: 'Engineering', rule: 'Full-time / Std', status: 'not_started', clockIn: '', location: 'office', isSelf: true },
    { code: 'EMP-002', name: '佐藤 美咲', dept: 'HR & People', rule: 'Manager / Flex', status: 'working', clockIn: '08:45', location: 'office' },
    { code: 'EMP-003', name: 'Emily Carter', dept: 'Product Design', rule: 'Full-time / Flex', status: 'working', clockIn: '09:30', location: 'remote' },
    { code: 'EMP-004', name: '鈴木 健太', dept: 'Engineering', rule: 'Full-time / Std', status: 'on_break', clockIn: '08:58', location: 'remote' },
    { code: 'EMP-005', name: '王 晨宇', dept: 'Sales', rule: 'Full-time / Std', status: 'working', clockIn: '09:05', location: 'direct' },
    { code: 'EMP-006', name: 'Nguyễn Minh Anh', dept: 'Customer Success', rule: 'Full-time / Std', status: 'working', clockIn: '08:52', location: 'office' },
    { code: 'EMP-007', name: '김지훈', dept: 'Engineering', rule: 'Full-time / Flex', status: 'leave', clockIn: '', location: '' },
    { code: 'EMP-008', name: '高橋 凜', dept: 'Finance', rule: 'Part-time', status: 'completed', clockIn: '07:30', location: 'office' },
  ];

  // Next April 1 grant date strictly after `now`
  const grantYear = now.getMonth() >= 3 ? now.getFullYear() + 1 : now.getFullYear();

  return {
    schemaVersion: 1,
    patterns: structuredClone(DEFAULT_PATTERNS),
    schedules,
    records,
    closedMonths: { [prevMonth]: true },
    requests,
    leaveBalance: {
      annualGranted: 20,
      annualUsedBase: 3.5,
      nextGrantDate: `${grantYear}-04-01`,
      expiringDays: 2.0,
      expiringDate: `${grantYear}-03-31`,
      compDays: 1.5,
      subDays: 1.0,
      specialDays: 3.0,
      hourlyUsed: 4,
    },
    historicalOvertime,
    team,
    settings: {
      roundingUnit: 1,
      roundingMode: 'none',
      autoBreakDeduction: false,
      hourlyWage: 2800,
      closingDay: 'end',
      gpsEnabled: false,
      chimeEnabled: true,
      officeName: APP_CONFIG.defaultOffice.name,
      officeLat: APP_CONFIG.defaultOffice.lat,
      officeLng: APP_CONFIG.defaultOffice.lng,
      officeRadius: APP_CONFIG.defaultOffice.radiusMeters,
    },
  };
}

function sanitizeTimeStr(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim();
  return TIME_RE.test(s) ? s : '';
}

function sanitizePattern(p) {
  if (!isPlainObject(p) || typeof p.id !== 'string') return null;
  const id = p.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  if (!id) return null;
  let name;
  if (typeof p.name === 'string') {
    name = p.name.trim().slice(0, 40) || id;
  } else if (isPlainObject(p.name)) {
    name = {};
    for (const lang of APP_CONFIG.supportedLangs) {
      if (typeof p.name[lang] === 'string') name[lang] = p.name[lang].trim().slice(0, 40);
    }
    if (Object.keys(name).length === 0) name = id;
  } else {
    name = id;
  }
  const isOff = Boolean(p.isOff);
  const isFlex = !isOff && Boolean(p.isFlex);
  return {
    id,
    name,
    start: isOff ? '' : sanitizeTimeStr(p.start),
    end: isOff ? '' : sanitizeTimeStr(p.end),
    breakMinutes: isOff ? 0 : Math.round(finiteNumber(p.breakMinutes, 0, 0, 720)),
    isFlex,
    coreStart: isFlex ? sanitizeTimeStr(p.coreStart) : '',
    coreEnd: isFlex ? sanitizeTimeStr(p.coreEnd) : '',
    isOff,
    isStatutoryHoliday: isOff && Boolean(p.isStatutoryHoliday),
    color: typeof p.color === 'string' ? p.color.replace(/[^a-z]/g, '').slice(0, 16) || 'teal' : 'teal',
  };
}

function sanitizeRecord(r) {
  if (!isPlainObject(r)) return null;
  const breaks = Array.isArray(r.breaks)
    ? r.breaks
        .filter((b) => isPlainObject(b))
        .slice(0, 20)
        .map((b) => ({ start: sanitizeTimeStr(b.start), end: sanitizeTimeStr(b.end) }))
        .filter((b) => b.start)
    : [];
  const logs = Array.isArray(r.logs)
    ? r.logs
        .filter((lg) => isPlainObject(lg) && VALID_LOG_TYPES.has(lg.type))
        .slice(0, 40)
        .map((lg) => ({
          type: lg.type,
          time: sanitizeTimeStr(lg.time),
          location: VALID_LOCS.has(lg.location) ? lg.location : 'office',
          project: typeof lg.project === 'string' ? lg.project.slice(0, 32) : '',
          memo: typeof lg.memo === 'string' ? lg.memo.slice(0, 160) : '',
          source: lg.source === 'ic' ? 'ic' : 'web',
          coords: isPlainObject(lg.coords)
            ? {
                lat: finiteNumber(lg.coords.lat, 0, -90, 90),
                lng: finiteNumber(lg.coords.lng, 0, -180, 180),
                dist: Math.round(finiteNumber(lg.coords.dist, 0, 0, 50000000)),
              }
            : null,
        }))
    : [];

  const rec = {
    clockIn: sanitizeTimeStr(r.clockIn),
    clockOut: sanitizeTimeStr(r.clockOut),
    breaks,
    location: VALID_LOCS.has(r.location) ? r.location : '',
    project: typeof r.project === 'string' ? r.project.slice(0, 32) : '',
    leaveType: VALID_LEAVES.has(r.leaveType) ? r.leaveType : '',
    paidLeaveHours: Math.round(finiteNumber(r.paidLeaveHours, 0, 0, 7)),
    note: typeof r.note === 'string' ? r.note.slice(0, 240) : '',
    confirmed: Boolean(r.confirmed),
    logs,
  };
  if (r.manualBreakMinutes !== undefined && r.manualBreakMinutes !== null && r.manualBreakMinutes !== '') {
    rec.manualBreakMinutes = Math.round(finiteNumber(r.manualBreakMinutes, 0, 0, 720));
  }
  if (r.approvedOvertimeMinutes !== undefined && r.approvedOvertimeMinutes !== null) {
    rec.approvedOvertimeMinutes = Math.round(finiteNumber(r.approvedOvertimeMinutes, 0, 0, 600));
  }
  return rec;
}

function sanitizeRequest(r, idx) {
  if (!isPlainObject(r) || !VALID_REQ_TYPES.has(r.type)) return null;
  if (typeof r.date !== 'string' || !DATE_KEY_RE.test(r.date)) return null;
  const p = isPlainObject(r.payload) ? r.payload : {};
  const payload = {};
  if (r.type === 'punch_correction') {
    payload.clockIn = sanitizeTimeStr(p.clockIn);
    payload.clockOut = sanitizeTimeStr(p.clockOut);
    payload.manualBreakMinutes = Math.round(finiteNumber(p.manualBreakMinutes, 0, 0, 720));
    if (VALID_LOCS.has(p.location) && p.location) payload.location = p.location;
  } else if (r.type === 'overtime') {
    payload.overtimeMinutes = Math.round(finiteNumber(p.overtimeMinutes, 60, 0, 600));
  } else if (r.type === 'leave') {
    payload.leaveType = VALID_LEAVES.has(p.leaveType) && p.leaveType ? p.leaveType : 'paid_full';
    payload.paidLeaveHours = Math.round(finiteNumber(p.paidLeaveHours, 1, 1, 7));
  } else if (r.type === 'shift_change') {
    payload.patternId = typeof p.patternId === 'string' ? p.patternId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'std' : 'std';
  } else if (r.type === 'direct') {
    payload.location = 'direct';
  }
  return {
    id: typeof r.id === 'string' && r.id.length <= 48 ? r.id.replace(/[^a-zA-Z0-9_-]/g, '') || `req-${idx}` : `req-${idx}`,
    type: r.type,
    date: r.date,
    applicant: typeof r.applicant === 'string' ? r.applicant.slice(0, 80) : 'Employee',
    applicantCode: typeof r.applicantCode === 'string' ? r.applicantCode.slice(0, 24) : 'EMP-000',
    isMine: Boolean(r.isMine),
    status: VALID_REQ_STATUS.has(r.status) ? r.status : 'pending',
    applied: Boolean(r.applied),
    payload,
    reason: typeof r.reason === 'string' ? r.reason.slice(0, 240) : '',
    approverComment: typeof r.approverComment === 'string' ? r.approverComment.slice(0, 160) : '',
    createdAt: typeof r.createdAt === 'string' ? r.createdAt.slice(0, 32) : '',
  };
}

function sanitizeTeamMember(m, idx) {
  if (!isPlainObject(m)) return null;
  return {
    code: typeof m.code === 'string' && m.code.trim() ? m.code.trim().slice(0, 24) : `EMP-${String(idx + 1).padStart(3, '0')}`,
    name: typeof m.name === 'string' && m.name.trim() ? m.name.trim().slice(0, 80) : 'Employee',
    dept: typeof m.dept === 'string' && m.dept.trim() ? m.dept.trim().slice(0, 48) : 'General',
    rule: typeof m.rule === 'string' && m.rule.trim() ? m.rule.trim().slice(0, 48) : 'Full-time / Std',
    status: VALID_TEAM_STATUS.has(m.status) ? m.status : 'not_started',
    clockIn: sanitizeTimeStr(m.clockIn),
    location: VALID_LOCS.has(m.location) ? m.location : '',
    isSelf: Boolean(m.isSelf),
  };
}

/** Strictly sanitize every field of an untrusted state object (used by BOTH loadUserState and JSON import) */
export function sanitizeStateObject(cleaned) {
  if (!isPlainObject(cleaned)) return null;
  const base = createSeedState();

  const rawPatterns = Array.isArray(cleaned.patterns)
    ? cleaned.patterns.slice(0, MAX_PATTERNS).map(sanitizePattern).filter(Boolean)
    : [];
  const patterns = rawPatterns.length > 0 ? rawPatterns : base.patterns;

  const schedules = {};
  if (isPlainObject(cleaned.schedules)) {
    let count = 0;
    for (const [dk, pid] of Object.entries(cleaned.schedules)) {
      if (count >= MAX_SCHEDULES) break;
      if (DATE_KEY_RE.test(dk) && typeof pid === 'string') {
        schedules[dk] = pid.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'std';
        count += 1;
      }
    }
  }

  const records = {};
  if (isPlainObject(cleaned.records)) {
    let count = 0;
    for (const [dk, rec] of Object.entries(cleaned.records)) {
      if (count >= MAX_RECORDS) break;
      if (!DATE_KEY_RE.test(dk)) continue;
      const safeRec = sanitizeRecord(rec);
      if (safeRec) {
        records[dk] = safeRec;
        count += 1;
      }
    }
  }

  const closedMonths = {};
  if (isPlainObject(cleaned.closedMonths)) {
    let count = 0;
    for (const [mk, flag] of Object.entries(cleaned.closedMonths)) {
      if (count >= 240) break;
      if (MONTH_KEY_RE.test(mk)) {
        closedMonths[mk] = Boolean(flag);
        count += 1;
      }
    }
  }

  const requests = Array.isArray(cleaned.requests)
    ? cleaned.requests.slice(0, MAX_REQUESTS).map(sanitizeRequest).filter(Boolean)
    : [];

  const rawLb = isPlainObject(cleaned.leaveBalance) ? cleaned.leaveBalance : {};
  const leaveBalance = {
    annualGranted: Number(finiteNumber(rawLb.annualGranted, base.leaveBalance.annualGranted, 0, 100).toFixed(2)),
    annualUsedBase: Number(finiteNumber(rawLb.annualUsedBase, base.leaveBalance.annualUsedBase, 0, 100).toFixed(2)),
    nextGrantDate: typeof rawLb.nextGrantDate === 'string' && DATE_KEY_RE.test(rawLb.nextGrantDate)
      ? rawLb.nextGrantDate
      : base.leaveBalance.nextGrantDate,
    expiringDays: Number(finiteNumber(rawLb.expiringDays, base.leaveBalance.expiringDays, 0, 100).toFixed(2)),
    expiringDate: typeof rawLb.expiringDate === 'string' && DATE_KEY_RE.test(rawLb.expiringDate)
      ? rawLb.expiringDate
      : base.leaveBalance.expiringDate,
    compDays: Number(finiteNumber(rawLb.compDays, base.leaveBalance.compDays, 0, 100).toFixed(2)),
    subDays: Number(finiteNumber(rawLb.subDays, base.leaveBalance.subDays, 0, 100).toFixed(2)),
    specialDays: Number(finiteNumber(rawLb.specialDays, base.leaveBalance.specialDays, 0, 100).toFixed(2)),
    hourlyUsed: Math.round(finiteNumber(rawLb.hourlyUsed, base.leaveBalance.hourlyUsed, 0, 40)),
  };

  const historicalOvertime = {};
  const rawHist = isPlainObject(cleaned.historicalOvertime) ? cleaned.historicalOvertime : base.historicalOvertime;
  let hCount = 0;
  for (const [mk, mins] of Object.entries(rawHist)) {
    if (hCount >= 120) break;
    if (MONTH_KEY_RE.test(mk)) {
      historicalOvertime[mk] = Math.round(finiteNumber(mins, 0, 0, 24000));
      hCount += 1;
    }
  }

  const rawTeam = Array.isArray(cleaned.team)
    ? cleaned.team.slice(0, MAX_TEAM).map(sanitizeTeamMember).filter(Boolean)
    : [];
  const team = rawTeam.length > 0 ? rawTeam : base.team;

  const rawSet = isPlainObject(cleaned.settings) ? cleaned.settings : {};
  const roundUnit = Number(rawSet.roundingUnit);
  const settings = {
    roundingUnit: [1, 5, 10, 15].includes(roundUnit) ? roundUnit : 1,
    roundingMode: ['none', 'employee-favor', 'nearest'].includes(rawSet.roundingMode) ? rawSet.roundingMode : 'none',
    autoBreakDeduction: Boolean(rawSet.autoBreakDeduction),
    hourlyWage: Math.round(finiteNumber(rawSet.hourlyWage, base.settings.hourlyWage, 0, 100000)),
    closingDay: ['end', '20', '15'].includes(rawSet.closingDay) ? rawSet.closingDay : 'end',
    gpsEnabled: Boolean(rawSet.gpsEnabled),
    chimeEnabled: rawSet.chimeEnabled === undefined ? true : Boolean(rawSet.chimeEnabled),
    officeName: typeof rawSet.officeName === 'string' ? rawSet.officeName.trim().slice(0, 60) : base.settings.officeName,
    officeLat: finiteNumber(rawSet.officeLat, base.settings.officeLat, -90, 90),
    officeLng: finiteNumber(rawSet.officeLng, base.settings.officeLng, -180, 180),
    officeRadius: Math.round(finiteNumber(rawSet.officeRadius, base.settings.officeRadius, 50, 5000)),
  };

  return {
    schemaVersion: 1,
    patterns,
    schedules,
    records,
    closedMonths,
    requests,
    leaveBalance,
    historicalOvertime,
    team,
    settings,
  };
}

function storageKeyForUser(userId) {
  const safe = String(userId || 'demo_emp').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return `${APP_CONFIG.storagePrefix}data_${safe}`;
}

export function loadUserState(userId) {
  const key = storageKeyForUser(userId);
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      const seed = createSeedState();
      setTimeout(() => saveUserState(userId, seed), 50);
      return seed;
    }
    const cleaned = stripDangerousKeys(JSON.parse(raw));
    const sanitized = sanitizeStateObject(cleaned);
    if (!sanitized) {
      const seed = createSeedState();
      saveUserState(userId, seed);
      return seed;
    }
    return sanitized;
  } catch {
    const seed = createSeedState();
    saveUserState(userId, seed);
    return seed;
  }
}

export function saveUserState(userId, state) {
  const key = storageKeyForUser(userId);
  try {
    window.localStorage.setItem(key, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function validateImportedState(jsonText) {
  if (typeof jsonText !== 'string') return null;
  const byteLen = new TextEncoder().encode(jsonText).length;
  if (byteLen > APP_CONFIG.maxImportBytes) return null;
  try {
    const raw = JSON.parse(jsonText);
    const cleaned = stripDangerousKeys(raw);
    if (!isPlainObject(cleaned)) return null;
    if (cleaned.records !== undefined && !isPlainObject(cleaned.records)) return null;
    if (cleaned.schedules !== undefined && !isPlainObject(cleaned.schedules)) return null;
    if (cleaned.closedMonths !== undefined && !isPlainObject(cleaned.closedMonths)) return null;
    if (cleaned.patterns !== undefined && !Array.isArray(cleaned.patterns)) return null;
    if (cleaned.requests !== undefined && !Array.isArray(cleaned.requests)) return null;
    if (cleaned.team !== undefined && !Array.isArray(cleaned.team)) return null;
    if (cleaned.leaveBalance !== undefined && !isPlainObject(cleaned.leaveBalance)) return null;
    if (cleaned.settings !== undefined && !isPlainObject(cleaned.settings)) return null;
    return sanitizeStateObject(cleaned);
  } catch {
    return null;
  }
}

/** Reconcile non-annual leave balance counters when a day's leaveType changes */
export function reconcileLeaveBalances(state, prevLeaveType, prevHours, nextLeaveType, nextHours) {
  const lb = state.leaveBalance;
  if (!lb) return;
  if (prevLeaveType === nextLeaveType && prevLeaveType !== 'paid_hour') return;

  // Refund previous
  if (prevLeaveType === 'comp') lb.compDays = Number((lb.compDays + 1).toFixed(2));
  else if (prevLeaveType === 'sub') lb.subDays = Number((lb.subDays + 1).toFixed(2));
  else if (prevLeaveType === 'special') lb.specialDays = Number((lb.specialDays + 1).toFixed(2));
  else if (prevLeaveType === 'paid_hour') {
    lb.hourlyUsed = Math.max(0, Math.round(finiteNumber(lb.hourlyUsed, 0, 0, 40) - finiteNumber(prevHours, 0, 0, 7)));
  }

  // Deduct next
  if (nextLeaveType === 'comp') lb.compDays = Math.max(0, Number((lb.compDays - 1).toFixed(2)));
  else if (nextLeaveType === 'sub') lb.subDays = Math.max(0, Number((lb.subDays - 1).toFixed(2)));
  else if (nextLeaveType === 'special') lb.specialDays = Math.max(0, Number((lb.specialDays - 1).toFixed(2)));
  else if (nextLeaveType === 'paid_hour') {
    lb.hourlyUsed = Math.min(40, Math.round(finiteNumber(lb.hourlyUsed, 0, 0, 40) + finiteNumber(nextHours, 1, 1, 7)));
  }
}

/**
 * Apply an approved request's effect directly onto attendance records / schedules.
 * Respects closed months, prevents double application (`req.applied`), clears stale open breaks,
 * and reconciles prior leave types before deducting balances.
 */
export function applyApprovedRequest(state, req) {
  if (!req || !req.isMine || req.applied) return false;
  const dk = req.date;
  if (!DATE_KEY_RE.test(dk || '')) return false;
  if (state.closedMonths && state.closedMonths[dk.slice(0, 7)]) return false;

  const payload = isPlainObject(req.payload) ? req.payload : {};
  const existing = state.records[dk] ? structuredClone(state.records[dk]) : { breaks: [], logs: [] };
  const prevLeave = existing.leaveType || '';
  const prevHours = finiteNumber(existing.paidLeaveHours, 0, 0, 7);

  if (req.type === 'punch_correction') {
    if (payload.clockIn !== undefined) existing.clockIn = sanitizeTimeStr(payload.clockIn);
    if (payload.clockOut !== undefined) existing.clockOut = sanitizeTimeStr(payload.clockOut);
    if (payload.manualBreakMinutes !== undefined && payload.manualBreakMinutes !== '') {
      existing.manualBreakMinutes = Math.round(finiteNumber(payload.manualBreakMinutes, 0, 0, 720));
      // Clear stale unclosed/conflicting break intervals so open_break error resolves cleanly
      existing.breaks = [];
    }
    if (payload.location && VALID_LOCS.has(payload.location)) existing.location = payload.location;
    existing.note = req.reason || existing.note || '';
    existing.confirmed = true;
    state.records[dk] = existing;
    return true;
  }
  if (req.type === 'leave') {
    const nextLeave = VALID_LEAVES.has(payload.leaveType) && payload.leaveType ? payload.leaveType : 'paid_full';
    const nextHours = nextLeave === 'paid_hour' ? Math.round(finiteNumber(payload.paidLeaveHours, 1, 1, 7)) : 0;
    reconcileLeaveBalances(state, prevLeave, prevHours, nextLeave, nextHours);
    existing.leaveType = nextLeave;
    existing.paidLeaveHours = nextHours;
    if (['paid_full', 'comp', 'sub', 'special'].includes(nextLeave)) {
      existing.clockIn = '';
      existing.clockOut = '';
      existing.breaks = [];
      delete existing.manualBreakMinutes;
    }
    existing.note = req.reason || existing.note || '';
    existing.confirmed = true;
    state.records[dk] = existing;
    return true;
  }
  if (req.type === 'shift_change' && payload.patternId) {
    state.schedules[dk] = String(payload.patternId).slice(0, 32);
    return true;
  }
  if (req.type === 'direct') {
    existing.location = 'direct';
    existing.note = req.reason || existing.note || '';
    state.records[dk] = existing;
    return true;
  }
  if (req.type === 'overtime') {
    existing.approvedOvertimeMinutes = Math.round(finiteNumber(payload.overtimeMinutes, 0, 0, 600));
    state.records[dk] = existing;
    return true;
  }
  return false;
}

/**
 * Calculate annual paid leave summary strictly within the current 1-year grant period.
 * Per Japan Labor Standards Act Art. 39(7), hourly paid leave (`paid_hour`) reduces remaining balance
 * but does NOT count toward the mandatory 5-day annual acquisition obligation.
 */
export function computePaidLeaveSummary(state) {
  const lb = isPlainObject(state.leaveBalance) ? state.leaveBalance : {};
  const nextDt = parseDateKey(lb.nextGrantDate);
  let periodStart = '';
  let periodEnd = '';
  if (nextDt) {
    const startDt = new Date(nextDt.getFullYear() - 1, nextDt.getMonth(), nextDt.getDate());
    periodStart = toDateKey(startDt);
    periodEnd = toDateKey(nextDt);
  }

  let totalRecordDays = 0;
  let mandatoryRecordDays = 0;
  for (const [dk, rec] of Object.entries(state.records || {})) {
    if (!rec || !rec.leaveType) continue;
    if (periodStart && (dk < periodStart || dk >= periodEnd)) continue;
    if (rec.leaveType === 'paid_full') {
      totalRecordDays += 1;
      mandatoryRecordDays += 1;
    } else if (rec.leaveType === 'paid_am' || rec.leaveType === 'paid_pm') {
      totalRecordDays += 0.5;
      mandatoryRecordDays += 0.5;
    } else if (rec.leaveType === 'paid_hour') {
      totalRecordDays += finiteNumber(rec.paidLeaveHours, 0, 0, 7) / 8;
    }
  }

  const granted = finiteNumber(lb.annualGranted, 20, 0, 100);
  const baseUsed = finiteNumber(lb.annualUsedBase, 0, 0, 100);
  const used = Number((baseUsed + totalRecordDays).toFixed(2));
  const mandatoryUsed = Number((baseUsed + mandatoryRecordDays).toFixed(2));
  const remaining = Number(Math.max(0, granted - used).toFixed(2));
  const mandatoryTarget = APP_CONFIG.laborLaw.mandatoryPaidLeaveDays;
  const mandatoryShortfall = Number(Math.max(0, mandatoryTarget - mandatoryUsed).toFixed(2));
  return { granted, used, mandatoryUsed, remaining, mandatoryTarget, mandatoryShortfall };
}
