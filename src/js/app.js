import { APP_CONFIG } from './config.js';
import { LANGUAGES, ICONS, getLangMeta, renderFlagSvg } from './flags.js';
import {
  ensureLangLoaded,
  formatCurrencyJPY,
  formatLocalizedDate,
  resolveInitialLang,
  t,
} from './i18n.js';
import {
  getDayType,
  getJpHoliday,
  getMonthDates,
  nowTimeHHMM,
  pad2,
  parseDateKey,
  shiftMonthKey,
  toDateKey,
  toMonthKey,
} from './holidays.js';
import {
  aggregateMonthlyMetrics,
  buildCsv,
  calculateDailyMetrics,
  computeLiveElapsedMinutes,
  escapeHtml,
  finiteNumber,
  formatHoursDecimal,
  formatMinutes,
  haversineMeters,
  sanitizeAvatarUrl,
  sanitizeFilenamePart,
} from './calc.js';
import {
  applyApprovedRequest,
  computePaidLeaveSummary,
  createSeedState,
  getPatternLabel,
  loadUserState,
  reconcileLeaveBalances,
  saveUserState,
  validateImportedState,
} from './store.js';
import {
  DEMO_USERS,
  disableGoogleAutoSelect,
  getUserInitials,
  initGoogleOneTap,
  isGoogleOneTapEligibleOrigin,
  loadSavedUser,
  saveUser,
} from './auth.js';
import {
  renderDailyHoursChart,
  renderLocationDonutChart,
  renderOvertimeTrendChart,
} from './charts.js';
import { playPunchChime } from './audio.js';

const THEME_KEY = `${APP_CONFIG.storagePrefix}theme`;
const LANG_KEY = `${APP_CONFIG.storagePrefix}lang`;
const NAV_ORDER = ['recorder', 'timecard', 'schedule', 'requests', 'leave', 'analytics', 'team', 'guide'];

const ui = {
  lang: resolveInitialLang(),
  theme: 'light',
  view: 'recorder',
  monthKey: toMonthKey(new Date()),
  timecardFilter: 'all',
  requestTab: 'mine',
  teamSearch: '',
  teamStatusFilter: 'all',
  teamDeptFilter: 'all',
  guideSearch: '',
  selectedLocation: 'office',
  selectedProject: 'PRJ-CORE',
  memoDraft: '',
  gpsStatus: '', // '', 'capturing', 'within', 'outside', 'denied'
  gpsDistance: 0,
  lastCoords: null,
  langOpen: false,
  drawerOpen: false,
  moreOpen: false,
  modal: null, // { kind, ... }
  authStatus: '',
  deferredInstallPrompt: null,
  online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
  oneTapTriggered: false,
  user: loadSavedUser(),
  state: null,
  lastFocused: null,
  toastTimer: null,
  isComposing: false,
  lastTickDate: toDateKey(new Date()),
};

// Loaded in init() so script evaluation stays tiny (<30ms)

// Sync theme from inline bootstrap script attribute
function resolveTheme() {
  const attr = document.documentElement.getAttribute('data-theme');
  if (attr === 'dark' || attr === 'light') return attr;
  try {
    const saved = window.localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
ui.theme = resolveTheme();

function applyTheme(nextTheme, persist = true) {
  ui.theme = nextTheme === 'dark' ? 'dark' : 'light';
  document.documentElement.setAttribute('data-theme', ui.theme);
  document.documentElement.style.colorScheme = ui.theme;
  const color = ui.theme === 'dark' ? '#0b1116' : '#047857';
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.setAttribute('content', color);
  });
  if (persist) {
    try {
      window.localStorage.setItem(THEME_KEY, ui.theme);
    } catch {
      // ignore
    }
  }
}

function applyLangMeta() {
  const meta = getLangMeta(ui.lang);
  document.documentElement.lang = meta.code;
  document.title = t(ui.lang, 'metaTitle');
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.setAttribute('content', t(ui.lang, 'metaDesc'));
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute('content', t(ui.lang, 'metaTitle'));
  const ogDesc = document.querySelector('meta[property="og:description"]');
  if (ogDesc) ogDesc.setAttribute('content', t(ui.lang, 'metaDesc'));
  const ogLocale = document.querySelector('meta[property="og:locale"]');
  if (ogLocale) ogLocale.setAttribute('content', meta.ogLocale);
  const canonUrl = meta.code === APP_CONFIG.defaultLang
    ? APP_CONFIG.siteUrl
    : `${APP_CONFIG.siteUrl}?lang=${meta.code}`;
  const canonEl = document.querySelector('link[rel="canonical"]');
  if (canonEl) canonEl.setAttribute('href', canonUrl);
  const ogUrl = document.querySelector('meta[property="og:url"]');
  if (ogUrl) ogUrl.setAttribute('href', canonUrl);
  const twTitle = document.querySelector('meta[name="twitter:title"]');
  if (twTitle) twTitle.setAttribute('content', t(ui.lang, 'metaTitle'));
  const twDesc = document.querySelector('meta[name="twitter:description"]');
  if (twDesc) twDesc.setAttribute('content', t(ui.lang, 'metaDesc'));
}

async function setLang(code) {
  if (!APP_CONFIG.supportedLangs.includes(code)) return;
  await ensureLangLoaded(code);
  ui.lang = code;
  ui.langOpen = false;
  try {
    window.localStorage.setItem(LANG_KEY, code);
  } catch {
    // ignore
  }
  try {
    const url = new URL(window.location.href);
    if (code === APP_CONFIG.defaultLang) {
      url.searchParams.delete('lang');
    } else {
      url.searchParams.set('lang', code);
    }
    window.history.replaceState({}, '', url.pathname + url.search + url.hash);
  } catch {
    // ignore
  }
  applyLangMeta();
  renderAll();
}

function persistState() {
  const ok = saveUserState(ui.user.sub, ui.state);
  if (!ok) {
    showToast(t(ui.lang, 'toast.storageError'), 'danger');
  }
}

function syncSelfInTeam() {
  const todayKey = toDateKey(new Date());
  const rec = ui.state.records[todayKey];
  const pat = getPatternForDate(todayKey);
  const metrics = calculateDailyMetrics(todayKey, rec, pat, ui.state.settings, todayKey);
  const selfRow = ui.state.team.find((m) => m.isSelf);
  if (selfRow) {
    selfRow.name = ui.user.name;
    selfRow.code = ui.user.code;
    selfRow.dept = ui.user.dept;
    selfRow.status = metrics.status === 'scheduled' ? 'not_started' : metrics.status;
    selfRow.clockIn = rec?.clockIn || '';
    selfRow.location = rec?.location || '';
  }
}

function getPatternById(id) {
  return ui.state.patterns.find((p) => p.id === id) || null;
}

function getPatternForDate(dateKey) {
  const assigned = ui.state.schedules[dateKey];
  if (assigned) {
    const pat = getPatternById(assigned);
    if (pat) return pat;
  }
  const dayType = getDayType(dateKey);
  if (dayType === 'sunday') return getPatternById('hol') || { id: 'hol', isOff: true, isStatutoryHoliday: true, name: 'Off' };
  if (dayType !== 'weekday') return getPatternById('off') || { id: 'off', isOff: true, isStatutoryHoliday: false, name: 'Off' };
  return getPatternById('std') || ui.state.patterns[0] || null;
}

function getActivePunchDateKey(now = new Date()) {
  const todayKey = toDateKey(now);
  const todayRec = ui.state.records[todayKey];
  if (todayRec && (todayRec.clockIn || todayRec.clockOut)) return todayKey;
  const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yestKey = toDateKey(yest);
  const yestRec = ui.state.records[yestKey];
  if (yestRec && yestRec.clockIn && !yestRec.clockOut && !isMonthClosed(yestKey.slice(0, 7))) {
    // Allow night-shift employee to punch out or finish break after midnight (up to 16h window)
    const inM = Number(yestRec.clockIn.slice(0, 2)) * 60 + Number(yestRec.clockIn.slice(3, 5));
    const nowM = now.getHours() * 60 + now.getMinutes() + 1440;
    if (nowM - inM <= 960) return yestKey;
  }
  return todayKey;
}

function getLeadingWorkStreak(monthKey) {
  const prevMk = shiftMonthKey(monthKey, -1);
  const prevDates = getMonthDates(prevMk);
  const todayKey = toDateKey(new Date());
  let streak = 0;
  for (let i = prevDates.length - 1; i >= 0; i--) {
    const dk = prevDates[i];
    const m = calculateDailyMetrics(dk, ui.state.records[dk], getPatternForDate(dk), ui.state.settings, todayKey);
    if (m.netWorkMinutes > 0 || m.status === 'working' || m.status === 'on_break') {
      streak += 1;
    } else {
      break;
    }
  }
  return streak;
}

function getMonthDailyMetrics(monthKey) {
  const todayKey = toDateKey(new Date());
  return getMonthDates(monthKey).map((dk) =>
    calculateDailyMetrics(dk, ui.state.records[dk], getPatternForDate(dk), ui.state.settings, todayKey)
  );
}

function getMonthAggregate(monthKey, daily = null, includeStreak = true) {
  const list = daily || getMonthDailyMetrics(monthKey);
  return aggregateMonthlyMetrics(list, {
    hourlyWage: ui.state.settings.hourlyWage,
    leadingWorkStreak: includeStreak ? getLeadingWorkStreak(monthKey) : 0,
  });
}

function isMonthClosed(monthKey) {
  return Boolean(ui.state.closedMonths && ui.state.closedMonths[monthKey]);
}

function showToast(message, tone = 'success') {
  const host = document.getElementById('toast-host');
  if (!host) return;
  host.innerHTML = `<div class="toast toast-${escapeHtml(tone)}" role="status">
    <span class="toast-dot" aria-hidden="true"></span>
    <span>${escapeHtml(message)}</span>
  </div>`;
  if (ui.toastTimer) clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => {
    host.innerHTML = '';
  }, 3600);
}

function formatMonthTitle(monthKey) {
  const dt = parseDateKey(`${monthKey}-01`);
  if (!dt) return monthKey;
  return formatLocalizedDate(dt, ui.lang, { year: 'numeric', month: 'long' });
}

function formatDayShort(dateKey) {
  const dt = parseDateKey(dateKey);
  if (!dt) return { dayNum: '', wd: '', monthNum: '', label: dateKey };
  const dayNum = dt.getDate();
  const monthNum = dt.getMonth() + 1;
  const wd = formatLocalizedDate(dt, ui.lang, { weekday: 'short' });
  const label = ui.lang === 'vi' ? `${dayNum}/${monthNum}` : `${monthNum}/${dayNum}`;
  return { dayNum, wd, monthNum, label };
}

function getPendingApprovalsCount() {
  return ui.state.requests.filter((r) => r.status === 'pending').length;
}

function statusBadgeHtml(statusKey) {
  const map = {
    working: 'badge-emerald',
    on_break: 'badge-amber',
    completed: 'badge-sky',
    confirmed: 'badge-teal',
    leave: 'badge-info',
    absence: 'badge-danger',
    error: 'badge-danger',
    not_started: 'badge-neutral',
    off: 'badge-neutral',
    scheduled: 'badge-neutral',
    pending: 'badge-amber',
    approved: 'badge-emerald',
    rejected: 'badge-danger',
    cancelled: 'badge-neutral',
    closed: 'badge-teal',
    open: 'badge-neutral',
  };
  const safeKey = Object.hasOwn(map, statusKey) ? statusKey : 'not_started';
  const cls = map[safeKey];
  return `<span class="badge ${cls}">${escapeHtml(t(ui.lang, `status.${safeKey}`))}</span>`;
}

function avatarHtml(user, size = 'sm') {
  const pic = sanitizeAvatarUrl(user.picture);
  if (pic) {
    return `<img class="avatar avatar-${size}" src="${escapeHtml(pic)}" alt="${escapeHtml(user.name)}" width="${size === 'lg' ? 48 : 30}" height="${size === 'lg' ? 48 : 30}" referrerpolicy="no-referrer" decoding="async">`;
  }
  return `<span class="avatar avatar-fallback avatar-${size}" aria-hidden="true">${escapeHtml(getUserInitials(user.name))}</span>`;
}

// =========================================================================
// Punching & GPS Logic
// =========================================================================
function captureGpsOnce() {
  if (!navigator.geolocation) {
    ui.gpsStatus = 'denied';
    renderView();
    return Promise.resolve(null);
  }
  ui.gpsStatus = 'capturing';
  const badge = document.getElementById('gps-pill');
  if (badge) badge.textContent = t(ui.lang, 'recorder.gpsCapturing');

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const dist = haversineMeters(
          lat,
          lng,
          finiteNumber(ui.state.settings.officeLat, APP_CONFIG.defaultOffice.lat, -90, 90),
          finiteNumber(ui.state.settings.officeLng, APP_CONFIG.defaultOffice.lng, -180, 180)
        );
        const radius = Number(ui.state.settings.officeRadius) || 300;
        ui.lastCoords = { lat, lng, dist };
        ui.gpsDistance = dist;
        ui.gpsStatus = dist <= radius ? 'within' : 'outside';
        resolve(ui.lastCoords);
      },
      () => {
        ui.gpsStatus = 'denied';
        ui.lastCoords = null;
        resolve(null);
      },
      { enableHighAccuracy: false, timeout: 4500, maximumAge: 60000 }
    );
  });
}

async function performPunch(kind, isIcSim = false) {
  const now = new Date();
  const todayKey = kind === 'in' ? toDateKey(now) : getActivePunchDateKey(now);
  const currentMonth = todayKey.slice(0, 7);
  if (isMonthClosed(currentMonth)) {
    playPunchChime('error', ui.state.settings.chimeEnabled);
    showToast(t(ui.lang, 'recorder.monthLocked'), 'danger');
    return;
  }

  let coords = ui.lastCoords;
  if (ui.state.settings.gpsEnabled && !coords) {
    coords = await captureGpsOnce();
  }

  const timeStr = nowTimeHHMM(now);
  const existing = ui.state.records[todayKey]
    ? structuredClone(ui.state.records[todayKey])
    : { clockIn: '', clockOut: '', breaks: [], location: ui.selectedLocation, project: ui.selectedProject, note: '', logs: [], confirmed: false };

  if (!Array.isArray(existing.breaks)) existing.breaks = [];
  if (!Array.isArray(existing.logs)) existing.logs = [];

  const memo = ui.memoDraft.trim().slice(0, 140);
  const loc = ui.selectedLocation;
  const logBase = {
    time: timeStr,
    location: loc,
    project: ui.selectedProject,
    memo,
    source: isIcSim ? 'ic' : 'web',
    coords: coords ? { lat: coords.lat, lng: coords.lng, dist: coords.dist } : null,
  };

  const openBreak = existing.breaks.find((b) => b.start && !b.end);

  if (kind === 'in') {
    if (existing.clockIn && !existing.clockOut) return;
    if (existing.clockIn && existing.clockOut) {
      showToast(t(ui.lang, 'toast.alreadyDone'), 'warn');
      return;
    }
    existing.clockIn = timeStr;
    existing.location = loc;
    existing.project = ui.selectedProject;
    if (memo) existing.note = memo;
    existing.leaveType = ['paid_am', 'paid_pm', 'paid_hour'].includes(existing.leaveType) ? existing.leaveType : '';
    existing.logs.push({ ...logBase, type: 'in' });
    playPunchChime('in', ui.state.settings.chimeEnabled);
    showToast(
      isIcSim
        ? t(ui.lang, 'toast.icSimulated', { action: t(ui.lang, 'recorder.clockIn'), time: timeStr })
        : t(ui.lang, 'toast.clockedIn', { time: timeStr }),
      'success'
    );
  } else if (kind === 'break_start') {
    if (!existing.clockIn || existing.clockOut || openBreak) return;
    existing.breaks.push({ start: timeStr, end: '' });
    existing.logs.push({ ...logBase, type: 'break_start' });
    playPunchChime('breakStart', ui.state.settings.chimeEnabled);
    showToast(t(ui.lang, 'toast.breakStarted', { time: timeStr }), 'info');
  } else if (kind === 'break_end') {
    if (!openBreak) return;
    openBreak.end = timeStr;
    existing.logs.push({ ...logBase, type: 'break_end' });
    playPunchChime('breakEnd', ui.state.settings.chimeEnabled);
    showToast(t(ui.lang, 'toast.breakEnded', { time: timeStr }), 'success');
  } else if (kind === 'out') {
    if (!existing.clockIn || existing.clockOut) return;
    if (openBreak) {
      openBreak.end = timeStr;
      existing.logs.push({ ...logBase, type: 'break_end', memo: 'Auto-closed' });
    }
    existing.clockOut = timeStr;
    if (memo) existing.note = existing.note ? `${existing.note} / ${memo}` : memo;
    existing.logs.push({ ...logBase, type: 'out' });
    playPunchChime('out', ui.state.settings.chimeEnabled);
    showToast(
      openBreak
        ? t(ui.lang, 'toast.closeBreakFirst')
        : isIcSim
          ? t(ui.lang, 'toast.icSimulated', { action: t(ui.lang, 'recorder.clockOut'), time: timeStr })
          : t(ui.lang, 'toast.clockedOut', { time: timeStr }),
      'success'
    );
  }

  ui.memoDraft = '';
  ui.state.records[todayKey] = existing;
  syncSelfInTeam();
  persistState();
  renderAll();
}

function simulateIcPunch() {
  const todayKey = getActivePunchDateKey(new Date());
  const rec = ui.state.records[todayKey];
  if (!rec || !rec.clockIn) {
    performPunch('in', true);
  } else if (!rec.clockOut) {
    performPunch('out', true);
  } else {
    showToast(t(ui.lang, 'toast.alreadyDone'), 'warn');
  }
}

// =========================================================================
// Shell & Navigation Rendering
// =========================================================================
function renderSidebar() {
  const el = document.getElementById('sidebar-nav');
  if (!el) return;
  const pendingCount = getPendingApprovalsCount();
  const items = [
    { id: 'recorder', icon: ICONS.clock },
    { id: 'timecard', icon: ICONS.table },
    { id: 'schedule', icon: ICONS.calendar },
    { id: 'requests', icon: ICONS.inbox, badge: pendingCount },
    { id: 'leave', icon: ICONS.sunLeave },
    { id: 'analytics', icon: ICONS.chart },
    { id: 'team', icon: ICONS.users },
    { id: 'guide', icon: ICONS.help },
  ];

  el.innerHTML = items
    .map((it) => {
      const active = ui.view === it.id;
      const badgeHtml =
        it.badge && it.badge > 0
          ? `<span class="nav-badge tabular" aria-label="${it.badge}">${it.badge}</span>`
          : '';
      return `<button type="button" class="nav-item${active ? ' is-active' : ''}" data-action="nav" data-view="${it.id}" ${active ? 'aria-current="page"' : ''}>
        ${it.icon}
        <span class="nav-label">${escapeHtml(t(ui.lang, `nav.${it.id}`))}</span>
        ${badgeHtml}
      </button>`;
    })
    .join('');

  const brandSub = document.getElementById('brand-sub');
  if (brandSub) brandSub.textContent = t(ui.lang, 'brandSub');

  const roleBox = document.getElementById('sidebar-role');
  if (roleBox) {
    roleBox.innerHTML = `
      <span class="role-caption">${escapeHtml(t(ui.lang, 'topbar.roleLabel'))}</span>
      <div class="seg-control" role="group" aria-label="${escapeHtml(t(ui.lang, 'topbar.roleLabel'))}">
        <button type="button" class="seg-btn${ui.user.role === 'employee' ? ' is-active' : ''}" aria-pressed="${ui.user.role === 'employee'}" data-action="set-role" data-role="employee">${escapeHtml(t(ui.lang, 'topbar.roleEmployee'))}</button>
        <button type="button" class="seg-btn${ui.user.role === 'admin' ? ' is-active' : ''}" aria-pressed="${ui.user.role === 'admin'}" data-action="set-role" data-role="admin">${escapeHtml(t(ui.lang, 'topbar.roleAdmin'))}</button>
      </div>
    `;
  }
}

function renderBottomNav() {
  const el = document.getElementById('bottom-nav');
  if (!el) return;
  const pendingCount = getPendingApprovalsCount();
  const primary = [
    { id: 'recorder', icon: ICONS.clock },
    { id: 'timecard', icon: ICONS.table },
    { id: 'schedule', icon: ICONS.calendar },
    { id: 'requests', icon: ICONS.inbox, badge: pendingCount },
  ];
  const inMore = ['leave', 'analytics', 'team', 'guide'].includes(ui.view);
  el.innerHTML =
    primary
      .map((it) => {
        const active = ui.view === it.id;
        return `<button type="button" class="bnav-btn${active ? ' is-active' : ''}" data-action="nav" data-view="${it.id}" ${active ? 'aria-current="page"' : ''}>
          <span class="bnav-ic-wrap">${it.icon}${it.badge ? `<span class="bnav-dot">${it.badge}</span>` : ''}</span>
          <span class="bnav-lbl">${escapeHtml(t(ui.lang, `nav.${it.id}`))}</span>
        </button>`;
      })
      .join('') +
    `<button type="button" class="bnav-btn${inMore || ui.moreOpen ? ' is-active' : ''}" data-action="toggle-more" aria-expanded="${ui.moreOpen}" aria-controls="more-sheet">
      <span class="bnav-ic-wrap">${ICONS.more}</span>
      <span class="bnav-lbl">${escapeHtml(t(ui.lang, 'nav.more'))}</span>
    </button>`;

  const sheet = document.getElementById('more-sheet');
  if (sheet) {
    sheet.hidden = !ui.moreOpen;
    if (ui.moreOpen) {
      const secondary = [
        { id: 'leave', icon: ICONS.sunLeave },
        { id: 'analytics', icon: ICONS.chart },
        { id: 'team', icon: ICONS.users },
        { id: 'guide', icon: ICONS.help },
      ];
      const isFs = Boolean(document.fullscreenElement);
      sheet.innerHTML = `<div class="sheet-panel" role="dialog" aria-label="${escapeHtml(t(ui.lang, 'nav.more'))}">
        <div class="sheet-grid">
          ${secondary
            .map(
              (s) => `<button type="button" class="sheet-tile${ui.view === s.id ? ' is-active' : ''}" data-action="nav" data-view="${s.id}">
              ${s.icon}<span>${escapeHtml(t(ui.lang, `nav.${s.id}`))}</span>
            </button>`
            )
            .join('')}
        </div>
        <div class="sheet-footer">
          <div class="seg-control" role="group" aria-label="${escapeHtml(t(ui.lang, 'topbar.roleLabel'))}">
            <button type="button" class="seg-btn${ui.user.role === 'employee' ? ' is-active' : ''}" aria-pressed="${ui.user.role === 'employee'}" data-action="set-role" data-role="employee">${escapeHtml(t(ui.lang, 'topbar.roleEmployee'))}</button>
            <button type="button" class="seg-btn${ui.user.role === 'admin' ? ' is-active' : ''}" aria-pressed="${ui.user.role === 'admin'}" data-action="set-role" data-role="admin">${escapeHtml(t(ui.lang, 'topbar.roleAdmin'))}</button>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" data-action="toggle-fullscreen">
            ${isFs ? ICONS.compress : ICONS.expand}
            <span>${escapeHtml(t(ui.lang, isFs ? 'topbar.fullscreenExit' : 'topbar.fullscreenEnter'))}</span>
          </button>
        </div>
      </div>`;
    } else {
      sheet.innerHTML = '';
    }
  }
}

function renderTopbar() {
  const skip = document.getElementById('skip-link');
  if (skip) skip.textContent = t(ui.lang, 'skipToContent');

  const menuBtn = document.getElementById('btn-menu');
  if (menuBtn) {
    menuBtn.setAttribute('aria-label', t(ui.lang, 'topbar.menu'));
    menuBtn.setAttribute('aria-expanded', String(ui.drawerOpen));
  }

  const crumb = document.getElementById('topbar-context');
  if (crumb) {
    const todayStr = formatLocalizedDate(new Date(), ui.lang, {
      month: 'short',
      day: 'numeric',
      weekday: 'short',
    });
    crumb.innerHTML = `<span class="ctx-view">${escapeHtml(t(ui.lang, `nav.${ui.view}`))}</span><span class="ctx-sep" aria-hidden="true">/</span><span class="ctx-date tabular">${escapeHtml(todayStr)}</span>`;
  }

  // Flag Language Dropdown
  const langWrap = document.getElementById('lang-dropdown-wrap');
  if (langWrap) {
    const cur = getLangMeta(ui.lang);
    const options = LANGUAGES.map((l) => {
      const selected = l.code === ui.lang;
      return `<li role="option" id="lang-opt-${l.code}" class="lang-option${selected ? ' is-selected' : ''}" aria-selected="${selected}" tabindex="-1" data-action="select-lang" data-lang="${l.code}">
        ${renderFlagSvg(l.code)}
        <span class="lang-opt-name">${escapeHtml(l.label)}</span>
        <span class="lang-opt-check" aria-hidden="true">${selected ? ICONS.check : ''}</span>
      </li>`;
    }).join('');

    langWrap.innerHTML = `
      <button type="button" id="lang-trigger" class="icon-pill lang-trigger" aria-haspopup="listbox" aria-expanded="${ui.langOpen}" aria-controls="lang-menu" aria-label="${escapeHtml(t(ui.lang, 'topbar.langLabel'))}: ${escapeHtml(cur.label)}" data-action="toggle-lang">
        ${renderFlagSvg(cur.code)}
        <span class="lang-label-full">${escapeHtml(cur.label)}</span>
        <span class="lang-label-short">${escapeHtml(cur.shortLabel)}</span>
        ${ICONS.chevronDown}
      </button>
      <ul id="lang-menu" class="lang-menu" role="listbox" aria-label="${escapeHtml(t(ui.lang, 'topbar.langLabel'))}" ${ui.langOpen ? '' : 'hidden'}>
        ${options}
      </ul>
    `;
  }

  // Theme Toggle
  const themeBtn = document.getElementById('btn-theme');
  if (themeBtn) {
    const isDark = ui.theme === 'dark';
    const lbl = t(ui.lang, isDark ? 'topbar.themeLight' : 'topbar.themeDark');
    themeBtn.setAttribute('aria-label', lbl);
    themeBtn.setAttribute('title', lbl);
    themeBtn.innerHTML = isDark ? ICONS.sun : ICONS.moon;
  }

  // Fullscreen Toggle
  const fsBtn = document.getElementById('btn-fullscreen');
  if (fsBtn) {
    const isFs = Boolean(document.fullscreenElement);
    const lbl = t(ui.lang, isFs ? 'topbar.fullscreenExit' : 'topbar.fullscreenEnter');
    fsBtn.setAttribute('aria-label', lbl);
    fsBtn.setAttribute('title', lbl);
    fsBtn.innerHTML = isFs ? ICONS.compress : ICONS.expand;
  }

  // PWA Install Button
  const installBtn = document.getElementById('btn-install');
  if (installBtn) {
    installBtn.hidden = !ui.deferredInstallPrompt;
    installBtn.innerHTML = `${ICONS.download}<span class="install-lbl">${escapeHtml(t(ui.lang, 'topbar.installPwa'))}</span>`;
    installBtn.setAttribute('aria-label', t(ui.lang, 'topbar.installPwa'));
  }

  // Account / Google One Tap Button
  const acctBtn = document.getElementById('btn-account');
  if (acctBtn) {
    const isGoogle = ui.user.provider === 'google';
    acctBtn.setAttribute(
      'aria-label',
      isGoogle ? `${t(ui.lang, 'topbar.account')}: ${ui.user.name}` : t(ui.lang, 'topbar.signIn')
    );
    acctBtn.innerHTML = `${avatarHtml(ui.user, 'sm')}<span class="acct-name">${escapeHtml(
      isGoogle ? ui.user.name : t(ui.lang, 'topbar.signIn')
    )}</span>`;
  }

  // Offline Banner
  const off = document.getElementById('offline-banner');
  if (off) {
    off.hidden = ui.online;
    off.innerHTML = `${ICONS.wifiOff}<span>${escapeHtml(t(ui.lang, 'offlineBanner'))}</span>`;
  }

  // Sidebar drawer state
  const shell = document.getElementById('app-shell');
  if (shell) shell.classList.toggle('drawer-open', ui.drawerOpen);
  const backdrop = document.getElementById('drawer-backdrop');
  if (backdrop) backdrop.hidden = !ui.drawerOpen;
}

// =========================================================================
// Views
// =========================================================================
function renderRecorderView() {
  const now = new Date();
  const todayKey = getActivePunchDateKey(now);
  const currentMonth = toMonthKey(now);
  const rec = ui.state.records[todayKey] || null;
  const pat = getPatternForDate(todayKey);
  const todayMetrics = calculateDailyMetrics(todayKey, rec, pat, ui.state.settings, todayKey);
  const monthDaily = getMonthDailyMetrics(currentMonth);
  const monthAgg = getMonthAggregate(currentMonth, monthDaily, false);
  const leaveSum = computePaidLeaveSummary(ui.state);
  const pendingCount = getPendingApprovalsCount();
  const closed = isMonthClosed(currentMonth);

  const live = computeLiveElapsedMinutes(rec, now);
  const targetMin = todayMetrics.scheduledMinutes || 480;
  const pct = Math.min(100, Math.round((live.work / Math.max(1, targetMin)) * 100));

  const isClockedIn = Boolean(rec?.clockIn);
  const isClockedOut = Boolean(rec?.clockOut);
  const isOnBreak = todayMetrics.hasOpenBreak;

  const canIn = !closed && !isClockedIn;
  const canOut = !closed && isClockedIn && !isClockedOut;
  const canBreakStart = !closed && isClockedIn && !isClockedOut && !isOnBreak;
  const canBreakEnd = !closed && isClockedIn && !isClockedOut && isOnBreak;

  const dateFull = formatLocalizedDate(now, ui.lang, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });
  const timeStr = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
  const secStr = pad2(now.getSeconds());
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Tokyo';

  const shiftLabel = pat
    ? `${getPatternLabel(pat, ui.lang)}${!pat.isOff && pat.start ? ` ${pat.start}–${pat.end}` : ''}`
    : '-';

  const gpsText = !ui.state.settings.gpsEnabled
    ? t(ui.lang, 'recorder.gpsOff')
    : ui.gpsStatus === 'capturing'
      ? t(ui.lang, 'recorder.gpsCapturing')
      : ui.gpsStatus === 'within'
        ? t(ui.lang, 'recorder.gpsWithin', { m: ui.gpsDistance })
        : ui.gpsStatus === 'outside'
          ? t(ui.lang, 'recorder.gpsOutside', { m: ui.gpsDistance })
          : ui.gpsStatus === 'denied'
            ? t(ui.lang, 'recorder.gpsDenied')
            : t(ui.lang, 'recorder.gpsReady');

  const locations = ['office', 'remote', 'direct', 'trip'];
  const projects = ['PRJ-CORE', 'PRJ-CLOUD', 'PRJ-APP', 'OPS-GENERAL'];
  const logs = Array.isArray(rec?.logs) ? rec.logs : [];

  const logTypeMap = {
    in: { lbl: t(ui.lang, 'recorder.clockIn'), cls: 'dot-emerald' },
    out: { lbl: t(ui.lang, 'recorder.clockOut'), cls: 'dot-sky' },
    break_start: { lbl: t(ui.lang, 'recorder.breakStart'), cls: 'dot-amber' },
    break_end: { lbl: t(ui.lang, 'recorder.breakEnd'), cls: 'dot-teal' },
  };

  const otPct = Math.min(100, Math.round((monthAgg.overtimeMinutes / APP_CONFIG.laborLaw.overtimeLimitMonthly) * 100));
  const otTone =
    monthAgg.overtimeMinutes >= APP_CONFIG.laborLaw.overtimeLimitMonthly
      ? 'danger'
      : monthAgg.overtimeMinutes >= APP_CONFIG.laborLaw.overtimeWarnMinutes
        ? 'warn'
        : 'ok';

  // Action-required alerts
  const alertRows = [];
  for (const d of monthDaily) {
    if (d.errors.length > 0) {
      alertRows.push({
        tone: 'danger',
        date: d.dateKey,
        text: `${d.dateKey} — ${d.errors.map((e) => t(ui.lang, `errors.${e}`)).join(', ')}`,
        actionHtml: `<button type="button" class="btn btn-sm btn-outline" data-action="open-edit-day" data-date="${d.dateKey}">${escapeHtml(t(ui.lang, 'recorder.fixAction'))}</button>`,
      });
    }
    if (d.warnings.length > 0) {
      alertRows.push({
        tone: 'warn',
        date: d.dateKey,
        text: `${d.dateKey} — ${d.warnings.map((w) => t(ui.lang, `errors.${w}`)).join(', ')}`,
        actionHtml: `<button type="button" class="btn btn-sm btn-outline" data-action="open-edit-day" data-date="${d.dateKey}">${escapeHtml(t(ui.lang, 'recorder.fixAction'))}</button>`,
      });
    }
  }
  if (pendingCount > 0) {
    alertRows.push({
      tone: 'info',
      text: `${t(ui.lang, 'requests.tabApprovals')}: ${pendingCount}${t(ui.lang, 'recorder.kpiItems')}`,
      actionHtml: `<button type="button" class="btn btn-sm btn-outline" data-action="nav" data-view="requests">${escapeHtml(t(ui.lang, 'recorder.quickApprove'))}</button>`,
    });
  }

  return `
    <div class="view-header">
      <div>
        <h1 id="page-title" class="page-title">${escapeHtml(t(ui.lang, 'recorder.title'))}</h1>
        <p class="page-sub">${escapeHtml(t(ui.lang, 'recorder.subtitle'))}</p>
      </div>
      <div class="view-actions">
        <button type="button" class="btn btn-outline btn-sm" data-action="ic-sim">
          ${ICONS.card}<span>${escapeHtml(t(ui.lang, 'recorder.icSimBtn'))}</span>
        </button>
      </div>
    </div>

    ${closed ? `<div class="alert-bar alert-danger" role="alert">${ICONS.lock}<span>${escapeHtml(t(ui.lang, 'recorder.monthLocked'))}</span></div>` : ''}

    <section class="kpi-grid" aria-label="KPI">
      <article class="kpi-card">
        <span class="kpi-label">${escapeHtml(t(ui.lang, 'recorder.kpiWork'))}</span>
        <strong class="kpi-value tabular">${escapeHtml(formatMinutes(monthAgg.totalWorkMinutes))}</strong>
        <span class="kpi-meta tabular">${monthAgg.workedDays} / ${monthAgg.scheduledDays}${escapeHtml(t(ui.lang, 'recorder.kpiDays'))}</span>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">${escapeHtml(t(ui.lang, 'recorder.kpiOvertime'))}</span>
        <strong class="kpi-value tabular tone-${otTone}">${escapeHtml(formatMinutes(monthAgg.overtimeMinutes))}</strong>
        <div class="mini-bar" aria-hidden="true"><span class="mini-bar-fill fill-${otTone}" style="width:${otPct}%"></span></div>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">${escapeHtml(t(ui.lang, 'recorder.kpiLeave'))}</span>
        <strong class="kpi-value tabular">${leaveSum.remaining}<span class="kpi-unit">${escapeHtml(t(ui.lang, 'recorder.kpiDays'))}</span></strong>
        <span class="kpi-meta tabular">${leaveSum.used} / ${leaveSum.granted}${escapeHtml(t(ui.lang, 'recorder.kpiDays'))}</span>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">${escapeHtml(t(ui.lang, 'recorder.kpiAlerts'))}</span>
        <strong class="kpi-value tabular${monthAgg.errorCount > 0 ? ' tone-danger' : ''}">${monthAgg.errorCount} / ${pendingCount}</strong>
        <span class="kpi-meta">${escapeHtml(t(ui.lang, isMonthClosed(currentMonth) ? 'status.closed' : 'status.open'))}</span>
      </article>
    </section>

    <div class="recorder-grid">
      <section class="surface clock-card" aria-labelledby="clock-heading">
        <div class="clock-top">
          <div class="clock-shift">
            <span class="field-caption">${escapeHtml(t(ui.lang, 'recorder.shiftLabel'))}</span>
            <span class="shift-tag">${escapeHtml(shiftLabel)}</span>
          </div>
          ${statusBadgeHtml(todayMetrics.status === 'scheduled' ? 'not_started' : todayMetrics.status)}
        </div>

        <div class="clock-face" aria-live="off">
          <h2 id="clock-heading" class="sr-only">${escapeHtml(t(ui.lang, 'recorder.shiftLabel'))}</h2>
          <p class="clock-date" id="live-date">${escapeHtml(dateFull)}</p>
          <div class="clock-digits tabular" id="live-clock">
            <span class="clock-hm">${timeStr}</span><span class="clock-sec">:${secStr}</span>
          </div>
          <p class="clock-tz">${escapeHtml(tz)} · ${escapeHtml(ui.user.name)} (${escapeHtml(ui.user.code)})</p>
        </div>

        <div class="punch-grid">
          <button type="button" id="btn-clock-in" class="punch-btn punch-in" data-action="punch" data-kind="in" ${canIn ? '' : 'disabled'}>
            <span class="punch-ic">${ICONS.logIn}</span>
            <span class="punch-title">${escapeHtml(t(ui.lang, 'recorder.clockIn'))}</span>
            <span class="punch-sub">${escapeHtml(rec?.clockIn ? rec.clockIn : t(ui.lang, 'recorder.clockInSub'))}</span>
          </button>
          <button type="button" id="btn-clock-out" class="punch-btn punch-out" data-action="punch" data-kind="out" ${canOut ? '' : 'disabled'}>
            <span class="punch-ic">${ICONS.logOut}</span>
            <span class="punch-title">${escapeHtml(t(ui.lang, 'recorder.clockOut'))}</span>
            <span class="punch-sub">${escapeHtml(rec?.clockOut ? rec.clockOut : t(ui.lang, 'recorder.clockOutSub'))}</span>
          </button>
          <button type="button" id="btn-break-start" class="punch-btn punch-break-s" data-action="punch" data-kind="break_start" ${canBreakStart ? '' : 'disabled'}>
            <span class="punch-ic">${ICONS.coffee}</span>
            <span class="punch-title">${escapeHtml(t(ui.lang, 'recorder.breakStart'))}</span>
            <span class="punch-sub">${escapeHtml(t(ui.lang, 'recorder.breakStartSub'))}</span>
          </button>
          <button type="button" id="btn-break-end" class="punch-btn punch-break-e" data-action="punch" data-kind="break_end" ${canBreakEnd ? '' : 'disabled'}>
            <span class="punch-ic">${ICONS.play}</span>
            <span class="punch-title">${escapeHtml(t(ui.lang, 'recorder.breakEnd'))}</span>
            <span class="punch-sub">${escapeHtml(t(ui.lang, 'recorder.breakEndSub'))}</span>
          </button>
        </div>

        <div class="progress-block">
          <div class="progress-stats tabular">
            <span>${escapeHtml(t(ui.lang, 'recorder.elapsedWork'))}: <strong id="live-work">${escapeHtml(formatMinutes(live.work))}</strong></span>
            <span>${escapeHtml(t(ui.lang, 'recorder.elapsedBreak'))}: <strong id="live-break">${escapeHtml(formatMinutes(live.break))}</strong></span>
            <span>${escapeHtml(t(ui.lang, 'recorder.targetHours'))}: <strong>${escapeHtml(formatMinutes(targetMin))}</strong></span>
          </div>
          <div id="live-progress-track" class="progress-track" role="progressbar" aria-label="${escapeHtml(t(ui.lang, 'recorder.elapsedWork'))}" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
            <span class="progress-fill" id="live-progress" style="width:${pct}%"></span>
          </div>
        </div>

        <div class="recorder-options">
          <div class="opt-row">
            <span class="field-label">${escapeHtml(t(ui.lang, 'recorder.locationLabel'))}</span>
            <div class="chip-group" role="group" aria-label="${escapeHtml(t(ui.lang, 'recorder.locationLabel'))}">
              ${locations
                .map(
                  (loc) => `<button type="button" class="chip${ui.selectedLocation === loc ? ' is-selected' : ''}" data-action="set-loc" data-loc="${loc}" aria-pressed="${ui.selectedLocation === loc}">${escapeHtml(t(ui.lang, `loc.${loc}`))}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="opt-inline-row">
            <div class="field-group flex-1">
              <label for="punch-memo" class="field-label">${escapeHtml(t(ui.lang, 'recorder.memoLabel'))}</label>
              <input id="punch-memo" type="text" class="input" maxlength="140" value="${escapeHtml(ui.memoDraft)}" placeholder="${escapeHtml(t(ui.lang, 'recorder.memoPlaceholder'))}" data-input="memo">
            </div>
            <div class="field-group proj-field">
              <label for="punch-project" class="field-label">${escapeHtml(t(ui.lang, 'recorder.projectLabel'))}</label>
              <select id="punch-project" class="select" data-change="project">
                ${projects.map((p) => `<option value="${p}" ${ui.selectedProject === p ? 'selected' : ''}>${p}</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="toggle-strip">
            <button type="button" class="toggle-pill${ui.state.settings.gpsEnabled ? ' is-on' : ''}" data-action="toggle-gps" aria-pressed="${ui.state.settings.gpsEnabled}">
              ${ICONS.pin}<span>${escapeHtml(t(ui.lang, 'recorder.gpsToggle'))}</span>
              <span class="pill-state" id="gps-pill">${escapeHtml(gpsText)}</span>
            </button>
            <button type="button" class="toggle-pill${ui.state.settings.chimeEnabled ? ' is-on' : ''}" data-action="toggle-chime" aria-pressed="${ui.state.settings.chimeEnabled}">
              ${ICONS.volume}<span>${escapeHtml(t(ui.lang, 'recorder.chimeToggle'))}</span>
              <span class="pill-state">${ui.state.settings.chimeEnabled ? 'ON' : 'OFF'}</span>
            </button>
          </div>
          <p class="hint-text">${escapeHtml(t(ui.lang, 'recorder.shortcutsHint'))}</p>
        </div>
      </section>

      <div class="recorder-side">
        <section class="surface side-card" aria-labelledby="timeline-heading">
          <div class="card-head">
            <h2 id="timeline-heading" class="card-title">${escapeHtml(t(ui.lang, 'recorder.timelineTitle'))}</h2>
            <button type="button" class="btn btn-ghost btn-sm" data-action="open-edit-day" data-date="${todayKey}">
              ${ICONS.edit}<span>${escapeHtml(t(ui.lang, 'recorder.editToday'))}</span>
            </button>
          </div>
          ${
            logs.length === 0
              ? `<p class="empty-msg">${escapeHtml(t(ui.lang, 'recorder.timelineEmpty'))}</p>`
              : `<ol class="timeline">
                  ${logs
                    .map((lg) => {
                      const info = Object.hasOwn(logTypeMap, lg.type) ? logTypeMap[lg.type] : logTypeMap.in;
                      const gpsMeta = lg.coords ? ` · GPS ${lg.coords.dist}m` : '';
                      const srcMeta = lg.source === 'ic' ? ' · IC/QR' : '';
                      return `<li class="timeline-item">
                        <span class="tl-dot ${info.cls}" aria-hidden="true"></span>
                        <div class="tl-body">
                          <div class="tl-top">
                            <strong>${escapeHtml(info.lbl)}</strong>
                            <time class="tl-time tabular">${escapeHtml(lg.time)}</time>
                          </div>
                          <p class="tl-meta">${escapeHtml(t(ui.lang, `loc.${lg.location || 'office'}`))}${escapeHtml(lg.project ? ` · ${lg.project}` : '')}${escapeHtml(srcMeta)}${escapeHtml(gpsMeta)}</p>
                          ${lg.memo ? `<p class="tl-memo">${escapeHtml(lg.memo)}</p>` : ''}
                        </div>
                      </li>`;
                    })
                    .join('')}
                </ol>`
          }
        </section>

        <section class="surface side-card" aria-labelledby="alerts-heading">
          <div class="card-head">
            <h2 id="alerts-heading" class="card-title">${escapeHtml(t(ui.lang, 'recorder.recentAlertsTitle'))}</h2>
          </div>
          ${
            alertRows.length === 0
              ? `<p class="empty-msg ok-msg">${ICONS.check}<span>${escapeHtml(t(ui.lang, 'recorder.noAlerts'))}</span></p>`
              : `<ul class="alert-list">
                  ${alertRows
                    .slice(0, 6)
                    .map(
                      (a) => `<li class="alert-item alert-tone-${a.tone}">
                        <span class="alert-text">${escapeHtml(a.text)}</span>
                        ${a.actionHtml}
                      </li>`
                    )
                    .join('')}
                </ul>`
          }
        </section>
      </div>
    </div>
  `;
}

function renderTimecardView() {
  const mk = ui.monthKey;
  const closed = isMonthClosed(mk);
  const daily = getMonthDailyMetrics(mk);
  const agg = getMonthAggregate(mk, daily);

  const filtered = daily.filter((d) => {
    if (ui.timecardFilter === 'error') return d.errors.length > 0 || d.warnings.length > 0;
    if (ui.timecardFilter === 'overtime') return d.overtimeMinutes > 0 || d.lateNightMinutes > 0;
    if (ui.timecardFilter === 'leave') return Boolean(d.leaveType);
    return true;
  });

  const filters = [
    { id: 'all', lbl: t(ui.lang, 'timecard.filterAll') },
    { id: 'error', lbl: `${t(ui.lang, 'timecard.filterError')} (${daily.filter((d) => d.errors.length || d.warnings.length).length})` },
    { id: 'overtime', lbl: t(ui.lang, 'timecard.filterOvertime') },
    { id: 'leave', lbl: t(ui.lang, 'timecard.filterLeave') },
  ];

  const tableRows = filtered
    .map((d) => {
      const rec = ui.state.records[d.dateKey] || {};
      const pat = getPatternForDate(d.dateKey);
      const { wd, label: dateLbl } = formatDayShort(d.dateKey);
      const holName = getJpHoliday(d.dateKey);
      const rowCls = [
        d.isToday ? 'row-today' : '',
        d.dayType === 'sunday' || d.dayType === 'holiday' ? 'row-sun' : d.dayType === 'saturday' ? 'row-sat' : '',
        d.errors.length > 0 ? 'row-error' : '',
      ]
        .filter(Boolean)
        .join(' ');

      const noteBits = [];
      if (d.leaveType) noteBits.push(t(ui.lang, `leaveTypes.${d.leaveType}`));
      for (const e of d.errors) noteBits.push(t(ui.lang, `errors.${e}`));
      for (const w of d.warnings) noteBits.push(t(ui.lang, `errors.${w}`));
      if (d.lateMinutes > 0) noteBits.push(`+${d.lateMinutes}m`);
      if (rec.note) noteBits.push(rec.note);

      const actionLabel = ui.user.role === 'admin' ? t(ui.lang, 'timecard.editBtn') : t(ui.lang, 'timecard.requestBtn');

      return `<tr class="${rowCls}">
        <td class="col-date tabular">
          <span class="date-main">${escapeHtml(dateLbl)} <span class="date-wd">(${escapeHtml(wd)})</span></span>
          ${holName ? `<span class="hol-tag">${escapeHtml(holName)}</span>` : ''}
        </td>
        <td><span class="pat-pill">${escapeHtml(getPatternLabel(pat, ui.lang))}</span></td>
        <td>${rec.location ? escapeHtml(t(ui.lang, `loc.${rec.location}`)) : '—'}</td>
        <td class="tabular">${escapeHtml(rec.clockIn || '—')}</td>
        <td class="tabular">${escapeHtml(rec.clockOut || '—')}</td>
        <td class="tabular">${d.breakMinutes > 0 ? escapeHtml(formatMinutes(d.breakMinutes)) : '—'}</td>
        <td class="tabular fw-600">${d.netWorkMinutes > 0 ? escapeHtml(formatMinutes(d.netWorkMinutes)) : '—'}</td>
        <td class="tabular${d.overtimeMinutes > 0 ? ' tone-warn fw-600' : ''}">${d.overtimeMinutes > 0 ? escapeHtml(formatMinutes(d.overtimeMinutes)) : '—'}</td>
        <td class="tabular">${d.lateNightMinutes > 0 ? escapeHtml(formatMinutes(d.lateNightMinutes)) : '—'}</td>
        <td class="col-status">
          ${statusBadgeHtml(d.status)}
          ${noteBits.length ? `<span class="row-note">${escapeHtml(noteBits.join(' · '))}</span>` : ''}
        </td>
        <td class="col-action no-print">
          <button type="button" class="btn btn-ghost btn-xs" data-action="open-edit-day" data-date="${d.dateKey}" ${closed ? 'disabled' : ''}>${escapeHtml(actionLabel)}</button>
        </td>
      </tr>`;
    })
    .join('');

  const mobileCards = filtered
    .map((d) => {
      const rec = ui.state.records[d.dateKey] || {};
      const pat = getPatternForDate(d.dateKey);
      const { wd, label: dateLbl } = formatDayShort(d.dateKey);
      const holName = getJpHoliday(d.dateKey);
      const toneCls =
        d.dayType === 'sunday' || d.dayType === 'holiday'
          ? 'mcard-sun'
          : d.dayType === 'saturday'
            ? 'mcard-sat'
            : '';
      const msgs = [
        d.leaveType ? t(ui.lang, `leaveTypes.${d.leaveType}`) : '',
        ...d.errors.map((e) => t(ui.lang, `errors.${e}`)),
        ...d.warnings.map((w) => t(ui.lang, `errors.${w}`)),
        rec.note || '',
      ].filter(Boolean);

      return `<article class="m-day-card ${toneCls}${d.isToday ? ' is-today' : ''}${d.errors.length ? ' is-error' : ''}">
        <div class="m-day-top">
          <div class="m-day-date tabular">
            <strong>${escapeHtml(dateLbl)} (${escapeHtml(wd)})</strong>
            <span class="pat-pill">${escapeHtml(getPatternLabel(pat, ui.lang))}</span>
            ${holName ? `<span class="hol-tag">${escapeHtml(holName)}</span>` : ''}
          </div>
          ${statusBadgeHtml(d.status)}
        </div>
        <div class="m-day-grid tabular">
          <div><span class="m-lbl">${escapeHtml(t(ui.lang, 'timecard.colIn'))}</span><span>${escapeHtml(rec.clockIn || '—')}</span></div>
          <div><span class="m-lbl">${escapeHtml(t(ui.lang, 'timecard.colOut'))}</span><span>${escapeHtml(rec.clockOut || '—')}</span></div>
          <div><span class="m-lbl">${escapeHtml(t(ui.lang, 'timecard.colWork'))}</span><strong>${d.netWorkMinutes > 0 ? escapeHtml(formatMinutes(d.netWorkMinutes)) : '—'}</strong></div>
          <div><span class="m-lbl">${escapeHtml(t(ui.lang, 'timecard.colOvertime'))}</span><span class="${d.overtimeMinutes > 0 ? 'tone-warn fw-600' : ''}">${d.overtimeMinutes > 0 ? escapeHtml(formatMinutes(d.overtimeMinutes)) : '—'}</span></div>
        </div>
        ${(d.breakMinutes > 0 || d.lateNightMinutes > 0) ? `<div class="m-day-sub tabular">${d.breakMinutes > 0 ? `<span>${escapeHtml(t(ui.lang, 'timecard.colBreak'))}: ${escapeHtml(formatMinutes(d.breakMinutes))}</span>` : ''}${d.lateNightMinutes > 0 ? `<span>${escapeHtml(t(ui.lang, 'timecard.colLateNight'))}: ${escapeHtml(formatMinutes(d.lateNightMinutes))}</span>` : ''}</div>` : ''}
        ${msgs.length ? `<p class="m-day-note">${escapeHtml(msgs.join(' · '))}</p>` : ''}
        <div class="m-day-foot no-print">
          <span class="m-loc">${rec.location ? escapeHtml(t(ui.lang, `loc.${rec.location}`)) : ''}</span>
          <button type="button" class="btn btn-outline btn-xs" data-action="open-edit-day" data-date="${d.dateKey}" ${closed ? 'disabled' : ''}>${escapeHtml(t(ui.lang, ui.user.role === 'admin' ? 'timecard.editBtn' : 'timecard.requestBtn'))}</button>
        </div>
      </article>`;
    })
    .join('');

  return `
    <div class="view-header">
      <div>
        <h1 id="page-title" class="page-title">${escapeHtml(t(ui.lang, 'timecard.title'))}</h1>
        <p class="page-sub">${escapeHtml(t(ui.lang, 'timecard.subtitle'))}</p>
      </div>
      <div class="view-actions no-print">
        <button type="button" class="btn btn-outline btn-sm" data-action="export-csv">${ICONS.download}<span>${escapeHtml(t(ui.lang, 'timecard.exportCsv'))}</span></button>
        <button type="button" class="btn btn-outline btn-sm" data-action="print-page">${ICONS.printer}<span>${escapeHtml(t(ui.lang, 'timecard.print'))}</span></button>
      </div>
    </div>

    <div class="toolbar surface">
      <div class="month-nav">
        <button type="button" class="btn btn-ghost btn-icon" data-action="shift-month" data-delta="-1" aria-label="${escapeHtml(t(ui.lang, 'timecard.prevMonth'))}">${ICONS.chevronLeft}</button>
        <h2 class="month-title tabular">${escapeHtml(formatMonthTitle(mk))}</h2>
        <button type="button" class="btn btn-ghost btn-icon" data-action="shift-month" data-delta="1" aria-label="${escapeHtml(t(ui.lang, 'timecard.nextMonth'))}">${ICONS.chevronRight}</button>
        <button type="button" class="btn btn-ghost btn-xs" data-action="today-month">${escapeHtml(t(ui.lang, 'timecard.thisMonth'))}</button>
        ${statusBadgeHtml(closed ? 'closed' : 'open')}
      </div>
      <div class="toolbar-right no-print">
        ${
          !closed
            ? `<button type="button" class="btn btn-outline btn-sm" data-action="confirm-month">${ICONS.check}<span>${escapeHtml(t(ui.lang, 'timecard.confirmAll'))}</span></button>`
            : ''
        }
        ${
          ui.user.role === 'admin'
            ? `<button type="button" class="btn ${closed ? 'btn-outline' : 'btn-primary'} btn-sm" data-action="toggle-close-month">${ICONS.lock}<span>${escapeHtml(t(ui.lang, closed ? 'timecard.reopenMonth' : 'timecard.closeMonth'))}</span></button>`
            : ''
        }
      </div>
    </div>

    <section class="summary-strip" aria-label="Monthly totals">
      <div class="sum-cell"><span class="sum-lbl">${escapeHtml(t(ui.lang, 'timecard.sumScheduled'))}</span><strong class="sum-val tabular">${agg.scheduledDays} / ${agg.workedDays}${escapeHtml(t(ui.lang, 'timecard.dayUnit'))}</strong></div>
      <div class="sum-cell"><span class="sum-lbl">${escapeHtml(t(ui.lang, 'timecard.sumWork'))}</span><strong class="sum-val tabular">${escapeHtml(formatMinutes(agg.totalWorkMinutes))}</strong></div>
      <div class="sum-cell"><span class="sum-lbl">${escapeHtml(t(ui.lang, 'timecard.sumRegular'))}</span><strong class="sum-val tabular">${escapeHtml(formatMinutes(agg.regularMinutes))}</strong></div>
      <div class="sum-cell"><span class="sum-lbl">${escapeHtml(t(ui.lang, 'timecard.sumOvertime'))}</span><strong class="sum-val tabular tone-warn">${escapeHtml(formatMinutes(agg.overtimeMinutes))}</strong></div>
      <div class="sum-cell"><span class="sum-lbl">${escapeHtml(t(ui.lang, 'timecard.sumLateNight'))}</span><strong class="sum-val tabular">${escapeHtml(formatMinutes(agg.lateNightMinutes))}</strong></div>
      <div class="sum-cell"><span class="sum-lbl">${escapeHtml(t(ui.lang, 'timecard.sumHoliday'))}</span><strong class="sum-val tabular">${escapeHtml(formatMinutes(agg.statutoryHolidayMinutes + agg.nonStatutoryHolidayMinutes))}</strong></div>
      <div class="sum-cell"><span class="sum-lbl">${escapeHtml(t(ui.lang, 'timecard.sumLateEarly'))}</span><strong class="sum-val tabular">${agg.lateCount} / ${agg.earlyLeaveCount}${escapeHtml(t(ui.lang, 'timecard.timesUnit'))}</strong></div>
      <div class="sum-cell"><span class="sum-lbl">${escapeHtml(t(ui.lang, 'timecard.sumCost'))}</span><strong class="sum-val tabular">${escapeHtml(formatCurrencyJPY(agg.totalLaborCost, ui.lang))}</strong></div>
    </section>

    <div class="filter-bar no-print" role="group" aria-label="Filter timecard">
      ${filters
        .map(
          (f) => `<button type="button" class="chip${ui.timecardFilter === f.id ? ' is-selected' : ''}" data-action="tc-filter" data-filter="${f.id}" aria-pressed="${ui.timecardFilter === f.id}">${escapeHtml(f.lbl)}</button>`
        )
        .join('')}
    </div>

    <div class="surface table-wrap tc-desktop">
      <table class="data-table">
        <thead>
          <tr>
            <th scope="col">${escapeHtml(t(ui.lang, 'timecard.colDate'))}</th>
            <th scope="col">${escapeHtml(t(ui.lang, 'timecard.colShift'))}</th>
            <th scope="col">${escapeHtml(t(ui.lang, 'timecard.colLoc'))}</th>
            <th scope="col">${escapeHtml(t(ui.lang, 'timecard.colIn'))}</th>
            <th scope="col">${escapeHtml(t(ui.lang, 'timecard.colOut'))}</th>
            <th scope="col">${escapeHtml(t(ui.lang, 'timecard.colBreak'))}</th>
            <th scope="col">${escapeHtml(t(ui.lang, 'timecard.colWork'))}</th>
            <th scope="col">${escapeHtml(t(ui.lang, 'timecard.colOvertime'))}</th>
            <th scope="col">${escapeHtml(t(ui.lang, 'timecard.colLateNight'))}</th>
            <th scope="col">${escapeHtml(t(ui.lang, 'timecard.colStatus'))}</th>
            <th scope="col" class="no-print">${escapeHtml(t(ui.lang, 'timecard.colAction'))}</th>
          </tr>
        </thead>
        <tbody>${tableRows || `<tr><td colspan="11" class="empty-cell">—</td></tr>`}</tbody>
      </table>
    </div>

    <div class="tc-mobile">
      ${mobileCards || `<p class="empty-msg surface side-card">—</p>`}
    </div>
  `;
}

function renderScheduleView() {
  const mk = ui.monthKey;
  const closed = isMonthClosed(mk);
  const daily = getMonthDailyMetrics(mk);
  const agg = getMonthAggregate(mk, daily);

  const firstDate = parseDateKey(`${mk}-01`);
  const leadBlanks = firstDate ? firstDate.getDay() : 0; // Sun=0..Sat=6
  const wdHeaders = [];
  for (let i = 0; i < 7; i++) {
    const sample = new Date(2026, 10, 1 + i); // 2026-11-01 is Sunday
    wdHeaders.push(formatLocalizedDate(sample, ui.lang, { weekday: 'short' }));
  }

  const patternOptions = (selectedId) =>
    ui.state.patterns
      .map((p) => `<option value="${escapeHtml(p.id)}" ${p.id === selectedId ? 'selected' : ''}>${escapeHtml(getPatternLabel(p, ui.lang))}</option>`)
      .join('');

  const calCells = [
    ...Array.from({ length: leadBlanks }, () => `<div class="cal-cell cal-blank" aria-hidden="true"></div>`),
    ...daily.map((d) => {
      const pat = getPatternForDate(d.dateKey);
      const dayNum = Number(d.dateKey.slice(-2));
      const hol = getJpHoliday(d.dateKey);
      const cls = [
        'cal-cell',
        d.isToday ? 'is-today' : '',
        d.dayType === 'sunday' || d.dayType === 'holiday' ? 'is-sun' : d.dayType === 'saturday' ? 'is-sat' : '',
        pat?.isOff ? 'is-off' : '',
      ]
        .filter(Boolean)
        .join(' ');
      return `<div class="${cls}">
        <div class="cal-day-head">
          <span class="cal-num tabular">${dayNum}</span>
          ${hol ? `<span class="cal-hol" title="${escapeHtml(hol)}">${escapeHtml(hol)}</span>` : ''}
        </div>
        <select class="cal-select" aria-label="${escapeHtml(d.dateKey)}" data-change="assign-shift" data-date="${d.dateKey}" ${closed ? 'disabled' : ''}>
          ${patternOptions(pat?.id || 'std')}
        </select>
        <span class="cal-hours tabular">${!pat?.isOff && pat?.start ? `${escapeHtml(pat.start)}–${escapeHtml(pat.end)}` : escapeHtml(t(ui.lang, 'schedule.offBadge'))}</span>
      </div>`;
    }),
  ].join('');

  // Compact 7-day team shift preview starting Monday of current week
  const today = new Date();
  const mondayOffset = (today.getDay() + 6) % 7;
  const weekDates = Array.from({ length: 7 }, (_, i) => {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - mondayOffset + i);
    return toDateKey(dt);
  });
  const demoShiftIds = ['std', 'early', 'flex', 'std', 'late', 'std', 'flex', 'early'];

  return `
    <div class="view-header">
      <div>
        <h1 id="page-title" class="page-title">${escapeHtml(t(ui.lang, 'schedule.title'))}</h1>
        <p class="page-sub">${escapeHtml(t(ui.lang, 'schedule.subtitle'))}</p>
      </div>
      <div class="view-actions">
        <button type="button" class="btn btn-outline btn-sm" data-action="bulk-weekday" ${closed ? 'disabled' : ''}>${escapeHtml(t(ui.lang, 'schedule.bulkWeekday'))}</button>
        <button type="button" class="btn btn-primary btn-sm" data-action="open-new-pattern">${ICONS.plus}<span>${escapeHtml(t(ui.lang, 'schedule.newPattern'))}</span></button>
      </div>
    </div>

    <div class="toolbar surface">
      <div class="month-nav">
        <button type="button" class="btn btn-ghost btn-icon" data-action="shift-month" data-delta="-1" aria-label="${escapeHtml(t(ui.lang, 'timecard.prevMonth'))}">${ICONS.chevronLeft}</button>
        <h2 class="month-title tabular">${escapeHtml(formatMonthTitle(mk))}</h2>
        <button type="button" class="btn btn-ghost btn-icon" data-action="shift-month" data-delta="1" aria-label="${escapeHtml(t(ui.lang, 'timecard.nextMonth'))}">${ICONS.chevronRight}</button>
      </div>
      <div class="pva-inline tabular">
        <span>${escapeHtml(t(ui.lang, 'schedule.plannedHours'))}: <strong>${escapeHtml(formatMinutes(agg.scheduledMinutes))}</strong></span>
        <span>${escapeHtml(t(ui.lang, 'schedule.actualHours'))}: <strong>${escapeHtml(formatMinutes(agg.totalWorkMinutes))}</strong></span>
        <span>${escapeHtml(t(ui.lang, 'schedule.variance'))}: <strong class="${agg.varianceMinutes >= 0 ? 'tone-ok' : 'tone-muted'}">${escapeHtml(formatMinutes(agg.varianceMinutes, true))}</strong></span>
        <span>${escapeHtml(t(ui.lang, 'schedule.estCost'))}: <strong>${escapeHtml(formatCurrencyJPY(agg.totalLaborCost, ui.lang))}</strong></span>
      </div>
    </div>

    <section class="surface side-card" aria-labelledby="pat-heading">
      <h2 id="pat-heading" class="card-title">${escapeHtml(t(ui.lang, 'schedule.patternsTitle'))}</h2>
      <div class="pattern-grid">
        ${ui.state.patterns
          .map((p) => {
            const locked = ['std', 'off', 'hol'].includes(p.id);
            return `<article class="pattern-chip">
              <div class="pat-head">
                <strong>${escapeHtml(getPatternLabel(p, ui.lang))}</strong>
                ${!locked ? `<button type="button" class="icon-x" data-action="delete-pattern" data-id="${escapeHtml(p.id)}" aria-label="${escapeHtml(t(ui.lang, 'schedule.delete'))} ${escapeHtml(getPatternLabel(p, ui.lang))}">${ICONS.x}</button>` : ''}
              </div>
              <p class="pat-meta tabular">${p.isOff ? escapeHtml(t(ui.lang, p.isStatutoryHoliday ? 'schedule.statutoryBadge' : 'schedule.offBadge')) : `${escapeHtml(p.start)}–${escapeHtml(p.end)} (${escapeHtml(String(finiteNumber(p.breakMinutes, 0, 0, 720)))}m)`}</p>
              ${p.isFlex ? `<span class="badge badge-teal">${escapeHtml(t(ui.lang, 'schedule.flexBadge'))} ${escapeHtml(p.coreStart || '11:00')}–${escapeHtml(p.coreEnd || '15:00')}</span>` : ''}
            </article>`;
          })
          .join('')}
      </div>
    </section>

    <section class="surface side-card" aria-labelledby="cal-heading">
      <div class="card-head">
        <h2 id="cal-heading" class="card-title">${escapeHtml(t(ui.lang, 'schedule.calendarTitle'))}</h2>
        <span class="hint-text">${escapeHtml(t(ui.lang, 'schedule.tapToAssign'))}</span>
      </div>
      <div class="cal-desktop">
        <div class="cal-weekdays">
          ${wdHeaders.map((w, i) => `<div class="cal-wd${i === 0 ? ' is-sun' : i === 6 ? ' is-sat' : ''}">${escapeHtml(w)}</div>`).join('')}
        </div>
        <div class="cal-grid">${calCells}</div>
      </div>
      <div class="cal-mobile">
        ${daily
          .map((d) => {
            const pat = getPatternForDate(d.dateKey);
            const { wd, label: dateLbl } = formatDayShort(d.dateKey);
            return `<div class="cal-m-row${d.isToday ? ' is-today' : ''}">
              <span class="tabular cal-m-date${d.dayType === 'sunday' || d.dayType === 'holiday' ? ' is-sun' : d.dayType === 'saturday' ? ' is-sat' : ''}">${escapeHtml(dateLbl)} (${escapeHtml(wd)})</span>
              <select class="select select-sm" aria-label="${escapeHtml(d.dateKey)}" data-change="assign-shift" data-date="${d.dateKey}" ${closed ? 'disabled' : ''}>
                ${patternOptions(pat?.id || 'std')}
              </select>
            </div>`;
          })
          .join('')}
      </div>
    </section>

    <section class="surface side-card" aria-labelledby="team-week-heading">
      <h2 id="team-week-heading" class="card-title">${escapeHtml(t(ui.lang, 'schedule.teamWeekTitle'))}</h2>
      <div class="table-wrap">
        <table class="data-table compact-table">
          <thead>
            <tr>
              <th scope="col">${escapeHtml(t(ui.lang, 'team.colName'))}</th>
              ${weekDates
                .map((dk) => {
                  const { wd, label: dateLbl } = formatDayShort(dk);
                  return `<th scope="col" class="tabular">${escapeHtml(dateLbl)} (${escapeHtml(wd)})</th>`;
                })
                .join('')}
            </tr>
          </thead>
          <tbody>
            ${ui.state.team
              .slice(0, 20)
              .map(
                (m, idx) => `<tr>
                  <td class="fw-600">${escapeHtml(m.name)}</td>
                  ${weekDates
                    .map((dk) => {
                      const dt = getDayType(dk);
                      if (m.isSelf) {
                        const p = getPatternForDate(dk);
                        return `<td><span class="pat-pill${p?.isOff ? ' is-off' : ''}">${escapeHtml(getPatternLabel(p, ui.lang))}</span></td>`;
                      }
                      const pid = dt === 'sunday' ? 'hol' : dt !== 'weekday' ? 'off' : demoShiftIds[idx % demoShiftIds.length];
                      const p = getPatternById(pid) || getPatternById('std');
                      return `<td><span class="pat-pill${p?.isOff ? ' is-off' : ''}">${escapeHtml(getPatternLabel(p, ui.lang))}</span></td>`;
                    })
                    .join('')}
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>
  `;
}

function describeRequestDetail(req) {
  const p = req.payload || {};
  if (req.type === 'punch_correction') {
    return `${p.clockIn || '--:--'} → ${p.clockOut || '--:--'}${p.manualBreakMinutes !== undefined ? ` (${p.manualBreakMinutes}m)` : ''}`;
  }
  if (req.type === 'overtime') {
    return formatMinutes(Number(p.overtimeMinutes) || 0);
  }
  if (req.type === 'leave') {
    const base = t(ui.lang, `leaveTypes.${p.leaveType || 'paid_full'}`);
    return p.leaveType === 'paid_hour' ? `${base} (${p.paidLeaveHours || 1}h)` : base;
  }
  if (req.type === 'shift_change') {
    return getPatternLabel(getPatternById(p.patternId), ui.lang);
  }
  if (req.type === 'direct') {
    return t(ui.lang, 'loc.direct');
  }
  return '—';
}

function renderRequestsView() {
  const pending = ui.state.requests.filter((r) => r.status === 'pending');
  const list = ui.state.requests.filter((r) => {
    if (ui.requestTab === 'mine') return r.isMine;
    if (ui.requestTab === 'approvals') return r.status === 'pending';
    return true;
  });

  return `
    <div class="view-header">
      <div>
        <h1 id="page-title" class="page-title">${escapeHtml(t(ui.lang, 'requests.title'))}</h1>
        <p class="page-sub">${escapeHtml(t(ui.lang, 'requests.subtitle'))}</p>
      </div>
      <div class="view-actions">
        <button type="button" class="btn btn-primary btn-sm" data-action="open-new-request">${ICONS.plus}<span>${escapeHtml(t(ui.lang, 'requests.newRequest'))}</span></button>
      </div>
    </div>

    <p class="info-note">${escapeHtml(t(ui.lang, 'requests.adminHint'))}</p>

    <div class="tab-bar" role="tablist" aria-label="${escapeHtml(t(ui.lang, 'requests.title'))}">
      <button type="button" id="rtab-mine" role="tab" aria-controls="req-panel" aria-selected="${ui.requestTab === 'mine'}" tabindex="${ui.requestTab === 'mine' ? '0' : '-1'}" class="tab-btn${ui.requestTab === 'mine' ? ' is-active' : ''}" data-action="req-tab" data-tab="mine">${escapeHtml(t(ui.lang, 'requests.tabMine'))}</button>
      <button type="button" id="rtab-approvals" role="tab" aria-controls="req-panel" aria-selected="${ui.requestTab === 'approvals'}" tabindex="${ui.requestTab === 'approvals' ? '0' : '-1'}" class="tab-btn${ui.requestTab === 'approvals' ? ' is-active' : ''}" data-action="req-tab" data-tab="approvals">${escapeHtml(t(ui.lang, 'requests.tabApprovals'))} <span class="tab-count tabular">${pending.length}</span></button>
      <button type="button" id="rtab-history" role="tab" aria-controls="req-panel" aria-selected="${ui.requestTab === 'history'}" tabindex="${ui.requestTab === 'history' ? '0' : '-1'}" class="tab-btn${ui.requestTab === 'history' ? ' is-active' : ''}" data-action="req-tab" data-tab="history">${escapeHtml(t(ui.lang, 'requests.tabHistory'))}</button>
    </div>

    <div id="req-panel" role="tabpanel" aria-labelledby="rtab-${escapeHtml(ui.requestTab)}">
    ${
      list.length === 0
        ? `<div class="surface side-card"><p class="empty-msg">${escapeHtml(t(ui.lang, 'requests.empty'))}</p></div>`
        : `<div class="req-list">
            ${list
              .map(
                (r) => `<article class="surface req-card">
                  <div class="req-top">
                    <div class="req-title-group">
                      <span class="req-type">${escapeHtml(t(ui.lang, `requests.types.${r.type}`))}</span>
                      <span class="req-date tabular">${escapeHtml(r.date)}</span>
                    </div>
                    ${statusBadgeHtml(r.status)}
                  </div>
                  <div class="req-meta">
                    <span><strong>${escapeHtml(t(ui.lang, 'requests.applicantLabel'))}:</strong> ${escapeHtml(r.applicant)} (${escapeHtml(r.applicantCode)})</span>
                    <span><strong>${escapeHtml(t(ui.lang, 'requests.detailLabel'))}:</strong> <span class="tabular">${escapeHtml(describeRequestDetail(r))}</span></span>
                  </div>
                  <p class="req-reason">${escapeHtml(r.reason)}</p>
                  ${r.approverComment ? `<p class="req-comment">↳ ${escapeHtml(r.approverComment)}</p>` : ''}
                  ${r.applied ? `<p class="req-applied">${ICONS.check}<span>${escapeHtml(t(ui.lang, 'requests.appliedEffect'))}</span></p>` : ''}
                  ${
                    r.status === 'pending'
                      ? `<div class="req-actions">
                          <button type="button" class="btn btn-primary btn-xs" data-action="approve-req" data-id="${escapeHtml(r.id)}">${ICONS.check}<span>${escapeHtml(t(ui.lang, 'requests.approve'))}</span></button>
                          <button type="button" class="btn btn-danger-outline btn-xs" data-action="reject-req" data-id="${escapeHtml(r.id)}">${escapeHtml(t(ui.lang, 'requests.reject'))}</button>
                          ${r.isMine ? `<button type="button" class="btn btn-ghost btn-xs" data-action="withdraw-req" data-id="${escapeHtml(r.id)}">${escapeHtml(t(ui.lang, 'requests.withdraw'))}</button>` : ''}
                        </div>`
                      : ''
                  }
                </article>`
              )
              .join('')}
          </div>`
    }
    </div>
  `;
}

function renderLeaveView() {
  const sum = computePaidLeaveSummary(ui.state);
  const lb = ui.state.leaveBalance;
  const pct = Math.min(100, Math.round((sum.mandatoryUsed / sum.mandatoryTarget) * 100));
  const ok = sum.mandatoryShortfall <= 0;

  const history = Object.entries(ui.state.records)
    .filter(([, r]) => r && r.leaveType)
    .sort((a, b) => b[0].localeCompare(a[0]));

  return `
    <div class="view-header">
      <div>
        <h1 id="page-title" class="page-title">${escapeHtml(t(ui.lang, 'leave.title'))}</h1>
        <p class="page-sub">${escapeHtml(t(ui.lang, 'leave.subtitle'))}</p>
      </div>
      <div class="view-actions">
        <button type="button" class="btn btn-primary btn-sm" data-action="open-new-request" data-reqtype="leave">${ICONS.plus}<span>${escapeHtml(t(ui.lang, 'leave.requestLeave'))}</span></button>
      </div>
    </div>

    <section class="kpi-grid" aria-label="${escapeHtml(t(ui.lang, 'leave.title'))}">
      <article class="kpi-card">
        <span class="kpi-label">${escapeHtml(t(ui.lang, 'leave.annualRemaining'))}</span>
        <strong class="kpi-value tabular tone-ok">${sum.remaining}<span class="kpi-unit">${escapeHtml(t(ui.lang, 'leave.daysUnit'))}</span></strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">${escapeHtml(t(ui.lang, 'leave.annualGranted'))}</span>
        <strong class="kpi-value tabular">${sum.granted}<span class="kpi-unit">${escapeHtml(t(ui.lang, 'leave.daysUnit'))}</span></strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">${escapeHtml(t(ui.lang, 'leave.annualUsed'))}</span>
        <strong class="kpi-value tabular">${sum.used}<span class="kpi-unit">${escapeHtml(t(ui.lang, 'leave.daysUnit'))}</span></strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">${escapeHtml(t(ui.lang, 'leave.nextGrant'))}</span>
        <strong class="kpi-value kpi-value-sm tabular">${escapeHtml(lb.nextGrantDate)}</strong>
        <span class="kpi-meta tabular">${escapeHtml(t(ui.lang, 'leave.expiring'))}: ${escapeHtml(String(finiteNumber(lb.expiringDays, 0, 0, 100)))}${escapeHtml(t(ui.lang, 'leave.daysUnit'))}</span>
      </article>
    </section>

    <section class="surface side-card" aria-labelledby="mand-heading">
      <div class="card-head">
        <h2 id="mand-heading" class="card-title">${escapeHtml(t(ui.lang, 'leave.mandatoryTitle'))}</h2>
        <span class="badge ${ok ? 'badge-emerald' : 'badge-amber'} tabular">${escapeHtml(String(sum.mandatoryUsed))} / ${escapeHtml(String(sum.mandatoryTarget))}${escapeHtml(t(ui.lang, 'leave.daysUnit'))}</span>
      </div>
      <p class="body-muted">${escapeHtml(t(ui.lang, 'leave.mandatoryDesc'))}</p>
      <div class="progress-track lg-track" role="progressbar" aria-label="${escapeHtml(t(ui.lang, 'leave.mandatoryTitle'))}" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100">
        <span class="progress-fill ${ok ? 'fill-ok' : 'fill-warn'}" style="width:${pct}%"></span>
      </div>
      <p class="mand-status ${ok ? 'tone-ok' : 'tone-warn'}">
        ${ok ? ICONS.check : ICONS.alert}
        <span>${escapeHtml(ok ? t(ui.lang, 'leave.mandatoryOk') : t(ui.lang, 'leave.mandatoryRemain', { days: sum.mandatoryShortfall }))}</span>
      </p>
    </section>

    <section class="surface side-card" aria-labelledby="other-leave-heading">
      <h2 id="other-leave-heading" class="card-title">${escapeHtml(t(ui.lang, 'leave.otherBalances'))}</h2>
      <div class="balance-grid tabular">
        <div class="bal-item"><span>${escapeHtml(t(ui.lang, 'leave.compLeave'))}</span><strong>${escapeHtml(String(finiteNumber(lb.compDays, 0, 0, 100)))}${escapeHtml(t(ui.lang, 'leave.daysUnit'))}</strong></div>
        <div class="bal-item"><span>${escapeHtml(t(ui.lang, 'leave.subLeave'))}</span><strong>${escapeHtml(String(finiteNumber(lb.subDays, 0, 0, 100)))}${escapeHtml(t(ui.lang, 'leave.daysUnit'))}</strong></div>
        <div class="bal-item"><span>${escapeHtml(t(ui.lang, 'leave.specialLeave'))}</span><strong>${escapeHtml(String(finiteNumber(lb.specialDays, 0, 0, 100)))}${escapeHtml(t(ui.lang, 'leave.daysUnit'))}</strong></div>
        <div class="bal-item"><span>${escapeHtml(t(ui.lang, 'leave.hourlyCap'))}</span><strong>${escapeHtml(String(Math.round(finiteNumber(lb.hourlyUsed, 0, 0, 40))))} / 40${escapeHtml(t(ui.lang, 'leave.hoursUnit'))}</strong></div>
      </div>
    </section>

    <section class="surface side-card" aria-labelledby="leave-hist-heading">
      <h2 id="leave-hist-heading" class="card-title">${escapeHtml(t(ui.lang, 'leave.historyTitle'))}</h2>
      ${
        history.length === 0
          ? `<p class="empty-msg">${escapeHtml(t(ui.lang, 'leave.historyEmpty'))}</p>`
          : `<div class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th scope="col">${escapeHtml(t(ui.lang, 'timecard.colDate'))}</th>
                    <th scope="col">${escapeHtml(t(ui.lang, 'timecard.leaveLabel'))}</th>
                    <th scope="col">${escapeHtml(t(ui.lang, 'timecard.noteLabel'))}</th>
                  </tr>
                </thead>
                <tbody>
                  ${history
                    .map(
                      ([dk, r]) => `<tr>
                        <td class="tabular fw-600">${escapeHtml(dk)}</td>
                        <td><span class="badge badge-info">${escapeHtml(t(ui.lang, `leaveTypes.${r.leaveType}`))}</span></td>
                        <td>${escapeHtml(r.note || '—')}</td>
                      </tr>`
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
      }
    </section>
  `;
}

function renderAnalyticsView() {
  const mk = ui.monthKey;
  const daily = getMonthDailyMetrics(mk);
  const agg = getMonthAggregate(mk, daily);
  const leaveSum = computePaidLeaveSummary(ui.state);

  const monthOtMinutes = (key) => {
    const hasWorkedPunch = Object.entries(ui.state.records).some(
      ([dk, r]) => dk.startsWith(key) && r && (r.clockIn || r.clockOut)
    );
    if (hasWorkedPunch) {
      return getMonthAggregate(key).overtimeMinutes;
    }
    if (ui.state.historicalOvertime && Object.hasOwn(ui.state.historicalOvertime, key)) {
      return finiteNumber(ui.state.historicalOvertime[key], 0, 0, 24000);
    }
    return 0;
  };

  // True 12-month rolling overtime for Art. 36 annual 360h limit
  let rollingYearOt = 0;
  for (let i = 11; i >= 0; i--) {
    rollingYearOt += monthOtMinutes(shiftMonthKey(mk, -i));
  }

  // 6-month overtime trend series with year disambiguation on rollover
  const series = [];
  const startYr = shiftMonthKey(mk, -5).slice(0, 4);
  const endYr = mk.slice(0, 4);
  const crossesYear = startYr !== endYr;
  for (let i = 5; i >= 0; i--) {
    const key = shiftMonthKey(mk, -i);
    const lbl = crossesYear ? `${key.slice(2, 4)}/${key.slice(5)}` : key.slice(5);
    series.push({ key, label: lbl, minutes: monthOtMinutes(key) });
  }
  // Extrapolate prior 6 months baseline gently if sparse, or show exact sum of tracked months
  const avgDaily = agg.workedDays > 0 ? Math.round(agg.totalWorkMinutes / agg.workedDays) : 0;

  // Location counts
  const locCounts = { office: 0, remote: 0, direct: 0, trip: 0 };
  for (const d of daily) {
    if (d.netWorkMinutes > 0) {
      const l = ui.state.records[d.dateKey]?.location || 'office';
      locCounts[l] = (locCounts[l] || 0) + 1;
    }
  }

  const rules = [
    {
      name: t(ui.lang, 'analytics.rule36Month'),
      val: `${formatHoursDecimal(agg.overtimeMinutes)} / 45.0h`,
      level: agg.overtimeMinutes >= 45 * 60 ? 'danger' : agg.overtimeMinutes >= 35 * 60 ? 'warn' : 'pass',
    },
    {
      name: t(ui.lang, 'analytics.rule36Year'),
      val: `${formatHoursDecimal(rollingYearOt)} / 360.0h`,
      level: rollingYearOt >= 360 * 60 ? 'danger' : rollingYearOt >= 300 * 60 ? 'warn' : 'pass',
    },
    {
      name: t(ui.lang, 'analytics.ruleBreak'),
      val: `${agg.warningCount}`,
      level: agg.warningCount > 0 ? 'warn' : 'pass',
    },
    {
      name: t(ui.lang, 'analytics.rulePaid5'),
      val: `${leaveSum.mandatoryUsed} / 5 ${t(ui.lang, 'leave.daysUnit')}`,
      level: leaveSum.mandatoryShortfall <= 0 ? 'pass' : 'warn',
    },
    {
      name: t(ui.lang, 'analytics.ruleConsec'),
      val: `${agg.maxConsecutiveWorkDays} ${t(ui.lang, 'leave.daysUnit')}`,
      level: agg.maxConsecutiveWorkDays > 6 ? 'danger' : agg.maxConsecutiveWorkDays === 6 ? 'warn' : 'pass',
    },
    {
      name: t(ui.lang, 'analytics.ruleErrors'),
      val: `${agg.errorCount}`,
      level: agg.errorCount > 0 ? 'danger' : 'pass',
    },
  ];

  const lvlBadge = (lvl) =>
    lvl === 'pass'
      ? `<span class="badge badge-emerald">${escapeHtml(t(ui.lang, 'analytics.passLabel'))}</span>`
      : lvl === 'warn'
        ? `<span class="badge badge-amber">${escapeHtml(t(ui.lang, 'analytics.warnLabel'))}</span>`
        : `<span class="badge badge-danger">${escapeHtml(t(ui.lang, 'analytics.dangerLabel'))}</span>`;

  return `
    <div class="view-header">
      <div>
        <h1 id="page-title" class="page-title">${escapeHtml(t(ui.lang, 'analytics.title'))}</h1>
        <p class="page-sub">${escapeHtml(t(ui.lang, 'analytics.subtitle'))}</p>
      </div>
      <div class="month-nav">
        <button type="button" class="btn btn-ghost btn-icon" data-action="shift-month" data-delta="-1" aria-label="${escapeHtml(t(ui.lang, 'timecard.prevMonth'))}">${ICONS.chevronLeft}</button>
        <h2 class="month-title tabular">${escapeHtml(formatMonthTitle(mk))}</h2>
        <button type="button" class="btn btn-ghost btn-icon" data-action="shift-month" data-delta="1" aria-label="${escapeHtml(t(ui.lang, 'timecard.nextMonth'))}">${ICONS.chevronRight}</button>
      </div>
    </div>

    <section class="kpi-grid" aria-label="${escapeHtml(t(ui.lang, 'analytics.title'))}">
      <article class="kpi-card">
        <span class="kpi-label">${escapeHtml(t(ui.lang, 'analytics.yearlyOvertime'))}</span>
        <strong class="kpi-value tabular">${escapeHtml(formatHoursDecimal(rollingYearOt))}</strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">${escapeHtml(t(ui.lang, 'analytics.avgDailyTitle'))}</span>
        <strong class="kpi-value tabular">${escapeHtml(formatMinutes(avgDaily))}</strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">${escapeHtml(t(ui.lang, 'analytics.consecutiveTitle'))}</span>
        <strong class="kpi-value tabular">${agg.maxConsecutiveWorkDays}<span class="kpi-unit">${escapeHtml(t(ui.lang, 'leave.daysUnit'))}</span></strong>
      </article>
      <article class="kpi-card">
        <span class="kpi-label">${escapeHtml(t(ui.lang, 'timecard.sumCost'))}</span>
        <strong class="kpi-value kpi-value-sm tabular">${escapeHtml(formatCurrencyJPY(agg.totalLaborCost, ui.lang))}</strong>
      </article>
    </section>

    <section class="surface side-card" aria-labelledby="daily-ch-heading">
      <h2 id="daily-ch-heading" class="card-title">${escapeHtml(t(ui.lang, 'analytics.dailyChartTitle'))}</h2>
      ${renderDailyHoursChart(daily, {
        title: t(ui.lang, 'analytics.dailyChartTitle'),
        regular: t(ui.lang, 'analytics.regularLegend'),
        overtime: t(ui.lang, 'analytics.overtimeLegend'),
        holiday: t(ui.lang, 'analytics.holidayLegend'),
        noData: t(ui.lang, 'analytics.noData'),
      })}
    </section>

    <div class="two-col">
      <section class="surface side-card" aria-labelledby="trend-ch-heading">
        <h2 id="trend-ch-heading" class="card-title">${escapeHtml(t(ui.lang, 'analytics.trendChartTitle'))}</h2>
        ${renderOvertimeTrendChart(series, {
          title: t(ui.lang, 'analytics.trendChartTitle'),
          limit35: t(ui.lang, 'analytics.limit35'),
          limit45: t(ui.lang, 'analytics.limit45'),
        })}
      </section>
      <section class="surface side-card" aria-labelledby="loc-ch-heading">
        <h2 id="loc-ch-heading" class="card-title">${escapeHtml(t(ui.lang, 'analytics.locChartTitle'))}</h2>
        ${renderLocationDonutChart(locCounts, {
          title: t(ui.lang, 'analytics.locChartTitle'),
          office: t(ui.lang, 'loc.office'),
          remote: t(ui.lang, 'loc.remote'),
          direct: t(ui.lang, 'loc.direct'),
          trip: t(ui.lang, 'loc.trip'),
          dayUnit: t(ui.lang, 'leave.daysUnit'),
          noData: t(ui.lang, 'analytics.noData'),
        })}
      </section>
    </div>

    <section class="surface side-card" aria-labelledby="comp-heading">
      <h2 id="comp-heading" class="card-title">${escapeHtml(t(ui.lang, 'analytics.complianceTitle'))}</h2>
      <ul class="comp-list">
        ${rules
          .map(
            (r) => `<li class="comp-row">
              <span class="comp-name">${escapeHtml(r.name)}</span>
              <span class="comp-right"><span class="tabular comp-val">${escapeHtml(r.val)}</span>${lvlBadge(r.level)}</span>
            </li>`
          )
          .join('')}
      </ul>
    </section>
  `;
}

function renderTeamView() {
  syncSelfInTeam();
  const q = ui.teamSearch.trim().toLowerCase();
  const depts = [...new Set(ui.state.team.map((m) => m.dept))].sort();
  const members = ui.state.team.filter((m) => {
    if (ui.teamStatusFilter !== 'all' && m.status !== ui.teamStatusFilter) return false;
    if (ui.teamDeptFilter !== 'all' && m.dept !== ui.teamDeptFilter) return false;
    if (q && !`${m.name} ${m.dept} ${m.code}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const s = ui.state.settings;

  return `
    <div class="view-header">
      <div>
        <h1 id="page-title" class="page-title">${escapeHtml(t(ui.lang, 'team.title'))}</h1>
        <p class="page-sub">${escapeHtml(t(ui.lang, 'team.subtitle'))}</p>
      </div>
      <div class="view-actions">
        <button type="button" class="btn btn-primary btn-sm" data-action="open-new-member">${ICONS.plus}<span>${escapeHtml(t(ui.lang, 'team.addMember'))}</span></button>
      </div>
    </div>

    <section class="surface side-card" aria-labelledby="roster-heading">
      <div class="card-head">
        <h2 id="roster-heading" class="card-title">${escapeHtml(t(ui.lang, 'team.boardTitle'))}</h2>
        <span id="team-count" class="badge badge-neutral tabular">${members.length} / ${ui.state.team.length}</span>
      </div>
      <div class="roster-filters">
        <label class="sr-only" for="team-search">${escapeHtml(t(ui.lang, 'team.searchPlaceholder'))}</label>
        <input id="team-search" type="search" class="input" value="${escapeHtml(ui.teamSearch)}" placeholder="${escapeHtml(t(ui.lang, 'team.searchPlaceholder'))}" data-input="team-search">
        <select class="select" aria-label="${escapeHtml(t(ui.lang, 'team.colDept'))}" data-change="team-dept">
          <option value="all">${escapeHtml(t(ui.lang, 'team.deptAll'))}</option>
          ${depts.map((d) => `<option value="${escapeHtml(d)}" ${ui.teamDeptFilter === d ? 'selected' : ''}>${escapeHtml(d)}</option>`).join('')}
        </select>
        <select class="select" aria-label="${escapeHtml(t(ui.lang, 'team.colStatus'))}" data-change="team-status">
          <option value="all">${escapeHtml(t(ui.lang, 'team.filterAll'))}</option>
          ${['working', 'on_break', 'completed', 'not_started', 'leave']
            .map((st) => `<option value="${st}" ${ui.teamStatusFilter === st ? 'selected' : ''}>${escapeHtml(t(ui.lang, `status.${st}`))}</option>`)
            .join('')}
        </select>
      </div>

      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">${escapeHtml(t(ui.lang, 'team.colCode'))}</th>
              <th scope="col">${escapeHtml(t(ui.lang, 'team.colName'))}</th>
              <th scope="col">${escapeHtml(t(ui.lang, 'team.colDept'))}</th>
              <th scope="col">${escapeHtml(t(ui.lang, 'team.colRule'))}</th>
              <th scope="col">${escapeHtml(t(ui.lang, 'team.colStatus'))}</th>
              <th scope="col">${escapeHtml(t(ui.lang, 'team.colIn'))}</th>
              <th scope="col">${escapeHtml(t(ui.lang, 'team.colLoc'))}</th>
            </tr>
          </thead>
          <tbody id="team-tbody">
            ${members
              .map(
                (m) => `<tr>
                  <td class="tabular">${escapeHtml(m.code)}</td>
                  <td class="fw-600">${escapeHtml(m.name)}</td>
                  <td>${escapeHtml(m.dept)}</td>
                  <td>${escapeHtml(m.rule)}</td>
                  <td>${statusBadgeHtml(m.status)}</td>
                  <td class="tabular">${escapeHtml(m.clockIn || '—')}</td>
                  <td>${m.location ? escapeHtml(t(ui.lang, `loc.${m.location}`)) : '—'}</td>
                </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>

    <div class="two-col">
      <section class="surface side-card" aria-labelledby="set-heading">
        <h2 id="set-heading" class="card-title">${escapeHtml(t(ui.lang, 'team.settingsTitle'))}</h2>
        <form id="settings-form" class="form-stack" data-submit="save-settings">
          <div class="form-row-2">
            <div class="field-group">
              <label for="set-round-unit" class="field-label">${escapeHtml(t(ui.lang, 'team.roundingUnit'))}</label>
              <select id="set-round-unit" name="roundingUnit" class="select">
                ${[1, 5, 10, 15].map((u) => `<option value="${u}" ${Number(s.roundingUnit) === u ? 'selected' : ''}>${u} min</option>`).join('')}
              </select>
            </div>
            <div class="field-group">
              <label for="set-round-mode" class="field-label">${escapeHtml(t(ui.lang, 'team.roundingMode'))}</label>
              <select id="set-round-mode" name="roundingMode" class="select">
                <option value="none" ${s.roundingMode === 'none' ? 'selected' : ''}>${escapeHtml(t(ui.lang, 'team.modeNone'))}</option>
                <option value="employee-favor" ${s.roundingMode === 'employee-favor' ? 'selected' : ''}>${escapeHtml(t(ui.lang, 'team.modeFavor'))}</option>
                <option value="nearest" ${s.roundingMode === 'nearest' ? 'selected' : ''}>${escapeHtml(t(ui.lang, 'team.modeNearest'))}</option>
              </select>
            </div>
          </div>
          <div class="form-row-2">
            <div class="field-group">
              <label for="set-wage" class="field-label">${escapeHtml(t(ui.lang, 'team.hourlyWage'))}</label>
              <input id="set-wage" name="hourlyWage" type="number" min="0" max="100000" step="50" class="input tabular" value="${Math.round(finiteNumber(s.hourlyWage, 2800, 0, 100000))}">
            </div>
            <div class="field-group">
              <label for="set-closing" class="field-label">${escapeHtml(t(ui.lang, 'team.closingDay'))}</label>
              <select id="set-closing" name="closingDay" class="select">
                <option value="end" ${s.closingDay === 'end' ? 'selected' : ''}>${escapeHtml(t(ui.lang, 'team.closingEnd'))}</option>
                <option value="20" ${s.closingDay === '20' ? 'selected' : ''}>${escapeHtml(t(ui.lang, 'team.closing20'))}</option>
                <option value="15" ${s.closingDay === '15' ? 'selected' : ''}>${escapeHtml(t(ui.lang, 'team.closing15'))}</option>
              </select>
            </div>
          </div>
          <div class="form-row-2">
            <div class="field-group">
              <label for="set-office" class="field-label">${escapeHtml(t(ui.lang, 'team.officeName'))}</label>
              <input id="set-office" name="officeName" type="text" maxlength="60" class="input" value="${escapeHtml(s.officeName || '')}">
            </div>
            <div class="field-group">
              <label for="set-radius" class="field-label">${escapeHtml(t(ui.lang, 'team.officeRadius'))}</label>
              <input id="set-radius" name="officeRadius" type="number" min="50" max="5000" step="50" class="input tabular" value="${Number(s.officeRadius) || 300}">
            </div>
          </div>
          <div class="form-row-2">
            <div class="field-group">
              <label for="set-lat" class="field-label">${escapeHtml(t(ui.lang, 'team.officeLat'))}</label>
              <input id="set-lat" name="officeLat" type="number" min="-90" max="90" step="0.000001" class="input tabular" value="${finiteNumber(s.officeLat, APP_CONFIG.defaultOffice.lat, -90, 90)}">
            </div>
            <div class="field-group">
              <label for="set-lng" class="field-label">${escapeHtml(t(ui.lang, 'team.officeLng'))}</label>
              <input id="set-lng" name="officeLng" type="number" min="-180" max="180" step="0.000001" class="input tabular" value="${finiteNumber(s.officeLng, APP_CONFIG.defaultOffice.lng, -180, 180)}">
            </div>
          </div>
          <label class="check-row">
            <input type="checkbox" name="autoBreakDeduction" ${s.autoBreakDeduction ? 'checked' : ''}>
            <span>${escapeHtml(t(ui.lang, 'team.autoBreak'))}</span>
          </label>
          <div>
            <button type="submit" class="btn btn-primary btn-sm">${escapeHtml(t(ui.lang, 'team.saveSettings'))}</button>
          </div>
        </form>
      </section>

      <section class="surface side-card" aria-labelledby="data-heading">
        <h2 id="data-heading" class="card-title">${escapeHtml(t(ui.lang, 'team.dataTitle'))}</h2>
        <p class="body-muted">${escapeHtml(t(ui.lang, 'team.privacyNote'))}</p>
        <div class="data-actions">
          <button type="button" class="btn btn-outline btn-sm" data-action="export-json">${ICONS.download}<span>${escapeHtml(t(ui.lang, 'team.exportJson'))}</span></button>
          <label class="btn btn-outline btn-sm file-btn">
            <span>${escapeHtml(t(ui.lang, 'team.importJson'))}</span>
            <input id="import-json-input" type="file" accept="application/json,.json" class="sr-only" data-change="import-json">
          </label>
          <button type="button" class="btn btn-danger-outline btn-sm" data-action="reset-demo">${escapeHtml(t(ui.lang, 'team.resetDemo'))}</button>
        </div>
      </section>
    </div>
  `;
}

function renderGuideView() {
  const g = t(ui.lang, 'guide');
  const q = ui.guideSearch.trim().toLowerCase();
  const faqs = g.faqs.filter((f) => !q || `${f.q} ${f.a}`.toLowerCase().includes(q));

  return `
    <div class="view-header">
      <div>
        <h1 id="page-title" class="page-title">${escapeHtml(g.title)}</h1>
        <p class="page-sub">${escapeHtml(g.subtitle)}</p>
      </div>
    </div>

    <section class="surface side-card" aria-labelledby="sum-heading">
      <h2 id="sum-heading" class="card-title">${escapeHtml(g.summaryTitle)}</h2>
      <p class="body-copy">${escapeHtml(g.summaryBody)}</p>
    </section>

    <section class="surface side-card" aria-labelledby="howto-heading">
      <h2 id="howto-heading" class="card-title">${escapeHtml(g.howtoTitle)}</h2>
      <ol class="howto-grid">
        ${g.howtoSteps
          .map(
            ([title, desc]) => `<li class="howto-item">
              <h3>${escapeHtml(title)}</h3>
              <p>${escapeHtml(desc)}</p>
            </li>`
          )
          .join('')}
      </ol>
    </section>

    <section class="surface side-card" aria-labelledby="spec-heading">
      <h2 id="spec-heading" class="card-title">${escapeHtml(g.specTitle)}</h2>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>${g.specHeaders.map((h) => `<th scope="col">${escapeHtml(h)}</th>`).join('')}</tr>
          </thead>
          <tbody>
            ${g.specs.map((row) => `<tr>${row.map((c, i) => `<td class="${i === 0 ? 'fw-600' : ''}">${escapeHtml(c)}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="surface side-card" aria-labelledby="faq-heading">
      <div class="card-head">
        <h2 id="faq-heading" class="card-title">${escapeHtml(g.faqTitle)}</h2>
      </div>
      <div class="field-group" style="margin-bottom:14px">
        <label class="sr-only" for="guide-search">${escapeHtml(g.searchPlaceholder)}</label>
        <input id="guide-search" type="search" class="input" value="${escapeHtml(ui.guideSearch)}" placeholder="${escapeHtml(g.searchPlaceholder)}" data-input="guide-search">
      </div>
      <div id="faq-list-body" class="faq-list">
        ${faqs
          .map(
            (f, i) => `<details class="faq-item"${i < 2 && !q ? ' open' : ''}>
              <summary class="faq-q">${escapeHtml(f.q)}</summary>
              <p class="faq-a">${escapeHtml(f.a)}</p>
            </details>`
          )
          .join('')}
      </div>
    </section>
  `;
}

function renderFooter() {
  const ft = document.getElementById('app-footer');
  if (!ft) return;
  const g = t(ui.lang, 'guide');
  ft.innerHTML = `
    <div class="footer-inner">
      <details class="footer-aeo">
        <summary class="footer-aeo-summary">${escapeHtml(g.summaryTitle)} · ${escapeHtml(g.faqTitle)}</summary>
        <p class="footer-aeo-copy">${escapeHtml(g.summaryBody)}</p>
        <dl class="footer-faq-dl">
          ${g.faqs
            .slice(0, 4)
            .map((f) => `<dt>${escapeHtml(f.q)}</dt><dd>${escapeHtml(f.a)}</dd>`)
            .join('')}
        </dl>
      </details>
      <div class="footer-meta">
        <p class="footer-tagline">${escapeHtml(t(ui.lang, 'footer.tagline'))}</p>
        <nav class="footer-links" aria-label="Resources">
          <a href="./llms.txt">${escapeHtml(t(ui.lang, 'footer.links.llms'))}</a>
          <a href="./llms-full.txt">${escapeHtml(t(ui.lang, 'footer.links.llmsFull'))}</a>
          <a href="./sitemap.xml">${escapeHtml(t(ui.lang, 'footer.links.sitemap'))}</a>
          <a href="${escapeHtml(APP_CONFIG.repoUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(t(ui.lang, 'footer.links.github'))}</a>
        </nav>
      </div>
      <p class="footer-disclaimer">${escapeHtml(t(ui.lang, 'footer.disclaimer'))}</p>
    </div>
  `;
}

function renderView() {
  const main = document.getElementById('main-view');
  if (!main) return;
  const views = {
    recorder: renderRecorderView,
    timecard: renderTimecardView,
    schedule: renderScheduleView,
    requests: renderRequestsView,
    leave: renderLeaveView,
    analytics: renderAnalyticsView,
    team: renderTeamView,
    guide: renderGuideView,
  };
  main.innerHTML = (views[ui.view] || renderRecorderView)();
}

// =========================================================================
// Modals (with accessible focus trap & Escape close)
// =========================================================================
function openModal(modal) {
  ui.lastFocused = document.activeElement;
  ui.modal = modal;
  renderModal();
  requestAnimationFrame(() => {
    const dlg = document.querySelector('#modal-root .modal-dialog');
    const first = dlg?.querySelector('button, input, select, textarea, [tabindex]:not([tabindex="-1"])');
    (first || dlg)?.focus();
    if (modal.kind === 'auth') {
      mountGoogleAuthInModal(false);
    }
  });
}

function closeModal() {
  ui.modal = null;
  renderModal();
  if (ui.lastFocused && typeof ui.lastFocused.focus === 'function') {
    ui.lastFocused.focus();
  }
}

function mountGoogleAuthInModal(autoPrompt) {
  const btnHost = document.getElementById('google-signin-btn-host');
  const updateStatus = (st) => {
    ui.authStatus = st;
    const statusEl = document.getElementById('auth-gsi-status');
    if (!statusEl) return;
    const map = {
      loading: 'auth.statusLoading',
      ready: 'auth.statusReady',
      prompt_shown: 'auth.statusPromptShown',
      unavailable: 'auth.statusUnavailable',
      invalid_token: 'auth.statusInvalidToken',
    };
    statusEl.textContent = map[st] ? t(ui.lang, map[st]) : '';
  };

  if (!isGoogleOneTapEligibleOrigin()) {
    updateStatus('unavailable');
    return;
  }

  initGoogleOneTap({
    autoPrompt,
    buttonContainer: btnHost,
    theme: ui.theme,
    locale: ui.lang,
    onStatus: updateStatus,
    onCredential: handleGoogleSignedIn,
  });
}

function handleGoogleSignedIn(user) {
  ui.user = user;
  saveUser(user);
  ui.state = loadUserState(user.sub);
  syncSelfInTeam();
  persistState();
  closeModal();
  renderAll();
  showToast(t(ui.lang, 'auth.statusSignedIn', { name: user.name }), 'success');
}

function renderRequestDynamicFields(reqType) {
  if (reqType === 'punch_correction') {
    return `<div class="form-row-3">
      <div class="field-group"><label for="rq-in" class="field-label">${escapeHtml(t(ui.lang, 'timecard.colIn'))}</label><input id="rq-in" name="clockIn" type="time" class="input tabular" value="09:00"></div>
      <div class="field-group"><label for="rq-out" class="field-label">${escapeHtml(t(ui.lang, 'timecard.colOut'))}</label><input id="rq-out" name="clockOut" type="time" class="input tabular" value="18:00"></div>
      <div class="field-group"><label for="rq-br" class="field-label">${escapeHtml(t(ui.lang, 'timecard.breakLabel'))}</label><input id="rq-br" name="breakMinutes" type="number" min="0" max="720" class="input tabular" value="60"></div>
    </div>`;
  }
  if (reqType === 'overtime') {
    return `<div class="field-group"><label for="rq-ot" class="field-label">${escapeHtml(t(ui.lang, 'requests.overtimeHoursLabel'))}</label><input id="rq-ot" name="overtimeMinutes" type="number" min="15" max="600" step="15" class="input tabular" value="120"></div>`;
  }
  if (reqType === 'leave') {
    return `<div class="form-row-2">
      <div class="field-group"><label for="rq-lv" class="field-label">${escapeHtml(t(ui.lang, 'timecard.leaveLabel'))}</label>
        <select id="rq-lv" name="leaveType" class="select">
          ${['paid_full', 'paid_am', 'paid_pm', 'paid_hour', 'comp', 'sub', 'special']
            .map((k) => `<option value="${k}">${escapeHtml(t(ui.lang, `leaveTypes.${k}`))}</option>`)
            .join('')}
        </select>
      </div>
      <div class="field-group"><label for="rq-lvh" class="field-label">${escapeHtml(t(ui.lang, 'timecard.paidHoursLabel'))}</label><input id="rq-lvh" name="paidLeaveHours" type="number" min="1" max="7" class="input tabular" value="2"></div>
    </div>`;
  }
  if (reqType === 'shift_change') {
    return `<div class="field-group"><label for="rq-pat" class="field-label">${escapeHtml(t(ui.lang, 'requests.patternLabel'))}</label>
      <select id="rq-pat" name="patternId" class="select">
        ${ui.state.patterns.map((p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(getPatternLabel(p, ui.lang))}</option>`).join('')}
      </select>
    </div>`;
  }
  return '';
}

function renderModal() {
  const root = document.getElementById('modal-root');
  if (!root) return;
  const shell = document.getElementById('app-shell');
  const bnav = document.getElementById('bottom-nav');
  if (!ui.modal) {
    root.innerHTML = '';
    root.hidden = true;
    document.body.classList.remove('modal-open');
    if (shell) shell.inert = false;
    if (bnav) bnav.inert = false;
    return;
  }

  root.hidden = false;
  document.body.classList.add('modal-open');
  if (shell) shell.inert = true;
  if (bnav) bnav.inert = true;
  let title = '';
  let body = '';

  if (ui.modal.kind === 'auth') {
    title = t(ui.lang, 'auth.title');
    body = `
      <p class="body-muted">${escapeHtml(t(ui.lang, 'auth.subtitle'))}</p>
      <div class="auth-current">
        ${avatarHtml(ui.user, 'lg')}
        <div class="auth-current-info">
          <span class="field-caption">${escapeHtml(t(ui.lang, 'auth.signedInAs'))} · ${escapeHtml(t(ui.lang, ui.user.provider === 'google' ? 'auth.providerGoogle' : 'auth.providerDemo'))}</span>
          <strong>${escapeHtml(ui.user.name)}</strong>
          <span class="auth-email">${escapeHtml(ui.user.email)}</span>
        </div>
        ${ui.user.provider === 'google' ? `<button type="button" class="btn btn-outline btn-xs" data-action="sign-out">${escapeHtml(t(ui.lang, 'auth.signOut'))}</button>` : ''}
      </div>

      <div class="auth-google-box">
        <div id="google-signin-btn-host" class="google-btn-host"></div>
        <button type="button" class="btn btn-outline full-w" data-action="trigger-onetap">
          ${ICONS.google}<span>${escapeHtml(t(ui.lang, 'auth.oneTapBtn'))}</span>
        </button>
        <p id="auth-gsi-status" class="hint-text" aria-live="polite"></p>
        <p class="hint-text">${escapeHtml(t(ui.lang, 'auth.googleNote'))}</p>
        <p class="hint-text">${escapeHtml(t(ui.lang, 'auth.originNote'))}</p>
      </div>

      <div class="auth-demo-box">
        <h3 class="sub-heading">${escapeHtml(t(ui.lang, 'auth.demoTitle'))}</h3>
        <button type="button" class="demo-option" data-action="use-demo" data-profile="employee">
          <strong>${escapeHtml(t(ui.lang, 'auth.demoEmp'))}</strong>
          <span>${escapeHtml(t(ui.lang, 'auth.demoEmpDesc'))}</span>
        </button>
        <button type="button" class="demo-option" data-action="use-demo" data-profile="admin">
          <strong>${escapeHtml(t(ui.lang, 'auth.demoAdmin'))}</strong>
          <span>${escapeHtml(t(ui.lang, 'auth.demoAdminDesc'))}</span>
        </button>
      </div>
    `;
  } else if (ui.modal.kind === 'edit-day') {
    const dk = ui.modal.dateKey;
    const rec = ui.state.records[dk] || {};
    const m = calculateDailyMetrics(dk, rec, getPatternForDate(dk), ui.state.settings, toDateKey(new Date()));
    const brVal = rec.manualBreakMinutes !== undefined && rec.manualBreakMinutes !== '' ? rec.manualBreakMinutes : m.breakMinutes;
    title = `${t(ui.lang, 'timecard.editModalTitle')} (${dk})`;
    const leaveKeys = ['', 'paid_full', 'paid_am', 'paid_pm', 'paid_hour', 'comp', 'sub', 'special', 'absence'];
    body = `
      <form class="form-stack" data-submit="save-day" data-date="${escapeHtml(dk)}">
        <div class="form-row-2">
          <div class="field-group">
            <label for="ed-in" class="field-label">${escapeHtml(t(ui.lang, 'timecard.clockInLabel'))}</label>
            <input id="ed-in" name="clockIn" type="time" class="input tabular" value="${escapeHtml(rec.clockIn || '')}">
          </div>
          <div class="field-group">
            <label for="ed-out" class="field-label">${escapeHtml(t(ui.lang, 'timecard.clockOutLabel'))}</label>
            <input id="ed-out" name="clockOut" type="time" class="input tabular" value="${escapeHtml(rec.clockOut || '')}">
          </div>
        </div>
        <p class="hint-text">${escapeHtml(t(ui.lang, 'timecard.overnightHint'))}</p>
        <div class="form-row-2">
          <div class="field-group">
            <label for="ed-break" class="field-label">${escapeHtml(t(ui.lang, 'timecard.breakLabel'))}</label>
            <input id="ed-break" name="breakMinutes" type="number" min="0" max="720" class="input tabular" value="${Number(brVal) || 0}">
          </div>
          <div class="field-group">
            <label for="ed-loc" class="field-label">${escapeHtml(t(ui.lang, 'timecard.colLoc'))}</label>
            <select id="ed-loc" name="location" class="select">
              ${['office', 'remote', 'direct', 'trip']
                .map((l) => `<option value="${l}" ${(rec.location || 'office') === l ? 'selected' : ''}>${escapeHtml(t(ui.lang, `loc.${l}`))}</option>`)
                .join('')}
            </select>
          </div>
        </div>
        <div class="form-row-2">
          <div class="field-group">
            <label for="ed-leave" class="field-label">${escapeHtml(t(ui.lang, 'timecard.leaveLabel'))}</label>
            <select id="ed-leave" name="leaveType" class="select">
              ${leaveKeys.map((k) => `<option value="${k}" ${(rec.leaveType || '') === k ? 'selected' : ''}>${escapeHtml(t(ui.lang, `leaveTypes.${k}`))}</option>`).join('')}
            </select>
          </div>
          <div class="field-group">
            <label for="ed-ph" class="field-label">${escapeHtml(t(ui.lang, 'timecard.paidHoursLabel'))}</label>
            <input id="ed-ph" name="paidLeaveHours" type="number" min="0" max="7" class="input tabular" value="${Number(rec.paidLeaveHours) || 0}">
          </div>
        </div>
        <div class="field-group">
          <label for="ed-note" class="field-label">${escapeHtml(t(ui.lang, 'timecard.noteLabel'))}</label>
          <textarea id="ed-note" name="note" rows="2" maxlength="200" class="input">${escapeHtml(rec.note || '')}</textarea>
        </div>
        <label class="check-row">
          <input type="checkbox" name="confirmed" ${rec.confirmed ? 'checked' : ''}>
          <span>${escapeHtml(t(ui.lang, 'timecard.confirmedLabel'))}</span>
        </label>
        <div class="modal-actions">
          <button type="button" class="btn btn-danger-outline btn-sm" data-action="clear-day" data-date="${escapeHtml(dk)}">${escapeHtml(t(ui.lang, 'timecard.clearDay'))}</button>
          <div class="modal-actions-right">
            <button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">${escapeHtml(t(ui.lang, 'timecard.cancel'))}</button>
            <button type="submit" name="mode" value="request" class="btn btn-outline btn-sm">${escapeHtml(t(ui.lang, 'timecard.submitCorrection'))}</button>
            <button type="submit" name="mode" value="direct" class="btn btn-primary btn-sm">${escapeHtml(t(ui.lang, 'timecard.saveDirect'))}</button>
          </div>
        </div>
      </form>
    `;
  } else if (ui.modal.kind === 'new-request') {
    const reqType = ui.modal.reqType || 'punch_correction';
    const todayKey = toDateKey(new Date());
    title = t(ui.lang, 'requests.newRequest');
    body = `
      <form class="form-stack" data-submit="create-request">
        <div class="form-row-2">
          <div class="field-group">
            <label for="rq-type" class="field-label">${escapeHtml(t(ui.lang, 'requests.typeLabel'))}</label>
            <select id="rq-type" name="type" class="select" data-change="modal-req-type">
              ${['punch_correction', 'overtime', 'leave', 'shift_change', 'direct']
                .map((k) => `<option value="${k}" ${reqType === k ? 'selected' : ''}>${escapeHtml(t(ui.lang, `requests.types.${k}`))}</option>`)
                .join('')}
            </select>
          </div>
          <div class="field-group">
            <label for="rq-date" class="field-label">${escapeHtml(t(ui.lang, 'requests.dateLabel'))}</label>
            <input id="rq-date" name="date" type="date" required class="input tabular" value="${escapeHtml(ui.modal.dateKey || todayKey)}">
          </div>
        </div>
        <div id="rq-dynamic-fields">
        ${renderRequestDynamicFields(reqType)}
        </div>
        <div class="field-group">
          <label for="rq-reason" class="field-label">${escapeHtml(t(ui.lang, 'requests.reasonLabel'))}</label>
          <textarea id="rq-reason" name="reason" required rows="3" maxlength="240" class="input" placeholder="${escapeHtml(t(ui.lang, 'requests.reasonPlaceholder'))}"></textarea>
        </div>
        <div class="modal-actions modal-actions-end">
          <button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">${escapeHtml(t(ui.lang, 'timecard.cancel'))}</button>
          <button type="submit" class="btn btn-primary btn-sm">${escapeHtml(t(ui.lang, 'requests.submit'))}</button>
        </div>
      </form>
    `;
  } else if (ui.modal.kind === 'new-pattern') {
    title = t(ui.lang, 'schedule.newPattern');
    body = `
      <form class="form-stack" data-submit="create-pattern">
        <div class="field-group">
          <label for="pt-name" class="field-label">${escapeHtml(t(ui.lang, 'schedule.patternName'))}</label>
          <input id="pt-name" name="name" type="text" required maxlength="32" class="input" placeholder="e.g. Short Shift 10-16">
        </div>
        <div class="form-row-3">
          <div class="field-group"><label for="pt-s" class="field-label">${escapeHtml(t(ui.lang, 'schedule.startTime'))}</label><input id="pt-s" name="start" type="time" class="input tabular" value="10:00"></div>
          <div class="field-group"><label for="pt-e" class="field-label">${escapeHtml(t(ui.lang, 'schedule.endTime'))}</label><input id="pt-e" name="end" type="time" class="input tabular" value="16:00"></div>
          <div class="field-group"><label for="pt-b" class="field-label">${escapeHtml(t(ui.lang, 'schedule.breakMins'))}</label><input id="pt-b" name="breakMinutes" type="number" min="0" max="240" class="input tabular" value="45"></div>
        </div>
        <label class="check-row"><input type="checkbox" name="isFlex"><span>${escapeHtml(t(ui.lang, 'schedule.isFlex'))}</span></label>
        <div class="form-row-2">
          <div class="field-group"><label for="pt-cs" class="field-label">${escapeHtml(t(ui.lang, 'schedule.coreStart'))}</label><input id="pt-cs" name="coreStart" type="time" class="input tabular" value="11:00"></div>
          <div class="field-group"><label for="pt-ce" class="field-label">${escapeHtml(t(ui.lang, 'schedule.coreEnd'))}</label><input id="pt-ce" name="coreEnd" type="time" class="input tabular" value="15:00"></div>
        </div>
        <label class="check-row"><input type="checkbox" name="isOff"><span>${escapeHtml(t(ui.lang, 'schedule.isOff'))}</span></label>
        <label class="check-row"><input type="checkbox" name="isStatutoryHoliday"><span>${escapeHtml(t(ui.lang, 'schedule.isStatutory'))}</span></label>
        <div class="modal-actions modal-actions-end">
          <button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">${escapeHtml(t(ui.lang, 'timecard.cancel'))}</button>
          <button type="submit" class="btn btn-primary btn-sm">${escapeHtml(t(ui.lang, 'schedule.save'))}</button>
        </div>
      </form>
    `;
  } else if (ui.modal.kind === 'new-member') {
    title = t(ui.lang, 'team.addMember');
    body = `
      <form class="form-stack" data-submit="create-member">
        <div class="field-group"><label for="mb-name" class="field-label">${escapeHtml(t(ui.lang, 'team.memberName'))}</label><input id="mb-name" name="name" type="text" required maxlength="60" class="input"></div>
        <div class="form-row-2">
          <div class="field-group"><label for="mb-dept" class="field-label">${escapeHtml(t(ui.lang, 'team.memberDept'))}</label><input id="mb-dept" name="dept" type="text" required maxlength="40" class="input" value="Engineering"></div>
          <div class="field-group"><label for="mb-rule" class="field-label">${escapeHtml(t(ui.lang, 'team.memberRule'))}</label><input id="mb-rule" name="rule" type="text" required maxlength="40" class="input" value="Full-time / Std"></div>
        </div>
        <div class="modal-actions modal-actions-end">
          <button type="button" class="btn btn-ghost btn-sm" data-action="close-modal">${escapeHtml(t(ui.lang, 'timecard.cancel'))}</button>
          <button type="submit" class="btn btn-primary btn-sm">${escapeHtml(t(ui.lang, 'schedule.save'))}</button>
        </div>
      </form>
    `;
  }

  root.innerHTML = `
    <div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="modal-title" tabindex="-1">
        <div class="modal-head">
          <h2 id="modal-title" class="modal-title">${escapeHtml(title)}</h2>
          <button type="button" class="btn btn-ghost btn-icon" data-action="close-modal" aria-label="${escapeHtml(t(ui.lang, 'auth.close'))}">${ICONS.x}</button>
        </div>
        <div class="modal-body">${body}</div>
      </div>
    </div>
  `;
}

function renderAll() {
  renderTopbar();
  renderSidebar();
  renderBottomNav();
  renderView();
  renderFooter();
}

// =========================================================================
// Exports (CSV + JSON)
// =========================================================================
function downloadBlob(content, mime, filename) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportTimecardCsv() {
  const mk = ui.monthKey;
  const daily = getMonthDailyMetrics(mk);
  const headers = [
    'employee_code',
    'employee_name',
    'date',
    'shift_pattern',
    'location',
    'clock_in',
    'clock_out',
    'break_min',
    'work_hhmm',
    'regular_hhmm',
    'overtime_hhmm',
    'late_night_hhmm',
    'holiday_hhmm',
    'leave_type',
    'status',
    'est_cost_jpy',
    'note',
  ];
  const rows = daily.map((d) => {
    const rec = ui.state.records[d.dateKey] || {};
    const pat = getPatternForDate(d.dateKey);
    return [
      ui.user.code,
      ui.user.name,
      d.dateKey,
      getPatternLabel(pat, ui.lang),
      rec.location ? t(ui.lang, `loc.${rec.location}`) : '',
      rec.clockIn || '',
      rec.clockOut || '',
      d.breakMinutes,
      formatMinutes(d.netWorkMinutes),
      formatMinutes(d.regularMinutes),
      formatMinutes(d.overtimeMinutes),
      formatMinutes(d.lateNightMinutes),
      formatMinutes(d.statutoryHolidayMinutes + d.nonStatutoryHolidayMinutes),
      d.leaveType ? t(ui.lang, `leaveTypes.${d.leaveType}`) : '',
      t(ui.lang, `status.${d.status}`),
      d.laborCost,
      rec.note || '',
    ];
  });
  downloadBlob(buildCsv(headers, rows), 'text/csv;charset=utf-8', `neontime-${sanitizeFilenamePart(ui.user.code, 'emp')}-${sanitizeFilenamePart(mk, 'month')}.csv`);
  showToast(t(ui.lang, 'toast.csvExported'), 'success');
}

function exportJsonBackup() {
  const payload = JSON.stringify(ui.state, null, 2);
  downloadBlob(payload, 'application/json;charset=utf-8', `neontime-backup-${toDateKey(new Date())}.json`);
  showToast(t(ui.lang, 'toast.jsonExported'), 'success');
}

// =========================================================================
// Live 1-second Clock Tick (updates only tiny text nodes — zero DOM thrashing)
// =========================================================================
function tickClock() {
  if (ui.view !== 'recorder') return;
  const now = new Date();
  const clockEl = document.getElementById('live-clock');
  if (clockEl) {
    const hm = clockEl.querySelector('.clock-hm');
    const sec = clockEl.querySelector('.clock-sec');
    if (hm) hm.textContent = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
    if (sec) sec.textContent = `:${pad2(now.getSeconds())}`;
  }
  if (now.getSeconds() === 0) {
    const calKey = toDateKey(now);
    if (calKey !== ui.lastTickDate) {
      ui.lastTickDate = calKey;
      renderAll();
      return;
    }
    const activeKey = getActivePunchDateKey(now);
    const rec = ui.state.records[activeKey];
    if (rec?.clockIn && !rec?.clockOut) {
      const live = computeLiveElapsedMinutes(rec, now);
      const wEl = document.getElementById('live-work');
      const bEl = document.getElementById('live-break');
      const pEl = document.getElementById('live-progress');
      const trackEl = document.getElementById('live-progress-track');
      const pat = getPatternForDate(activeKey);
      const m = calculateDailyMetrics(activeKey, rec, pat, ui.state.settings, activeKey);
      const pct = Math.min(100, Math.round((live.work / Math.max(1, m.scheduledMinutes || 480)) * 100));
      if (wEl) wEl.textContent = formatMinutes(live.work);
      if (bEl) bEl.textContent = formatMinutes(live.break);
      if (pEl) pEl.style.width = `${pct}%`;
      if (trackEl) trackEl.setAttribute('aria-valuenow', String(pct));
    }
  }
}

// =========================================================================
// Event Delegation & Keyboard Navigation
// =========================================================================
function toggleFullscreen() {
  if (!document.documentElement.requestFullscreen) {
    showToast(t(ui.lang, 'toast.fullscreenUnsupported'), 'warn');
    return;
  }
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else {
    document.documentElement.requestFullscreen().catch(() => {
      showToast(t(ui.lang, 'toast.fullscreenUnsupported'), 'warn');
    });
  }
}

function handleClick(e) {
  const trigger = e.target.closest('[data-action]');
  if (!trigger) {
    if (ui.langOpen && !e.target.closest('#lang-dropdown-wrap')) {
      ui.langOpen = false;
      renderTopbar();
    }
    if (ui.moreOpen && !e.target.closest('#more-sheet') && !e.target.closest('#bottom-nav')) {
      ui.moreOpen = false;
      renderBottomNav();
    }
    return;
  }

  const action = trigger.dataset.action;

  if (action === 'backdrop-close') {
    if (e.target === trigger) closeModal();
    return;
  }

  switch (action) {
    case 'nav': {
      const next = trigger.dataset.view;
      if (NAV_ORDER.includes(next)) {
        ui.view = next;
        ui.drawerOpen = false;
        ui.moreOpen = false;
        renderAll();
        window.scrollTo({ top: 0, behavior: 'auto' });
      }
      break;
    }
    case 'toggle-drawer':
      ui.drawerOpen = !ui.drawerOpen;
      renderTopbar();
      break;
    case 'close-drawer':
      ui.drawerOpen = false;
      renderTopbar();
      break;
    case 'toggle-more':
      ui.moreOpen = !ui.moreOpen;
      renderBottomNav();
      break;
    case 'toggle-lang':
      ui.langOpen = !ui.langOpen;
      renderTopbar();
      if (ui.langOpen) {
        document.getElementById(`lang-opt-${ui.lang}`)?.focus();
      }
      break;
    case 'select-lang':
      setLang(trigger.dataset.lang).then(() => {
        document.getElementById('lang-trigger')?.focus();
      });
      break;
    case 'toggle-theme':
      applyTheme(ui.theme === 'dark' ? 'light' : 'dark');
      renderTopbar();
      break;
    case 'toggle-fullscreen':
      toggleFullscreen();
      break;
    case 'install-pwa':
      if (ui.deferredInstallPrompt) {
        ui.deferredInstallPrompt.prompt();
        ui.deferredInstallPrompt.userChoice.finally(() => {
          ui.deferredInstallPrompt = null;
          renderTopbar();
        });
      }
      break;
    case 'open-auth':
      openModal({ kind: 'auth' });
      break;
    case 'trigger-onetap':
      mountGoogleAuthInModal(true);
      break;
    case 'use-demo': {
      const profile = trigger.dataset.profile === 'admin' ? DEMO_USERS.admin : DEMO_USERS.employee;
      ui.user = { ...profile };
      saveUser(ui.user);
      ui.state = loadUserState(ui.user.sub);
      syncSelfInTeam();
      persistState();
      closeModal();
      renderAll();
      showToast(t(ui.lang, 'auth.statusSignedIn', { name: ui.user.name }), 'success');
      break;
    }
    case 'sign-out':
      disableGoogleAutoSelect();
      ui.user = { ...DEMO_USERS.employee };
      saveUser(ui.user);
      ui.state = loadUserState(ui.user.sub);
      syncSelfInTeam();
      closeModal();
      renderAll();
      showToast(t(ui.lang, 'auth.statusSignedOut'), 'info');
      break;
    case 'set-role':
      ui.user.role = trigger.dataset.role === 'admin' ? 'admin' : 'employee';
      saveUser(ui.user);
      renderAll();
      break;
    case 'punch':
      performPunch(trigger.dataset.kind, false);
      break;
    case 'ic-sim':
      simulateIcPunch();
      break;
    case 'set-loc':
      ui.selectedLocation = trigger.dataset.loc;
      renderView();
      break;
    case 'toggle-gps':
      ui.state.settings.gpsEnabled = !ui.state.settings.gpsEnabled;
      persistState();
      if (ui.state.settings.gpsEnabled) {
        captureGpsOnce().then(() => renderView());
      } else {
        ui.gpsStatus = '';
        ui.lastCoords = null;
        renderView();
      }
      break;
    case 'toggle-chime':
      ui.state.settings.chimeEnabled = !ui.state.settings.chimeEnabled;
      persistState();
      renderView();
      break;
    case 'shift-month':
      ui.monthKey = shiftMonthKey(ui.monthKey, Number(trigger.dataset.delta) || 0);
      renderView();
      break;
    case 'today-month':
      ui.monthKey = toMonthKey(new Date());
      renderView();
      break;
    case 'tc-filter':
      ui.timecardFilter = trigger.dataset.filter;
      renderView();
      break;
    case 'open-edit-day': {
      const dk = trigger.dataset.date;
      if (!dk || isMonthClosed(dk.slice(0, 7))) return;
      openModal({ kind: 'edit-day', dateKey: dk });
      break;
    }
    case 'clear-day': {
      const dk = trigger.dataset.date;
      if (dk && !isMonthClosed(dk.slice(0, 7))) {
        const prev = ui.state.records[dk];
        if (prev?.leaveType) {
          reconcileLeaveBalances(ui.state, prev.leaveType, prev.paidLeaveHours, '', 0);
        }
        delete ui.state.records[dk];
        syncSelfInTeam();
        persistState();
        closeModal();
        renderAll();
        showToast(t(ui.lang, 'toast.saved'), 'info');
      }
      break;
    }
    case 'confirm-month': {
      const daily = getMonthDailyMetrics(ui.monthKey);
      for (const d of daily) {
        if (ui.state.records[d.dateKey] && d.errors.length === 0) {
          ui.state.records[d.dateKey].confirmed = true;
        }
      }
      persistState();
      renderView();
      showToast(t(ui.lang, 'toast.confirmedAll', { month: ui.monthKey }), 'success');
      break;
    }
    case 'toggle-close-month': {
      const next = !isMonthClosed(ui.monthKey);
      ui.state.closedMonths[ui.monthKey] = next;
      persistState();
      renderView();
      showToast(t(ui.lang, next ? 'toast.monthClosed' : 'toast.monthReopened', { month: ui.monthKey }), 'success');
      break;
    }
    case 'export-csv':
      exportTimecardCsv();
      break;
    case 'print-page':
      window.print();
      break;
    case 'bulk-weekday': {
      if (isMonthClosed(ui.monthKey)) return;
      for (const dk of getMonthDates(ui.monthKey)) {
        const dt = getDayType(dk);
        ui.state.schedules[dk] = dt === 'sunday' ? 'hol' : dt !== 'weekday' ? 'off' : 'std';
      }
      persistState();
      renderView();
      showToast(t(ui.lang, 'toast.bulkApplied'), 'success');
      break;
    }
    case 'open-new-pattern':
      openModal({ kind: 'new-pattern' });
      break;
    case 'delete-pattern': {
      const id = trigger.dataset.id;
      if (['std', 'off', 'hol'].includes(id)) return;
      ui.state.patterns = ui.state.patterns.filter((p) => p.id !== id);
      for (const [dk, pid] of Object.entries(ui.state.schedules)) {
        if (pid === id) ui.state.schedules[dk] = 'std';
      }
      persistState();
      renderView();
      showToast(t(ui.lang, 'toast.patternDeleted'), 'info');
      break;
    }
    case 'open-new-request':
      openModal({ kind: 'new-request', reqType: trigger.dataset.reqtype || 'punch_correction' });
      break;
    case 'req-tab':
      ui.requestTab = trigger.dataset.tab;
      renderView();
      document.getElementById(`rtab-${ui.requestTab}`)?.focus();
      break;
    case 'approve-req': {
      const req = ui.state.requests.find((r) => r.id === trigger.dataset.id);
      if (!req || req.status !== 'pending') return;
      if (req.isMine && req.date && isMonthClosed(req.date.slice(0, 7))) {
        showToast(t(ui.lang, 'toast.monthLockedApprove'), 'danger');
        return;
      }
      req.status = 'approved';
      req.approverComment = `${ui.user.name} (${nowTimeHHMM()})`;
      req.applied = applyApprovedRequest(ui.state, req);
      syncSelfInTeam();
      persistState();
      renderAll();
      showToast(t(ui.lang, req.applied ? 'toast.requestApproved' : 'toast.requestApprovedOnly'), 'success');
      break;
    }
    case 'reject-req': {
      const req = ui.state.requests.find((r) => r.id === trigger.dataset.id);
      if (!req || req.status !== 'pending') return;
      req.status = 'rejected';
      req.approverComment = `${ui.user.name} (${nowTimeHHMM()})`;
      persistState();
      renderAll();
      showToast(t(ui.lang, 'toast.requestRejected'), 'warn');
      break;
    }
    case 'withdraw-req': {
      const req = ui.state.requests.find((r) => r.id === trigger.dataset.id);
      if (!req || req.status !== 'pending') return;
      req.status = 'cancelled';
      persistState();
      renderAll();
      showToast(t(ui.lang, 'toast.requestWithdrawn'), 'info');
      break;
    }
    case 'open-new-member':
      openModal({ kind: 'new-member' });
      break;
    case 'export-json':
      exportJsonBackup();
      break;
    case 'reset-demo':
      if (window.confirm(t(ui.lang, 'team.resetConfirm'))) {
        ui.state = createSeedState();
        syncSelfInTeam();
        persistState();
        renderAll();
        showToast(t(ui.lang, 'toast.demoReset'), 'info');
      }
      break;
    case 'close-modal':
      closeModal();
      break;
  }
}

function updateTeamRowsOnly() {
  const tbody = document.getElementById('team-tbody');
  if (!tbody) return;
  const q = ui.teamSearch.trim().toLowerCase();
  const members = ui.state.team.filter((m) => {
    if (ui.teamStatusFilter !== 'all' && m.status !== ui.teamStatusFilter) return false;
    if (ui.teamDeptFilter !== 'all' && m.dept !== ui.teamDeptFilter) return false;
    if (q && !`${m.name} ${m.dept} ${m.code}`.toLowerCase().includes(q)) return false;
    return true;
  });
  tbody.innerHTML = members
    .map(
      (m) => `<tr><td class="tabular">${escapeHtml(m.code)}</td><td class="fw-600">${escapeHtml(m.name)}</td><td>${escapeHtml(m.dept)}</td><td>${escapeHtml(m.rule)}</td><td>${statusBadgeHtml(m.status)}</td><td class="tabular">${escapeHtml(m.clockIn || '—')}</td><td>${m.location ? escapeHtml(t(ui.lang, `loc.${m.location}`)) : '—'}</td></tr>`
    )
    .join('');
  const cnt = document.getElementById('team-count');
  if (cnt) cnt.textContent = `${members.length} / ${ui.state.team.length}`;
}

function updateGuideFaqOnly() {
  const host = document.getElementById('faq-list-body');
  if (!host) return;
  const g = t(ui.lang, 'guide');
  const q = ui.guideSearch.trim().toLowerCase();
  const faqs = g.faqs.filter((f) => !q || `${f.q} ${f.a}`.toLowerCase().includes(q));
  host.innerHTML = faqs
    .map(
      (f, i) => `<details class="faq-item"${i < 2 && !q ? ' open' : ''}><summary class="faq-q">${escapeHtml(f.q)}</summary><p class="faq-a">${escapeHtml(f.a)}</p></details>`
    )
    .join('');
}

function handleInput(e) {
  const kind = e.target.dataset.input;
  if (!kind) return;
  if (kind === 'memo') {
    ui.memoDraft = e.target.value;
    return;
  }
  if (e.isComposing || ui.isComposing) return;
  if (kind === 'team-search') {
    ui.teamSearch = e.target.value;
    updateTeamRowsOnly();
  } else if (kind === 'guide-search') {
    ui.guideSearch = e.target.value;
    updateGuideFaqOnly();
  }
}

function handleChange(e) {
  const kind = e.target.dataset.change;
  if (!kind) return;
  if (kind === 'project') {
    ui.selectedProject = e.target.value;
  } else if (kind === 'assign-shift') {
    const dk = e.target.dataset.date;
    if (dk && !isMonthClosed(dk.slice(0, 7))) {
      ui.state.schedules[dk] = e.target.value;
      persistState();
      renderView();
    }
  } else if (kind === 'team-dept') {
    ui.teamDeptFilter = e.target.value;
    renderView();
  } else if (kind === 'team-status') {
    ui.teamStatusFilter = e.target.value;
    renderView();
  } else if (kind === 'modal-req-type') {
    const dyn = document.getElementById('rq-dynamic-fields');
    if (ui.modal) ui.modal.reqType = e.target.value;
    if (dyn) {
      dyn.innerHTML = renderRequestDynamicFields(e.target.value);
    }
  } else if (kind === 'import-json') {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > APP_CONFIG.maxImportBytes) {
      showToast(t(ui.lang, 'toast.jsonInvalid'), 'danger');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const validated = validateImportedState(String(reader.result || ''));
      if (!validated) {
        showToast(t(ui.lang, 'toast.jsonInvalid'), 'danger');
        return;
      }
      ui.state = validated;
      syncSelfInTeam();
      persistState();
      renderAll();
      showToast(t(ui.lang, 'toast.jsonImported'), 'success');
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  }
}

function handleSubmit(e) {
  const form = e.target.closest('form[data-submit]');
  if (!form) return;
  e.preventDefault();
  const kind = form.dataset.submit;
  const fd = new FormData(form);

  if (kind === 'save-day') {
    const dk = form.dataset.date;
    if (!dk || isMonthClosed(dk.slice(0, 7))) return;
    const submitterMode = e.submitter?.value || 'direct';
    const clockIn = String(fd.get('clockIn') || '').trim();
    const clockOut = String(fd.get('clockOut') || '').trim();
    const breakMinutes = Math.max(0, Math.min(720, Math.round(Number(fd.get('breakMinutes')) || 0)));
    const location = String(fd.get('location') || 'office');
    const leaveType = String(fd.get('leaveType') || '');
    const paidLeaveHours = Math.max(0, Math.min(7, Math.round(Number(fd.get('paidLeaveHours')) || 0)));
    const note = String(fd.get('note') || '').trim().slice(0, 200);
    const confirmed = fd.get('confirmed') === 'on';

    if (submitterMode === 'request') {
      if (!note) {
        showToast(t(ui.lang, 'toast.reasonRequired'), 'warn');
        form.querySelector('#ed-note')?.focus();
        return;
      }
      ui.state.requests.unshift({
        id: `req-${Date.now()}`,
        type: leaveType ? 'leave' : 'punch_correction',
        date: dk,
        applicant: ui.user.name,
        applicantCode: ui.user.code,
        isMine: true,
        status: 'pending',
        payload: leaveType
          ? { leaveType, paidLeaveHours: paidLeaveHours || 1 }
          : { clockIn, clockOut, manualBreakMinutes: breakMinutes, location },
        reason: note,
        approverComment: '',
        createdAt: `${toDateKey(new Date())}T${nowTimeHHMM()}`,
      });
      persistState();
      closeModal();
      renderAll();
      showToast(t(ui.lang, 'toast.requestSubmitted'), 'success');
      return;
    }

    const existing = ui.state.records[dk] ? structuredClone(ui.state.records[dk]) : { breaks: [], logs: [] };
    const nextPaidHours = leaveType === 'paid_hour' ? Math.max(1, paidLeaveHours) : 0;
    reconcileLeaveBalances(ui.state, existing.leaveType || '', existing.paidLeaveHours || 0, leaveType, nextPaidHours);
    existing.clockIn = clockIn;
    existing.clockOut = clockOut;
    existing.manualBreakMinutes = breakMinutes;
    // Clear stale open/conflicting breaks so manual correction resolves open_break errors cleanly
    existing.breaks = [];
    existing.location = location;
    existing.leaveType = leaveType;
    existing.paidLeaveHours = nextPaidHours;
    existing.note = note;
    existing.confirmed = confirmed;
    ui.state.records[dk] = existing;
    syncSelfInTeam();
    persistState();
    closeModal();
    renderAll();
    showToast(t(ui.lang, 'toast.saved'), 'success');
  } else if (kind === 'create-request') {
    const type = String(fd.get('type') || 'punch_correction');
    const date = String(fd.get('date') || toDateKey(new Date()));
    const reason = String(fd.get('reason') || '').trim().slice(0, 240);
    if (!reason) {
      showToast(t(ui.lang, 'toast.reasonRequired'), 'warn');
      return;
    }
    const payload = {};
    if (type === 'punch_correction') {
      payload.clockIn = String(fd.get('clockIn') || '');
      payload.clockOut = String(fd.get('clockOut') || '');
      payload.manualBreakMinutes = Math.max(0, Math.min(720, Number(fd.get('breakMinutes')) || 0));
    } else if (type === 'overtime') {
      payload.overtimeMinutes = Math.max(15, Math.min(600, Number(fd.get('overtimeMinutes')) || 60));
    } else if (type === 'leave') {
      payload.leaveType = String(fd.get('leaveType') || 'paid_full');
      payload.paidLeaveHours = Math.max(1, Math.min(7, Number(fd.get('paidLeaveHours')) || 1));
    } else if (type === 'shift_change') {
      payload.patternId = String(fd.get('patternId') || 'std');
    } else if (type === 'direct') {
      payload.location = 'direct';
    }

    ui.state.requests.unshift({
      id: `req-${Date.now()}`,
      type,
      date,
      applicant: ui.user.name,
      applicantCode: ui.user.code,
      isMine: true,
      status: 'pending',
      payload,
      reason,
      approverComment: '',
      createdAt: `${toDateKey(new Date())}T${nowTimeHHMM()}`,
    });
    persistState();
    closeModal();
    ui.view = 'requests';
    ui.requestTab = 'mine';
    renderAll();
    showToast(t(ui.lang, 'toast.requestSubmitted'), 'success');
  } else if (kind === 'create-pattern') {
    const name = String(fd.get('name') || '').trim().slice(0, 32);
    if (!name) return;
    const isOff = fd.get('isOff') === 'on';
    const isStatutoryHoliday = fd.get('isStatutoryHoliday') === 'on';
    const isFlex = !isOff && fd.get('isFlex') === 'on';
    ui.state.patterns.push({
      id: `pat_${Date.now().toString(36)}`,
      name,
      start: isOff ? '' : String(fd.get('start') || '09:00'),
      end: isOff ? '' : String(fd.get('end') || '18:00'),
      breakMinutes: isOff ? 0 : Math.max(0, Math.min(240, Number(fd.get('breakMinutes')) || 0)),
      isFlex,
      coreStart: isFlex ? String(fd.get('coreStart') || '11:00') : '',
      coreEnd: isFlex ? String(fd.get('coreEnd') || '15:00') : '',
      isOff,
      isStatutoryHoliday: isOff && isStatutoryHoliday,
      color: 'teal',
    });
    persistState();
    closeModal();
    renderView();
    showToast(t(ui.lang, 'toast.patternAdded'), 'success');
  } else if (kind === 'create-member') {
    const name = String(fd.get('name') || '').trim().slice(0, 60);
    const dept = String(fd.get('dept') || '').trim().slice(0, 40);
    const rule = String(fd.get('rule') || '').trim().slice(0, 40);
    if (!name) return;
    const nextNum = String(ui.state.team.length + 1).padStart(3, '0');
    ui.state.team.push({
      code: `EMP-${nextNum}`,
      name,
      dept: dept || 'General',
      rule: rule || 'Full-time / Std',
      status: 'not_started',
      clockIn: '',
      location: 'office',
    });
    persistState();
    closeModal();
    renderView();
    showToast(t(ui.lang, 'toast.memberAdded'), 'success');
  } else if (kind === 'save-settings') {
    const unit = Number(fd.get('roundingUnit'));
    ui.state.settings.roundingUnit = [1, 5, 10, 15].includes(unit) ? unit : 1;
    const mode = String(fd.get('roundingMode'));
    ui.state.settings.roundingMode = ['none', 'employee-favor', 'nearest'].includes(mode) ? mode : 'none';
    ui.state.settings.hourlyWage = Math.max(0, Math.min(100000, Number(fd.get('hourlyWage')) || 0));
    ui.state.settings.closingDay = ['end', '20', '15'].includes(String(fd.get('closingDay'))) ? String(fd.get('closingDay')) : 'end';
    ui.state.settings.officeName = String(fd.get('officeName') || '').trim().slice(0, 60);
    ui.state.settings.officeLat = finiteNumber(fd.get('officeLat'), APP_CONFIG.defaultOffice.lat, -90, 90);
    ui.state.settings.officeLng = finiteNumber(fd.get('officeLng'), APP_CONFIG.defaultOffice.lng, -180, 180);
    ui.state.settings.officeRadius = Math.round(finiteNumber(fd.get('officeRadius'), 300, 50, 5000));
    ui.state.settings.autoBreakDeduction = fd.get('autoBreakDeduction') === 'on';
    persistState();
    renderAll();
    showToast(t(ui.lang, 'toast.saved'), 'success');
  }
}

function handleKeyDown(e) {
  // Language listbox keyboard navigation
  if (ui.langOpen) {
    const opts = Array.from(document.querySelectorAll('#lang-menu [role="option"]'));
    const curIdx = opts.indexOf(document.activeElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      ui.langOpen = false;
      renderTopbar();
      document.getElementById('lang-trigger')?.focus();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      opts[(curIdx + 1) % opts.length]?.focus();
      return;
    }
    if (e.key === 'Tab') {
      ui.langOpen = false;
      renderTopbar();
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      const nextIdx = curIdx <= 0 ? opts.length - 1 : curIdx - 1;
      opts[nextIdx]?.focus();
      return;
    }
    if (e.key === 'Home') {
      e.preventDefault();
      opts[0]?.focus();
      return;
    }
    if (e.key === 'End') {
      e.preventDefault();
      opts[opts.length - 1]?.focus();
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && curIdx >= 0) {
      e.preventDefault();
      const code = opts[curIdx].dataset.lang;
      if (code) {
        setLang(code).then(() => document.getElementById('lang-trigger')?.focus());
      }
      return;
    }
  }

  // Modal Escape & Tab focus trap
  if (ui.modal) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeModal();
      return;
    }
    if (e.key === 'Tab') {
      const dlg = document.querySelector('#modal-root .modal-dialog');
      if (!dlg) return;
      const focusable = Array.from(
        dlg.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!dlg.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
    return;
  }

  // Open language listbox via ArrowDown/ArrowUp when trigger is focused
  if (document.activeElement?.id === 'lang-trigger' && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
    e.preventDefault();
    ui.langOpen = true;
    renderTopbar();
    const opts = Array.from(document.querySelectorAll('#lang-menu [role="option"]'));
    (e.key === 'ArrowUp' ? opts[opts.length - 1] : opts[0])?.focus();
    return;
  }

  // WAI-ARIA tablist keyboard support (ArrowLeft/Right/Home/End)
  if (document.activeElement?.getAttribute?.('role') === 'tab') {
    const tabs = Array.from(document.querySelectorAll('[role="tablist"] [role="tab"]'));
    const idx = tabs.indexOf(document.activeElement);
    if (idx >= 0 && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
      e.preventDefault();
      const nextIdx =
        e.key === 'ArrowRight'
          ? (idx + 1) % tabs.length
          : e.key === 'ArrowLeft'
            ? (idx - 1 + tabs.length) % tabs.length
            : e.key === 'Home'
              ? 0
              : tabs.length - 1;
      const nextTab = tabs[nextIdx]?.dataset.tab;
      if (nextTab) {
        ui.requestTab = nextTab;
        renderView();
        document.getElementById(`rtab-${nextTab}`)?.focus();
      }
      return;
    }
  }

  if (e.key === 'Escape' && (ui.drawerOpen || ui.moreOpen)) {
    const wasMore = ui.moreOpen;
    ui.drawerOpen = false;
    ui.moreOpen = false;
    renderTopbar();
    renderBottomNav();
    document.getElementById(wasMore ? 'bottom-nav' : 'btn-menu')?.querySelector?.('button[data-action="toggle-more"]')?.focus?.();
    if (!wasMore) document.getElementById('btn-menu')?.focus();
    return;
  }

  // Global shortcuts (ignore while typing in inputs)
  const tag = (document.activeElement?.tagName || '').toLowerCase();
  const isTyping = ['input', 'textarea', 'select'].includes(tag) || document.activeElement?.isContentEditable;
  if (isTyping) return;

  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    const num = Number(e.key);
    if (num >= 1 && num <= NAV_ORDER.length) {
      e.preventDefault();
      ui.view = NAV_ORDER[num - 1];
      renderAll();
    }
  } else if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (e.key === 'I' && ui.view === 'recorder') {
      e.preventDefault();
      performPunch('in');
    } else if (e.key === 'O' && ui.view === 'recorder') {
      e.preventDefault();
      performPunch('out');
    }
  }
}

// Lazy-init Google One Tap automatically on first user gesture on HTTPS origins
// Keeps initial paint/LCP blazingly fast (0ms third-party blocking) while still giving real visitors One Tap!
function scheduleOneTapOnFirstInteraction() {
  if (ui.user.provider === 'google' || !isGoogleOneTapEligibleOrigin()) return;
  const isHttps = window.location.protocol === 'https:';
  if (!isHttps) return; // On localhost, user can trigger explicitly from the Sign In modal

  const fire = () => {
    if (ui.oneTapTriggered || ui.user.provider === 'google') return;
    ui.oneTapTriggered = true;
    window.removeEventListener('pointerdown', fire, true);
    window.removeEventListener('keydown', fire, true);
    initGoogleOneTap({
      autoPrompt: true,
      theme: ui.theme,
      locale: ui.lang,
      onCredential: handleGoogleSignedIn,
      onStatus: () => {},
    });
  };
  window.addEventListener('pointerdown', fire, { capture: true, passive: true, once: true });
  window.addEventListener('keydown', fire, { capture: true, passive: true, once: true });
}

function handleInitialUrlParams() {
  try {
    const params = new URLSearchParams(window.location.search);
    const v = params.get('view');
    if (v && NAV_ORDER.includes(v)) ui.view = v;
    const act = params.get('action');
    if (act === 'clock-in' || act === 'clock-out') {
      ui.view = 'recorder';
      requestAnimationFrame(() => {
        const target = document.getElementById(act === 'clock-in' ? 'btn-clock-in' : 'btn-clock-out');
        target?.focus();
      });
    }
  } catch {
    // ignore
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  const reg = () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {});
  };
  window.addEventListener('load', () => {
    if (typeof window.requestIdleCallback === 'function') {
      window.requestIdleCallback(reg, { timeout: 2000 });
    } else {
      setTimeout(reg, 200);
    }
  });
}

async function init() {
  applyTheme(ui.theme, false);
  if (ui.lang !== APP_CONFIG.defaultLang) {
    await ensureLangLoaded(ui.lang);
  }
  ui.state = loadUserState(ui.user.sub);
  handleInitialUrlParams();
  syncSelfInTeam();
  await new Promise((r) => setTimeout(r, 0));
  applyLangMeta();
  renderTopbar();
  renderView();
  setTimeout(() => {
    if (window.innerWidth < 768) {
      renderBottomNav();
      setTimeout(renderSidebar, 60);
    } else {
      renderSidebar();
      setTimeout(renderBottomNav, 60);
    }
    if (ui.lang !== APP_CONFIG.defaultLang) {
      renderFooter();
    }
  }, 0);

  document.addEventListener('compositionstart', () => { ui.isComposing = true; });
  document.addEventListener('compositionend', (e) => {
    ui.isComposing = false;
    handleInput(e);
  });
  document.addEventListener('click', handleClick);
  document.addEventListener('input', handleInput);
  document.addEventListener('change', handleChange);
  document.addEventListener('submit', handleSubmit);
  document.addEventListener('keydown', handleKeyDown);
  document.addEventListener('fullscreenchange', () => {
    renderTopbar();
    renderBottomNav();
  });

  window.addEventListener('online', () => {
    ui.online = true;
    renderTopbar();
  });
  window.addEventListener('offline', () => {
    ui.online = false;
    renderTopbar();
  });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    ui.deferredInstallPrompt = e;
    renderTopbar();
  });
  window.addEventListener('appinstalled', () => {
    ui.deferredInstallPrompt = null;
    renderTopbar();
  });

  setInterval(tickClock, 1000);
  scheduleOneTapOnFirstInteraction();
  registerServiceWorker();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
