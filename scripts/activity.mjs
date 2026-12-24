// Collects commits, lines and languages across every repo this login can read, private ones included.
// Details stay in a local cache outside the repo. Only totals are returned.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { graphql, inParallel, rest } from './github.mjs';

const FOLDER = join(process.env.XDG_CACHE_HOME ?? join(homedir(), '.cache'), 'profile-card');
const CACHE = join(FOLDER, 'activity.json');
const DAY = 86_400_000;

const HISTORY = `query($owner: String!, $name: String!, $author: ID!, $after: String) { repository(owner: $owner, name: $name) {
  languages(first: 30, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name } } }
  defaultBranchRef { target { ... on Commit { history(first: 50, after: $after, author: { id: $author }) {
    pageInfo { hasNextPage endCursor } nodes { oid committedDate additions deletions }
  } } } }
} }`;

function load() {
  try { return JSON.parse(readFileSync(CACHE, 'utf8')); } catch { return { repos: {}, counts: {} }; }
}

function save(cache) {
  mkdirSync(FOLDER, { recursive: true, mode: 0o700 });
  writeFileSync(`${CACHE}.tmp`, JSON.stringify(cache), { mode: 0o600 });
  renameSync(`${CACHE}.tmp`, CACHE);
}

async function listRepos(skipOwners) {
  const repos = [];
  for (let page = 1; ; page++) {
    const batch = await rest(`/user/repos?per_page=100&page=${page}&affiliation=owner,organization_member,collaborator`);
    repos.push(...batch);
    if (batch.length < 100) break;
  }
  return repos.filter((r) => !r.fork && r.size > 0 && !skipOwners.includes(r.owner.login));
}

async function readRepo(repo, author, known) {
  const [owner, name] = repo.full_name.split('/');
  const commits = {};
  let languages = {};
  for (let after = null; ;) {
    const { repository } = await graphql(HISTORY, { owner, name, author, after });
    languages = Object.fromEntries(repository.languages.edges.map((e) => [e.node.name, e.size]));
    const history = repository.defaultBranchRef?.target.history;
    if (!history) break;
    for (const c of history.nodes) commits[c.oid] = [Date.parse(c.committedDate), c.additions, c.deletions];
    const caughtUp = history.nodes.some((c) => known?.commits[c.oid]);
    if (caughtUp || !history.pageInfo.hasNextPage) break;
    after = history.pageInfo.endCursor;
  }
  return { pushed: repo.pushed_at, languages, commits: { ...known?.commits, ...commits } };
}

// GitHub search is rate limited, so a failed count keeps its last known value.
async function searchCount(cache, key, query) {
  try {
    const result = await rest(`/search/issues?per_page=1&q=${query}`);
    if (!result.incomplete_results) cache.counts[key] = result.total_count;
  } catch (error) {
    if (cache.counts[key] === undefined) throw error;
  }
}

export async function readActivity({ user, skipOwners, bulkCommitLines }) {
  const cache = load();
  const me = await rest(`/users/${user}`);
  const repos = await listRepos(skipOwners);
  const changed = repos.filter((r) => cache.repos[r.full_name]?.pushed !== r.pushed_at);
  let failed = 0;
  await inParallel(changed, 6, async (repo) => {
    try { cache.repos[repo.full_name] = await readRepo(repo, me.node_id, cache.repos[repo.full_name]); } catch { failed++; }
    save(cache); // an interrupted first count picks up where it stopped
  });
  save(cache);
  await searchCount(cache, 'pulls', `author:${user}+type:pr`);
  await searchCount(cache, 'merged', `author:${user}+type:pr+is:merged`);
  await searchCount(cache, 'issues', `author:${user}+type:issue`);
  save(cache);
  const missing = repos.filter((r) => !cache.repos[r.full_name]).length;
  if (missing) throw new Error(`${missing} repos have never been read; run again to finish the first count`);
  console.error(`${repos.length} repos, ${changed.length} changed, ${failed} kept their last count`);
  return summarize(repos.map((r) => cache.repos[r.full_name]), cache.counts, bulkCommitLines);
}

export function summarize(repos, counts, bulkCommitLines, now = Date.now()) {
  const seen = new Set();
  const languages = {};
  const total = { repos: 0, commits: 0, month: 0, added: 0, deleted: 0, bulk: 0 };
  for (const repo of repos) {
    const commits = Object.entries(repo.commits);
    if (commits.length) total.repos++;
    let weight = 0;
    for (const [oid, [date, added, deleted]] of commits) {
      if (seen.has(oid)) continue; // the same commit can live in several repos
      seen.add(oid);
      total.commits++;
      if (now - date < 30 * DAY) total.month++;
      weight += now - date < 90 * DAY ? 1 : 0.25;
      // Imports and generated files arrive as huge commits; they aren't written lines.
      if (added + deleted > bulkCommitLines) { total.bulk++; continue; }
      total.added += added;
      total.deleted += deleted;
    }
    const bytes = Object.values(repo.languages).reduce((sum, size) => sum + size, 0);
    for (const [name, size] of Object.entries(repo.languages)) languages[name] = (languages[name] ?? 0) + (weight * size) / bytes;
  }
  return { ...total, ...counts, languages };
}
