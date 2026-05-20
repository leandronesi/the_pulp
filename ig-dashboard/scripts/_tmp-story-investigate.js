// Analisi ad-hoc: la story del 17 mag 12:42 con 597 reach (sopra i 497 follower).
// Output a stdout, niente persistenza. Si cancella dopo l'esecuzione.

import { getDb, getDbTarget } from "./db.js";

const db = await getDb();
console.log(`target: ${getDbTarget()}\n`);

// 1. Tutte le story del periodo 14-19 maggio, con latest snapshot
const stories = await db.execute(`
  SELECT s.story_id, s.timestamp, s.media_type, s.permalink,
         ls.reach, ls.replies, ls.navigation, ls.shares, ls.total_interactions
    FROM story s
    LEFT JOIN (
      SELECT ss.*
        FROM story_snapshot ss
        JOIN (
          SELECT story_id, MAX(fetched_at) AS mx
            FROM story_snapshot
           GROUP BY story_id
        ) m ON m.story_id = ss.story_id AND m.mx = ss.fetched_at
    ) ls ON ls.story_id = s.story_id
   WHERE s.timestamp >= '2026-05-10' AND s.timestamp < '2026-05-21'
   ORDER BY s.timestamp ASC
`);

console.log(`# Story del periodo 10-20 maggio: ${stories.rows.length}\n`);
console.log("timestamp                  | type   | reach | repl | nav  | shr | permalink");
console.log("-".repeat(110));
for (const r of stories.rows) {
  const ts = String(r.timestamp).slice(0, 19).replace("T", " ");
  const type = String(r.media_type || "").padEnd(6);
  const reach = String(r.reach ?? "-").padStart(5);
  const repl = String(r.replies ?? "-").padStart(4);
  const nav = String(r.navigation ?? "-").padStart(4);
  const shr = String(r.shares ?? "-").padStart(3);
  console.log(`${ts} | ${type} | ${reach} | ${repl} | ${nav} | ${shr} | ${r.permalink || "-"}`);
}

// 2. Identificatore preciso della story del 17 mag 12:42 e curva di reach
const target = stories.rows.find((r) => {
  const ts = String(r.timestamp);
  return ts.startsWith("2026-05-17") && ts.includes("12:4");
});

if (target) {
  console.log(`\n# Story target — id ${target.story_id}, ${target.timestamp}`);
  console.log(`reach=${target.reach}, replies=${target.replies}, navigation=${target.navigation}, shares=${target.shares}`);
  console.log(`permalink: ${target.permalink}\n`);

  const curve = await db.execute({
    sql: `SELECT fetched_at, reach, replies, navigation, shares, total_interactions
            FROM story_snapshot
           WHERE story_id = ?
           ORDER BY fetched_at ASC`,
    args: [target.story_id],
  });
  console.log("# Curva di crescita:");
  for (const s of curve.rows) {
    const dt = new Date(Number(s.fetched_at) * 1000).toISOString().slice(0, 19).replace("T", " ");
    console.log(`${dt} UTC | reach=${s.reach} | repl=${s.replies} | nav=${s.navigation} | shr=${s.shares} | totInt=${s.total_interactions}`);
  }
}

// 3. Reach giornaliero account-level intorno al 17 mag (vedere se c'è stato un picco)
const daily = await db.execute(`
  SELECT date, followers_count, reach, accounts_engaged, total_interactions
    FROM daily_snapshot
   WHERE date >= '2026-05-13' AND date <= '2026-05-20'
   ORDER BY date ASC
`);
console.log(`\n# Daily snapshot account 13-20 maggio:`);
for (const r of daily.rows) {
  console.log(`${r.date} | followers=${r.followers_count ?? "-"} | reach=${r.reach} | engaged=${r.accounts_engaged} | int=${r.total_interactions}`);
}

// 4. Stats di base sulle story: media reach + percentile della target
const allRecent = await db.execute(`
  SELECT s.story_id, s.timestamp, ls.reach
    FROM story s
    LEFT JOIN (
      SELECT ss.*
        FROM story_snapshot ss
        JOIN (
          SELECT story_id, MAX(fetched_at) AS mx FROM story_snapshot GROUP BY story_id
        ) m ON m.story_id = ss.story_id AND m.mx = ss.fetched_at
    ) ls ON ls.story_id = s.story_id
   WHERE ls.reach IS NOT NULL
   ORDER BY s.timestamp DESC
   LIMIT 30
`);
const reaches = allRecent.rows.map((r) => Number(r.reach)).sort((a, b) => a - b);
const avg = reaches.reduce((s, v) => s + v, 0) / reaches.length;
const median = reaches[Math.floor(reaches.length / 2)];
console.log(`\n# Stats ultime ${reaches.length} story: avg reach=${avg.toFixed(0)}, median=${median}, max=${reaches.at(-1)}, min=${reaches[0]}`);

await db.close?.();
