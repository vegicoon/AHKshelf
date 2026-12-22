// npm run connector: build the Claude connector into resources/claude/AHK-Shelf-for-Claude.mcpb
// (a zip with connector/server.ts as one file, its manifest and the icon).
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { strToU8, zipSync } from 'fflate'
import { build } from 'vite'

const folder = 'node_modules/.cache/ahk-shelf-connector'
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))

rmSync(folder, { recursive: true, force: true })
await build({
  configFile: false,
  logLevel: 'warn',
  define: { __VERSION__: JSON.stringify(version) },
  ssr: { noExternal: true }, // everything in one file: Claude installs no packages
  build: {
    ssr: 'connector/server.ts',
    target: 'node20',
    outDir: folder,
    rollupOptions: { output: { entryFileNames: 'index.mjs', codeSplitting: false } }
  }
})
const manifest = JSON.parse(readFileSync('connector/manifest.json', 'utf8'))

const read = (path) => new Uint8Array(readFileSync(path))
const zip = zipSync({
  'manifest.json': strToU8(JSON.stringify({ ...manifest, version }, null, 2)),
  'icon.png': read('resources/icon.png'),
  'server/index.mjs': read(`${folder}/index.mjs`) // no folder entries: Claude's unpacker fails on them
})
mkdirSync('resources/claude', { recursive: true })
writeFileSync('resources/claude/AHK-Shelf-for-Claude.mcpb', zip)
console.log(`✓ Claude connector ${version} → resources/claude/AHK-Shelf-for-Claude.mcpb`)
