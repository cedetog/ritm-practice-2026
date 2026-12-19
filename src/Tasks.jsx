import { useEffect, useState } from 'react'
import { CalendarClock, ChevronLeft, ChevronRight, CircleCheck, FolderOpen, Layers3, ListTodo, Pencil, Plus, Search, Trash2 } from 'lucide-react'
import { localDate, positiveId, SORTS, STATUSES, validateTask } from '../shared/validation.js'
import { api } from './api.js'
import { CategoryBadge, Dialog, Field, Message, StatusBadge } from './ui.jsx'

const pageSize = 6
const freshTask = { title: '', description: '', categoryId: '', status: 'todo', dueDate: '' }
const totals = [
  ['total', 'Все задачи', Layers3, 'blue'],
  ['doing', 'В работе', ListTodo, 'violet'],
  ['done', 'Готово', CircleCheck, 'green'],
  ['overdue', 'Просрочено', CalendarClock, 'amber'],
]

function dueLabel(date) {
  return date ? date.split('-').reverse().join('.') : 'Без срока'
}

function TaskForm({ task, categories, close, saved }) {
  const [values, setValues] = useState(task || { ...freshTask, categoryId: categories[0]?.id || '' })
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const change = key => event => {
    setValues(previous => ({ ...previous, [key]: event.target.value }))
    setErrors(previous => ({ ...previous, [key]: '' }))
  }
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const { data, errors: invalid } = validateTask(values)
    setErrors(invalid)
    setMessage('')
    if (Object.keys(invalid).length) return
    setBusy(true)
    try {
      await api(task ? '/tasks/' + task.id : '/tasks', { method: task ? 'PUT' : 'POST', body: data })
      saved(task ? 'Изменения сохранены.' : 'Задача создана.')
    } catch (error) {
      setMessage(error.message)
      setErrors(error.fields || {})
    } finally { setBusy(false) }
  }
  return (
    <Dialog title={task ? 'Редактирование задачи' : 'Новая задача'} onClose={close} busy={busy}>
      <form className="form-grid" onSubmit={submit} noValidate>
        <Field label="Название" error={errors.title}>{a => <input {...a} required data-autofocus maxLength={120} value={values.title} onChange={change('title')} />}</Field>
        <Field label="Описание" error={errors.description}>{a => <textarea {...a} rows={3} maxLength={1000} value={values.description} onChange={change('description')} />}</Field>
        <div className="form-pair">
          <Field label="Категория" error={errors.categoryId}>{a => <select {...a} required value={values.categoryId} onChange={change('categoryId')}><option value="">Выберите</option>{categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>}</Field>
          <Field label="Статус" error={errors.status}>{a => <select {...a} required value={values.status} onChange={change('status')}>{Object.entries(STATUSES).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>}</Field>
        </div>
        <Field label="Срок" error={errors.dueDate}>{a => <input {...a} type="date" value={values.dueDate || ''} onChange={change('dueDate')} />}</Field>
        <Message error={message} />
        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={close} disabled={busy}>Отмена</button>
          <button className="button primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить задачу'}</button>
        </div>
      </form>
    </Dialog>
  )
}

export function RemoveDialog({ title, name, resource, close, saved }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function remove() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api(resource, { method: 'DELETE' })
      saved()
    } catch (problem) { setError(problem.message) }
    finally { setBusy(false) }
  }
  return (
    <Dialog title={title} onClose={close} busy={busy}>
      <p className="confirm-copy">«{name}» будет удалена.</p>
      <Message error={error} />
      <div className="dialog-actions">
        <button type="button" className="button secondary" onClick={close} disabled={busy} data-autofocus>Отмена</button>
        <button type="button" className="button danger" onClick={remove} disabled={busy}>{busy ? 'Удаляем…' : 'Удалить'}</button>
      </div>
    </Dialog>
  )
}

function readFilters() {
  const p = new URLSearchParams(location.search)
  const status = p.get('status') || ''
  const sort = p.get('sort') || ''
  const page = positiveId(p.get('page')) || 1
  return {
    q: (p.get('q') || '').slice(0, 120),
    status: Object.hasOwn(STATUSES, status) ? status : '',
    categoryId: String(positiveId(p.get('categoryId')) || ''),
    sort: Object.hasOwn(SORTS, sort) ? sort : 'newest',
    page: page <= 1_000_000 ? page : 1,
  }
}

function queryString(filters) {
  const p = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    if (value && !(key === 'page' && value === 1) && !(key === 'sort' && value === 'newest')) p.set(key, value)
  }
  return p.toString()
}

export default function Tasks({ user, announce }) {
  const [filters, setFilters] = useState(readFilters)
  const [search, setSearch] = useState(filters.q)
  const [version, setVersion] = useState(0)
  const [list, setList] = useState({ loading: true, rows: [], total: 0, error: '' })
  const [catalog, setCatalog] = useState({ categories: [], counts: {}, error: '', loading: true })
  const [modal, setModal] = useState(null)
  const [opening, setOpening] = useState(false)
  const [actionError, setActionError] = useState('')
  const allTasks = user.role === 'admin'
  useEffect(() => {
    const read = () => {
      const current = readFilters()
      setFilters(current)
      setSearch(current.q)
    }
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    setList(previous => ({ ...previous, loading: true, error: '' }))
    const params = new URLSearchParams(queryString(filters))
    params.set('perPage', pageSize)
    api('/tasks?' + params, { signal: controller.signal }).then(({ data, meta }) => {
      setList({ loading: false, error: '', rows: data, total: meta.total })
    }).catch(error => {
      if (error.name !== 'AbortError') setList({ loading: false, error: error.message, rows: [], total: 0 })
    })
    return () => controller.abort()
  }, [filters, version])
  useEffect(() => {
    const controller = new AbortController()
    Promise.all([
      api('/categories', { signal: controller.signal }),
      api('/tasks/summary?today=' + localDate(), { signal: controller.signal }),
    ]).then(([categories, counts]) => setCatalog({ categories: categories.data, counts: counts.data, error: '', loading: false }))
      .catch(error => {
        if (error.name !== 'AbortError') setCatalog(previous => ({ ...previous, error: error.message, loading: false }))
      })
    return () => controller.abort()
  }, [version])

  const pageCount = Math.max(1, Math.ceil(list.total / pageSize))
  function update(patch) {
    const next = { ...filters, page: 1, ...patch }
    const q = queryString(next)
    if (q !== queryString(filters)) history.pushState(null, '', q ? '/?' + q : '/')
    setFilters(next)
  }
  function reset() {
    setSearch('')
    update({ q: '', status: '', categoryId: '', sort: 'newest' })
  }
  function saved(message) {
    if (modal.kind === 'remove' && list.rows.length === 1 && filters.page > 1) update({ page: filters.page - 1 })
    if (modal.kind === 'form' && !modal.task) reset()
    announce(message)
    setModal(null)
    setVersion(previous => previous + 1)
  }
  async function open(id) {
    if (opening) return
    setOpening(true)
    setActionError('')
    try {
      const { data } = await api('/tasks/' + id)
      setModal({ kind: 'form', task: data })
    } catch (error) { setActionError(error.message) }
    finally { setOpening(false) }
  }
  return (
    <>
      <header className="page-heading">
        <div><h1>{allTasks ? 'Все задачи' : 'Мои задачи'}</h1><p>{allTasks ? 'Управление задачами всех пользователей' : 'Ваши задачи, сроки и прогресс'}</p></div>
        <button type="button" className="button primary" disabled={!catalog.categories.length} onClick={() => setModal({ kind: 'form' })}><Plus size={19} aria-hidden="true" />Новая задача</button>
      </header>
      <div className="stats" aria-label="Статистика задач">
        {totals.map(([key, label, Icon, color]) => (
          <section className="stat" key={key}><span className={'stat-icon ' + color}><Icon size={19} aria-hidden="true" /></span><span className="stat-name">{label}</span><strong>{catalog.counts[key] ?? '–'}</strong></section>
        ))}
      </div>
      <Message error={catalog.error || actionError} />
      {!catalog.loading && !catalog.error && !catalog.categories.length && <p className="hint">Добавление задач доступно после создания категории администратором.</p>}
      <section className="task-panel" aria-label="Список задач">
        <form className="toolbar" onSubmit={event => { event.preventDefault(); update({ q: search.trim() }) }}>
          <div className="search-field">
            <input aria-label="Поиск задач" placeholder="Поиск по названию или описанию" value={search} maxLength={120} onChange={event => setSearch(event.target.value)} />
            <button type="submit" className="icon-button" aria-label="Найти"><Search size={18} aria-hidden="true" /></button>
          </div>
          <select aria-label="Фильтр по статусу" value={filters.status} onChange={event => update({ status: event.target.value })}><option value="">Все статусы</option>{Object.entries(STATUSES).map(([v, n]) => <option value={v} key={v}>{n}</option>)}</select>
          <select aria-label="Фильтр по категории" value={filters.categoryId} onChange={event => update({ categoryId: event.target.value })}><option value="">Все категории</option>{catalog.categories.map(c => <option value={c.id} key={c.id}>{c.name}</option>)}</select>
          <select aria-label="Сортировка" value={filters.sort} onChange={event => update({ sort: event.target.value })}>{Object.entries(SORTS).map(([v, n]) => <option value={v} key={v}>{n}</option>)}</select>
          {(filters.q || filters.status || filters.categoryId || filters.sort !== 'newest') && <button type="button" className="plain-button reset" onClick={reset}>Сбросить</button>}
        </form>
        {list.loading ? <div className="empty" role="status"><span className="loader" />Загрузка задач…</div> : list.error ?
          <div className="empty"><Message error={list.error} /><button className="button secondary" onClick={() => setVersion(previous => previous + 1)}>Повторить</button></div> :
          list.rows.length ? (
            <table className="task-table" role="table">
              <thead><tr><th scope="col">Задача</th><th scope="col">Категория</th><th scope="col">Статус</th><th scope="col">Срок</th><th scope="col"><span className="sr-only">Действия</span></th></tr></thead>
              <tbody>
                {list.rows.map(task => (
                  <tr key={task.id}>
                    <td className="task-name">
                      <button className="title-button" onClick={() => open(task.id)} disabled={opening}>{task.title}</button>
                      {task.description && <span className="description">{task.description}</span>}
                      {allTasks && <span className="owner">{task.owner}</span>}
                    </td>
                    <td><CategoryBadge name={task.category} color={task.color} /></td>
                    <td><StatusBadge status={task.status} /></td>
                    <td className={task.dueDate && task.dueDate < localDate() && task.status !== 'done' ? 'overdue' : ''}><span className="mobile-label">Срок </span>{dueLabel(task.dueDate)}</td>
                    <td><div className="row-actions">
                      <button type="button" className="icon-button" aria-label={'Изменить: ' + task.title} onClick={() => open(task.id)} disabled={opening}><Pencil size={17} aria-hidden="true" /></button>
                      <button type="button" className="icon-button danger-ink" aria-label={'Удалить: ' + task.title} onClick={() => setModal({ kind: 'remove', task })}><Trash2 size={17} aria-hidden="true" /></button>
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div className="empty"><FolderOpen size={29} aria-hidden="true" /><strong>Задач не найдено</strong><span>{filters.q || filters.status || filters.categoryId ? 'Измените условия поиска.' : 'Создайте задачу или вернитесь к первой странице.'}</span></div>}
        {!list.loading && !list.error && <footer className="pagination">
          <span>Найдено: {list.total}</span>
          <div><button className="icon-button" type="button" aria-label="Предыдущая страница" disabled={filters.page <= 1} onClick={() => update({ page: Math.min(pageCount, filters.page - 1) })}><ChevronLeft size={18} aria-hidden="true" /></button>
            <span>Страница {filters.page} из {pageCount}</span>
            <button className="icon-button" type="button" aria-label="Следующая страница" disabled={filters.page >= pageCount} onClick={() => update({ page: filters.page + 1 })}><ChevronRight size={18} aria-hidden="true" /></button></div>
        </footer>}
      </section>
      {modal?.kind === 'form' && <TaskForm task={modal.task} categories={catalog.categories} close={() => setModal(null)} saved={saved} />}
      {modal?.kind === 'remove' && <RemoveDialog title="Удалить задачу?" name={modal.task.title} resource={'/tasks/' + modal.task.id} close={() => setModal(null)} saved={() => saved('Задача удалена.')} />}
    </>
  )
}
