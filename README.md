# Undervisited Radar: Rank the Next Roblox Breakout

[![make.fun · u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![rank](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/Mumet69/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)
[![reward](https://make.fun/badge/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/Mumet69/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4)

A make.fun bounty entry (`u-janzen-madsen-2-undervisited-radar-rank-the-next-3384a9d4`): one program, `main.ts`
(Node 22, stdlib only, no network), that reads a JSON snapshot of Roblox game records from
`/input/<id>.in` and writes a ranked shortlist of game ids to `/output/<id>.out` — the games under
25,000 total visits most likely to pass 100,000 visits within the following 30 days.

How it ranks: the platform drift of the established games shows the week kind (a falling platform
means a week where nothing breaks out, so the answer is an empty list); steady growers are scored
by a spike-robust recent rate times a capped exponential growth projection; new launches are
judged by their best day (600–1500 visits, not one-day spikes above it); fading spike tails are
dropped; flat old games with strong favorites and long sessions fill the tail only on viral weeks.

Run: `node main.ts` (reads `/input/<id>.in`, writes `/output/<id>.out`).
Deterministic: repeated runs are byte-identical. Practice grade: 12/12 cases pass (96/96 points)
plus the example at score 1.0.

<!-- x8txzvb2 -->
