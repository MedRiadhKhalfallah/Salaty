"use strict";

// What the prayer tracker adds up: points, level, streak, badges and the garden. Nothing is
// stored here: everything is worked out from the tracker's marks (localStorage "prayerTracker",
// written by pages/prayer-tracker/storage.js and components/going-to-pray.js) and the extras
// the user ticks on a prayer (localStorage "prayerTrackerExtras"), so the numbers can't drift.
//   marks:   { "2026-12-06": { Fajr: "ontime", Asr: "late", excused: true }, ... }
//   extras:  { "2026-12-06": { Fajr: { bonuses: ["group", "mosque"], journal: "focused" } } }
const fmt = require("./date-format");

const PRAYERS = ["Fajr", "Dhuhr", "Asr", "Maghrib", "Isha"];
const MARKS_KEY = "prayerTracker";
const EXTRAS_KEY = "prayerTrackerExtras";

const POINTS = { ontime: 10, late: 5, group: 5, mosque: 10, allFive: 20 };
const BONUSES = ["group", "mosque"];
const JOURNALS = ["focused", "average", "distracted"];

const LEVELS = [
  { name: "beginner", emoji: "🌱", minPoints: 0 },
  { name: "regular", emoji: "🌿", minPoints: 500 },
  { name: "perseverant", emoji: "🌳", minPoints: 1500 },
  { name: "assiduous", emoji: "⭐", minPoints: 5000 },
  { name: "exemplary", emoji: "🏆", minPoints: 10000 },
];

const BADGES = [
  {
    id: "first_week",
    icon: "🏅",
    test: (/** @type {Progress} */ p) => p.totalDays >= 7,
  },
  { id: "fajr_30", icon: "🌅", test: (p) => p.fajrCount >= 30 },
  { id: "on_time_100", icon: "⏰", test: (p) => p.onTimeCount >= 100 },
  { id: "mosque_50", icon: "🕌", test: (p) => p.mosqueCount >= 50 },
  { id: "streak_7", icon: "🔥", test: (p) => p.bestStreak >= 7 },
  { id: "streak_30", icon: "💎", test: (p) => p.bestStreak >= 30 },
  { id: "prayers_500", icon: "📿", test: (p) => p.totalPrayers >= 500 },
  { id: "prayers_1000", icon: "🌟", test: (p) => p.totalPrayers >= 1000 },
  { id: "perfect_day_10", icon: "✨", test: (p) => p.perfectDays >= 10 },
];

/** A day counts for the streak with at least this many prayers marked. */
const STREAK_MIN = 4;

/**
 * @typedef {{
 *   totalPoints: number, totalPrayers: number, fajrCount: number, onTimeCount: number,
 *   mosqueCount: number, groupCount: number, perfectDays: number, totalDays: number,
 *   currentStreak: number, bestStreak: number, fajrStreak: number,
 *   level: typeof LEVELS[number], nextLevel: typeof LEVELS[number] | null, levelPercent: number,
 *   allFiveDays: Set<string>
 * }} Progress
 */

/** @param {string} key @returns {Record<string, any>} */
function readObject(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? "{}");
    return value && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

/** The tracker's marks, as stored. @returns {Record<string, any>} */
const readMarks = () => readObject(MARKS_KEY);

/** The extras (group, mosque, journal), as stored. @returns {Record<string, any>} */
const readExtras = () => readObject(EXTRAS_KEY);

/**
 * What the user ticked on a prayer: "group", "mosque" and how it went.
 * @param {string} iso @param {string} prayer
 * @returns {{ bonuses: string[], journal: string | null }}
 */
function extrasOf(iso, prayer) {
  const e = readExtras()[iso]?.[prayer];
  return {
    bonuses: Array.isArray(e?.bonuses)
      ? e.bonuses.filter((/** @type {string} */ b) => BONUSES.includes(b))
      : [],
    journal: JOURNALS.includes(e?.journal) ? e.journal : null,
  };
}

/** @param {string} iso @param {string} prayer @param {{ bonuses?: string[], journal?: string | null }} change */
function setExtras(iso, prayer, change) {
  const all = readExtras();
  const now = extrasOf(iso, prayer);
  const next = {
    bonuses: change.bonuses ?? now.bonuses,
    journal: change.journal === undefined ? now.journal : change.journal,
  };
  const day = { ...all[iso] };
  if (next.bonuses.length || next.journal) day[prayer] = next;
  else delete day[prayer];
  if (Object.keys(day).length) all[iso] = day;
  else delete all[iso];
  try {
    localStorage.setItem(EXTRAS_KEY, JSON.stringify(all));
  } catch (err) {
    console.error("Saving the prayer extras failed:", err);
  }
}

/** @param {Record<string, any>} day @returns {number} */
const markedIn = (day) =>
  PRAYERS.filter((p) => day?.[p] === "ontime" || day?.[p] === "late").length;

/**
 * Consecutive days up to today (or yesterday, while today isn't done) that reach `enough`.
 * An excused day neither adds nor breaks.
 * @param {Record<string, any>} marks @param {(day: Record<string, any>) => boolean} enough
 */
function streakEnding(marks, enough) {
  let count = 0;
  let date = new Date();
  for (let i = 0; i < 4000; i++) {
    const day = marks[fmt.isoOf(date)];
    if (day?.excused === true) {
      // neutral
    } else if (day && enough(day)) {
      count++;
    } else if (i > 0) {
      break; // today may still be in progress: only an earlier gap ends the streak
    }
    date = fmt.addDays(date, -1);
  }
  return count;
}

/** The best run ever. @param {Record<string, any>} marks */
function bestStreakOf(marks) {
  const days = Object.keys(marks).sort();
  let best = 0;
  let run = 0;
  /** @type {Date | null} */
  let last = null;
  for (const iso of days) {
    const [y, m, d] = iso.split("-").map(Number);
    const date = new Date(y, m - 1, d);
    const day = marks[iso];
    if (day?.excused === true) {
      last = date;
      continue;
    }
    const gap = last ? fmt.daysBetween(last, date) : 1;
    if (markedIn(day) >= STREAK_MIN) run = gap === 1 ? run + 1 : 1;
    else run = 0;
    best = Math.max(best, run);
    last = date;
  }
  return best;
}

/** @returns {Progress} */
function compute() {
  const marks = readMarks();
  const extras = readExtras();
  const out = {
    totalPoints: 0,
    totalPrayers: 0,
    fajrCount: 0,
    onTimeCount: 0,
    mosqueCount: 0,
    groupCount: 0,
    perfectDays: 0,
    totalDays: 0,
    currentStreak: 0,
    bestStreak: 0,
    fajrStreak: 0,
    allFiveDays: new Set(),
  };
  for (const [iso, day] of Object.entries(marks)) {
    const done = markedIn(day);
    if (!done) continue;
    out.totalDays++;
    for (const p of PRAYERS) {
      const mark = day[p];
      if (mark !== "ontime" && mark !== "late") continue;
      out.totalPrayers++;
      out.totalPoints += POINTS[mark];
      if (mark === "ontime") out.onTimeCount++;
      if (p === "Fajr") out.fajrCount++;
      for (const b of extras[iso]?.[p]?.bonuses ?? []) {
        if (b === "group") {
          out.groupCount++;
          out.totalPoints += POINTS.group;
        } else if (b === "mosque") {
          out.mosqueCount++;
          out.totalPoints += POINTS.mosque;
        }
      }
    }
    if (done === PRAYERS.length) {
      out.allFiveDays.add(iso);
      out.totalPoints += POINTS.allFive;
      if (PRAYERS.every((p) => day[p] === "ontime")) out.perfectDays++;
    }
  }
  out.currentStreak = streakEnding(marks, (day) => markedIn(day) >= STREAK_MIN);
  out.fajrStreak = streakEnding(
    marks,
    (day) => day.Fajr === "ontime" || day.Fajr === "late",
  );
  out.bestStreak = Math.max(bestStreakOf(marks), out.currentStreak);

  let level = LEVELS[0];
  for (const l of LEVELS) if (out.totalPoints >= l.minPoints) level = l;
  const nextLevel = LEVELS[LEVELS.indexOf(level) + 1] ?? null;
  const levelPercent = nextLevel
    ? Math.min(
        100,
        Math.round(
          ((out.totalPoints - level.minPoints) /
            (nextLevel.minPoints - level.minPoints)) *
            100,
        ),
      )
    : 100;
  return { ...out, level, nextLevel, levelPercent };
}

/** The garden's tree for a number of prayers. @param {number} totalPrayers */
function treeFor(totalPrayers) {
  if (totalPrayers >= 1000) return "🌲";
  if (totalPrayers >= 100) return "🌳";
  if (totalPrayers >= 50) return "🌿";
  if (totalPrayers >= 10) return "🌱";
  return "🌰";
}

/** @param {Progress} p */
const unlockedBadges = (p) => BADGES.filter((b) => b.test(p)).map((b) => b.id);

module.exports = {
  PRAYERS,
  POINTS,
  BONUSES,
  JOURNALS,
  LEVELS,
  BADGES,
  readMarks,
  extrasOf,
  setExtras,
  markedIn,
  compute,
  treeFor,
  unlockedBadges,
};
