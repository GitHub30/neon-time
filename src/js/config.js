export const APP_CONFIG = Object.freeze({
  appName: 'NEON TIME',
  version: '1.0.0',
  siteUrl: 'https://github30.github.io/neon-time/',
  repoUrl: 'https://github.com/GitHub30/neon-time',
  // Public Google Identity Services OAuth 2.0 Client ID (browser-facing by specification)
  googleClientId:
    (typeof window !== 'undefined' &&
      window.__NEON_TIME_CONFIG__ &&
      window.__NEON_TIME_CONFIG__.googleClientId) ||
    '628607829305-vaq4a7km6nbpht6jgoll3h6m8t5uhe21.apps.googleusercontent.com',
  supportedLangs: ['ja', 'en', 'zh', 'ko', 'vi'],
  defaultLang: 'ja',
  storagePrefix: 'neontime_v1_',
  maxImportBytes: 2 * 1024 * 1024, // 2 MB cap for safe JSON restore
  laborLaw: {
    dailyStatutoryMinutes: 480,       // 8h / day (Labor Standards Act Art. 32)
    weeklyStatutoryMinutes: 2400,     // 40h / week
    breakThreshold6h: 360,            // >6h requires >=45m break (Art. 34)
    breakMinFor6h: 45,
    breakThreshold8h: 480,            // >8h requires >=60m break (Art. 34)
    breakMinFor8h: 60,
    lateNightStart: 22 * 60,          // 22:00 (Art. 37, +25%)
    lateNightEnd: 5 * 60,             // 05:00
    overtimeWarnMinutes: 35 * 60,     // Early warning at 35h/mo
    overtimeLimitMonthly: 45 * 60,    // Art. 36 standard monthly cap: 45h
    overtimeSpecialMonthly: 80 * 60,  // Special clause single-month avg alert: 80h
    overtimeLimitYearly: 360 * 60,    // Art. 36 standard annual cap: 360h
    mandatoryPaidLeaveDays: 5,        // Mandatory 5 days/year (Art. 39)
    overtimeRate: 1.25,
    lateNightExtraRate: 0.25,
    statutoryHolidayRate: 1.35,
    maxConsecutiveWorkDays: 6,
  },
  defaultOffice: {
    name: 'Tokyo HQ (Chiyoda)',
    lat: 35.681236,
    lng: 139.767125,
    radiusMeters: 300,
  },
});
