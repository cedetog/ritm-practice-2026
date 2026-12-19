export async function api(path, { method = 'GET', body, signal } = {}) {
  const request = { method, signal }
  if (body !== undefined) {
    request.headers = { 'Content-Type': 'application/json' }
    request.body = JSON.stringify(body)
  }
  let response
  try {
    response = await fetch('/api' + path, request)
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('Нет связи с сервером. Проверьте подключение и повторите.')
  }
  if (response.status === 204) return null
  let result
  try {
    result = await response.json()
  } catch (error) {
    if (error.name === 'AbortError') throw error
    throw new Error('Сервер вернул неожиданный ответ. Повторите позже.')
  }
  if (!response.ok) {
    const error = new Error(result.error?.message || 'Не удалось выполнить запрос.')
    error.fields = result.error?.fields || {}
    error.code = result.error?.code
    if (error.code === 'AUTH_REQUIRED') window.dispatchEvent(new Event('session-ended'))
    throw error
  }
  return result
}
