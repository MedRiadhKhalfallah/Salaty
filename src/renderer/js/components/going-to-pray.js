"use strict";

// "Going to pray": a button that shows with the adhan (and a few minutes after it). It stops the
// adhan and starts a timer that runs until the user is back at the computer. A prayer that took
// at least two minutes is marked "on time" in the prayer tracker. Off with Settings → Notifications
// → Prayer tracker. The state is in sessionStorage: every page change reloads the page.
const { t } = require("../core/i18n");
const { state } = require("../core/store");
const { html, setHtml } = require("../utils/html");
const fmt = require("../core/date-format");
// The tracker's own storage (pages/prayer-tracker/storage.js: a page, so not importable here).
const TRACKER_KEY = "prayerTracker";
const PRAYERS = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];

/** Marks the prayer "on time" today, unless it already has a mark. @returns {boolean} */
function markOnTime(prayerKey) {
  try {
    const days = JSON.parse(localStorage.getItem(TRACKER_KEY) ?? "{}");
    const today = fmt.todayIso();
    if (days[today]?.[prayerKey]) return false;
    days[today] = { ...days[today], [prayerKey]: "ontime" };
    localStorage.setItem(TRACKER_KEY, JSON.stringify(days));
    return true;
  } catch {
    return false;
  }
}

const OFFER_KEY = "goingToPrayOffer";
const TIMER_KEY = "goingToPrayTimer";
const OFFER_MS = 10 * 60 * 1000; // how long the button stays after the adhan starts
const GRACE_MS = 30 * 1000; // movement right after the click doesn't count as "back"
const MIN_PRAYER_MS = 2 * 60 * 1000; // shorter than this: not marked
/** Fired on `window` when the user starts praying: the adhan player stops its sound. */
const START_EVENT = "going-to-pray:start";

/** @type {HTMLElement | null} */
let chipEl = null;
/** @type {HTMLElement | null} */
let timerEl = null;
/** @type {ReturnType<typeof setInterval> | null} */
let clockTimer = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let offerTimer = null;

const enabled = () => state.settings.prayerTrackingEnabled !== false;

/** @param {string} key @returns {any} */
function read(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

/** @param {string} key @param {unknown} value */
function write(key, value) {
  try {
    if (value === null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

/** @param {number} ms */
function clock(ms) {
  const s = Math.floor(ms / 1000);
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function hideChip() {
  if (offerTimer) clearTimeout(offerTimer);
  offerTimer = null;
  chipEl?.remove();
  chipEl = null;
}

/** @param {string} prayerKey @param {number} until */
function showChip(prayerKey, until) {
  hideChip();
  const button = document.createElement("button");
  button.type = "button";
  chipEl = button;
  chipEl.className = "going-to-pray-chip";
  setHtml(
    chipEl,
    html`<i class="fas fa-person-praying" aria-hidden="true"></i>
      <span>${t("goingToPray")}</span>`,
  );
  chipEl.addEventListener("click", () => start(prayerKey));
  document.body.appendChild(chipEl);
  offerTimer = setTimeout(
    () => {
      write(OFFER_KEY, null);
      hideChip();
    },
    Math.max(0, until - Date.now()),
  );
}

/**
 * The adhan of a prayer starts: offer the button.
 * @param {string} prayerKey
 */
function offer(prayerKey) {
  if (!enabled() || !PRAYERS.includes(prayerKey) || timerEl) return;
  const until = Date.now() + OFFER_MS;
  write(OFFER_KEY, { prayerKey, until });
  showChip(prayerKey, until);
}

/** @param {string} prayerKey */
function start(prayerKey) {
  if (!enabled() || timerEl) return;
  write(OFFER_KEY, null);
  hideChip();
  window.dispatchEvent(new Event(START_EVENT));
  const timer = { prayerKey, startedAt: Date.now() };
  write(TIMER_KEY, timer);
  showTimer(timer);
}

/** @param {{ prayerKey: string, startedAt: number }} timer */
function showTimer(timer) {
  timerEl = document.createElement("div");
  timerEl.className = "going-to-pray-overlay";
  timerEl.setAttribute("role", "dialog");
  timerEl.setAttribute("aria-live", "polite");
  setHtml(
    timerEl,
    html`<div class="going-to-pray-card">
      <div class="going-to-pray-icon" aria-hidden="true">🕌</div>
      <div class="going-to-pray-title">${t("prayerTimerStatus")}</div>
      <div class="going-to-pray-clock" id="__gtp-clock__">00:00</div>
      <div class="going-to-pray-hint">${t("prayerTimerHint")}</div>
    </div>`,
  );
  document.body.appendChild(timerEl);

  const clockEl = timerEl.querySelector("#__gtp-clock__");
  const tick = () => {
    if (clockEl) clockEl.textContent = clock(Date.now() - timer.startedAt);
  };
  tick();
  clockTimer = setInterval(tick, 1000);

  const events = ["mousemove", "keydown", "mousedown", "touchstart"];
  const back = () => {
    if (Date.now() - timer.startedAt < GRACE_MS) return;
    for (const e of events) window.removeEventListener(e, back, true);
    finish(timer);
  };
  for (const e of events) window.addEventListener(e, back, true);
}

/** @param {{ prayerKey: string, startedAt: number }} timer */
function finish(timer) {
  if (clockTimer) clearInterval(clockTimer);
  clockTimer = null;
  write(TIMER_KEY, null);
  const elapsed = Date.now() - timer.startedAt;

  let marked = false;
  if (elapsed >= MIN_PRAYER_MS && enabled())
    marked = markOnTime(timer.prayerKey);

  if (!timerEl) return;
  setHtml(
    timerEl,
    html`<div class="going-to-pray-card">
      <div class="going-to-pray-icon" aria-hidden="true">🤲</div>
      <div class="going-to-pray-title">${t("taqabbalAllah")}</div>
      <div class="going-to-pray-hint">
        ${t("prayerTimerDuration").replace("{time}", clock(elapsed))}
      </div>
      <div class="going-to-pray-hint">
        ${t("prayerTimerAccepted")}
      </div>
      ${
        marked &&
        html`<div class="going-to-pray-hint">
        ${t("prayerTimerMarked")}
      </div>`
      }
      <button type="button" class="going-to-pray-done" id="__gtp-done__">
        ${t("prayerTimerDone")}
      </button>
    </div>`,
  );
  const done = timerEl.querySelector("#__gtp-done__");
  if (done instanceof HTMLElement) {
    done.focus();
    done.addEventListener("click", () => {
      timerEl?.remove();
      timerEl = null;
    });
  }
}

/** Called on every page load: brings back a running timer or a still-open offer. */
function initGoingToPray() {
  if (!enabled()) {
    write(OFFER_KEY, null);
    write(TIMER_KEY, null);
    return;
  }
  const timer = read(TIMER_KEY);
  if (timer?.prayerKey && Number.isFinite(timer.startedAt)) {
    showTimer(timer);
    return;
  }
  const pending = read(OFFER_KEY);
  if (pending?.until > Date.now() && PRAYERS.includes(pending.prayerKey))
    showChip(pending.prayerKey, pending.until);
}

module.exports = { initGoingToPray, offer, START_EVENT };
