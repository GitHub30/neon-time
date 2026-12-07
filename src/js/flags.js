// Crisp inline SVG vector flags (never breaks into "JP/US" letters on Windows)
export const LANGUAGES = Object.freeze([
  {
    code: 'ja',
    label: '日本語',
    shortLabel: 'JA',
    locale: 'ja-JP',
    ogLocale: 'ja_JP',
    countryName: 'Japan',
    flagSvg: `<svg class="flag-icon" viewBox="0 0 24 16" width="24" height="16" aria-hidden="true" focusable="false"><rect width="24" height="16" rx="2" fill="#ffffff"/><circle cx="12" cy="8" r="4.8" fill="#bc002d"/></svg>`,
  },
  {
    code: 'en',
    label: 'English',
    shortLabel: 'EN',
    locale: 'en-US',
    ogLocale: 'en_US',
    countryName: 'United States',
    flagSvg: `<svg class="flag-icon" viewBox="0 0 24 16" width="24" height="16" aria-hidden="true" focusable="false"><clipPath id="fl-us"><rect width="24" height="16" rx="2"/></clipPath><g clip-path="url(#fl-us)"><rect width="24" height="16" fill="#ffffff"/><rect y="0" width="24" height="1.23" fill="#b22234"/><rect y="2.46" width="24" height="1.23" fill="#b22234"/><rect y="4.92" width="24" height="1.23" fill="#b22234"/><rect y="7.38" width="24" height="1.23" fill="#b22234"/><rect y="9.84" width="24" height="1.23" fill="#b22234"/><rect y="12.3" width="24" height="1.23" fill="#b22234"/><rect y="14.77" width="24" height="1.23" fill="#b22234"/><rect width="10.4" height="8.62" fill="#3c3b6e"/><g fill="#ffffff"><circle cx="1.8" cy="1.6" r=".55"/><circle cx="3.9" cy="1.6" r=".55"/><circle cx="6.0" cy="1.6" r=".55"/><circle cx="8.1" cy="1.6" r=".55"/><circle cx="2.85" cy="3.1" r=".55"/><circle cx="4.95" cy="3.1" r=".55"/><circle cx="7.05" cy="3.1" r=".55"/><circle cx="1.8" cy="4.6" r=".55"/><circle cx="3.9" cy="4.6" r=".55"/><circle cx="6.0" cy="4.6" r=".55"/><circle cx="8.1" cy="4.6" r=".55"/><circle cx="2.85" cy="6.1" r=".55"/><circle cx="4.95" cy="6.1" r=".55"/><circle cx="7.05" cy="6.1" r=".55"/><circle cx="1.8" cy="7.4" r=".55"/><circle cx="3.9" cy="7.4" r=".55"/><circle cx="6.0" cy="7.4" r=".55"/><circle cx="8.1" cy="7.4" r=".55"/></g></g></svg>`,
  },
  {
    code: 'zh',
    label: '中文（简体）',
    shortLabel: 'ZH',
    locale: 'zh-CN',
    ogLocale: 'zh_CN',
    countryName: 'China',
    flagSvg: `<svg class="flag-icon" viewBox="0 0 24 16" width="24" height="16" aria-hidden="true" focusable="false"><rect width="24" height="16" rx="2" fill="#de2910"/><polygon fill="#ffde00" points="4.8,2.3 5.45,4.3 7.55,4.3 5.85,5.53 6.5,7.53 4.8,6.3 3.1,7.53 3.75,5.53 2.05,4.3 4.15,4.3"/><circle cx="9.2" cy="2.4" r=".72" fill="#ffde00"/><circle cx="10.6" cy="4.0" r=".72" fill="#ffde00"/><circle cx="10.6" cy="6.1" r=".72" fill="#ffde00"/><circle cx="9.2" cy="7.7" r=".72" fill="#ffde00"/></svg>`,
  },
  {
    code: 'ko',
    label: '한국어',
    shortLabel: 'KO',
    locale: 'ko-KR',
    ogLocale: 'ko_KR',
    countryName: 'South Korea',
    flagSvg: `<svg class="flag-icon" viewBox="0 0 24 16" width="24" height="16" aria-hidden="true" focusable="false"><rect width="24" height="16" rx="2" fill="#ffffff"/><g transform="translate(12 8) rotate(-33.7)"><path d="M-4,0 A4,4 0 0,1 4,0 A2,2 0 0,1 0,0 A2,2 0 0,0 -4,0 Z" fill="#cd2e3a"/><path d="M-4,0 A4,4 0 0,0 4,0 A2,2 0 0,1 0,0 A2,2 0 0,0 -4,0 Z" fill="#0047a0"/></g><g stroke="#111827" stroke-width=".75" stroke-linecap="butt"><g transform="translate(5.2 3.8) rotate(-56.3)"><line x1="-2.1" y1="-.9" x2="2.1" y2="-.9"/><line x1="-2.1" y1="0" x2="2.1" y2="0"/><line x1="-2.1" y1=".9" x2="2.1" y2=".9"/></g><g transform="translate(18.8 12.2) rotate(-56.3)"><line x1="-2.1" y1="-.9" x2="-.3" y2="-.9"/><line x1=".3" y1="-.9" x2="2.1" y2="-.9"/><line x1="-2.1" y1="0" x2="-.3" y2="0"/><line x1=".3" y1="0" x2="2.1" y2="0"/><line x1="-2.1" y1=".9" x2="-.3" y2=".9"/><line x1=".3" y1=".9" x2="2.1" y2=".9"/></g><g transform="translate(18.8 3.8) rotate(56.3)"><line x1="-2.1" y1="-.9" x2="-.3" y2="-.9"/><line x1=".3" y1="-.9" x2="2.1" y2="-.9"/><line x1="-2.1" y1="0" x2="2.1" y2="0"/><line x1="-2.1" y1=".9" x2="-.3" y2=".9"/><line x1=".3" y1=".9" x2="2.1" y2=".9"/></g><g transform="translate(5.2 12.2) rotate(56.3)"><line x1="-2.1" y1="-.9" x2="2.1" y2="-.9"/><line x1="-2.1" y1="0" x2="-.3" y2="0"/><line x1=".3" y1="0" x2="2.1" y2="0"/><line x1="-2.1" y1=".9" x2="2.1" y2=".9"/></g></g></svg>`,
  },
  {
    code: 'vi',
    label: 'Tiếng Việt',
    shortLabel: 'VI',
    locale: 'vi-VN',
    ogLocale: 'vi_VN',
    countryName: 'Vietnam',
    flagSvg: `<svg class="flag-icon" viewBox="0 0 24 16" width="24" height="16" aria-hidden="true" focusable="false"><rect width="24" height="16" rx="2" fill="#da251d"/><polygon fill="#ffde00" points="12,3.1 13.45,7.55 18.14,7.55 14.35,10.3 15.8,14.75 12,12 8.2,14.75 9.65,10.3 5.86,7.55 10.55,7.55"/></svg>`,
  },
]);

export function getLangMeta(code) {
  return LANGUAGES.find((l) => l.code === code) || LANGUAGES[0];
}

// Note: Deduplicate clipPath IDs when multiple US flag SVGs appear simultaneously in the DOM
let flagInstanceCounter = 0;
export function renderFlagSvg(code) {
  const meta = getLangMeta(code);
  if (meta.code === 'en') {
    flagInstanceCounter += 1;
    const id = `fl-us-${flagInstanceCounter}`;
    return meta.flagSvg.replace('id="fl-us"', `id="${id}"`).replace('url(#fl-us)', `url(#${id})`);
  }
  return meta.flagSvg;
}

// Crisp inline stroke icons (24x24 viewBox, zero external font/CDN cost)
export const ICONS = Object.freeze({
  clock: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15.5 14"/></svg>`,
  table: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/><line x1="9" y1="10" x2="9" y2="20"/></svg>`,
  calendar: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
  inbox: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="9" y1="13" x2="15" y2="13"/><line x1="9" y1="17" x2="13" y2="17"/></svg>`,
  sunLeave: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 18a5 5 0 0 0-10 0"/><line x1="12" y1="9" x2="12" y2="2"/><line x1="4.22" y1="10.22" x2="5.64" y2="11.64"/><line x1="1" y1="18" x2="3" y2="18"/><line x1="21" y1="18" x2="23" y2="18"/><line x1="18.36" y1="11.64" x2="19.78" y2="10.22"/><line x1="23" y1="22" x2="1" y2="22"/></svg>`,
  chart: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="2" y1="20" x2="22" y2="20"/></svg>`,
  users: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
  help: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  logIn: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/></svg>`,
  logOut: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
  coffee: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8h1a4 4 0 0 1 0 8h-1"/><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"/><line x1="6" y1="1" x2="6" y2="4"/><line x1="10" y1="1" x2="10" y2="4"/><line x1="14" y1="1" x2="14" y2="4"/></svg>`,
  play: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  sun: `<svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/></svg>`,
  moon: `<svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
  expand: `<svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`,
  compress: `<svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`,
  menu: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/></svg>`,
  more: `<svg class="ic" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="5" r="1.5"/><circle cx="12" cy="12" r="1.5"/><circle cx="12" cy="19" r="1.5"/></svg>`,
  chevronDown: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>`,
  chevronLeft: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>`,
  chevronRight: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="9 18 15 12 9 6"/></svg>`,
  check: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>`,
  x: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
  pin: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`,
  download: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  printer: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>`,
  alert: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  plus: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
  edit: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  lock: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
  volume: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`,
  google: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47a5.54 5.54 0 0 1-2.4 3.63v3h3.88c2.27-2.09 3.54-5.17 3.54-8.87z"/><path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.09A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.28 14.29A7.2 7.2 0 0 1 4.9 12c0-.79.14-1.57.38-2.29V6.62H1.29a12 12 0 0 0 0 10.76l3.99-3.09z"/><path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.29 6.62l3.99 3.09c.95-2.85 3.6-4.96 6.72-4.96z"/></svg>`,
  wifiOff: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="1" y1="1" x2="23" y2="23"/><path d="M16.72 11.06A10.94 10.94 0 0 1 19 12.55"/><path d="M5 12.55a10.94 10.94 0 0 1 5.17-2.39"/><path d="M10.71 5.05A16 16 0 0 1 22.58 9"/><path d="M1.42 9a15.91 15.91 0 0 1 4.7-2.88"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/></svg>`,
  shield: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  card: `<svg class="ic ic-sm" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg>`,
});
