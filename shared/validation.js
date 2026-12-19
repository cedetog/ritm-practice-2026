export const STATUSES = { todo: 'К выполнению', doing: 'В работе', done: 'Готово' }
export const COLORS = { blue: 'Синий', green: 'Зелёный', amber: 'Янтарный', violet: 'Фиолетовый' }
export const SORTS = { newest: 'Сначала новые', due: 'По сроку', title: 'По названию' }

const clean = value => typeof value === 'string' ? value.trim() : ''
export const positiveId = value => (typeof value === 'number' || typeof value === 'string') && /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value)) ? Number(value) : null

export function isDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false
  const date = new Date(value + 'T00:00:00Z')
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value
}

export function localDate() {
  const now = new Date()
  const day = value => String(value).padStart(2, '0')
  return now.getFullYear() + '-' + day(now.getMonth() + 1) + '-' + day(now.getDate())
}

export function validateAccount(input = {}, registration = true) {
  const name = clean(input.name)
  const email = clean(input.email).toLowerCase()
  const password = typeof input.password === 'string' ? input.password : ''
  const errors = {}
  if (registration && (name.length < 2 || name.length > 60)) errors.name = 'Введите имя от 2 до 60 символов.'
  if (email.length > 254 || !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email)) errors.email = 'Введите корректный email.'
  if ([...password].length < 8 || new TextEncoder().encode(password).length > 72) {
    errors.password = 'Введите пароль от 8 символов, не длиннее 72 байт.'
  }
  return { data: { name, email, password }, errors }
}

export function validatePasswordChange(input = {}) {
  const currentPassword = typeof input.currentPassword === 'string' ? input.currentPassword : ''
  const password = typeof input.password === 'string' ? input.password : ''
  const errors = {}
  if (!currentPassword || new TextEncoder().encode(currentPassword).length > 72) errors.currentPassword = 'Введите текущий пароль.'
  if ([...password].length < 8 || new TextEncoder().encode(password).length > 72) errors.password = 'Введите новый пароль от 8 символов, не длиннее 72 байт.'
  else if (password === currentPassword) errors.password = 'Новый пароль должен отличаться от текущего.'
  return { data: { currentPassword, password }, errors }
}

export function validateTask(input = {}) {
  const title = clean(input.title)
  const description = clean(input.description)
  const { status, dueDate } = input
  const categoryId = positiveId(input.categoryId)
  const errors = {}
  if (title.length < 3 || title.length > 120) errors.title = 'Введите название от 3 до 120 символов.'
  if (description.length > 1000) errors.description = 'Описание должно содержать не больше 1000 символов.'
  if (input.description != null && typeof input.description !== 'string') errors.description = 'Введите описание текстом.'
  if (!categoryId) errors.categoryId = 'Выберите категорию.'
  if ((typeof status !== 'string' || !Object.hasOwn(STATUSES, status))) errors.status = 'Выберите статус.'
  if (dueDate != null && dueDate !== '' && !isDate(dueDate)) errors.dueDate = 'Укажите существующую дату.'
  return { data: { title, description, categoryId, status, dueDate: dueDate || null }, errors }
}

export function validateCategory(input = {}) {
  const name = clean(input.name)
  const { color } = input
  const errors = {}
  if (name.length < 2 || name.length > 40) errors.name = 'Введите название от 2 до 40 символов.'
  if ((typeof color !== 'string' || !Object.hasOwn(COLORS, color))) errors.color = 'Выберите цвет.'
  return { data: { name, color }, errors }
}

export function validateQuery(input) {
  const q = clean(input.q)
  const status = input.status || ''
  const categoryId = input.categoryId === undefined ? null : positiveId(input.categoryId)
  const page = positiveId(input.page ?? 1)
  const perPage = positiveId(input.perPage ?? 6)
  const sort = input.sort ?? 'newest'
  const errors = {}
  if (q.length > 120 || (input.q !== undefined && typeof input.q !== 'string')) errors.q = 'Введите запрос до 120 символов.'
  if (status && (typeof status !== 'string' || !Object.hasOwn(STATUSES, status))) errors.status = 'Такого статуса нет.'
  if (input.categoryId !== undefined && categoryId === null) errors.categoryId = 'Некорректная категория.'
  if (!page || page > 1_000_000) errors.page = 'Некорректный номер страницы.'
  if (!perPage || perPage > 50) errors.perPage = 'На страницу допускается от 1 до 50 задач.'
  if ((typeof sort !== 'string' || !Object.hasOwn(SORTS, sort))) errors.sort = 'Некорректный порядок сортировки.'
  return { data: { q, status, categoryId, page, perPage, sort }, errors }
}
