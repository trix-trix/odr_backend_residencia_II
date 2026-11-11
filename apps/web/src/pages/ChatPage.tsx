import { useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { ArrowLeft, CircleUserRound, MessageCircle, Paperclip, Send } from 'lucide-react'
import Message from '../components/conversations/Message'
import { initials } from '../lib/utils'
import type { Ticket } from '../features/tickets/ticket-types'

type ChatPageProps = {
  ticket: Ticket
  back: () => void
  openTicket: () => void
  sendMessage: (text: string, attachmentName?: string) => void
}

function ChatPage({ ticket, back, openTicket, sendMessage }: ChatPageProps) {
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const attachmentInput = useRef<HTMLInputElement>(null)

  function send() {
    if (!text.trim() && !file) return
    sendMessage(text.trim() || `Arquivo selecionado: ${file?.name}`, file?.name)
    setText('')
    setFile(null)
    if (attachmentInput.current) attachmentInput.current.value = ''
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      send()
    }
  }

  return (
    <div className="chat-page">
      <button className="back-button" onClick={back}><ArrowLeft size={17} /> Todas as conversas</button>
      <article className="panel chat-window">
        <header><span className="avatar">{initials(ticket.cliente)}</span><div><strong>{ticket.cliente}</strong><small>Conversa· #{ticket.id}</small></div><button onClick={openTicket}><CircleUserRound size={19} /><span>Ver atendimento</span></button></header>
        <div className="messages" role="log" aria-label={`Mensagens da conversa com ${ticket.cliente}`} aria-live="polite">
          <div className="day-divider"><span>Histórico</span></div>
          {ticket.mensagens.length
            ? ticket.mensagens.map((message) => <Message key={message.id} message={message} />)
            : <div className="empty-state"><MessageCircle size={24} /><strong>A conversa ainda não tem mensagens</strong><span>Adicione uma mensagem.</span></div>}
        </div>
        <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); send() }}>
          <input ref={attachmentInput} type="file" className="sr-only" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <button type="button" className="attach-button" aria-label="Selecionar arquivo local" title="Selecionar arquivo local" onClick={() => attachmentInput.current?.click()}><Paperclip size={19} /></button>
          <label className="sr-only" htmlFor="chat-message">Mensagem</label>
          <input id="chat-message" value={text} onChange={(event) => setText(event.target.value)} onKeyDown={onKeyDown} placeholder="Digite sua mensagem..." />
          <button type="submit" className="send-button" aria-label="Adicionar mensagem" disabled={!text.trim() && !file}><Send size={18} /></button>
          {file && <span className="composer-file">Selecionado: {file.name} · local</span>}
        </form>
        <p className="chat-demo-note">O envio atualiza somente esta demonstração; não envia mensagens nem arquivos ao cliente.</p>
      </article>
    </div>
  )
}

export default ChatPage
