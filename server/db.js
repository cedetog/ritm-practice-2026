import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'

const initialCategories = [
  ['Работа', 'blue'], ['Учёба', 'violet'], ['Личное', 'green'], ['Планирование', 'amber'],
]

export function fold(value) {
  return value.normalize('NFC').toLocaleLowerCase('ru')
}

export function openDatabase(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.function('fold', { deterministic: true }, fold)
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;')
  db.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'))
  if (db.prepare('PRAGMA user_version').get().user_version === 0) {
    db.exec('BEGIN IMMEDIATE')
    try {
      if (db.prepare('PRAGMA user_version').get().user_version === 0) {
        const insert = db.prepare('INSERT INTO categories(name, normalized_name, color) VALUES (?, ?, ?)')
        for (const [name, color] of initialCategories) insert.run(name, fold(name), color)
        db.exec('PRAGMA user_version=1')
      }
      db.exec('COMMIT')
    } catch (error) {
      db.exec('ROLLBACK')
      db.close()
      throw error
    }
  }
  return db
}
