import { Router } from 'express'
import { validateCategory } from '../shared/validation.js'
import { fold } from './db.js'
import { checked, HttpError, item, resourceId } from './http.js'

export function categoriesRouter(db, auth) {
  const router = Router()
  const byId = db.prepare('SELECT id, name, color FROM categories WHERE id = ?')
  const duplicate = db.prepare('SELECT id FROM categories WHERE normalized_name = ? AND id <> ?')
  const byName = (name, id = 0) => {
    if (duplicate.get(fold(name), id)) {
      throw new HttpError(409, 'CATEGORY_EXISTS', 'Категория уже существует.', { name: 'Укажите другое название.' })
    }
  }
  const existing = req => {
    const id = resourceId(req)
    if (!byId.get(id)) throw new HttpError(404, 'CATEGORY_NOT_FOUND', 'Категория не найдена.')
    return id
  }
  router.use(auth.requireUser)
  router.get('/', (_req, res) => item(res, db.prepare('SELECT id, name, color FROM categories ORDER BY normalized_name, id').all()))
  router.use(auth.requireAdmin)
  router.post('/', (req, res) => {
    const { name, color } = checked(validateCategory(req.body))
    byName(name)
    const { lastInsertRowid: id } = db.prepare('INSERT INTO categories(name, normalized_name, color) VALUES (?, ?, ?)')
      .run(name, fold(name), color)
    item(res, byId.get(id), 201)
  })
  router.put('/:id', (req, res) => {
    const id = existing(req)
    const { name, color } = checked(validateCategory(req.body))
    byName(name, id)
    db.prepare('UPDATE categories SET name = ?, normalized_name = ?, color = ? WHERE id = ?').run(name, fold(name), color, id)
    item(res, byId.get(id))
  })
  router.delete('/:id', (req, res) => {
    const id = existing(req)
    try {
      db.prepare('DELETE FROM categories WHERE id = ?').run(id)
    } catch (error) {
      if (db.prepare('SELECT 1 FROM tasks WHERE category_id = ? LIMIT 1').get(id)) {
        throw new HttpError(409, 'CATEGORY_IN_USE', 'Категория назначена задачам. Сначала измените их категории.')
      }
      throw error
    }
    res.status(204).end()
  })
  return router
}
