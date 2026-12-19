import { useEffect, useState } from 'react'
import { CheckCircle2, ClipboardList, Folder, LogOut, Settings2, X } from 'lucide-react'
import { Account, Brand, Settings } from './Account.jsx'
import { api } from './api.js'
import Categories from './Categories.jsx'
import Tasks from './Tasks.jsx'
import { Message } from './ui.jsx'

const nav = [
  ['/', 'Задачи', ClipboardList],
  ['/categories', 'Категории', Folder],
  ['/settings', 'Настройки', Settings2],
]

function Shell({ user, announce, signedOut, notice }) {
  const [path, setPath] = useState(location.pathname)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const current = () => setPath(location.pathname)
    window.addEventListener('popstate', current)
    return () => window.removeEventListener('popstate', current)
  }, [])
  const admin = user.role === 'admin'
  const route = path === '/categories' && admin ? path : path === '/settings' ? path : '/'
  function navigate(event, destination) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return
    event.preventDefault()
    if (destination === route) return
    history.pushState(null, '', destination)
    setPath(destination)
    announce('')
  }
  async function logout() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api('/auth/logout', { method: 'POST', body: {} })
      signedOut()
    } catch (problem) {
      if (problem.code !== 'AUTH_REQUIRED') setError(problem.message)
    } finally { setBusy(false) }
  }
  return (
    <div className="workspace">
      <aside className="sidebar">
        <Brand />
        <nav aria-label="Главное меню">
          {nav.filter(([url]) => url !== '/categories' || admin).map(([url, label, Icon]) => (
            <a key={url} href={url} aria-current={route === url ? 'page' : undefined} onClick={event => navigate(event, url)}><Icon size={20} aria-hidden="true" />{label}</a>
          ))}
        </nav>
        <div className="profile">
          <div className="avatar" aria-hidden="true">{Array.from(user.name)[0].toLocaleUpperCase('ru')}</div>
          <div className="profile-name"><strong>{user.name}</strong><span>{admin ? 'Администратор' : 'Пользователь'}</span></div>
          <button type="button" className="icon-button" aria-label="Выйти" onClick={logout} disabled={busy}><LogOut size={18} aria-hidden="true" /></button>
        </div>
      </aside>
      <main className="workspace-main">
        <Message error={error} />
        {route === '/categories' ? <Categories announce={announce} /> : route === '/settings' ?
          <Settings user={user} announce={announce} /> : <Tasks user={user} announce={announce} />}
      </main>
      {notice && <div className="toast"><span role="status"><CheckCircle2 size={20} aria-hidden="true" />{notice}</span><button className="icon-button" aria-label="Скрыть уведомление" onClick={() => announce('')}><X size={18} aria-hidden="true" /></button></div>}
    </div>
  )
}

export default function App() {
  const [user, setUser] = useState(undefined)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [version, setVersion] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    function expired() { setUser(null); setNotice('') }
    window.addEventListener('session-ended', expired)
    api('/auth/me', { signal: controller.signal }).then(({ data }) => setUser(data)).catch(problem => {
      if (problem.name !== 'AbortError' && problem.code !== 'AUTH_REQUIRED') setError(problem.message)
    })
    return () => {
      controller.abort()
      window.removeEventListener('session-ended', expired)
    }
  }, [version])
  if (error) return <main className="boot"><Message error={error} /><button className="button secondary" onClick={() => { setError(''); setVersion(previous => previous + 1) }}>Повторить</button></main>
  if (user === undefined) return <main className="boot" role="status"><span className="loader" />Загрузка…</main>
  return user ? <Shell user={user} notice={notice} announce={setNotice} signedOut={() => { setUser(null); setNotice('') }} /> :
    <Account signedIn={account => { history.replaceState(null, '', '/'); setUser(account) }} />
}
