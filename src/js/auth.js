import { APP_CONFIG } from './config.js';
import { isPlainObject, sanitizeAvatarUrl } from './calc.js';

const USER_STORAGE_KEY = `${APP_CONFIG.storagePrefix}user`;
const GSI_TIMEOUT_MS = 10000;

export const DEMO_USERS = Object.freeze({
  employee: {
    sub: 'demo_emp',
    name: '田中 陽介',
    email: 'yosuke.tanaka@demo.neontime.local',
    picture: '',
    provider: 'demo',
    role: 'employee',
    code: 'EMP-001',
    dept: 'Engineering',
  },
  admin: {
    sub: 'demo_admin',
    name: '佐藤 美咲',
    email: 'misaki.sato@demo.neontime.local',
    picture: '',
    provider: 'demo',
    role: 'admin',
    code: 'EMP-002',
    dept: 'HR & People',
  },
});

/** Decode UTF-8 Base64URL JWT payload cleanly (handles JA/ZH/KO/VI display names & rejects non-objects) */
export function decodeJwtPayload(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(parts[1])) return null;
  try {
    const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64.padEnd(Math.ceil(b64.length / 4) * 4, '=');
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const json = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    const payload = JSON.parse(json);
    return isPlainObject(payload) ? payload : null;
  } catch {
    return null;
  }
}

/** Validate core Google ID token claims client-side (rejects NaN / Infinity / arrays) */
export function validateGoogleIdTokenClaims(
  payload,
  expectedClientId = APP_CONFIG.googleClientId,
  nowSec = Math.floor(Date.now() / 1000)
) {
  if (!isPlainObject(payload)) return false;
  if (!Number.isFinite(nowSec)) return false;
  const validIssuers = ['https://accounts.google.com', 'accounts.google.com'];
  if (!validIssuers.includes(payload.iss)) return false;
  if (payload.aud !== expectedClientId) return false;
  if (typeof payload.sub !== 'string' || payload.sub.length < 3 || payload.sub.length > 255) return false;
  if (!Number.isFinite(payload.exp) || payload.exp <= nowSec - 60) return false;
  if (payload.nbf !== undefined && (!Number.isFinite(payload.nbf) || payload.nbf > nowSec + 300)) return false;
  return true;
}

export function loadSavedUser() {
  try {
    const raw = window.localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return { ...DEMO_USERS.employee };
    const u = JSON.parse(raw);
    if (!isPlainObject(u) || typeof u.sub !== 'string' || !u.name) return { ...DEMO_USERS.employee };
    return {
      sub: u.sub.slice(0, 128),
      name: String(u.name).slice(0, 80),
      email: String(u.email || '').slice(0, 120),
      picture: sanitizeAvatarUrl(u.picture || ''),
      provider: u.provider === 'google' ? 'google' : 'demo',
      role: u.role === 'admin' ? 'admin' : 'employee',
      code: String(u.code || 'EMP-001').slice(0, 24),
      dept: String(u.dept || 'Engineering').slice(0, 60),
    };
  } catch {
    return { ...DEMO_USERS.employee };
  }
}

export function saveUser(user) {
  try {
    window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
  } catch {
    // ignore storage quota errors
  }
}

let gsiLoadPromise = null;
let gsiInitialized = false;
// Mutable active callback refs so subsequent initGoogleOneTap calls never keep a stale no-op closure
let activeOnCredential = null;
let activeOnStatus = null;

export function loadGsiScript() {
  if (typeof window === 'undefined') return Promise.reject(new Error('No window'));
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (gsiLoadPromise) return gsiLoadPromise;

  gsiLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.referrerPolicy = 'strict-origin-when-cross-origin';

    const timer = setTimeout(() => {
      cleanup();
      script.remove();
      gsiLoadPromise = null;
      reject(new Error('Timed out loading Google Identity Services'));
    }, GSI_TIMEOUT_MS);

    const cleanup = () => {
      clearTimeout(timer);
      script.onload = null;
      script.onerror = null;
    };

    script.onload = () => {
      cleanup();
      if (window.google?.accounts?.id) {
        resolve(window.google.accounts.id);
      } else {
        script.remove();
        gsiLoadPromise = null;
        reject(new Error('GSI API missing after load'));
      }
    };
    script.onerror = () => {
      cleanup();
      script.remove();
      gsiLoadPromise = null;
      reject(new Error('Failed to load Google Identity Services'));
    };
    document.head.appendChild(script);
  });
  return gsiLoadPromise;
}

export function isGoogleOneTapEligibleOrigin() {
  if (typeof window === 'undefined') return false;
  const proto = window.location.protocol;
  const host = window.location.hostname;
  return proto === 'https:' || host === 'localhost';
}

export async function initGoogleOneTap({
  onCredential,
  onStatus,
  autoPrompt = false,
  buttonContainer = null,
  theme = 'light',
  locale = 'ja',
}) {
  if (typeof onCredential === 'function') activeOnCredential = onCredential;
  if (typeof onStatus === 'function') activeOnStatus = onStatus;

  if (!isGoogleOneTapEligibleOrigin()) {
    activeOnStatus?.('unavailable');
    return false;
  }
  activeOnStatus?.('loading');
  try {
    const gsi = await loadGsiScript();
    if (!gsiInitialized) {
      gsi.initialize({
        client_id: APP_CONFIG.googleClientId,
        callback: (response) => {
          const payload = decodeJwtPayload(response?.credential);
          if (!validateGoogleIdTokenClaims(payload)) {
            activeOnStatus?.('invalid_token');
            return;
          }
          const user = {
            sub: `g_${payload.sub}`,
            name: String(payload.name || payload.email || 'Google User').slice(0, 80),
            email: String(payload.email || '').slice(0, 120),
            picture: sanitizeAvatarUrl(payload.picture || ''),
            provider: 'google',
            role: 'employee',
            code: `G-${payload.sub.slice(-4).toUpperCase()}`,
            dept: 'Google Workspace',
          };
          activeOnCredential?.(user);
        },
        auto_select: false,
        cancel_on_tap_outside: true,
        context: 'signin',
        itp_support: true,
        use_fedcm_for_prompt: true,
        use_fedcm_for_button: true,
      });
      gsiInitialized = true;
    }

    if (buttonContainer) {
      buttonContainer.innerHTML = '';
      const availableW = buttonContainer.clientWidth || 280;
      gsi.renderButton(buttonContainer, {
        type: 'standard',
        theme: theme === 'dark' ? 'filled_black' : 'outline',
        size: 'large',
        shape: 'rectangular',
        text: 'signin_with',
        logo_alignment: 'left',
        locale,
        width: Math.min(340, Math.max(180, availableW)),
      });
    }

    activeOnStatus?.('ready');

    if (autoPrompt) {
      // FedCM-compatible prompt callback (avoids deprecated getNotDisplayedReason console warning when FedCM active)
      gsi.prompt((notification) => {
        if (notification?.isDismissedMoment?.()) return;
        if (notification?.isDisplayed?.()) {
          activeOnStatus?.('prompt_shown');
        }
      });
    }
    return true;
  } catch {
    activeOnStatus?.('unavailable');
    return false;
  }
}

export function disableGoogleAutoSelect() {
  try {
    window.google?.accounts?.id?.disableAutoSelect?.();
  } catch {
    // ignore
  }
}

/** Surrogate-pair-safe user initials extractor (handles CJK Ext-B / emoji cleanly) */
export function getUserInitials(name) {
  const clean = String(name || 'NT').trim();
  if (!clean) return 'NT';
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) {
    const a = [...parts[0]][0] || '';
    const b = [...parts[1]][0] || '';
    return (a + b).toUpperCase() || 'NT';
  }
  return [...clean].slice(0, 2).join('').toUpperCase() || 'NT';
}
