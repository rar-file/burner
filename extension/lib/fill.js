// Shared orchestration used by the popup, the in-page offer card and the
// background worker.
//
// A site's identity resolves in three tiers, most specific first:
//   1. a saved profile pinned to that site  (sites[x].profileId)
//   2. the derived persona + hand edits     (sites[x].overrides)
//   3. the derived persona                  (seed + domain + counter)
import {
  generatePersona, siteFromUrl, applyOverrides, blankPersona,
  EDITABLE_KEYS, DEFAULT_SETTINGS,
} from './generator.js';

let _data = null;
export async function loadData() {
  if (!_data) {
    const res = await fetch(chrome.runtime.getURL('data/personas.json'));
    _data = await res.json();
  }
  return _data;
}

export async function getState() {
  const got = await chrome.storage.local.get(['masterSeed', 'settings', 'sites', 'profiles']);
  let { masterSeed } = got;
  if (!masterSeed) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    masterSeed = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    await chrome.storage.local.set({ masterSeed });
  }
  return {
    masterSeed,
    settings: { ...DEFAULT_SETTINGS, ...(got.settings || {}) },
    sites: got.sites || {},
    profiles: got.profiles || [],
  };
}

function profileToPersona(profile, site, settings) {
  const p = blankPersona(site);
  for (const k of EDITABLE_KEYS) {
    if (profile.fields[k] !== undefined) p[k] = profile.fields[k];
  }
  p.locale = profile.locale || settings.locale;
  p.gender = profile.fields.gender || 'female';
  const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(p.dobISO || '');
  if (m) {
    p.birthYear = Number(m[1]);
    p.birthMonth = Number(m[2]);
    p.birthDay = Number(m[3]);
  }
  p.profileId = profile.id;
  p.profileName = profile.name;
  return p;
}

export async function personaForSite(site, state) {
  const st = state || await getState();
  const entry = st.sites[site] || {};

  if (entry.profileId) {
    const profile = st.profiles.find((p) => p.id === entry.profileId);
    if (profile) {
      return { persona: profileToPersona(profile, site, st.settings), state: st, source: 'profile' };
    }
  }

  const data = await loadData();
  const generated = await generatePersona({
    masterSeed: st.masterSeed, site, counter: entry.counter || 0,
    data, settings: st.settings,
  });
  const persona = applyOverrides(generated, entry.overrides);
  return {
    persona, state: st,
    source: persona.edited.length ? 'edited' : 'generated',
  };
}

async function patchSite(site, patch) {
  const st = await getState();
  st.sites[site] = { ...(st.sites[site] || {}), ...patch };
  await chrome.storage.local.set({ sites: st.sites });
  return st.sites[site];
}

// "New identity" means new — hand edits for the site are dropped with it.
export async function bumpCounter(site) {
  const st = await getState();
  const entry = st.sites[site] || {};
  entry.counter = (entry.counter || 0) + 1;
  delete entry.overrides;
  delete entry.profileId;
  st.sites[site] = entry;
  await chrome.storage.local.set({ sites: st.sites });
}

export async function setOverrides(site, patch) {
  const st = await getState();
  const entry = st.sites[site] || {};
  const overrides = { ...(entry.overrides || {}) };
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) delete overrides[k];
    else overrides[k] = v;
  }
  entry.overrides = overrides;
  delete entry.profileId; // a hand edit takes the site off its pinned profile
  st.sites[site] = entry;
  await chrome.storage.local.set({ sites: st.sites });
}

export async function clearOverrides(site) {
  const st = await getState();
  if (!st.sites[site]) return;
  delete st.sites[site].overrides;
  await chrome.storage.local.set({ sites: st.sites });
}

export async function forgetSite(site) {
  const st = await getState();
  delete st.sites[site];
  await chrome.storage.local.set({ sites: st.sites });
}

export function newProfileId() {
  return 'p' + crypto.getRandomValues(new Uint32Array(2))
    .reduce((s, n) => s + n.toString(36), '');
}

export async function saveProfile(profile) {
  const st = await getState();
  const profiles = st.profiles.slice();
  const i = profiles.findIndex((p) => p.id === profile.id);
  const record = { ...profile, updated: Date.now() };
  if (i >= 0) profiles[i] = { ...profiles[i], ...record };
  else profiles.push({ created: Date.now(), ...record });
  await chrome.storage.local.set({ profiles });
  return record;
}

export async function deleteProfile(id) {
  const st = await getState();
  const profiles = st.profiles.filter((p) => p.id !== id);
  for (const [site, entry] of Object.entries(st.sites)) {
    if (entry.profileId === id) delete st.sites[site].profileId;
  }
  await chrome.storage.local.set({ profiles, sites: st.sites });
}

export const pinProfile = (site, profileId) => patchSite(site, { profileId, overrides: undefined });
export const unpinProfile = (site) => patchSite(site, { profileId: undefined });

// The in-page card stays gone for a site once dismissed, until the user
// re-enables offers or fills it from the popup.
export const dismissOffer = (site) => patchSite(site, { offerDismissed: Date.now() });
export const allowOffer = (site) => patchSite(site, { offerDismissed: undefined });

export async function recordUse(site, persona) {
  const st = await getState();
  const entry = st.sites[site] || { counter: persona.counter || 0 };
  entry.firstUsed = entry.firstUsed || Date.now();
  entry.lastUsed = Date.now();
  entry.email = persona.email;
  entry.name = persona.fullName;
  st.sites[site] = entry;
  await chrome.storage.local.set({ sites: st.sites });
}

export async function fillTab(tab, opts = {}) {
  const site = siteFromUrl(tab.url);
  if (!site) return { ok: false, error: 'Cannot fill this page.' };
  const { persona, state } = await personaForSite(site);
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
  } catch {
    return { ok: false, error: 'Cannot fill this page.' };
  }
  let res;
  try {
    res = await chrome.tabs.sendMessage(tab.id, {
      action: 'burner-fill',
      persona,
      options: { fillAddress: state.settings.fillAddress !== false, ...opts },
    });
  } catch {
    return { ok: false, error: 'Cannot fill this page.' };
  }
  if (res?.ok && res.filled.length) await recordUse(site, persona);
  return { ok: !!res?.ok, filled: res?.filled || [], persona, site, error: res?.error };
}
