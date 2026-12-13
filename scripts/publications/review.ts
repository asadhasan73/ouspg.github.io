import { open, readFile, rename, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { authors, type PublicationAuthor } from '../../src/data/author.config.ts';
import { decide, describe, ledgerSchema, policy, requireDecisions, type Ledger } from './policy.ts';
import { fetchCris } from './sources.ts';

const ledgerPath = fileURLToPath(new URL('../../src/data/publication-review.json', import.meta.url));
export async function saveLedger(path: string, previous: string, next: Ledger) {
  const lock = path + '.lock';
  const file = await open(lock, 'wx');
  try {
    try {
      if (await readFile(path, 'utf8') !== previous) throw new Error('Review file changed; rerun before saving.');
      await file.writeFile(JSON.stringify(next, null, 2) + '\n');
    } finally { await file.close(); }
    await rename(lock, path);
  } catch (error) { await rm(lock, { force: true }); throw error; }
}

async function main() {
  const { values: v } = parseArgs({ options: {
    watch: { type: 'string' }, check: { type: 'boolean' }, save: { type: 'boolean' },
    include: { type: 'string' }, exclude: { type: 'string' }, promote: { type: 'string' }, from: { type: 'string' }, through: { type: 'string' },
  } });
  const actions = (['include', 'exclude', 'promote'] as const).filter(a => v[a] !== undefined);
  const action = actions[0];
  if (actions.length > 1 || (action && v.check) || (v.save && (!action || v.watch))) {
    throw new Error('Choose one decision per run. --save cannot be used with a trial --watch.');
  }
  if (v.save && action === 'promote') throw new Error('Add verified authors to src/data/author.config.ts. --promote only previews the change.');
  if ((v.from !== undefined || v.through !== undefined) && action !== 'promote') throw new Error('Membership years apply only with --promote.');
  const previous = await readFile(ledgerPath, 'utf8');
  const ledger = ledgerSchema.parse(JSON.parse(previous));
  const end = new Date().getUTCFullYear();
  const run = (roster: PublicationAuthor[]) => fetchCris(end - 9, end, policy(ledger, v.watch, roster));
  const { works, pending } = await run(authors);
  console.log(`${works.length} included; ${pending.length} publications awaiting review.`);
  if (v.check) return requireDecisions(pending);
  if (!action) {
    for (const c of pending) {
      console.log(describe(c));
      if (c.suggestion) console.log(`  Suggested identity: ${c.suggestion.authorityName} (${c.suggestion.cris})`);
    }
    return;
  }
  const candidate = pending.find(c => c.id === v[action]);
  if (!candidate) throw new Error(`Not a pending OuluCRIS publication: ${v[action]}`);
  console.log(describe(candidate));
  if (action === 'promote') {
    if (!candidate.suggestion) throw new Error('No unambiguous new identity. Verify the OuluCRIS record manually.');
    const years = { ...(v.from !== undefined && { from: Number(v.from) }), ...(v.through !== undefined && { through: Number(v.through) }) };
    const author: PublicationAuthor = {
      name: candidate.firstAuthor, cris: candidate.suggestion.cris, firstAuthor: 'automatic',
      ...(Object.keys(years).length && { ouspgYears: years }),
    };
    // Adding an author can bring in papers outside the original discovery search.
    const after = await run([...authors, author]);
    for (const w of after.works.filter(w => w.firstAuthor === author.name)) console.log(`${w.year} · ${w.title}`);
    console.log(`Preview only. Verify the identity before adding to src/data/author.config.ts:`, author);
    return;
  }
  const next = decide(ledger, candidate, action);
  if (v.save) {
    await saveLedger(ledgerPath, previous, next);
    console.log(`Saved ${action}. Review and commit the ledger diff.`);
  } else console.log(`Dry run: ${action} this publication only. No decisions saved.`);
}

if (import.meta.main) await main();
