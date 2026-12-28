// Improve near-miss joint schedules through direct replay on their reference seed.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const root = __dirname;
const file = path.join(root, "reports", "pair-candidates.json");
const packaged = fs.existsSync(path.join(root, "../library.json"));
const html = fs.readFileSync(path.join(root, packaged ? "../潮汐群岛.html" : "preview.html"), "utf8");
vm.runInThisContext(html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1]);
fs.mkdirSync(path.dirname(file), { recursive: true });
const reference = fs.existsSync(file) ? file : path.join(root, "../pair-library.json");
const pairs = JSON.parse(fs.readFileSync(reference, "utf8"));
const single = JSON.parse(html.match(/<script type="application\/json" id="policies">([\s\S]*?)<\/script>/)[1]);
const limit = Number(process.argv[2] || 45);
const passed = v => Math.min(v.a, v.b) >= 70;
function strength(v) {
  return Math.min(v.a, v.b) + 0.035 * (Math.min(72, v.a) + Math.min(72, v.b)) + 0.006 * v.city;
}
function better(left, right) {
  return passed(left) !== passed(right) ? passed(left) : strength(left) > strength(right) + 1e-8;
}
const queue = Object.entries(pairs)
  .filter(([, p]) => !passed(p.verified))
  .sort(([, a], [, b]) => Math.min(b.verified.a, b.verified.b) - Math.min(a.verified.a, a.verified.b))
  .slice(0, limit);
let tested = 0, improved = 0, newWins = 0;
for (const [id, p] of queue) {
  const initial = T.createMission(id, p.seed), mission = T.missionOf(initial);
  const families = mission.parts.map((part, side) => single[part.id].policies.map(x =>
    x.genes.map(g => side === 1 && Math.floor(g / 12) === 7 ? g + 12 : g)));
  const genes = p.genes.slice();
  function measure(s, spent) {
    const [a, b] = mission.values(s);
    return { a, b, city: s.score, budget: s.budget, spent };
  }
  const start = T.rollPolicy(initial, genes), old = measure(start.state, start.spent);
  let best = old, examined = 0;
  for (let attempt = 0; attempt < 3 && !passed(best); attempt++) {
    // Earlier slots of a trial share the exact same history when only one order changes.
    let prefix = initial, prefixCost = 0, mutation = null;
    for (let slot = 0; slot < 12; slot++) {
      const options = new Set([0, ...families.flat().map(q => q[slot])]);
      for (let d = 0; d < 6; d++) { options.add(84+d); options.add(96+d); }
      const distinct = new Set();
      for (const g of options) {
        const order = T.policyAction(prefix, g), k = order.id + "/" + order.target;
        if (g === genes[slot] || distinct.has(k)) continue;
        distinct.add(k);
        const proposal = genes.slice(); proposal[slot] = g;
        const out = T.rollPolicy(prefix, proposal), result = measure(out.state, prefixCost + out.spent);
        examined++;
        if (better(result, best)) { mutation = { slot, g }; best = result; }
      }
      const fixed = T.rollPolicy(prefix, genes, (slot+1)*6); prefix = fixed.state; prefixCost += fixed.spent;
    }
    if (!mutation) break;
    genes[mutation.slot] = mutation.g;
  }
  tested += examined;
  if (better(best, old)) { improved++; if (!passed(old) && passed(best)) newWins++; }
  const entire = T.rollPolicy(initial, genes), v = measure(entire.state, entire.spent);
  if (Math.abs(v.a-best.a) > 1e-7 || Math.abs(v.b-best.b) > 1e-7) throw Error("局部与完整重演不同 " + id);
  const idle = T.rollPolicy(initial, Array(12).fill(0));
  pairs[id] = { ...p, genes, verified: v, baseline: measure(idle.state, idle.spent), engine: T.releaseKey,
    examined: (p.examined || 0) + examined };
  fs.writeFileSync(file + ".refining", JSON.stringify(pairs)); fs.renameSync(file + ".refining", file);
}
console.log(JSON.stringify({ attempted: queue.length, examined: tested, improved, newWins }));
