import express from 'express'
import helmet from 'helmet'
import { resolve } from 'node:path'
import { createAuth } from './auth.js'
import { categoriesRouter } from './categories.js'
import { tasksRouter } from './tasks.js'
import { errorResponse, HttpError, item } from './http.js'

export async function createApplication(db, config) {
  const app = express()
  app.disable('x-powered-by')
  if (config.trustProxy) app.set('trust proxy', config.trustProxy)
  app.use(helmet({
    contentSecurityPolicy: { directives: { upgradeInsecureRequests: config.secureCookies ? [] : null } },
    strictTransportSecurity: config.secureCookies,
  }))
  const auth = await createAuth(db, config)
  const api = express.Router()
  api.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (['POST', 'PUT', 'DELETE'].includes(req.method)) {
      if (req.get('sec-fetch-site') === 'cross-site' || (req.get('origin') && req.get('origin') !== config.origin)) {
        throw new HttpError(403, 'INVALID_ORIGIN', 'Запрос получен с другого сайта.')
      }
      if (req.method !== 'DELETE' && !req.is('application/json')) {
        throw new HttpError(415, 'INVALID_CONTENT_TYPE', 'Передайте данные в формате JSON.')
      }
    }
    next()
  })
  api.use(express.json({ limit: '16kb' }))
  api.use((req, _res, next) => {
    if (['POST', 'PUT'].includes(req.method) && (!req.body || typeof req.body !== 'object' || Array.isArray(req.body))) {
      throw new HttpError(400, 'INVALID_JSON', 'Ожидается объект JSON.')
    }
    next()
  })
  api.get('/health', (_req, res) => {
    db.prepare('SELECT 1').get()
    item(res, { status: 'ok' })
  })
  api.use('/auth', auth.router)
  api.use('/categories', categoriesRouter(db, auth))
  api.use('/tasks', tasksRouter(db, auth))
  api.use(() => { throw new HttpError(404, 'ENDPOINT_NOT_FOUND', 'Маршрут API не найден.') })
  app.use('/api', api)
  if (config.staticDir) {
    app.use(express.static(config.staticDir, { index: false, maxAge: '1h' }))
    app.get(['/', '/categories', '/settings'], (_req, res) => {
      res.sendFile(resolve(config.staticDir, 'index.html'), { maxAge: 0 })
    })
  }
  app.use(errorResponse)
  return app
}
