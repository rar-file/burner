// Service worker: context menu, and the broker the in-page offer card talks to.
// The card is a content script, so it can't import the generator — it asks here
// for a persona and reports back what it filled.
import {
  fillTab, getState, personaForSite, bumpCounter, recordUse, dismissOffer,
} from './lib/fill.js';
import { siteFromUrl } from './lib/generator.js';

const BADGE_MS = 4000;

function flashBadge(tabId, count) {
  if (tabId == null || !count) return;
  chrome.action.setBadgeText({ tabId, text: String(count) });
  chrome.action.setBadgeBackgroundColor({ tabId, color: '#ff6a3d' });
  setTimeout(() => chrome.action.setBadgeText({ tabId, text: '' }), BADGE_MS);
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'burner-fill',
    title: 'Fill with Burner',
    contexts: ['page', 'editable'],
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === 'burner-fill' && tab?.id) {
    const res = await fillTab(tab);
    if (res.ok) flashBadge(tab.id, res.filled.length);
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const tabUrl = sender.tab?.url;

  // The card asks "should I appear, and with whom?" once per page.
  if (msg.action === 'burner-offer') {
    (async () => {
      const site = siteFromUrl(tabUrl || '');
      const state = await getState();
      if (!site || state.settings.autoOffer === false || state.sites[site]?.offerDismissed) {
        sendResponse({ ok: false });
        return;
      }
      const { persona } = await personaForSite(site, state);
      sendResponse({
        ok: true, site, persona,
        fillAddress: state.settings.fillAddress !== false,
      });
    })();
    return true;
  }

  if (msg.action === 'burner-shuffle') {
    (async () => {
      const site = msg.site || siteFromUrl(tabUrl || '');
      if (!site) { sendResponse({ ok: false }); return; }
      await bumpCounter(site);
      const { persona } = await personaForSite(site);
      sendResponse({ ok: true, persona });
    })();
    return true;
  }

  if (msg.action === 'burner-used') {
    (async () => {
      const site = msg.site || siteFromUrl(tabUrl || '');
      if (site && msg.persona && msg.filled?.length) await recordUse(site, msg.persona);
      flashBadge(sender.tab?.id, msg.filled?.length || 0);
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg.action === 'burner-dismiss') {
    (async () => {
      const site = msg.site || siteFromUrl(tabUrl || '');
      if (site) await dismissOffer(site);
      sendResponse({ ok: true });
    })();
    return true;
  }

  return false;
});
