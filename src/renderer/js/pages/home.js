"use strict";

// Home page: today's prayers (components/prayer-times.js), the location switcher, the
// Islamic-events banner, the offline banner and the new-version dialog (components/update-dialog.js).
const { ipcRenderer } = require("electron");
const { state } = require("../core/store");
const screenSizeManager = require("../core/screen-size");
const { revealPage } = require("../app/app-shell");
const {
  loadPrayerTimes,
  updateCurrentAndNextPrayer,
} = require("../components/prayer-times");
const {
  initLocationSwitcher,
  updateLocationSwitcher,
} = require("../components/location-switcher");
const { initOfflineBanner } = require("../components/offline-banner");
const { openFeedbackDialog } = require("../components/feedback-dialog");
const { initUpdateDialog } = require("../components/update-dialog");
const { setupConnectionRecovery } = require("../services/connection-recovery");
const analytics = require("../services/analytics");
const { byId } = require("../core/dom");
const progress = require("../core/prayer-progress");
const { t } = require("../core/i18n");

/** @type {ReturnType<typeof setInterval> | null} */
let _prayerTick = null;

// The desktop widget toggle. Main owns the open/closed state and announces every change
// ("prayer-widget-state"), so the button also turns off when the widget is closed from its
// own × button, and shows the right state after this page is reloaded.
function initPrayerWidgetButton() {
  const btn = document.getElementById("prayerWidgetBtn");
  if (!btn) return;

  const show = (open) => {
    btn.classList.toggle("widget-toggle-btn--active", open === true);
    btn.setAttribute("aria-pressed", String(open === true));
  };

  // listen first, then ask: no change can slip in between
  ipcRenderer.on("prayer-widget-state", (_e, open) => show(open));
  ipcRenderer.invoke("get-prayer-widget-state").then(show, () => show(false));

  let busy = false;
  btn.addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    try {
      show(await ipcRenderer.invoke("toggle-prayer-widget"));
    } finally {
      busy = false;
    }
  });
}

// "I have read this dhikr" total (the athkar popups), unless Settings turned it off
function initAthkarReadCounter() {
  const box = document.getElementById("athkarReadCounter");
  const value = document.getElementById("athkarReadCount");
  if (!box || !value) return;
  box.hidden = state.settings.showAthkarReadCounter === false;
  value.textContent = String(state.settings.athkarReadCount || 0);
  ipcRenderer.removeAllListeners("athkar-read-count-updated");
  ipcRenderer.on("athkar-read-count-updated", (_e, count) => {
    value.textContent = String(Number(count) || 0);
  });
}

// The tracker's garden under the prayer list: a tree, the streak and the level. A click opens the tracker.
function initGardenWidget() {
  const box = document.getElementById("gardenWidget");
  if (!box || state.settings.prayerTrackingEnabled === false) return;
  const p = progress.compute();
  byId("gardenTree", HTMLElement).textContent = progress.treeFor(
    p.totalPrayers,
  );
  byId("gardenTitle", HTMLElement).textContent = t("trackerGardenTitle");
  byId("gardenStreak", HTMLElement).textContent =
    `🔥 ${t("trackerStreak").replace("{count}", String(p.currentStreak))}`;
  byId("gardenBar", HTMLElement).style.width = `${p.totalPrayers % 100}%`;
  byId("gardenLevel", HTMLElement).textContent =
    `${t(`trackerLevel_${p.level.name}`)} · ${t("trackerPoints").replace("{points}", String(p.totalPoints))}`;
  box.hidden = false;
  box.addEventListener("click", () => {
    analytics.navigation("home", "prayer-tracker");
    ipcRenderer.invoke("navigate-to", "prayer-tracker");
  });
}

async function initHomePage() {
  initOfflineBanner();
  initLocationSwitcher();
  initUpdateDialog();
  initAthkarReadCounter();
  initGardenWidget();
  setupConnectionRecovery(loadPrayerTimes, "Home");

  const navigateTo = (page) => {
    ipcRenderer.invoke("navigate-to", page);
  };

  document.getElementById("mainSettingsBtn")?.addEventListener("click", () => {
    analytics.navigation("home", "settings");
    navigateTo("settings");
  });

  document.getElementById("mainFeaturesBtn")?.addEventListener("click", () => {
    analytics.navigation("home", "features");
    navigateTo("features");
  });

  initPrayerWidgetButton();

  document.getElementById("closeEventBanner")?.addEventListener("click", () => {
    byId("eventsBanner", HTMLElement).style.display = "none";
    screenSizeManager.setBannerVisible(false);
  });

  revealPage();

  await loadPrayerTimes();

  if (_prayerTick) clearInterval(_prayerTick);
  _prayerTick = setInterval(updateCurrentAndNextPrayer, 1000);
  updateCurrentAndNextPrayer();

  await screenSizeManager.forceApplyScreenSize();

  // the app crashed last time and the user chose "Report a problem" in the crash dialog
  if (await ipcRenderer.invoke("take-crash-report").catch(() => false))
    openFeedbackDialog({ type: "problem", afterCrash: true });

  ipcRenderer.removeAllListeners("location-changed");
  ipcRenderer.on("location-changed", async () => {
    try {
      const fresh = await ipcRenderer.invoke("get-settings");
      if (fresh) state.settings = { ...state.settings, ...fresh };
      await loadPrayerTimes();
      await updateLocationSwitcher();
    } catch (e) {
      console.error("[Home] location-changed", e);
    }
  });
}

module.exports = { initHomePage };
