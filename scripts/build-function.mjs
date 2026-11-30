import { build } from 'esbuild'
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'

const order = ['xingye', 'tang', 'kowloon', 'catcafe', 'mobius']
const worlds = readdirSync('worlds')
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(`worlds/${f}`, 'utf8')))
  .sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))

writeFileSync(
  'site-function/worlds-data.ts',
  `import type { World } from './types'\nexport const worlds: World[] = ${JSON.stringify(worlds)}\n`
)

mkdirSync('functions', { recursive: true })
await build({
  entryPoints: ['site-function/app.ts'],
  outfile: 'functions/app.mjs',
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  sourcemap: false,
  legalComments: 'none',
})
console.log('functions/app.mjs built')