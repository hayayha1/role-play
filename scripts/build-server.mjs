import { build } from 'esbuild'
await build({ entryPoints: ['server/index.ts', 'scripts/backup.ts', 'scripts/claim-legacy.ts'], outdir: 'server-dist', outbase: '.', bundle: true, platform: 'node', format: 'esm', target: 'node24', packages: 'external', sourcemap: false })
