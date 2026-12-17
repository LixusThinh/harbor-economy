import { readFileSync } from 'node:fs';

const path = process.argv[2];
if (!path) throw new Error('Usage: node tools/perf/summarize-cpu.mjs <node-profile.cpuprofile> [limit]');
const limit = Number(process.argv[3] ?? 30);
const profile = JSON.parse(readFileSync(path, 'utf8'));
const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
const parents = new Map();
for (const node of profile.nodes) for (const child of node.children ?? []) parents.set(child, node.id);
const self = new Map();
const inclusive = new Map();
const underRunTicks = (id) => {
  for (let current = id; current !== undefined; current = parents.get(current)) {
    if (nodes.get(current)?.callFrame.functionName === 'runTicks') return true;
  }
  return false;
};
const matching = (profile.samples ?? []).map(underRunTicks);
const first = matching.indexOf(true);
const last = matching.lastIndexOf(true);
if (first < 0) throw new Error('Profile has no runTicks samples');
let sampledUs = 0;
for (let i = first; i <= last; i++) {
  const id = profile.samples[i];
  const weightUs = profile.timeDeltas?.[i] ?? 0;
  sampledUs += weightUs;
  const weight = weightUs / 1000;
  self.set(id, (self.get(id) ?? 0) + weight);
  for (let current = id; current !== undefined; current = parents.get(current)) {
    inclusive.set(current, (inclusive.get(current) ?? 0) + weight);
  }
}
const totalMs = sampledUs / 1000;
const summarize = (map, field) => [...map].map(([id, ms]) => {
  const node = nodes.get(id);
  const call = node.callFrame;
  const name = call.functionName || '(anonymous)';
  const source = call.url ? `${call.url}:${call.lineNumber + 1}` : '';
  return { name, source, [`${field}Ms`]: Number(ms.toFixed(2)), sharePct: Number((100 * ms / totalMs).toFixed(2)) };
}).sort((a, b) => b[`${field}Ms`] - a[`${field}Ms`]).slice(0, limit);
process.stdout.write(`${JSON.stringify({type:'cpu-profile-summary', profile:path, filter:'sample window from first to last runTicks stack (includes GC samples in the interval)', totalProfileSamples:profile.samples?.length ?? 0, simulationWindowSamples:last - first + 1, sampledSimulationCpuMs:Number(totalMs.toFixed(2)), topSelf:summarize(self,'self'), topInclusive:summarize(inclusive,'inclusive')}, null, 2)}\n`);
