/**
 * Throwaway: dump a stress plan to JSON so the re-theme can be proven to have
 * moved nothing but names. Run with:
 *   pnpm tsx .scratch/demo-data/snapshot-plan.ts <outFile>
 */
import { writeFileSync } from "node:fs";
import { buildPlan } from "../../scripts/demo-data/plan";

const out = process.argv[2];
if (!out) {
  throw new Error("usage: snapshot-plan.ts <outFile>");
}

const plan = buildPlan({ scale: "stress", today: "2026-11-29", seed: 20_261_129 });
writeFileSync(out, JSON.stringify(plan, null, 2), "utf8");
console.log(
  `${out}: ${plan.departments.length} departments, ${plan.users.length} users, ` +
    `${plan.eventTypes.length} types, ${plan.events.length} events`,
);
