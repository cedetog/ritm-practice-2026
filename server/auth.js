import { createHmac, randomBytes } from 'node:crypto'
import bcrypt from 'bcryptjs'
import { rateLimit } from 'express-rate-limit'
import { Router } from 'express'
import { validateAccount, validatePasswordChange } from '../shared/validation.js'
import { checked, HttpError, item } from './http.js'

const TTL = 7 * 24 * 60 * 60 * 1000
const WORK_FACTOR = 12

function userView({ id, name, email, role }) {
  return { id, name, email, role }
}

function lookup(db, email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(email)
}

function insertUser(db, { name, email }, passwordHash, role) {
  const { lastInsertRowid: id } = db.prepare(
    'INSERT INTO users(name, email, password_hash, role) VALUES (?, ?, ?, ?)',
  ).run(name, email, passwordHash, role)
  return { id, name, email, role }
}

export async function provisionAdmin(db, config) {
  if (!config.admin) return
  const account = checked(validateAccount(config.admin))
  const existing = lookup(db, account.email)
  if (existing?.role === 'admin') return
  if (existing) throw new Error('ADMIN_EMAIL уже занят обычным пользователем.')
  const passwordHash = await bcrypt.hash(account.password, WORK_FACTOR)
  insertUser(db, account, passwordHash, 'admin')
}

export async function createAuth(db, config) {
  const router = Router()
  const name = config.secureCookies ? '__Host-ritm_session' : 'ritm_session'
  const cookie = { httpOnly: true, sameSite: 'strict', secure: config.secureCookies, path: '/' }
  const decoyHash = await bcrypt.hash(randomBytes(24).toString('hex'), WORK_FACTOR)
  const digest = token => createHmac('sha256', config.sessionSecret).update(token).digest('hex')
  const sessionByHash = db.prepare(`
    SELECT u.id, u.name, u.email, u.role
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `)
  const removeSession = db.prepare('DELETE FROM sessions WHERE token_hash = ?')
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: () => { throw new HttpError(429, 'RATE_LIMITED', 'Слишком много попыток. Повторите позже.') },
  })

  function getHash(req) {
    const pair = req.headers.cookie?.split(';').map(value => value.trim()).find(value => value.startsWith(name + '='))
    const token = pair?.slice(name.length + 1)
    return /^[a-f0-9]{64}$/.test(token || '') ? digest(token) : null
  }

  function signedIn(req, res, user, status) {
    const now = Date.now()
    const token = randomBytes(32).toString('hex')
    const previous = getHash(req)
    db.exec('BEGIN IMMEDIATE')
    try {
      db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now)
      if (previous) removeSession.run(previous)
      db.prepare('INSERT INTO sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(digest(token), user.id, now + TTL)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    res.cookie(name, token, { ...cookie, maxAge: TTL })
    item(res, userView(user), status)
  }

  function requireUser(req, _res, next) {
    const hash = getHash(req)
    const user = hash && sessionByHash.get(hash, Date.now())
    if (!user) throw new HttpError(401, 'AUTH_REQUIRED', 'Войдите в аккаунт.')
    req.account = user
    req.sessionHash = hash
    next()
  }

  function requireAdmin(req, _res, next) {
    if (req.account.role !== 'admin') throw new HttpError(403, 'FORBIDDEN', 'Раздел доступен администратору.')
    next()
  }

  router.post('/register', limit, async (req, res) => {
    const account = checked(validateAccount(req.body))
    const passwordHash = await bcrypt.hash(account.password, WORK_FACTOR)
    if (lookup(db, account.email)) {
      throw new HttpError(409, 'EMAIL_TAKEN', 'Этот email уже зарегистрирован.', { email: 'Используйте другой email.' })
    }
    signedIn(req, res, insertUser(db, account, passwordHash, 'user'), 201)
  })

  router.post('/login', limit, async (req, res) => {
    const { email, password } = checked(validateAccount(req.body, false))
    const user = lookup(db, email)
    const valid = await bcrypt.compare(password, user?.password_hash ?? decoyHash)
    if (!valid || !user || lookup(db, email)?.password_hash !== user.password_hash) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Email или пароль введён неверно.')
    }
    signedIn(req, res, user, 200)
  })

  router.get('/me', requireUser, (req, res) => item(res, userView(req.account)))
  router.post('/logout', requireUser, (req, res) => {
    removeSession.run(req.sessionHash)
    res.clearCookie(name, cookie).status(204).end()
  })

  router.put('/password', limit, requireUser, async (req, res) => {
    const { currentPassword, password } = checked(validatePasswordChange(req.body))
    const old = lookup(db, req.account.email)
    if (!(await bcrypt.compare(currentPassword, old.password_hash))) {
      throw new HttpError(400, 'INVALID_PASSWORD', 'Проверьте текущий пароль.', { currentPassword: 'Неверный пароль.' })
    }
    const nextHash = await bcrypt.hash(password, WORK_FACTOR)
    db.exec('BEGIN IMMEDIATE')
    try {
      if (!sessionByHash.get(req.sessionHash, Date.now()) ||
          !db.prepare('UPDATE users SET password_hash = ? WHERE id = ? AND password_hash = ?')
            .run(nextHash, old.id, old.password_hash).changes) {
        throw new HttpError(409, 'PASSWORD_CHANGED', 'Сессия или пароль изменились. Войдите заново.')
      }
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?').run(old.id, req.sessionHash)
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
    res.status(204).end()
  })

  return { router, requireUser, requireAdmin }
}
