"use strict";

const adkarData = require("../../renderer/data/adkar.json");

const CHECK_INTERVAL_MS = 30 * 1000;

const { t } = require("./i18n");

/** @type {ReturnType<typeof setInterval> | null} */
let checkTimer = null;
/** @type {(() => any) | null} returns the current settings */
let getSettingsData = null;
let wasEnabled = false;
let lastFiredAt = 0;

/** @param {() => any} settingsFn returns the current settings */
function init(settingsFn) {
  getSettingsData = settingsFn;
  wasEnabled = false;
  lastFiredAt = 0;

  if (checkTimer) clearInterval(checkTimer);
  checkTimer = setInterval(_check, CHECK_INTERVAL_MS);
}

function cleanup() {
  if (checkTimer) clearInterval(checkTimer);
  checkTimer = null;
}

function _check() {
  const settings = getSettingsData?.() || {};
  const enabled = Boolean(settings.athkarAlertEnabled);

  if (!enabled) {
    wasEnabled = false;
    return;
  }

  if (!wasEnabled) {
    wasEnabled = true;
    lastFiredAt = Date.now();
    return;
  }

  const intervalMs = (settings.athkarAlertInterval || 30) * 60 * 1000;
  if (Date.now() - lastFiredAt < intervalMs) return;

  lastFiredAt = Date.now();
  _fireAlert(settings);
}

const allAthkar = Object.values(adkarData).flat();
/** shuffled queue so every athkar is shown once before any repeats */
let athkarQueue = [];

/** Fisher-Yates shuffle, returns a new array */
function _shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function _fireAlert(settings) {
  if (!allAthkar.length) return;
  if (!athkarQueue.length) athkarQueue = _shuffle(allAthkar);
  const item = athkarQueue.pop();

  const { showThemedPopup } = require("../ipc/handlers/popup-handlers");
  showThemedPopup(
    {
      icon: "fa-moon",
      theme: settings.theme || "navy",
      content: item.content,
      markRead: true, // the popup offers "I have read this dhikr" (the home page counter)
      // the dua stays Arabic; only the popup title follows the app language
      title: `Salaty Time · ${t("athkarAlertTitle", settings.language)}`,
    },
    "athkar",
  );
}

module.exports = { init, cleanup };
