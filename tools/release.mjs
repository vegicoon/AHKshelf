// npm run release: build the installer, then upload it to a DRAFT release on GitHub.
// Uploading is a separate step on purpose: when electron-builder uploads while it builds, the
// installer and its .blockmap start at the same moment and each makes its own draft.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const REPO = 'vegicoon/ahkShelf' // same as "publish" in electron-builder.yml
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const setup = `AHK-Shelf-Setup-${version}.exe`
const names = [setup, `${setup}.blockmap`, 'latest.yml']

function stop(message) {
  console.error(`\n✕ ${message}`)
  process.exit(1)
}

// A pasted token can pick up invisible characters, so keep only what a token can have
const token = (process.env.GH_TOKEN ?? '').replace(/[^A-Za-z0-9_]/g, '')
if (!/^(github_pat_|ghp_)\w{30,}$/.test(token)) {
  stop('No GitHub token found. See "Publishing a Release" in PROJECT_GUIDE.md for how to set it.')
}

/** This version's releases (drafts too: those are only visible with the token). */
async function releases() {
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=100`, {
    headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json' }
  })
  if (r.status === 401) stop('GitHub says this token is wrong or expired. Make a new one.')
  if (!r.ok) stop(`GitHub answered with an error (${r.status}). Try again later.`)
  return (await r.json()).filter((x) => x.tag_name === `v${version}`)
}

function run(...args) {
  const r = spawnSync(process.execPath, args, { stdio: 'inherit', env: { ...process.env, GH_TOKEN: token } })
  if (r.status !== 0) stop('That step failed, so nothing more was done. The reason is above.')
}

const before = await releases()
if (before.some((x) => !x.draft)) stop(`Version ${version} is already published. Raise "version" in package.json first.`)
if (before.length > 1) stop(`There are ${before.length} drafts for ${version} on GitHub. Delete them, then try again.`)

const builder = 'node_modules/electron-builder/cli.js'
run('tools/connector.mjs')
run('node_modules/electron-vite/bin/electron-vite.js', 'build')
run(builder, '--win', '--publish', 'never')
const files = names.map((n) => `dist/${n}`)
for (const f of files) if (!existsSync(f)) stop(`${f} wasn't made.`)
if (!readFileSync('dist/latest.yml', 'utf8').includes(`version: ${version}`)) stop('dist/latest.yml is for another version.')
run(builder, 'publish', '--policy', 'always', '--files', ...files)

// electron-builder can report success after a failed upload, so look at what's really there
const after = await releases()
const uploaded = (after[0]?.assets ?? []).filter((a) => a.state === 'uploaded').map((a) => a.name)
const missing = names.filter((n) => !uploaded.includes(n))
if (after.length !== 1 || missing.length) {
  stop(`Something is off: ${after.length} drafts, missing files: ${missing.join(', ') || 'none'}. Don't publish it yet.`)
}
console.log(`\n✓ ${version} is uploaded as a draft with all ${names.length} files.`)
console.log(`  Last step: publish it on https://github.com/${REPO}/releases`)
