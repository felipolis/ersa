// Checks what the type checker cannot: every flow is a connected story that the
// player can animate, and every piece's words fit on its card. Run with `pnpm check` (tsc + this).
import { domainLabels, flows } from '../model/flows/index.ts';
import { nodes } from '../model/nodes.ts';
import { roles } from '../model/roles.ts';
import type { Effect, NodeKind, Step } from '../model/schema.ts';

const kindOf = new Map<string, NodeKind>(nodes.map((node) => [node.id, node.kind]));

/** Which kind of piece can show each effect. */
const EFFECT_TARGETS: Record<Effect['type'], readonly NodeKind[]> = {
  memory: ['cache'],
  checks: ['client', 'vault', 'edge', 'service', 'infra', 'external', 'threat'],
  crypto: ['client', 'vault'],
  erased: ['client', 'vault', 'cache', 'edge'],
  blind: ['edge', 'service', 'cache', 'infra', 'threat'],
};

/** How many characters fit on each line of a card. */
const NAME_ON_CARD = 17;
const TECH_ON_CARD = 24;
const ROLE_ON_CARD = 34;

const LIMITS = { label: 30, detail: 260, title: 48, summary: 420, teaser: 80, chapter: 40 };
/** A long story needs chapters so a newcomer can follow it. */
const STEPS_PER_CHAPTER = 12;

const problems: string[] = [];
const flowIds = new Set<string>();

for (const node of nodes) {
  if (node.label.length > NAME_ON_CARD)
    problems.push(`piece ${node.id}: name longer than ${NAME_ON_CARD} (${node.label})`);
  if (node.tech.length > TECH_ON_CARD)
    problems.push(`piece ${node.id}: tech longer than ${TECH_ON_CARD} (${node.tech})`);
  if (roles[node.id].length > ROLE_ON_CARD)
    problems.push(`piece ${node.id}: role longer than ${ROLE_ON_CARD} (${roles[node.id]})`);
}

for (const flow of flows) {
  const where = `flow "${flow.id}"`;
  if (flowIds.has(flow.id)) problems.push(`${where}: duplicate flow id`);
  flowIds.add(flow.id);
  if (!(flow.domain in domainLabels)) problems.push(`${where}: unknown domain "${flow.domain}"`);
  if (flow.title.length > LIMITS.title)
    problems.push(`${where}: title longer than ${LIMITS.title}`);
  if (flow.summary.length > LIMITS.summary)
    problems.push(`${where}: summary longer than ${LIMITS.summary}`);
  if (flow.steps.length < 4) problems.push(`${where}: fewer than 4 steps`);
  if (flow.teaser.length > LIMITS.teaser)
    problems.push(`${where}: teaser longer than ${LIMITS.teaser}`);
  if (!flow.steps[0]?.chapter) problems.push(`${where}: the first step must open a chapter`);
  const chapters = flow.steps.filter((step) => step.chapter).length;
  if (chapters < Math.ceil(flow.steps.length / STEPS_PER_CHAPTER)) {
    problems.push(
      `${where}: ${chapters} chapter(s) for ${flow.steps.length} steps; open one at least every ${STEPS_PER_CHAPTER}`,
    );
  }

  const byId = new Map<string, { step: Step; index: number }>();
  /** Everything that already happened when each step leaves, itself included. */
  const past: Set<number>[] = [];
  let chapterStart = 0;
  flow.steps.forEach((step, index) => {
    const at = `${where} step ${index + 1} (${step.label})`;
    if (step.id) {
      if (byId.has(step.id)) problems.push(`${at}: duplicate step id "${step.id}"`);
      byId.set(step.id, { step, index });
    }
    for (const end of [step.from, step.to]) {
      if (!kindOf.has(end)) problems.push(`${at}: unknown node "${end}"`);
    }
    if (step.from === step.to) problems.push(`${at}: from and to are the same node`);
    if (step.chapter && step.chapter.length > LIMITS.chapter)
      problems.push(`${at}: chapter longer than ${LIMITS.chapter}`);
    if (step.label.length > LIMITS.label) problems.push(`${at}: label longer than ${LIMITS.label}`);
    if (step.detail.length > LIMITS.detail)
      problems.push(`${at}: detail longer than ${LIMITS.detail}`);
    if (index === 0 && step.after && step.after.length > 0)
      problems.push(`${at}: first step cannot wait on others`);

    // Dependencies: explicit ids must exist and come earlier; default is the previous step.
    const deps: Step[] = [];
    const before = new Set([index]);
    const follow = (dep: number) => {
      deps.push(flow.steps[dep]!);
      for (const earlier of past[dep]!) before.add(earlier);
    };
    if (step.after) {
      for (const id of step.after) {
        const dep = byId.get(id);
        if (!dep) problems.push(`${at}: waits on unknown or later step "${id}"`);
        else follow(dep.index);
      }
    } else if (index > 0) {
      follow(index - 1);
    }
    past.push(before);

    // Order: a chapter only begins when everything in the earlier ones is over.
    if (step.chapter) chapterStart = index;
    const pending = flow.steps.findIndex((_, i) => i < chapterStart && !before.has(i));
    if (pending >= 0)
      problems.push(`${at}: leaves before step ${pending + 1}, of an earlier chapter, is over`);

    // Continuity: a packet leaves from where the story already is, unless a new
    // chapter opens with someone acting on their own (the other person taps the link).
    if (deps.length > 0 && !step.chapter) {
      const here = new Set(deps.flatMap((dep) => [dep.to, dep.from]));
      if (!here.has(step.from)) {
        problems.push(
          `${at}: leaves "${step.from}", but its previous steps touch only ${[...here].join(', ')}`,
        );
      }
    }

    if (step.effect) {
      const targetKind = kindOf.get(step.to);
      const allowed = EFFECT_TARGETS[step.effect.type];
      if (targetKind && !allowed.includes(targetKind)) {
        problems.push(
          `${at}: effect "${step.effect.type}" cannot show on a ${targetKind} ("${step.to}")`,
        );
      }
    }
  });
}

if (problems.length > 0) {
  console.error(problems.map((problem) => `✗ ${problem}`).join('\n'));
  console.error(`\n${problems.length} problem(s) in ${flows.length} flows`);
  process.exit(1);
}

const perDomain = Object.entries(domainLabels)
  .map(([domain, label]) => `${label} ${flows.filter((flow) => flow.domain === domain).length}`)
  .join(' · ');
const steps = flows.reduce((sum, flow) => sum + flow.steps.length, 0);
console.log(`flows ok: ${flows.length} flows, ${steps} steps\n${perDomain}`);
