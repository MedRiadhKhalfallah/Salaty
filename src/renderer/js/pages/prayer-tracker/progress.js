"use strict";

// The tracker's game side, drawn from core/prayer-progress: the level banner (always on top),
// then one of the tabs "Stats", "Garden" and "Badges" (the "Today" tab is the day, see day.js).
const { t } = require("../../core/i18n");
const { byId } = require("../../core/dom");
const fmt = require("../../core/date-format");
const progress = require("../../core/prayer-progress");
const { html, setHtml } = require("../../utils/html");
const { view } = require("./state");

const TREE_PRAYERS = 100; // prayers for one tree
const MAX_TREES = 12;

/** @param {string} key @param {Record<string, string | number>} values */
const fill = (key, values) =>
  Object.entries(values).reduce(
    (s, [k, v]) => s.replace(`{${k}}`, String(v)),
    t(key),
  );

/** @param {number} percent */
const bar = (percent) =>
  html`<div class="pt-meter" aria-hidden="true">
    <div class="pt-meter-fill" style="width:${percent}%"></div>
  </div>`;

function renderBanner() {
  const p = progress.compute();
  const next = p.nextLevel;
  setHtml(
    byId("ptLevel", HTMLElement),
    html`<span class="pt-level-emoji" aria-hidden="true">${p.level.emoji}</span>
      <div class="pt-level-body">
        <div class="pt-level-top">
          <strong>${t(`trackerLevel_${p.level.name}`)}</strong>
          <span>${fill("trackerPoints", { points: p.totalPoints })}</span>
          <span class="pt-level-streak"
            >🔥 ${fill("trackerStreak", { count: p.currentStreak })}</span
          >
        </div>
        ${bar(p.levelPercent)}
        <small
          >${
            next
              ? fill("trackerNextLevel", {
                  points: next.minPoints - p.totalPoints,
                  level: t(`trackerLevel_${next.name}`),
                })
              : t("trackerMaxLevel")
          }</small
        >
      </div>`,
  );
}

/** @param {string} label @param {string | number} value */
const statCard = (label, value) =>
  html`<div class="pt-stat">
    <strong>${value}</strong><span>${label}</span>
  </div>`;

/** @param {string} label @param {number} value @param {number} goal */
const challenge = (label, value, goal) => {
  const done = value >= goal;
  return html`<li class="pt-challenge${done ? " is-done" : ""}">
    <span>${done ? "✅ " : ""}${label}</span>
    ${bar(Math.round((Math.min(value, goal) / goal) * 100))}
    <small>${Math.min(value, goal)} / ${goal}</small>
  </li>`;
};

function calendar() {
  const marks = progress.readMarks();
  const [year, month] = view.todayIso.split("-").map(Number);
  const first = new Date(year, month - 1, 1);
  const count = new Date(year, month, 0).getDate();
  const earliest = Object.keys(marks).sort()[0] ?? "";
  const offset = (first.getDay() - view.firstDay + 7) % 7;
  const cells = [];
  for (let i = 0; i < offset; i++) cells.push(html`<span></span>`);
  for (let d = 1; d <= count; d++) {
    const iso = fmt.isoOf(new Date(year, month - 1, d));
    const day = marks[iso];
    const done = day ? progress.markedIn(day) : 0;
    let cls = "";
    if (day?.excused === true) cls = "is-excused";
    else if (done === progress.PRAYERS.length) cls = "is-full";
    else if (done > 0) cls = "is-some";
    else if (iso < view.todayIso && iso >= earliest) cls = "is-none";
    cells.push(
      html`<span class="pt-cal-day ${cls}${iso === view.todayIso ? " is-today" : ""}"
        >${d}</span
      >`,
    );
  }
  return html`<h3 class="pt-panel-title">
      ${fmt.gregorian(first, { month: "long", year: "numeric" })}
    </h3>
    <div class="pt-cal">${cells}</div>
    <p class="pt-cal-key">
      <span><i class="pt-dot is-full"></i>${t("trackerLegendFull")}</span>
      <span><i class="pt-dot is-some"></i>${t("trackerLegendSome")}</span>
      <span><i class="pt-dot is-none"></i>${t("trackerLegendNone")}</span>
    </p>`;
}

function statsTab() {
  const p = progress.compute();
  const marks = progress.readMarks();
  let monthDone = 0;
  let monthDays = 0;
  const [year, month] = view.todayIso.split("-").map(Number);
  const todayDay = Number(view.todayIso.slice(8));
  for (let d = 1; d <= todayDay; d++) {
    const day = marks[fmt.isoOf(new Date(year, month - 1, d))];
    if (day?.excused === true) continue;
    monthDays++;
    monthDone += day ? progress.markedIn(day) : 0;
  }
  const rate = monthDays
    ? Math.round((monthDone / (monthDays * progress.PRAYERS.length)) * 100)
    : 0;
  return html`<div class="pt-stats-grid">
      ${statCard(t("trackerStatMonthRate"), `${rate}%`)}
      ${statCard(t("trackerStatBestStreak"), p.bestStreak)}
      ${statCard(t("trackerStatTotal"), p.totalPrayers)}
      ${statCard(t("trackerStatFajr"), p.fajrCount)}
      ${statCard(t("trackerStatOnTime"), p.onTimeCount)}
      ${statCard(t("trackerStatMosque"), p.mosqueCount)}
    </div>
    <section class="pt-card">${calendar()}</section>
    <section class="pt-card">
      <h3 class="pt-panel-title">${t("trackerChallenges")}</h3>
      <ul class="pt-challenges">
        ${challenge(t("trackerChallengeFajr7"), p.fajrStreak, 7)}
        ${challenge(t("trackerChallengeGroup20"), p.groupCount, 20)}
        ${challenge(t("trackerChallengeStreak3"), p.currentStreak, 3)}
      </ul>
    </section>`;
}

function gardenTab() {
  const p = progress.compute();
  const trees = Math.floor(p.totalPrayers / TREE_PRAYERS);
  const seeds = p.totalPrayers % TREE_PRAYERS;
  const shown = Math.min(trees, MAX_TREES);
  const plants = [];
  for (let i = 0; i < shown; i++) plants.push(html`<span>🌳</span>`);
  if (seeds || !trees)
    plants.push(
      html`<span>${progress.treeFor(seeds || p.totalPrayers)}</span>`,
    );
  return html`<section class="pt-card pt-garden">
    <h3 class="pt-panel-title">${t("trackerGardenTitle")}</h3>
    <p class="pt-muted">${t("trackerGardenDesc")}</p>
    <div class="pt-garden-field" aria-hidden="true">${plants}</div>
    ${bar(seeds)}
    <p class="pt-muted">
      ${fill("trackerTrees", { count: trees })} ·
      ${fill("trackerSeeds", { count: seeds, total: TREE_PRAYERS })}
    </p>
  </section>`;
}

function badgesTab() {
  const p = progress.compute();
  const got = new Set(progress.unlockedBadges(p));
  return html`<ul class="pt-badges">
    ${progress.BADGES.map(
      (b) =>
        html`<li class="pt-badge${got.has(b.id) ? " is-on" : ""}">
          <span class="pt-badge-icon" aria-hidden="true">${b.icon}</span>
          <strong>${t(`trackerBadge_${b.id}`)}</strong>
          <small>${t(got.has(b.id) ? "trackerUnlocked" : "trackerLocked")}</small>
        </li>`,
    )}
  </ul>`;
}

/** @param {string} tab "stats" | "garden" | "badges" */
function renderTab(tab) {
  const body =
    tab === "stats" ? statsTab() : tab === "garden" ? gardenTab() : badgesTab();
  setHtml(byId("ptTabPanel", HTMLElement), body);
}

module.exports = { renderBanner, renderTab };
