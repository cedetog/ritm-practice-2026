import { useEffect, useState } from 'react'
import { FolderOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import { COLORS, validateCategory } from '../shared/validation.js'
import { api } from './api.js'
import { RemoveDialog } from './Tasks.jsx'
import { CategoryBadge, Dialog, Field, Message } from './ui.jsx'

function CategoryForm({ category, close, saved }) {
  const [values, setValues] = useState(category || { name: '', color: 'blue' })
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
    const { data, errors: invalid } = validateCategory(values)
    setErrors(invalid)
    setMessage('')
    if (Object.keys(invalid).length) return
    setBusy(true)
    try {
      await api(category ? '/categories/' + category.id : '/categories', { method: category ? 'PUT' : 'POST', body: data })
      saved(category ? 'Категория обновлена.' : 'Категория создана.')
    } catch (error) {
      setMessage(error.message)
      setErrors(error.fields || {})
    } finally { setBusy(false) }
  }
  return (
    <Dialog title={category ? 'Изменение категории' : 'Новая категория'} onClose={close} busy={busy}>
      <form className="form-grid" onSubmit={submit} noValidate>
        <Field label="Название категории" error={errors.name}>{a => <input {...a} required data-autofocus maxLength={40} value={values.name} onChange={change('name')} />}</Field>
        <Field label="Цвет" error={errors.color}>{a => <select {...a} value={values.color} onChange={change('color')}>{Object.entries(COLORS).map(([v, n]) => <option value={v} key={v}>{n}</option>)}</select>}</Field>
        <Message error={message} />
        <div className="dialog-actions">
          <button type="button" className="button secondary" onClick={close} disabled={busy}>Отмена</button>
          <button className="button primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Сохранить категорию'}</button>
        </div>
      </form>
    </Dialog>
  )
}

export default function Categories({ announce }) {
  const [version, setVersion] = useState(0)
  const [state, setState] = useState({ loading: true, rows: [], error: '' })
  const [modal, setModal] = useState(null)
  useEffect(() => {
    const controller = new AbortController()
    setState(previous => ({ ...previous, loading: true, error: '' }))
    api('/categories', { signal: controller.signal }).then(({ data }) => setState({ loading: false, rows: data, error: '' }))
      .catch(error => {
        if (error.name !== 'AbortError') setState({ loading: false, rows: [], error: error.message })
      })
    return () => controller.abort()
  }, [version])

  function saved(message) {
    setModal(null)
    setVersion(previous => previous + 1)
    announce(message)
  }
  return (
    <>
      <header className="page-heading"><div><h1>Категории</h1><p>Общий справочник для всех пользователей</p></div><button className="button primary" onClick={() => setModal({ kind: 'form' })}><Plus size={19} aria-hidden="true" />Новая категория</button></header>
      <section className="task-panel" aria-label="Список категорий">
        {state.loading ? <div className="empty" role="status"><span className="loader" />Загрузка категорий…</div> :
          state.error ? <div className="empty"><Message error={state.error} /><button className="button secondary" onClick={() => setVersion(previous => previous + 1)}>Повторить</button></div> :
            state.rows.length ? <ul className="category-list">{state.rows.map(category => <li key={category.id}>
              <CategoryBadge name={category.name} color={category.color} />
              <div className="row-actions">
                <button className="icon-button" aria-label={'Изменить: ' + category.name} onClick={() => setModal({ kind: 'form', category })}><Pencil size={17} aria-hidden="true" /></button>
                <button className="icon-button danger-ink" aria-label={'Удалить: ' + category.name} onClick={() => setModal({ kind: 'remove', category })}><Trash2 size={17} aria-hidden="true" /></button>
              </div></li>)}</ul> : <div className="empty"><FolderOpen size={29} aria-hidden="true" /><strong>Категорий пока нет</strong></div>}
      </section>
      {modal?.kind === 'form' && <CategoryForm category={modal.category} close={() => setModal(null)} saved={saved} />}
      {modal?.kind === 'remove' && <RemoveDialog title="Удалить категорию?" name={modal.category.name} resource={'/categories/' + modal.category.id} close={() => setModal(null)} saved={() => saved('Категория удалена.')} />}
    </>
  )
}
