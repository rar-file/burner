import { siteFromUrl, FIELD_GROUPS, FIELD_SPECS, DEFAULT_SETTINGS } from '../lib/generator.js';
import {
  getState, personaForSite, bumpCounter, fillTab, loadData,
  setOverrides, clearOverrides, forgetSite,
  saveProfile, deleteProfile, pinProfile, unpinProfile, newProfileId, allowOffer,
} from '../lib/fill.js';

const $ = (id) => document.getElementById(id);
const VIEWS = ['persona', 'sites', 'profiles', 'settings'];

let tab = null;
let site = null;
let persona = null;
let source = 'generated';
let editing = false;
let editorDraft = null;

/* --------------------------------------------------------------- primitives */

let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1400);
}

async function copy(text, label) {
  if (!text) return;
  await navigator.clipboard.writeText(text);
  toast(`${label} copied`);
}

function status(msg, kind = '') {
  const s = $('status');
  s.className = `status ${kind}`;
  s.textContent = msg;
}

const icon = (paths, size = 14) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor"
        stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;

const ICONS = {
  copy: '<rect x="9" y="9" width="12" height="12" rx="2.5"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  trash: '<path d="M4 7h16"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/><path d="M6 7l1 13h10l1-13"/>',
  pencil: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z"/>',
  pin: '<path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16l-7-4-7 4Z"/>',
};

const initials = (p) => {
  const a = (p.firstName || '').trim()[0] || '';
  const b = (p.lastName || '').trim()[0] || '';
  return (a + b).toUpperCase() || '··';
};

const mask = (v) => '•'.repeat(Math.min((v || '').length, 16));
const sentence = (v) => (v ? v[0].toUpperCase() + v.slice(1) : v);

// en_US -> "English (United States)", falling back to the raw tag where the
// browser has no display name for it.
const LOCALE_NAMES = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'code' });
function localeLabel(tag) {
  const pretty = LOCALE_NAMES.of(tag.replace('_', '-'));
  return pretty && pretty !== tag.replace('_', '-') ? `${pretty} · ${tag}` : tag;
}

/* ----------------------------------------------------------- identity view */

function renderPasscard(p) {
  $('pc-avatar').textContent = initials(p);
  $('pc-name').textContent = p.fullName || 'Unnamed';
  $('pc-sub').textContent =
    [p.jobTitle, p.company].filter(Boolean).join(' · ')
    || [p.city, p.region].filter(Boolean).join(', ')
    || p.username || '';
  $('pc-mail').textContent = p.email || 'No email';

  const tag = $('pc-tag');
  if (source === 'profile') {
    tag.hidden = false;
    tag.className = 'tag profile';
    tag.textContent = p.profileName || 'Profile';
  } else if (p.edited?.length) {
    tag.hidden = false;
    tag.className = 'tag';
    tag.textContent = `${p.edited.length} edited`;
  } else {
    tag.hidden = true;
  }
}

function viewRow(spec, p) {
  const row = document.createElement('div');
  row.className = 'row tappable';
  if (p.edited?.includes(spec.key)) row.classList.add('dirty');

  const k = document.createElement('span');
  k.className = 'k';
  k.textContent = spec.label;

  const v = document.createElement('span');
  const raw = p[spec.key] || '';
  const shown = spec.type === 'gender' ? sentence(raw) : raw;
  v.className = 'v' + (spec.type === 'password' ? ' mono' : '') + (raw ? '' : ' empty');
  v.textContent = raw
    ? (spec.type === 'password' ? mask(raw) : shown)
    : '—';

  if (spec.type === 'password' && raw) {
    row.addEventListener('mouseenter', () => { v.textContent = raw; });
    row.addEventListener('mouseleave', () => { v.textContent = mask(raw); });
  }
  row.title = raw ? 'Click to copy' : '';
  row.addEventListener('click', () => copy(raw, spec.label));
  row.append(k, v);
  return row;
}

function editRow(spec, p, onChange) {
  const row = document.createElement('div');
  row.className = 'row';
  if (p.edited?.includes(spec.key)) row.classList.add('dirty');

  const k = document.createElement('span');
  k.className = 'k';
  k.textContent = spec.label;

  let input;
  if (spec.type === 'gender') {
    input = document.createElement('select');
    for (const g of ['female', 'male']) {
      const o = document.createElement('option');
      o.value = g;
      o.textContent = g[0].toUpperCase() + g.slice(1);
      input.append(o);
    }
    input.value = p.gender === 'male' ? 'male' : 'female';
  } else {
    input = document.createElement('input');
    input.type = spec.type === 'date' ? 'date'
      : spec.type === 'email' ? 'email'
      : spec.type === 'tel' ? 'tel' : 'text';
    input.value = p[spec.key] || '';
    input.placeholder = '—';
    input.spellcheck = false;
  }
  input.className = 'v' + (spec.type === 'password' ? ' mono' : '');

  const commit = () => {
    const value = input.value.trim();
    if (value === (p[spec.key] || '')) return;
    row.classList.add('dirty');
    onChange(spec.key, value);
  };
  input.addEventListener('change', commit);
  input.addEventListener('blur', commit);

  row.append(k, input);
  return row;
}

function renderFields(p) {
  const host = $('fields');
  host.innerHTML = '';

  for (const group of FIELD_GROUPS) {
    const specs = FIELD_SPECS.filter((f) => f.group === group.id);
    if (!specs.length) continue;
    const wrap = document.createElement('div');
    wrap.className = 'group';
    const h = document.createElement('h3');
    h.textContent = group.title;
    const list = document.createElement('div');
    list.className = 'list';
    for (const spec of specs) {
      list.append(editing
        ? editRow(spec, p, onFieldEdit)
        : viewRow(spec, p));
    }
    wrap.append(h, list);
    host.append(wrap);
  }

  if (editing && (p.edited?.length || source === 'profile')) {
    const wrap = document.createElement('div');
    wrap.className = 'group';
    const list = document.createElement('div');
    list.className = 'list';
    const row = document.createElement('div');
    row.className = 'row tappable';
    row.innerHTML = '<span class="k" style="width:auto;flex:1;color:var(--red)">'
      + 'Reset to generated identity</span>';
    row.addEventListener('click', async () => {
      if (source === 'profile') await unpinProfile(site);
      else await clearOverrides(site);
      await refreshPersona();
      toast('Reset');
    });
    list.append(row);
    wrap.append(list);
    host.append(wrap);
  }
}

async function onFieldEdit(key, value) {
  await setOverrides(site, { [key]: value });
  await refreshPersona({ keepScroll: true });
}

async function refreshPersona({ keepScroll = false } = {}) {
  if (!site) {
    $('fields').innerHTML = '';
    $('pc-name').textContent = 'No site';
    $('pc-sub').textContent = 'Open a website to get an identity for it.';
    $('pc-mail').textContent = '';
    $('pc-avatar').textContent = '··';
    for (const id of ['fill', 'shuffle', 'edit-toggle', 'to-profile']) $(id).disabled = true;
    return;
  }
  const top = keepScroll ? $('scroll').scrollTop : 0;
  ({ persona, source } = await personaForSite(site));
  renderPasscard(persona);
  renderFields(persona);
  if (keepScroll) $('scroll').scrollTop = top;
}

/* ------------------------------------------------------------- sites view */

function emptyState(glyph, title, sub) {
  return `<div class="empty"><div class="big">${glyph}</div>`
    + `<div class="t">${title}</div><div class="s">${sub}</div></div>`;
}

async function renderSites() {
  const { sites } = await getState();
  const list = $('sites-list');
  list.innerHTML = '';
  const entries = Object.entries(sites)
    .filter(([, v]) => v.lastUsed)
    .sort((a, b) => b[1].lastUsed - a[1].lastUsed);

  if (!entries.length) {
    list.innerHTML = emptyState('🗂', 'Nothing filled yet',
      'Fill a signup form and it shows up here with the address that site was given.');
    return;
  }

  for (const [domain, v] of entries) {
    const el = document.createElement('div');
    el.className = 'entry';
    el.innerHTML = `
      <div class="favicon"></div>
      <div class="entry-body">
        <div class="d"></div><div class="e"></div><div class="m"></div>
      </div>
      <div class="actions">
        <button class="iconbtn copy" title="Copy email">${icon(ICONS.copy)}</button>
        <button class="iconbtn danger forget" title="Forget this site">${icon(ICONS.trash)}</button>
      </div>`;
    el.querySelector('.favicon').textContent = domain[0].toUpperCase();
    el.querySelector('.d').textContent = domain;
    el.querySelector('.e').textContent = v.email || '';
    el.querySelector('.m').textContent =
      [v.name, new Date(v.lastUsed).toLocaleDateString()].filter(Boolean).join(' · ');
    el.querySelector('.entry-body').addEventListener('click', () => copy(v.email, 'Email'));
    el.querySelector('.copy').addEventListener('click', () => copy(v.email, 'Email'));
    el.querySelector('.forget').addEventListener('click', async () => {
      await forgetSite(domain);
      await renderSites();
      if (domain === site) await refreshPersona();
      toast('Forgotten');
    });
    list.append(el);
  }
}

/* ---------------------------------------------------------- profiles view */

async function renderProfiles() {
  const { profiles, sites } = await getState();
  const list = $('profiles-list');
  list.innerHTML = '';
  const pinnedHere = site ? sites[site]?.profileId : null;

  if (!profiles.length) {
    list.innerHTML = emptyState('👤', 'No profiles yet',
      'Build an identity by hand — name, address, employer, everything — and reuse it '
      + 'on any site.');
    return;
  }

  for (const p of profiles) {
    const pinned = p.id === pinnedHere;
    const el = document.createElement('div');
    el.className = 'entry';
    el.innerHTML = `
      <div class="favicon"></div>
      <div class="entry-body">
        <div class="d"></div><div class="e"></div><div class="m"></div>
      </div>
      <div class="actions">
        <button class="iconbtn pin" title="${pinned ? 'Unpin from this site' : 'Use on this site'}">
          ${icon(ICONS.pin)}</button>
        <button class="iconbtn edit" title="Edit">${icon(ICONS.pencil)}</button>
        <button class="iconbtn danger del" title="Delete">${icon(ICONS.trash)}</button>
      </div>`;
    const f = p.fields || {};
    el.querySelector('.favicon').textContent =
      ((f.firstName || p.name || '?')[0] + (f.lastName || '')[0] || '').toUpperCase();
    el.querySelector('.d').textContent = p.name || 'Untitled profile';
    el.querySelector('.e').textContent = f.email || '';
    el.querySelector('.m').textContent =
      [f.fullName || [f.firstName, f.lastName].filter(Boolean).join(' '), f.city]
        .filter(Boolean).join(' · ')
      || 'Empty profile';

    const pinBtn = el.querySelector('.pin');
    if (pinned) pinBtn.style.color = 'var(--accent)';
    pinBtn.disabled = !site;
    pinBtn.addEventListener('click', async () => {
      if (!site) return;
      if (pinned) { await unpinProfile(site); toast('Unpinned'); }
      else { await pinProfile(site, p.id); toast(`Using ${p.name} on ${site}`); }
      await renderProfiles();
      await refreshPersona();
    });
    el.querySelector('.edit').addEventListener('click', () => openEditor(p));
    el.querySelector('.del').addEventListener('click', async () => {
      await deleteProfile(p.id);
      await renderProfiles();
      await refreshPersona();
      toast('Deleted');
    });
    el.querySelector('.entry-body').addEventListener('click', () => openEditor(p));
    list.append(el);
  }
}

/* ------------------------------------------------------------- the editor */

function openEditor(profile) {
  editorDraft = profile
    ? { ...profile, fields: { ...profile.fields } }
    : { id: newProfileId(), name: '', fields: {} };
  $('editor-title').textContent = profile ? 'Edit profile' : 'New profile';
  $('editor-name').value = editorDraft.name || '';

  const host = $('editor-fields');
  host.innerHTML = '';
  for (const group of FIELD_GROUPS) {
    const specs = FIELD_SPECS.filter((f) => f.group === group.id);
    const wrap = document.createElement('div');
    wrap.className = 'group';
    const h = document.createElement('h3');
    h.textContent = group.title;
    const list = document.createElement('div');
    list.className = 'list';
    for (const spec of specs) {
      list.append(editRow(spec, { ...editorDraft.fields, edited: [] }, (key, value) => {
        if (value) editorDraft.fields[key] = value;
        else delete editorDraft.fields[key];
      }));
    }
    wrap.append(h, list);
    host.append(wrap);
  }
  show('editor');
}

async function commitEditor() {
  // flush whichever input still has focus
  document.activeElement?.blur();
  const name = $('editor-name').value.trim();
  const f = editorDraft.fields;
  if (!name && !f.firstName && !f.fullName) {
    status('Give the profile a name first.', 'err');
    return;
  }
  if (!f.fullName && (f.firstName || f.lastName)) {
    f.fullName = [f.firstName, f.lastName].filter(Boolean).join(' ');
  }
  editorDraft.name = name || f.fullName || 'Untitled profile';
  await saveProfile(editorDraft);
  editorDraft = null;
  await renderProfiles();
  show('profiles');
  toast('Profile saved');
}

/* ------------------------------------------------------------- settings */

const EMAIL_NOTES = {
  fake: 'A believable address at a real provider. Nothing will ever arrive there.',
  plus: 'Becomes you+site.k3f@yourmail — mail still reaches your inbox, and the tag '
      + 'names whoever leaked it.',
  catchall: 'Becomes site.k3f@yourdomain — mail arrives and your real address is never '
      + 'handed out.',
};

async function renderSettings() {
  const { settings, masterSeed } = await getState();
  const data = await loadData();
  const sel = $('set-locale');
  sel.innerHTML = '';
  const locales = Object.keys(data.locales)
    .map((tag) => [tag, localeLabel(tag)])
    .sort((a, b) => a[1].localeCompare(b[1]));
  for (const [tag, label] of locales) {
    const o = document.createElement('option');
    o.value = tag;
    o.textContent = label;
    sel.append(o);
  }
  sel.value = settings.locale;
  $('set-emailmode').value = settings.emailMode;
  $('set-realemail').value = settings.realEmail;
  $('set-catchall').value = settings.catchallDomain;
  $('set-pwlen').value = settings.passwordLen;
  $('set-seed').value = masterSeed;
  $('set-autooffer').checked = settings.autoOffer !== false;
  $('set-filladdress').checked = settings.fillAddress !== false;
  syncEmailFields();
}

function syncEmailFields() {
  const mode = $('set-emailmode').value;
  $('wrap-realemail').hidden = mode !== 'plus';
  $('wrap-catchall').hidden = mode !== 'catchall';
  $('email-note').textContent = EMAIL_NOTES[mode] || '';
}

/* --------------------------------------------------------------- routing */

function show(view) {
  for (const v of [...VIEWS, 'editor']) $(`view-${v}`).hidden = v !== view;

  const segIndex = VIEWS.indexOf(view === 'editor' ? 'profiles' : view);
  document.querySelectorAll('.seg').forEach((b, i) => {
    b.classList.toggle('active', i === segIndex);
    b.setAttribute('aria-selected', String(i === segIndex));
  });
  $('seg-thumb').style.transform = `translateX(${segIndex * 100}%)`;

  document.querySelector('.footer').hidden = view === 'sites';
  for (const f of ['persona', 'profiles', 'editor', 'settings']) {
    $(`footer-${f}`).hidden = f !== view;
  }
  status('');
  $('scroll').scrollTop = 0;

  if (view === 'sites') renderSites();
  if (view === 'profiles') renderProfiles();
  if (view === 'settings') renderSettings();
}

/* ------------------------------------------------------------------ wiring */

document.querySelectorAll('.seg').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (editing) setEditing(false);
    show(btn.dataset.view);
  });
});

function setEditing(on) {
  editing = on;
  $('edit-toggle').classList.toggle('on', on);
  $('edit-toggle').lastChild.textContent = on ? 'Done' : 'Edit';
  renderFields(persona);
}

$('edit-toggle').addEventListener('click', () => setEditing(!editing));

$('pc-mail').addEventListener('click', () => copy(persona?.email, 'Email'));

$('shuffle').addEventListener('click', async () => {
  await bumpCounter(site);
  await refreshPersona();
  toast('New identity');
});

$('to-profile').addEventListener('click', async () => {
  if (!persona) return;
  const fields = {};
  for (const spec of FIELD_SPECS) {
    if (persona[spec.key]) fields[spec.key] = persona[spec.key];
  }
  openEditor({ id: newProfileId(), name: persona.fullName || site, fields, locale: persona.locale });
  $('editor-title').textContent = 'New profile';
});

$('fill').addEventListener('click', async () => {
  status('Filling…');
  const res = await fillTab(tab);
  if (res.ok && res.filled.length) {
    const kinds = [...new Set(res.filled)];
    status(`Filled ${res.filled.length} fields · ${kinds.slice(0, 3).join(', ')}`
      + `${kinds.length > 3 ? '…' : ''}`, 'ok');
    await allowOffer(site);
  } else if (res.ok) {
    status('No signup fields found on this page.', 'err');
  } else {
    status(res.error || 'Could not fill this page.', 'err');
  }
});

$('new-profile').addEventListener('click', () => openEditor(null));
$('editor-save').addEventListener('click', commitEditor);
$('editor-cancel').addEventListener('click', () => { editorDraft = null; show('profiles'); });

$('set-emailmode').addEventListener('change', syncEmailFields);
$('copy-seed').addEventListener('click', () => copy($('set-seed').value, 'Seed'));

for (const id of ['set-autooffer', 'set-filladdress']) {
  $(id).addEventListener('change', async () => {
    const { settings } = await getState();
    await chrome.storage.local.set({
      settings: {
        ...settings,
        autoOffer: $('set-autooffer').checked,
        fillAddress: $('set-filladdress').checked,
      },
    });
    toast('Saved');
  });
}

$('save-settings').addEventListener('click', async () => {
  const { settings: current } = await getState();
  const settings = {
    ...DEFAULT_SETTINGS,
    ...current,
    locale: $('set-locale').value,
    emailMode: $('set-emailmode').value,
    realEmail: $('set-realemail').value.trim(),
    catchallDomain: $('set-catchall').value.trim().replace(/^@/, ''),
    passwordLen: Math.max(8, Math.min(40, parseInt($('set-pwlen').value, 10) || 16)),
    autoOffer: $('set-autooffer').checked,
    fillAddress: $('set-filladdress').checked,
  };
  const seed = $('set-seed').value.trim();
  const patch = { settings };
  if (/^[0-9a-f]{16,64}$/i.test(seed)) patch.masterSeed = seed.toLowerCase();
  await chrome.storage.local.set(patch);
  status('Saved.', 'ok');
  setTimeout(() => status(''), 1600);
  await refreshPersona();
});

/* --------------------------------------------------------------- start-up */

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  site = tab?.url ? siteFromUrl(tab.url) : null;
  $('site').textContent = site || 'No site';
  show('persona');
  await refreshPersona();

  const { settings } = await getState();
  if (settings.emailMode === 'plus' && !settings.realEmail) {
    show('settings');
    status('Add your email to use tagged mode.', 'err');
  }
})();
