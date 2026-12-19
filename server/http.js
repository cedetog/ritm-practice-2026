import { positiveId } from '../shared/validation.js'

export class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message)
    this.status = status
    this.code = code
    this.fields = fields
  }
}

export function checked({ data, errors }) {
  if (Object.keys(errors).length) throw new HttpError(400, 'VALIDATION_ERROR', 'Проверьте заполнение полей.', errors)
  return data
}

export function resourceId(req) {
  const id = positiveId(req.params.id)
  if (!id) throw new HttpError(400, 'INVALID_ID', 'Некорректный номер записи.')
  return id
}

export function item(res, data, status = 200) {
  res.status(status).json({ data })
}

export function errorResponse(error, _req, res, next) {
  if (res.headersSent) return next(error)
  if (error instanceof HttpError) {
    return res.status(error.status).json({ error: { code: error.code, message: error.message, fields: error.fields } })
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'INVALID_JSON', message: 'Некорректный формат данных.' } })
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'BODY_TOO_LARGE', message: 'Слишком большой запрос.' } })
  }
  console.error('Internal error:', error.name, error.code || '')
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Не удалось выполнить запрос. Повторите позже.' } })
}
