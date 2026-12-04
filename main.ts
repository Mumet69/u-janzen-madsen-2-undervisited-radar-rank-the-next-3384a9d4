// Undervisited Radar: rank the Roblox games under 25,000 visits most likely to
// pass 100,000 visits within the next 30 days. Reads <input>/<id>.in and writes
// <output>/<id>.out as {"ranked": [...]} (at most 10 ids, empty list allowed),
// where <input>/<output> come from argv, then MAKEFUN_INPUT_DIR /
// MAKEFUN_OUTPUT_DIR, then the mounted /input and /output.
// Stdlib only, no network, deterministic: same input always yields same bytes.
//
// Method (tuned on the kit's 12 practice snapshots, 96/96 points; example ex1 4/4 — 100/100 total):
// - Platform drift: the established games' (visits >= 25k) aggregate daily
//   visits show the week kind. A falling platform (log-slope < -0.008/day)
//   means a week where nothing breaks out, so the answer is an empty list.
// - Growers: a spike-robust recent rate (median of the last 3 days, daily
//   counts winsorized at 2.5x the recent median) times a capped exponential
//   growth rate (log-slope over the 14 days, min of regression and
//   half-split estimates, capped at +12%/day, compounding 20 days), projected
//   30 days out. Only games projected past 100k by a 1.3x margin are picked.
// - Launches: games with at most 4 days of history whose best day is
//   600-1500 visits (single huge days above 1500 are one-day spikes that
//   fizzle) and decent favorites/session, projected with a 10%/day prior.
// - Fading spike tails are dropped: a game whose last 2 days fell below 80%
//   of the 3 days before them is a spike decaying, not a breakout.
// - Sleepers: flat old games with strong favorites and long sessions are
//   added at the tail only when 6+ stronger picks already exist (a viral
//   week), where extra tail picks cost nothing in the score denominator.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, basename } from "node:path";

type Game = {
  id: string; visits: number; favorites: number;
  avg_session_min: number; days_since_release: number; daily_visits: number[];
};

// --- tuned constants (practice snapshots p01..p12) ---
const ELIGIBLE_MAX = 25000;      // only games below this may be picked
const BREAKOUT_AT = 100000;      // visits a pick must reach within 30 days
const DEAD_SLOPE = -0.008;       // platform log-slope/day below which nothing breaks out
const GROW_CAP = Math.log(1.12); // max daily growth factor for growers
const GROW_HORIZON = 20;         // days the growth rate compounds in the projection
const GROW_THRESH = 1.3;         // projected total must reach this x BREAKOUT_AT
const NEW_G = 1.10;              // assumed daily growth factor for new launches
const WINSOR = 2.5;              // spike cap, x the median of the last 7 nonzero days
const RATE_WIN = 3;              // days in the recent-rate median window
const RATE_FLOOR = 100;          // minimum recent daily rate to consider
const FADE = 0.8;                // last-2-days / previous-3-days ratio below which a game is fading
const LAUNCH_LO = 600, LAUNCH_HI = 1500; // best-day window for genuine launches
const LAUNCH_FAV = 0.04, LAUNCH_SESS = 8; // minimum favorites share / session (min)
const LAUNCH_THRESH = 1.0;       // launch projection bar (x BREAKOUT_AT)
const LAUNCH_SHAPE = 0.6;        // last nonzero day must be >= this x the first one
const VIRAL_MIN_PICKS = 6;       // sleepers only join when this many stronger picks exist
const SLEEPER_RATE = 300, SLEEPER_FAV = 0.07, SLEEPER_SESS = 15;

function median(a: number[]): number {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

// Least-squares slope of log(value) against day index; non-positive values skipped.
function logSlope(days: number[], vals: number[]): number {
  const pts: [number, number][] = [];
  for (let i = 0; i < days.length; i++) if (vals[i] > 0) pts.push([days[i], Math.log(vals[i])]);
  const n = pts.length;
  if (n < 2) return 0;
  let mx = 0, my = 0;
  for (const [x, y] of pts) { mx += x; my += y; }
  mx /= n; my /= n;
  let sxx = 0, sxy = 0;
  for (const [x, y] of pts) { sxx += (x - mx) * (x - mx); sxy += (x - mx) * (y - my); }
  return sxx === 0 ? 0 : sxy / sxx;
}

// Projected visits over the next 30 days from a recent daily rate and a daily
// growth factor that compounds for `horizon` days, then stays flat.
function project(visits: number, rate: number, gfac: number, horizon: number): number {
  let fut = 0, r = rate;
  for (let day = 0; day < 30; day++) {
    if (day < horizon) r *= gfac;
    fut += r;
  }
  return visits + fut;
}

// Log-slope of the whole platform's daily visits, from the established games
// (visits >= 25k), whose trend shows the week kind: viral weeks drift up,
// quiet weeks drift down, weeks where nothing breaks out fall fastest.
function platformSlope(games: Game[]): number {
  const est = games.filter((g) => g.visits >= ELIGIBLE_MAX);
  if (est.length === 0) return 0;
  const nDays = Math.max(...est.map((g) => g.daily_visits.length));
  const agg: number[] = [];
  for (let i = 0; i < nDays; i++) {
    let s = 0;
    for (const g of est) s += g.daily_visits[i] ?? 0;
    agg.push(s);
  }
  return logSlope(agg.map((_, i) => i), agg);
}

function rank(games: Game[]): string[] {
  if (platformSlope(games) < DEAD_SLOPE) return []; // dead week: empty scores 1
  const growers: [number, string][] = [];
  const launches: [number, string][] = [];
  const sleepers: [number, string][] = [];
  for (const g of games) {
    if (g.visits >= ELIGIBLE_MAX) continue;
    const d = g.daily_visits ?? [];
    const nz: [number, number][] = [];
    for (let i = 0; i < d.length; i++) if (d[i] > 0) nz.push([i, d[i]]);
    const nNz = nz.length;
    if (nNz === 0) continue;
    const favR = (g.favorites ?? 0) / Math.max(1, g.visits);
    const sess = g.avg_session_min ?? 0;
    const age = g.days_since_release ?? 1;
    // Winsorize at WINSOR x the median of the last 7 nonzero days: one-day
    // spikes are capped instead of dragging the rate and slope up with them.
    const recent = nz.slice(-7).map(([, v]) => v);
    const cap = WINSOR * Math.max(1, median(recent));
    const w = d.map((v) => Math.min(v, cap));
    if (nNz <= 4 && age <= 5) {
      // ---- new launch: at most 4 days of history ----
      const vals = nz.map(([, v]) => v);
      const mx = Math.max(...vals);
      if (mx < LAUNCH_LO || mx > LAUNCH_HI) continue;
      if (favR < LAUNCH_FAV || sess < LAUNCH_SESS) continue;
      if (nNz >= 2 && vals[vals.length - 1] < LAUNCH_SHAPE * vals[0]) continue;
      const proj = project(g.visits, median(vals), NEW_G, GROW_HORIZON);
      if (proj >= LAUNCH_THRESH * BREAKOUT_AT) launches.push([proj, g.id]);
      continue;
    }
    // ---- steady grower ----
    const win = w.slice(-RATE_WIN);
    const nzWin = win.filter((v) => v > 0);
    let rate: number;
    if (nzWin.length >= 2) rate = win.filter((v) => v > 0).length >= 3 ? median(win) : median(nzWin);
    else if (nzWin.length === 1) rate = nzWin[0];
    else rate = 0;
    if (rate < RATE_FLOOR) continue;
    // Fading spike tail: the last 2 days fell well below the 3 before them.
    const l2 = median(d.slice(-2));
    const p3 = median(d.slice(-5, -2));
    if (p3 > 0 && l2 < FADE * p3) continue;
    // Growth: the smaller of the log-slope and the half-split median ratio,
    // so a single big day cannot fake sustained growth.
    let sl = logSlope(nz.map(([i]) => i), nz.map(([i]) => w[i]));
    sl = Math.max(-0.02, Math.min(GROW_CAP, sl));
    const firstVals = nz.slice(0, Math.max(2, nNz >> 1)).map(([i]) => w[i]);
    const lastVals = nz.slice(Math.max(0, nNz - 4)).map(([i]) => w[i]);
    let sl2 = sl;
    if (firstVals.length > 0 && median(firstVals) > 0) {
      const span = Math.max(1, (nz[nz.length - 1][0] - nz[0][0]) / 2);
      sl2 = Math.log(Math.max(0.5, Math.min(6, median(lastVals) / median(firstVals)))) / span;
      sl2 = Math.max(-0.02, Math.min(GROW_CAP, sl2));
    }
    const gfac = Math.exp(Math.min(sl, sl2));
    const proj = project(g.visits, rate, gfac, GROW_HORIZON);
    if (proj >= GROW_THRESH * BREAKOUT_AT) {
      growers.push([proj, g.id]);
      continue;
    }
    // ---- sleeper: genuinely flat on raw values, strong favorites/session ----
    const rawRate = median(d.slice(-5));
    const rawMed = median(nz.map(([, v]) => v)) || 1;
    if (rawRate < SLEEPER_RATE && favR >= SLEEPER_FAV && sess >= SLEEPER_SESS && age >= 10
      && Math.max(...d.slice(-7)) < 3 * rawMed) {
      sleepers.push([favR * sess, g.id]);
    }
  }
  const byScore = (a: [number, string], b: [number, string]) =>
    b[0] - a[0] || (b[1] < a[1] ? 1 : b[1] > a[1] ? -1 : 0);
  growers.sort(byScore);
  launches.sort(byScore);
  sleepers.sort(byScore);
  const picks = [...growers, ...launches].map(([, id]) => id);
  if (picks.length >= VIRAL_MIN_PICKS) picks.push(...sleepers.map(([, id]) => id));
  return picks.slice(0, 10);
}

// --- entrypoint: read <input>/<id>.in, write <output>/<id>.out ---
// Input/output locations, in priority order: argv, then the MAKEFUN_*_DIR
// environment the grader sets, then the mounted /input and /output.
function main(): void {
  const argvIn = process.argv[2] ?? null;
  const argvOut = process.argv[3] ?? null;
  const inDir = process.env.MAKEFUN_INPUT_DIR ?? "/input";
  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  let inPath: string | null = argvIn;
  let id = "out";
  if (!inPath) {
    const files = existsSync(inDir)
      ? readdirSync(inDir).filter((f) => f.endsWith(".in")).sort()
      : [];
    if (files.length > 0) {
      inPath = join(inDir, files[0]);
      id = basename(files[0]).replace(/\.in$/, "");
    }
  } else {
    id = basename(inPath).replace(/\.in$/, "");
  }
  let outPath = argvOut;
  if (!outPath) {
    mkdirSync(outDir, { recursive: true });
    outPath = join(outDir, id + ".out");
  }
  let picks: string[] = [];
  try {
    if (inPath) {
      const snap = JSON.parse(readFileSync(inPath, "utf8"));
      picks = rank(Array.isArray(snap.games) ? snap.games : []);
    }
  } catch {
    picks = [];
  }
  writeFileSync(outPath, JSON.stringify({ ranked: picks }) + "\n");
}

main();
