import { useState } from 'react'
import { Activity, ArrowRight, KeyRound } from 'lucide-react'
import { validateAccount, validatePasswordChange } from '../shared/validation.js'
import { api } from './api.js'
import { Field, Message } from './ui.jsx'

export function Brand() {
  return <div className="brand"><span className="brand-mark"><Activity size={21} strokeWidth={2.2} aria-hidden="true" /></span><span>Ритм</span></div>
}

export function Account({ signedIn }) {
  const [registration, setRegistration] = useState(false)
  const [input, setInput] = useState({ name: '', email: '', password: '' })
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const change = key => event => {
    setInput(previous => ({ ...previous, [key]: event.target.value }))
    setErrors(previous => ({ ...previous, [key]: '' }))
  }
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const { data, errors: invalid } = validateAccount(input, registration)
    setErrors(invalid)
    setMessage('')
    if (Object.keys(invalid).length) return
    setBusy(true)
    try {
      const result = await api('/auth/' + (registration ? 'register' : 'login'), { method: 'POST', body: data })
      signedIn(result.data)
    } catch (error) {
      setMessage(error.message)
      setErrors(error.fields || {})
    } finally { setBusy(false) }
  }
  return (
    <main className="auth-page">
      <section className="auth-panel">
        <Brand />
        <div className="auth-intro">
          <h1>{registration ? 'Создайте аккаунт' : 'Войдите в Ритм'}</h1>
          <p>Планируйте задачи, сроки и приоритеты в одном месте.</p>
        </div>
        <form onSubmit={submit} noValidate className="form-grid">
          {registration && <Field label="Имя" error={errors.name}>{a => <input {...a} required maxLength={60} value={input.name} onChange={change('name')} autoComplete="name" />}</Field>}
          <Field label="Email" error={errors.email}>{a => <input {...a} type="email" required maxLength={254} value={input.email} onChange={change('email')} autoComplete="email" />}</Field>
          <Field label="Пароль" error={errors.password}>{a => <input {...a} type="password" required value={input.password} onChange={change('password')} autoComplete={registration ? 'new-password' : 'current-password'} />}</Field>
          <Message error={message} />
          <button type="submit" className="button primary" disabled={busy}>{busy ? 'Подождите…' : registration ? 'Зарегистрироваться' : 'Войти'}<ArrowRight size={18} aria-hidden="true" /></button>
        </form>
        <button type="button" className="plain-button" disabled={busy} onClick={() => {
          setRegistration(!registration)
          setInput(previous => ({ ...previous, password: '' }))
          setErrors({})
          setMessage('')
        }}>{registration ? 'У меня уже есть аккаунт' : 'Создать аккаунт'}</button>
      </section>
      <aside className="auth-side" aria-hidden="true">
        <div className="auth-rings"><Activity size={99} strokeWidth={1.3} /></div>
      </aside>
    </main>
  )
}

export function Settings({ user, announce }) {
  const [input, setInput] = useState({ currentPassword: '', password: '' })
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  function change(key) {
    return event => {
      setInput(previous => ({ ...previous, [key]: event.target.value }))
      setErrors(previous => ({ ...previous, [key]: '' }))
    }
  }
  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const { data, errors: invalid } = validatePasswordChange(input)
    setErrors(invalid)
    setMessage('')
    if (Object.keys(invalid).length) return
    setBusy(true)
    try {
      await api('/auth/password', { method: 'PUT', body: data })
      setInput({ currentPassword: '', password: '' })
      announce('Пароль изменён.')
    } catch (error) {
      setMessage(error.message)
      setErrors(error.fields || {})
    } finally { setBusy(false) }
  }
  return (
    <>
      <header className="page-heading"><div><h1>Настройки</h1><p>{user.name} · {user.email}</p></div></header>
      <section className="settings-card">
        <h2><KeyRound size={20} aria-hidden="true" /> Смена пароля</h2>
        <form className="form-grid" onSubmit={submit} noValidate>
          <Field label="Текущий пароль" error={errors.currentPassword}>{a => <input {...a} type="password" autoComplete="current-password" required value={input.currentPassword} onChange={change('currentPassword')} />}</Field>
          <Field label="Новый пароль" error={errors.password}>{a => <input {...a} type="password" autoComplete="new-password" required value={input.password} onChange={change('password')} />}</Field>
          <Message error={message} />
          <button className="button primary" disabled={busy}>{busy ? 'Сохраняем…' : 'Сменить пароль'}</button>
        </form>
      </section>
    </>
  )
}
