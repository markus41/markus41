// Hourly: update the card and push it when something changed. Runs on Markus's machine with its existing
// GitHub login, so no token is stored in this public repo and only totals leave the machine.
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8' }).trim();

if (git('branch', '--show-current') !== 'main' || git('status', '--porcelain')) throw new Error('Checkout has local changes; leaving it alone');
git('pull', '--quiet', '--ff-only');
const token = execFileSync('gh', ['auth', 'token'], { encoding: 'utf8' }).trim();
execFileSync(process.execPath, ['scripts/render.mjs'], { cwd: root, stdio: 'inherit', env: { ...process.env, GITHUB_TOKEN: token } });
if (git('status', '--porcelain')) {
  // A bot identity keeps these updates out of the commit count they report.
  git('-c', 'user.name=profile-card', '-c', 'user.email=profile-card@localhost', 'commit', '--quiet', '-m', 'Refresh card', '--', 'dark_mode.svg', 'light_mode.svg');
}
git('push', '--quiet');
