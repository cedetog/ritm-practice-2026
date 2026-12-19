import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { after, before, test } from 'node:test'
import { createApplication } from '../server/app.js'
import { provisionAdmin } from '../server/auth.js'
import { openDatabase } from '../server/db.js'

const password = () => randomBytes(18).toString('base64url')
const alice = { name: 'Участник 1', email: 'member1@example.test', password: password() }
const bob = { name: 'Участник 2', email: 'member2@example.test', password: password() }
const admin = { name: 'Администратор', email: 'admin@example.test', password: password() }
let db, server, origin, aliceCookie, bobCookie, adminCookie, categoryId

async function request(path, { method = 'GET', body, cookie, headers = {} } = {}) {
  const requestHeaders = { ...headers }
  if (cookie) requestHeaders.Cookie = cookie
  if (body !== undefined) requestHeaders['Content-Type'] = 'application/json'
  const response = await fetch(origin + '/api' + path, { method, headers: requestHeaders, body: JSON.stringify(body) })
  return {
    status: response.status,
    headers: response.headers,
    data: response.status === 204 ? null : await response.json(),
    cookie: response.headers.get('set-cookie')?.split(';')[0],
  }
}
function createTask(title, changes = {}, cookie = aliceCookie) {
  return request('/tasks', { method: 'POST', cookie, body: {
    title, description: '', categoryId, status: 'todo', dueDate: null, ...changes,
  } })
}
before(async () => {
  db = openDatabase(':memory:')
  const config = { sessionSecret: password() + password(), origin: '', admin, secureCookies: false }
  await provisionAdmin(db, config)
  const app = await createApplication(db, config)
  server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  origin = 'http://127.0.0.1:' + server.address().port
  config.origin = origin
  const created = await request('/auth/register', { method: 'POST', body: { ...alice, role: 'admin' } })
  assert.equal(created.status, 201)
  assert.equal(created.data.data.role, 'user')
  aliceCookie = created.cookie
  bobCookie = (await request('/auth/register', { method: 'POST', body: bob })).cookie
  adminCookie = (await request('/auth/login', { method: 'POST', body: admin })).cookie
  assert.ok(aliceCookie && bobCookie && adminCookie)
  categoryId = (await request('/categories', { cookie: aliceCookie })).data.data[0].id
})
after(async () => {
  if (server) await new Promise(resolve => server.close(resolve))
  db?.close()
})

test('FR-01/03: регистрация, проверка полей, уникальность и роль', async () => {
  const bad = await request('/auth/register', { method: 'POST', body: { name: '', email: 'bad', password: '' } })
  assert.equal(bad.status, 400)
  assert.deepEqual(Object.keys(bad.data.error.fields), ['name', 'email', 'password'])
  const duplicate = await request('/auth/register', { method: 'POST', body: { ...alice, email: alice.email.toUpperCase() } })
  assert.equal(duplicate.status, 409)
  assert.equal(duplicate.data.error.code, 'EMAIL_TAKEN')
  const profile = await request('/auth/me', { cookie: aliceCookie })
  assert.equal(profile.data.data.role, 'user')
  assert.deepEqual(Object.keys(profile.data.data), ['id', 'name', 'email', 'role'])
})

test('FR-02: вход, доступный профиль, свойства cookie и отзыв сессии', async () => {
  const wrong = await request('/auth/login', { method: 'POST', body: { ...alice, password: password() } })
  assert.equal(wrong.status, 401)
  const login = await request('/auth/login', { method: 'POST', body: alice })
  assert.equal(login.status, 200)
  assert.match(login.headers.get('set-cookie'), /HttpOnly; SameSite=Strict/)
  assert.equal((await request('/auth/me', { cookie: login.cookie })).status, 200)
  assert.equal((await request('/auth/logout', { method: 'POST', body: {}, cookie: login.cookie })).status, 204)
  assert.equal((await request('/auth/me', { cookie: login.cookie })).status, 401)
})

test('FR-04: смена пароля сохраняет текущую сессию и отзывает другую', async () => {
  const old = await request('/auth/login', { method: 'POST', body: bob })
  const newPassword = password()
  const changed = await request('/auth/password', { method: 'PUT', cookie: bobCookie, body: { currentPassword: bob.password, password: newPassword } })
  assert.equal(changed.status, 204)
  assert.equal((await request('/auth/me', { cookie: old.cookie })).status, 401)
  assert.equal((await request('/auth/me', { cookie: bobCookie })).status, 200)
  assert.equal((await request('/auth/login', { method: 'POST', body: bob })).status, 401)
  assert.equal((await request('/auth/login', { method: 'POST', body: { ...bob, password: newPassword } })).status, 200)
})

test('FR-05/08/10: постраничный поиск без учёта регистра, фильтры, устойчивая сортировка', async () => {
  for (const [label, dueDate] of [['Альфа', '2027-01-03'], ['Бета', '2027-01-02'], ['Гамма', '2027-01-01']]) {
    const task = await createTask('Интерфейс ' + label, { status: 'doing', dueDate })
    assert.equal(task.status, 201)
  }
  await createTask('Интерфейс: готово', { status: 'done' })
  await createTask('Интерфейс другого автора', { status: 'doing' }, bobCookie)
  const query = '/tasks?q=' + encodeURIComponent('ИНТЕРФЕЙС') + '&status=doing&categoryId=' + categoryId + '&perPage=2&sort=due'
  const first = await request(query, { cookie: aliceCookie })
  const second = await request(query + '&page=2', { cookie: aliceCookie })
  assert.deepEqual(first.data.meta, { page: 1, perPage: 2, total: 3 })
  assert.deepEqual(first.data.data.map(t => t.title), ['Интерфейс Гамма', 'Интерфейс Бета'])
  assert.deepEqual(second.data.data.map(t => t.title), ['Интерфейс Альфа'])
  assert.equal((await request('/tasks?page=0', { cookie: aliceCookie })).status, 400)
  const older = await createTask('Tie first', { dueDate: '2027-01-05' })
  const newer = await createTask('Tie second', { dueDate: '2027-01-05' })
  const tied = await request('/tasks?q=tie&sort=due', { cookie: aliceCookie })
  assert.deepEqual(tied.data.data.map(t => t.id), [newer.data.data.id, older.data.data.id])
})

test('FR-06/07/09: создание, чтение, обновление и удаление своей задачи', async () => {
  const made = await createTask('Работа по сценарию', { description: 'Проверить поля', dueDate: '2027-01-04' })
  assert.equal(made.status, 201)
  const url = '/tasks/' + made.data.data.id
  assert.equal((await request(url, { cookie: aliceCookie })).data.data.categoryId, categoryId)
  const updated = await request(url, { method: 'PUT', cookie: aliceCookie, body: { ...made.data.data, status: 'done' } })
  assert.equal(updated.data.data.status, 'done')
  assert.equal((await request(url, { method: 'DELETE', cookie: aliceCookie })).status, 204)
  assert.equal((await request(url, { cookie: aliceCookie })).status, 404)
})

test('FR-09/15: проверка отсутствующей категории, некорректной даты и типа статуса', async () => {
  const bad = await createTask('Задача с ошибками', { dueDate: '2026-02-29', status: ['todo'] })
  assert.equal(bad.status, 400)
  assert.deepEqual(Object.keys(bad.data.error.fields), ['status', 'dueDate'])
  const wrongCat = await createTask('Несуществующая категория', { categoryId: 999999 })
  assert.equal(wrongCat.status, 400)
  assert.ok(wrongCat.data.error.fields.categoryId)
  const reply = await request('/tasks', { method: 'POST', cookie: aliceCookie, body: [] })
  assert.equal(reply.status, 400)
})

test('FR-03/11: только администратор управляет категориями', async () => {
  const body = { name: 'Проектирование', color: 'green' }
  assert.equal((await request('/categories', { method: 'POST', cookie: aliceCookie, body })).status, 403)
  const made = await request('/categories', { method: 'POST', cookie: adminCookie, body })
  assert.equal(made.status, 201)
  const url = '/categories/' + made.data.data.id
  const change = await request(url, { method: 'PUT', cookie: adminCookie, body: { ...body, name: 'Архитектура' } })
  assert.equal(change.data.data.name, 'Архитектура')
  const duplicate = await request('/categories', { method: 'POST', cookie: adminCookie, body: { ...body, name: 'АРХИТЕКТУРА' } })
  assert.equal(duplicate.status, 409)
  assert.equal((await request(url, { method: 'DELETE', cookie: adminCookie })).status, 204)
})

test('FR-11: справочник сохраняет категорию, связанную с задачей', async () => {
  const made = await createTask('Связь задачи с категорией')
  assert.equal(made.status, 201)
  const blocked = await request('/categories/' + categoryId, { method: 'DELETE', cookie: adminCookie })
  assert.equal(blocked.status, 409)
  assert.equal(blocked.data.error.code, 'CATEGORY_IN_USE')
})

test('FR-12: права чтения, изменения и удаления ограничены владельцем и администратором', async () => {
  const made = await createTask('Личная задача', {}, bobCookie)
  const path = '/tasks/' + made.data.data.id
  assert.equal((await request('/tasks')).status, 401)
  for (const method of ['GET', 'PUT', 'DELETE']) {
    const response = await request(path, { method, cookie: aliceCookie, body: method === 'PUT' ? made.data.data : undefined })
    assert.equal(response.status, 404)
  }
  const visible = await request(path, { cookie: adminCookie })
  assert.equal(visible.data.data.owner, bob.name)
  const edit = await request(path, { cookie: adminCookie, method: 'PUT', body: { ...made.data.data, title: 'Уточнённая задача' } })
  assert.equal(edit.data.data.title, 'Уточнённая задача')
  assert.equal(edit.data.data.ownerId, made.data.data.ownerId)
  assert.equal((await request(path, { cookie: adminCookie, method: 'DELETE' })).status, 204)
})

test('FR-13: счётчики учитывают дату и права', async () => {
  await createTask('Просроченная контрольная', { status: 'todo', dueDate: '2025-01-01' }, bobCookie)
  const path = '/tasks/summary?today=2026-12-20'
  const user = (await request(path, { cookie: bobCookie })).data.data
  const global = (await request(path, { cookie: adminCookie })).data.data
  const privateCounts = (await request(path, { cookie: aliceCookie })).data.data
  assert.equal(user.overdue, 1)
  assert.equal(privateCounts.overdue, 0)
  assert.equal(global.total, user.total + privateCounts.total)
})

test('NFR-02: служебные поля исключены из ответов, пароль и сессия хранятся в виде хешей', async () => {
  const record = db.prepare('SELECT password_hash FROM users WHERE email = ?').get(alice.email)
  assert.match(record.password_hash, /^\$2b\$12\$/)
  assert.notEqual(record.password_hash, alice.password)
  const token = aliceCookie.split('=')[1]
  assert.equal(db.prepare('SELECT token_hash FROM sessions WHERE token_hash = ?').get(token), undefined)
  const profile = (await request('/auth/me', { cookie: aliceCookie })).data.data
  assert.ok(!JSON.stringify(profile).includes(record.password_hash))
})

test('FR-16/NFR-02: состояние сервера, отказ на запрос с другого origin, единый формат ошибок', async () => {
  assert.deepEqual((await request('/health')).data, { data: { status: 'ok' } })
  const external = await request('/tasks', { method: 'POST', cookie: aliceCookie, headers: { Origin: 'https://other.example.test' }, body: {} })
  assert.equal(external.status, 403)
  assert.equal(external.data.error.code, 'INVALID_ORIGIN')
  const missing = await request('/no-route')
  assert.equal(missing.status, 404)
  assert.equal(typeof missing.data.error.message, 'string')
})
