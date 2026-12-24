const ALARM_NAME          = 'bas-next-search';
const WATCHDOG_NAME       = 'bas-watchdog';
const CLOSE_TAB_ALARM     = 'bas-close-tab';
const CLOSE_TAB_DELAY_SEC = 10;
const STATE_KEY           = 'searchState';
const SETTINGS_KEY        = 'basSettings';

const DEFAULT_SETTINGS = {
  defaultSearchCount: 30,
  delayMinSec: 10,
  delayMaxSec: 15,
  delayFixed: true,
  coffeeBreakEnabled: false,
  coffeeBreakEvery: 5,
  coffeeBreakMinSec: 180,
  coffeeBreakMaxSec: 360,
  coffeeBreakFixed: false,
  useTrends: true,
  includeDelayInReading: false,
  scrollEnabled: false,
  autoCloseTab: false,
  autoRunOnBing: false,
  autoRunSkipIfRan: true
};

// ─── Utilities ───────────────────────────────────────────────

const sleep  = ms => new Promise(r => setTimeout(r, ms));
const rand   = (lo, hi) => Math.floor(Math.random() * (hi - lo + 1)) + lo;
const randF  = (lo, hi) => Math.random() * (hi - lo) + lo;

let _executing = false;
let _nextTimer = null;
let _closeTimer = null;

function clearNextTimer() {
  if (_nextTimer !== null) {
    clearTimeout(_nextTimer);
    _nextTimer = null;
  }
}

function clearCloseTimer() {
  if (_closeTimer !== null) {
    clearTimeout(_closeTimer);
    _closeTimer = null;
  }
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function isStopped() {
  const s = await getState();
  return !s || !s.isRunning;
}

// ─── Keepalive ───────────────────────────────────────────────
// Prevents the MV3 service worker from being terminated during
// active search execution by holding an open port.

let _keepalivePort = null;

function startKeepalive() {
  if (_keepalivePort) return;
  try {
    _keepalivePort = chrome.runtime.connect({ name: 'keepalive' });
    _keepalivePort.onDisconnect.addListener(() => {
      _keepalivePort = null;
      if (_executing) setTimeout(startKeepalive, 0);
    });
  } catch { _keepalivePort = null; }
}

function stopKeepalive() {
  if (_keepalivePort) {
    try { _keepalivePort.disconnect(); } catch {}
    _keepalivePort = null;
  }
}

// ─── Watchdog alarm ──────────────────────────────────────────
// Fires every 25 seconds while a session is running. If the
// service worker was killed and restarted, this ensures it
// resumes execution when the scheduled time has passed.

function startWatchdog() {
  chrome.alarms.create(WATCHDOG_NAME, { periodInMinutes: 25 / 60 });
}

function stopWatchdog() {
  chrome.alarms.clear(WATCHDOG_NAME);
}

// ─── Update Check ────────────────────────────────────────────

const VERSIONS_URL = 'https://raw.githubusercontent.com/mathinraj/mathinraj/main/promotions/versions.json';

async function checkForUpdate() {
  try {
    const res = await fetch(VERSIONS_URL, { cache: 'no-cache' });
    const versions = await res.json();
    const latest = versions['bingit'];
    if (!latest) return;

    const current = chrome.runtime.getManifest().version;
    if (isNewerVersion(latest, current)) {
      await chrome.storage.local.set({ updateAvailable: true, latestVersion: latest });
    } else {
      await chrome.storage.local.remove(['updateAvailable', 'latestVersion']);
    }
  } catch (_) {}
}

function isNewerVersion(remote, local) {
  const r = remote.split('.').map(Number);
  const l = local.split('.').map(Number);
  for (let i = 0; i < Math.max(r.length, l.length); i++) {
    const rv = r[i] || 0;
    const lv = l[i] || 0;
    if (rv > lv) return true;
    if (rv < lv) return false;
  }
  return false;
}

// ─── Settings ────────────────────────────────────────────────

async function loadSettings() {
  const d = await chrome.storage.local.get(SETTINGS_KEY);
  return Object.assign({}, DEFAULT_SETTINGS, d[SETTINGS_KEY]);
}

// ─── Persistent State ────────────────────────────────────────

async function getState() {
  const d = await chrome.storage.local.get(STATE_KEY);
  return d[STATE_KEY] || null;
}
async function setState(s) {
  await chrome.storage.local.set({ [STATE_KEY]: s });
}
async function clearState() {
  clearNextTimer();
  clearCloseTimer();
  await chrome.storage.local.remove(STATE_KEY);
  await chrome.alarms.clear(ALARM_NAME);
  await chrome.alarms.clear(CLOSE_TAB_ALARM);
  stopWatchdog();
  stopKeepalive();
  chrome.action.setBadgeText({ text: '' });
}

// A finished session only stays on screen for the day it finished on.
// After local midnight the popup goes back to the setup view.
function isFromEarlierDay(ts) {
  return new Date(ts).toDateString() !== new Date().toDateString();
}

async function getCurrentState() {
  const s = await getState();
  if (s && s.status === 'complete' && isFromEarlierDay(s.finishedAt || s.startTime)) {
    await clearState();
    return null;
  }
  return s;
}

// ─── Badge ───────────────────────────────────────────────────

function badge(cur, total, color = '#06b6d4') {
  chrome.action.setBadgeText({ text: `${cur}` });
  chrome.action.setBadgeBackgroundColor({ color });
}

// ─── Google Trends ───────────────────────────────────────────

function detectCountryCode() {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    const locale = Intl.DateTimeFormat().resolvedOptions().locale || navigator.language || 'en-US';
    const tzToGeo = {
      'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Asia/Mumbai': 'IN',
      'Europe/London': 'GB', 'Europe/Dublin': 'GB',
      'America/New_York': 'US', 'America/Chicago': 'US', 'America/Denver': 'US',
      'America/Los_Angeles': 'US', 'America/Phoenix': 'US',
      'America/Toronto': 'CA', 'America/Vancouver': 'CA',
      'Australia/Sydney': 'AU', 'Australia/Melbourne': 'AU', 'Australia/Perth': 'AU',
      'Europe/Berlin': 'DE', 'Europe/Paris': 'FR', 'Europe/Rome': 'IT',
      'Europe/Madrid': 'ES', 'Asia/Tokyo': 'JP', 'Asia/Singapore': 'SG',
      'Asia/Dubai': 'AE', 'Asia/Riyadh': 'SA', 'Asia/Shanghai': 'CN',
      'Asia/Seoul': 'KR', 'America/Sao_Paulo': 'BR', 'America/Mexico_City': 'MX',
      'Africa/Johannesburg': 'ZA', 'Pacific/Auckland': 'NZ',
      'Europe/Amsterdam': 'NL', 'Europe/Zurich': 'CH', 'Europe/Stockholm': 'SE',
      'Asia/Jakarta': 'ID', 'Asia/Manila': 'PH', 'Asia/Bangkok': 'TH',
      'Asia/Karachi': 'PK', 'Asia/Dhaka': 'BD', 'Asia/Colombo': 'LK'
    };
    if (tzToGeo[tz]) return tzToGeo[tz];
    const region = locale.split('-')[1] || locale.split('_')[1];
    if (region && region.length === 2) return region.toUpperCase();
  } catch { /* fallback below */ }
  return 'US';
}

async function fetchTrends() {
  const geo = detectCountryCode();
  const url = `https://trends.google.com/trending/rss?geo=${geo}`;

  try {
    const r = await fetch(url);
    if (!r.ok) return [];
    const txt = await r.text();
    const parser = new DOMParser();
    const xml = parser.parseFromString(txt, 'text/xml');
    const items = xml.querySelectorAll('item > title');
    const queries = [...items]
      .map(el => el.textContent.trim())
      .filter(t => t.length > 0 && t.length < 80);
    if (queries.length) return [...new Set(queries)];
  } catch { /* silent fail, use fallback */ }
  return [];
}

async function fetchRemoteQueries() {
  const geo = detectCountryCode();
  const url = geo === 'IN'
    ? 'https://raw.githubusercontent.com/mathinraj/mathinraj/refs/heads/main/promotions/trends.json'
    : 'https://raw.githubusercontent.com/mathinraj/mathinraj/refs/heads/main/promotions/trends-global.json';
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) return [];
    const data = await r.json();
    if (Array.isArray(data) && data.length > 0) return data;
  } catch { /* fall through to local */ }
  return [];
}

async function loadLocalQueries() {
  const geo = detectCountryCode();
  const file = geo === 'IN' ? 'assets/queries.json' : 'assets/queries-global.json';
  try {
    const r = await fetch(chrome.runtime.getURL(file));
    return await r.json();
  } catch {
    return ['weather today', 'latest news', 'best recipes', 'how to'];
  }
}

async function buildQueries(count, settings) {
  const useTrends = settings ? settings.useTrends !== false : true;
  const trends = useTrends ? await fetchTrends() : [];
  const hasTrends = trends.length > 0;

  // Fallback chain: remote hosted JSON → local bundled JSON
  let fallback = await fetchRemoteQueries();
  if (!fallback.length) fallback = await loadLocalQueries();

  const pool = hasTrends
    ? [...shuffle(trends), ...shuffle(fallback)]
    : shuffle(fallback);

  const used = new Set();
  const result = [];
  for (let i = 0; result.length < count; i++) {
    const q = pool[i % pool.length];
    if (!used.has(q) || i >= pool.length) { result.push(q); used.add(q); }
  }
  return { queries: shuffle(result), hasTrends, trendCount: trends.length };
}

// ─── Tab helpers ─────────────────────────────────────────────

async function ensureTab(tabId) {
  try { return await chrome.tabs.get(tabId); }
  catch {
    const t = await chrome.tabs.create({ url: 'https://www.bing.com/', active: false });
    const s = await getState();
    if (s) { s.tabId = t.id; await setState(s); }
    return t;
  }
}

function navigateAndWait(tabId, url, timeout = 20000) {
  return new Promise(resolve => {
    let sawLoading = false;
    const timer = setTimeout(() => { chrome.tabs.onUpdated.removeListener(fn); resolve(); }, timeout);
    function fn(id, info) {
      if (id !== tabId) return;
      if (info.status === 'loading') sawLoading = true;
      if (info.status === 'complete' && sawLoading) {
        clearTimeout(timer); chrome.tabs.onUpdated.removeListener(fn); resolve();
      }
    }
    chrome.tabs.onUpdated.addListener(fn);
    chrome.tabs.update(tabId, { url });
  });
}

function waitForComplete(tabId, timeout = 20000) {
  return new Promise(resolve => {
    let sawLoading = false;
    const timer = setTimeout(() => { chrome.tabs.onUpdated.removeListener(fn); resolve(); }, timeout);
    function fn(id, info) {
      if (id !== tabId) return;
      if (info.status === 'loading') sawLoading = true;
      if (info.status === 'complete' && sawLoading) {
        clearTimeout(timer); chrome.tabs.onUpdated.removeListener(fn); resolve();
      }
    }
    chrome.tabs.onUpdated.addListener(fn);
  });
}

async function sendToTab(tabId, msg, retries = 5) {
  for (let i = 0; i < retries; i++) {
    try { return await chrome.tabs.sendMessage(tabId, msg); }
    catch { if (i < retries - 1) await sleep(700); }
  }
  throw new Error('Content script unreachable');
}

// ─── Search execution ────────────────────────────────────────

async function executeSearch() {
  if (_executing) return;
  _executing = true;
  startKeepalive();

  try {
    const state = await getState();
    if (!state || !state.isRunning) return;
    clearNextTimer();
    await chrome.alarms.clear(ALARM_NAME);
    if (state.currentIndex >= state.totalSearches) { await finishSession(); return; }

    const query = state.queries[state.currentIndex];
    const num   = state.currentIndex + 1;
    const cfg   = await loadSettings();

    state.status    = 'searching';
    state.lastQuery = query;
    await setState(state);
    badge(num, state.totalSearches);

    let readingDurationSec = 0;

    try {
      const tab = await ensureTab(state.tabId);
      const tabId = tab.id;
      const onBing = (tab.url || '').includes('bing.com');

      if (!onBing) {
        await navigateAndWait(tabId, 'https://www.bing.com/');
        if (await isStopped()) return;
        await sleep(rand(900, 2200));
      } else {
        await sleep(rand(400, 1000));
      }

      if (await isStopped()) return;
      await sendToTab(tabId, { action: 'type', query });
      if (await isStopped()) return;
      await sleep(rand(250, 600));

      if (await isStopped()) return;
      chrome.tabs.sendMessage(tabId, { action: 'submit' }).catch(() => {});

      await waitForComplete(tabId, 15000);
      if (await isStopped()) return;
      await sleep(rand(1200, 2800));

      if (cfg.scrollEnabled) {
        if (await isStopped()) return;
        const readStart = Date.now();
        state.status = 'reading';
        await setState(state);
        try { await sendToTab(tabId, { action: 'scroll' }); } catch { /* optional */ }
        readingDurationSec = (Date.now() - readStart) / 1000;
      }

    } catch (e) {
      console.warn(`[BAS] search ${num} failed:`, e.message);
    }

    if (await isStopped()) return;

    state.currentIndex++;
    state.searchesCompleted = state.currentIndex;

    // Track total searches for rating prompt
    const { actionCount } = await chrome.storage.local.get('actionCount');
    await chrome.storage.local.set({ actionCount: (actionCount || 0) + 1 });

    if (state.currentIndex >= state.totalSearches) {
      await setState(state);
      await finishSession();
      return;
    }

    // ── schedule next search via chrome.alarms (survives worker termination) ──
    const onBreak = cfg.coffeeBreakEnabled
      && state.currentIndex > 0
      && (state.currentIndex % cfg.coffeeBreakEvery === 0);

    let delaySec;
    if (onBreak) {
      delaySec = cfg.coffeeBreakFixed
        ? cfg.coffeeBreakMinSec
        : randF(cfg.coffeeBreakMinSec, cfg.coffeeBreakMaxSec);
    } else {
      delaySec = cfg.delayFixed
        ? cfg.delayMinSec
        : randF(cfg.delayMinSec, cfg.delayMaxSec);
      if (cfg.includeDelayInReading) {
        delaySec = Math.max(0, delaySec - readingDurationSec);
      }
    }

    delaySec = Math.max(2, delaySec);

    state.status       = onBreak ? 'break' : 'waiting';
    state.nextSearchAt = Date.now() + delaySec * 1000;
    await setState(state);

    if (onBreak) badge(state.currentIndex, state.totalSearches, '#eab308');

    clearNextTimer();
    chrome.alarms.create(ALARM_NAME, { delayInMinutes: delaySec / 60 });
    if (delaySec < 30) {
      // chrome.alarms clamps delays below 30s in packed MV3 extensions
      _nextTimer = setTimeout(() => {
        _nextTimer = null;
        executeSearch();
      }, delaySec * 1000);
    }
  } finally {
    _executing = false;
    stopKeepalive();
  }
}

// ─── Session lifecycle ───────────────────────────────────────

async function startSession(count, autoStarted = false) {
  await clearState();
  await chrome.storage.local.set({ lastSessionAt: Date.now() });

  const settings = await loadSettings();
  const { queries, hasTrends, trendCount } = await buildQueries(count, settings);
  const tab = await chrome.tabs.create({ url: 'https://www.bing.com/', active: false });

  const state = {
    isRunning: true,
    queries,
    currentIndex: 0,
    totalSearches: count,
    searchesCompleted: 0,
    tabId: tab.id,
    startTime: Date.now(),
    status: 'starting',
    lastQuery: '',
    hasTrends,
    trendCount,
    nextSearchAt: null,
    autoStarted,
    settings
  };
  await setState(state);
  badge(0, count);
  startWatchdog();

  await sleep(rand(2000, 3500));
  await executeSearch();
}

async function stopSession() {
  clearNextTimer();
  clearCloseTimer();
  await chrome.alarms.clear(ALARM_NAME);
  await chrome.alarms.clear(CLOSE_TAB_ALARM);
  stopWatchdog();
  stopKeepalive();

  const state = await getState();
  if (state) {
    try { await chrome.tabs.sendMessage(state.tabId, { action: 'abort' }); }
    catch { /* tab may be gone */ }

    state.isRunning = false;
    state.status = 'stopped';
    state.nextSearchAt = null;
    await setState(state);
  }
  chrome.action.setBadgeText({ text: '' });
}

async function closeCompletedTab() {
  clearCloseTimer();
  await chrome.alarms.clear(CLOSE_TAB_ALARM);
  const settings = await loadSettings();
  if (!settings.autoCloseTab) return;
  const state = await getState();
  if (!state || state.status !== 'complete' || state.tabId == null) return;
  try { await chrome.tabs.remove(state.tabId); }
  catch { /* tab may already be closed */ }
}

async function finishSession() {
  clearNextTimer();
  clearCloseTimer();
  await chrome.alarms.clear(ALARM_NAME);
  await chrome.alarms.clear(CLOSE_TAB_ALARM);
  stopWatchdog();
  stopKeepalive();

  const state = await getState();
  if (state) {
    state.isRunning = false;
    state.status = 'complete';
    state.nextSearchAt = null;
    state.finishedAt = Date.now();
    await setState(state);
  }
  chrome.action.setBadgeText({ text: '\u2713' });
  chrome.action.setBadgeBackgroundColor({ color: '#10b981' });
  setTimeout(() => chrome.action.setBadgeText({ text: '' }), 60000);

  if (state && state.tabId != null) {
    const settings = await loadSettings();
    if (settings.autoCloseTab) {
      // chrome.alarms clamps delays below 30s in packed MV3 extensions
      chrome.alarms.create(CLOSE_TAB_ALARM, { delayInMinutes: CLOSE_TAB_DELAY_SEC / 60 });
      _closeTimer = setTimeout(() => {
        _closeTimer = null;
        closeCompletedTab();
      }, CLOSE_TAB_DELAY_SEC * 1000);
    }
  }
}

// ─── Daily auto-run ──────────────────────────────────────────
// With "Auto-run when I open Bing" on, the first bing.com page load of the
// day starts a session in its own background tab, like pressing "Bing it!".

let _autoStarting = false;

function isBingUrl(url) {
  try {
    const host = new URL(url).hostname;
    return host === 'www.bing.com' || host === 'bing.com';
  } catch { return false; }
}

function isToday(ts) {
  return !!ts && !isFromEarlierDay(ts);
}

async function maybeAutoRun() {
  if (_autoStarting) return;
  _autoStarting = true;
  try {
    const settings = await loadSettings();
    if (!settings.autoRunOnBing) return;

    const state = await getState();
    if (state && state.isRunning) return;

    const { lastAutoRunAt, lastSessionAt } = await chrome.storage.local.get(['lastAutoRunAt', 'lastSessionAt']);
    if (isToday(lastAutoRunAt)) return;
    if (settings.autoRunSkipIfRan && isToday(lastSessionAt)) return;

    await chrome.storage.local.set({ lastAutoRunAt: Date.now() });
    startSession(settings.defaultSearchCount, true);
  } finally {
    _autoStarting = false;
  }
}

chrome.tabs.onUpdated.addListener((_tabId, info, tab) => {
  if (info.status === 'complete' && isBingUrl(tab.url)) maybeAutoRun();
});

// ─── Event wiring ────────────────────────────────────────────

chrome.alarms.onAlarm.addListener(async alarm => {
  if (alarm.name === ALARM_NAME) {
    executeSearch();
  } else if (alarm.name === CLOSE_TAB_ALARM) {
    closeCompletedTab();
  } else if (alarm.name === WATCHDOG_NAME) {
    // Recovery: if a scheduled search was missed, trigger it now
    if (_executing) return;
    const state = await getState();
    if (!state || !state.isRunning) { stopWatchdog(); return; }
    if (state.nextSearchAt && Date.now() >= state.nextSearchAt) {
      executeSearch();
    }
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  switch (msg.action) {
    case 'startSession':
      startSession(msg.count).then(() => sendResponse({ ok: true }));
      return true;
    case 'stopSession':
      stopSession().then(() => sendResponse({ ok: true }));
      return true;
    case 'getState':
      getCurrentState().then(s => sendResponse(s));
      return true;
    case 'openOptions':
      chrome.runtime.openOptionsPage();
      sendResponse({ ok: true });
      return false;
    case 'clearState':
      clearState().then(() => sendResponse({ ok: true }));
      return true;
    case 'checkPinToToolbar': {
      (async () => {
        const { showPinToToolbar } = await chrome.storage.local.get('showPinToToolbar');
        let isPinned = false;
        try {
          const settings = await chrome.action.getUserSettings();
          isPinned = settings.isOnToolbar === true;
        } catch (_) {}
        if (isPinned) {
          await chrome.storage.local.set({ showPinToToolbar: false });
          try { chrome.action.setBadgeText({ text: '' }); } catch (_) {}
        }
        sendResponse({ show: showPinToToolbar === true && !isPinned, isPinned });
      })();
      return true;
    }
    case 'dismissPinToToolbar':
      chrome.storage.local.set({ showPinToToolbar: false });
      try { chrome.action.setBadgeText({ text: '' }); } catch (_) {}
      sendResponse({ ok: true });
      return false;
  }
});

chrome.tabs.onRemoved.addListener(async tabId => {
  const s = await getState();
  if (s?.isRunning && s.tabId === tabId) await stopSession();
});

chrome.runtime.onInstalled.addListener(async details => {
  clearState();
  chrome.runtime.setUninstallURL('https://bingit.vercel.app/feedback?ref=uninstall');
  if (details.reason === 'install') {
    chrome.runtime.openOptionsPage();
    await chrome.storage.local.set({ showPinToToolbar: true, showTour: true });
    try {
      chrome.action.setBadgeText({ text: 'PIN' });
      chrome.action.setBadgeBackgroundColor({ color: '#0c831f' });
    } catch (_) {}
  }
  if (details.reason === 'update') {
    await chrome.storage.local.set({
      showWhatsNew: true,
      updatedFrom: details.previousVersion,
      updatedTo: chrome.runtime.getManifest().version
    });
  }
  checkForUpdate();
});

// Resume watchdog if browser restarts with an active session
chrome.runtime.onStartup.addListener(async () => {
  checkForUpdate();
  const state = await getState();
  if (state && state.isRunning) {
    startWatchdog();
    if (state.nextSearchAt && Date.now() >= state.nextSearchAt) {
      executeSearch();
    }
  }
});
