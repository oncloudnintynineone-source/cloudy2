import { readFileSync } from "node:fs";
import { type DemoPlan } from "../../scripts/demo-data/plan";

const plan = JSON.parse(readFileSync(process.argv[2], "utf8")) as DemoPlan;
const show = (flavour: string, n: number): void => {
  const rows = plan.events.filter((event) => event.flavour === flavour).slice(0, n);
  console.log(`\n${flavour}:`);
  for (const row of rows) {
    console.log(`  ${row.key}  ${row.title}   [${row.organizer} / ${row.eventType}]`);
  }
};
for (const flavour of process.argv[3].split(",")) {
  show(flavour, Number(process.argv[4] ?? 8));
}
