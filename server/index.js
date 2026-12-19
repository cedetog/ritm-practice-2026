import { createApplication } from './app.js'
import { provisionAdmin } from './auth.js'
import { fromEnvironment } from './config.js'
import { openDatabase } from './db.js'

const config = fromEnvironment(process.env)
const db = openDatabase(config.dbPath)
try {
  await provisionAdmin(db, config)
  const app = await createApplication(db, config)
  const server = app.listen(config.port, config.host, () => {
    console.log(`Ритм: ${config.origin}`)
  })
  server.on('error', error => {
    db.close()
    console.error(error.message)
    process.exitCode = 1
  })
  const close = () => server.close(() => db.close())
  process.once('SIGINT', close)
  process.once('SIGTERM', close)
} catch (error) {
  db.close()
  throw error
}
