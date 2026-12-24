// Read-only GitHub client. Retries the server errors GitHub returns for heavy history queries.
const API = 'https://api.github.com';
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

async function request(path, body, attempt = 0) {
  const response = await fetch(API + path, {
    method: body ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${process.env.GITHUB_TOKEN}`, 'user-agent': 'profile-card' },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  }).catch((error) => ({ ok: false, status: 599, error }));
  if (response.ok) return response.json();
  if (response.status < 500 || attempt >= 3) throw new Error(`GitHub answered ${response.status}`);
  await pause(1000 * 2 ** attempt);
  return request(path, body, attempt + 1);
}

export const rest = (path) => request(path);

export async function graphql(query, variables) {
  const result = await request('/graphql', { query, variables });
  if (result.errors) throw new Error(result.errors.map((e) => e.message).join('; '));
  return result.data;
}

export async function inParallel(items, limit, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: limit }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}
