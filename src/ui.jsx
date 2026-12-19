import { useEffect, useId, useRef } from 'react'
import { CircleAlert, X } from 'lucide-react'
import { STATUSES } from '../shared/validation.js'

export function Field({ label, error, children }) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': error ? id + '-error' : undefined })}
      {error && <span className="field-error" id={id + '-error'}>{error}</span>}
    </div>
  )
}

export function Message({ error, className = '' }) {
  return error ? <div className={'message error ' + className} role="alert"><CircleAlert size={18} aria-hidden="true" />{error}</div> : null
}

export function Dialog({ title, children, onClose, busy = false }) {
  const dialog = useRef(null)
  const id = useId()
  useEffect(() => {
    const node = dialog.current
    const opener = document.activeElement
    node.showModal()
    node.querySelector('[data-autofocus]')?.focus()
    return () => {
      if (node.open) node.close()
      if (opener?.isConnected) opener.focus()
    }
  }, [])
  return (
    <dialog ref={dialog} aria-labelledby={id} onCancel={event => {
      event.preventDefault()
      if (!busy) onClose()
    }}>
      <div className="dialog-heading">
        <h2 id={id}>{title}</h2>
        <button type="button" className="icon-button" aria-label="Закрыть" onClick={onClose} disabled={busy}><X size={20} aria-hidden="true" /></button>
      </div>
      {children}
    </dialog>
  )
}

export function CategoryBadge({ name, color }) {
  return <span className={'category-tag ' + color}><i aria-hidden="true" />{name}</span>
}

export function StatusBadge({ status }) {
  return <span className={'status-tag ' + status}><i aria-hidden="true" />{STATUSES[status]}</span>
}
