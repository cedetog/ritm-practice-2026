import { Router } from 'express'
import { isDate, localDate, validateQuery, validateTask } from '../shared/validation.js'
import { fold } from './db.js'
import { checked, HttpError, item, resourceId } from './http.js'

const TASK_VIEW = `
  SELECT t.id, t.title, t.description, t.status, t.due_date AS dueDate,
    t.created_at AS createdAt, t.updated_at AS updatedAt,
    t.owner_id AS ownerId, u.name AS owner, t.category_id AS categoryId,
    c.name AS category, c.color AS color
  FROM tasks t JOIN users u ON u.id = t.owner_id
  JOIN categories c ON c.id = t.category_id
`
const ORDER = {
  newest: 't.created_at DESC, t.id DESC',
  due: 't.due_date ASC NULLS LAST, t.id DESC',
  title: 'fold(t.title) ASC, t.id DESC',
}

function ownership(account) {
  return account.role === 'admin' ? ['1 = 1', []] : ['t.owner_id = ?', [account.id]]
}

export function tasksRouter(db, auth) {
  const router = Router()
  const byId = db.prepare(TASK_VIEW + ' WHERE t.id = ?')
  router.use(auth.requireUser)

  function view(req) {
    const id = resourceId(req)
    const [clause, params] = ownership(req.account)
    const task = db.prepare(TASK_VIEW + ` WHERE t.id = ? AND ${clause}`).get(id, ...params)
    if (!task) throw new HttpError(404, 'TASK_NOT_FOUND', 'Задача не найдена.')
    return task
  }

  function verifiedTask(input) {
    const task = checked(validateTask(input))
    if (!db.prepare('SELECT id FROM categories WHERE id = ?').get(task.categoryId)) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'Проверьте выбранную категорию.', { categoryId: 'Категория не найдена.' })
    }
    return task
  }

  router.get('/summary', (req, res) => {
    const today = req.query.today ?? localDate()
    if (!isDate(today)) throw new HttpError(400, 'INVALID_DATE', 'Некорректная дата.')
    const [clause, params] = ownership(req.account)
    const counts = db.prepare(`
      SELECT count(*) AS total,
        count(*) FILTER (WHERE status = 'doing') AS doing,
        count(*) FILTER (WHERE status = 'done') AS done,
        count(*) FILTER (WHERE status <> 'done' AND due_date < ?) AS overdue
      FROM tasks t WHERE ${clause}
    `).get(today, ...params)
    item(res, counts)
  })

  router.get('/', (req, res) => {
    const { q, status, categoryId, page, perPage, sort } = checked(validateQuery(req.query))
    const [permission, params] = ownership(req.account)
    const clauses = [permission]
    if (q) {
      clauses.push('(instr(fold(t.title), ?) > 0 OR instr(fold(t.description), ?) > 0)')
      params.push(fold(q), fold(q))
    }
    if (status) {
      clauses.push('t.status = ?')
      params.push(status)
    }
    if (categoryId) {
      clauses.push('t.category_id = ?')
      params.push(categoryId)
    }
    const where = clauses.join(' AND ')
    const { total } = db.prepare(`SELECT count(*) AS total FROM tasks t WHERE ${where}`).get(...params)
    const data = db.prepare(TASK_VIEW + ` WHERE ${where} ORDER BY ${ORDER[sort]} LIMIT ? OFFSET ?`)
      .all(...params, perPage, (page - 1) * perPage)
    res.json({ data, meta: { page, perPage, total } })
  })

  router.get('/:id', (req, res) => item(res, view(req)))
  router.post('/', (req, res) => {
    const { title, description, categoryId, status, dueDate } = verifiedTask(req.body)
    const { lastInsertRowid: id } = db.prepare(`
      INSERT INTO tasks(owner_id, category_id, title, description, status, due_date)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(req.account.id, categoryId, title, description, status, dueDate)
    item(res, byId.get(id), 201)
  })
  router.put('/:id', (req, res) => {
    const { id } = view(req)
    const { title, description, categoryId, status, dueDate } = verifiedTask(req.body)
    db.prepare(`
      UPDATE tasks SET category_id = ?, title = ?, description = ?, status = ?, due_date = ?,
        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?
    `).run(categoryId, title, description, status, dueDate, id)
    item(res, byId.get(id))
  })
  router.delete('/:id', (req, res) => {
    const { id } = view(req)
    db.prepare('DELETE FROM tasks WHERE id = ?').run(id)
    res.status(204).end()
  })
  return router
}
