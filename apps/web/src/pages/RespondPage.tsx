import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, Paperclip, Send } from 'lucide-react'
import { initials } from '../lib/utils'
import type { Ticket } from '../features/tickets/ticket-types'

type RespondPageProps = {
  ticket: Ticket
  back: () => void
  success: (message: string, attachmentName?: string) => void
}

function RespondPage({ ticket, back, success }: RespondPageProps) {
  const [message, setMessage] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const attachmentInput = useRef<HTMLInputElement>(null)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = message.trim()
    if (!trimmed) return
    success(trimmed, file?.name)
  }

  return (
    <div className="form-page">
      <button className="back-button" onClick={back}><ArrowLeft size={17} /> Voltar ao atendimento</button>
      <div className="page-heading compact"><div><span className="eyebrow blue">RESPOSTA AO CLIENTE</span><h1>Responder atendimento #{ticket.id}</h1><p>Esta resposta será adicionada somente à conversa demonstrativa local.</p></div></div>
      <form className="panel reply-card" onSubmit={submit}>
        <div className="reply-recipient"><span>{initials(ticket.cliente)}</span><div><small>Respondendo para</small><strong>{ticket.cliente}</strong><p>{ticket.assunto}</p></div></div>
        <label htmlFor="reply-message">Sua resposta<textarea id="reply-message" value={message} maxLength={500} onChange={(event) => setMessage(event.target.value)} placeholder="Digite sua mensagem..." required /></label>
        <div className="textarea-meta"><div><input ref={attachmentInput} type="file" className="sr-only" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /><button type="button" onClick={() => attachmentInput.current?.click()}><Paperclip size={16} /> Selecionar arquivo</button>{file && <span className="selected-file">{file.name} · não enviado</span>}</div><span>{message.length}/500</span></div>
        <p className="form-hint">Mensagens e arquivos não são enviados ao cliente real nesta demonstração.</p>
        <div className="form-actions"><button type="button" className="ghost-button" onClick={back}>Cancelar</button><button className="primary-button" type="submit" disabled={!message.trim()}>Adicionar à demonstração <Send size={16} /></button></div>
      </form>
    </div>
  )
}

export default RespondPage
