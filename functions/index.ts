import { createDatabaseClient } from './_qoder/backend.mjs'
import { createApp } from './app.mjs'

const app = createApp({ db: createDatabaseClient() })
Deno.serve((request) => app.fetch(request))