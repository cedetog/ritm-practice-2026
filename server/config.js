import { resolve } from 'node:path'

export function fromEnvironment(env) {
  const port = Number(env.PORT || 3000)
  const production = env.NODE_ENV === 'production'
  const origin = new URL(env.APP_ORIGIN || `http://localhost:${port}`)
  const trustProxy = Number(env.TRUST_PROXY || 0)
  if (!Number.isInteger(port) || port < 1 || port > 65535 ||
      !Number.isInteger(trustProxy) || trustProxy < 0 ||
      !['http:', 'https:'].includes(origin.protocol) || origin.href !== origin.origin + '/') {
    throw new Error('Проверьте PORT, APP_ORIGIN и TRUST_PROXY.')
  }
  if (production && origin.protocol !== 'https:') throw new Error('В production нужен HTTPS в APP_ORIGIN.')
  if (!env.SESSION_SECRET || Buffer.byteLength(env.SESSION_SECRET) < 32) {
    throw new Error('SESSION_SECRET должен содержать не менее 32 байт.')
  }
  if (Boolean(env.ADMIN_EMAIL) !== Boolean(env.ADMIN_PASSWORD)) {
    throw new Error('ADMIN_EMAIL и ADMIN_PASSWORD задаются вместе.')
  }
  return {
    port,
    host: env.HOST || '127.0.0.1',
    dbPath: resolve(env.DB_PATH || 'data/ritm.sqlite'),
    staticDir: resolve('dist'),
    origin: origin.origin,
    secureCookies: origin.protocol === 'https:',
    sessionSecret: env.SESSION_SECRET,
    trustProxy,
    admin: env.ADMIN_EMAIL ? { name: 'Администратор', email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD } : null,
  }
}
