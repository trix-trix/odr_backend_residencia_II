import { useRef, useState } from 'react'
import { ArrowLeft, FileText, MessageCircle, Paperclip } from 'lucide-react'
import Status from '../components/tickets/Status'
import TicketTimeline from '../components/tickets/TicketTimeline'
import { ticketStatuses } from '../data/demo-data'
import { initials } from '../lib/utils'
import type { Ticket, TicketStatus } from '../features/tickets/ticket-types'

type TicketDetailPageProps = {
  ticket: Ticket
  back: () => void
  respond: () => void
  updateStatus: (status: TicketStatus) => void
  notify: (message: string) => void
  openChat: () => void
}

function TicketDetailPage({ ticket, back, respond, updateStatus, notify, openChat }: TicketDetailPageProps) {
  const attachmentInput = useRef<HTMLInputElement>(null)
  const [localAttachment, setLocalAttachment] = useState<string | null>(null)

  return (
    <>
      <button className="back-button" onClick={back}><ArrowLeft size={17} /> Voltar para atendimentos</button>
      <div className="page-heading compact">
        <div><span className="eyebrow blue">ATENDIMENTO #{ticket.id}</span><h1>{ticket.assunto}</h1><p>Aberto em {ticket.data} · demonstração local</p></div>
        <div className="heading-actions"><Status value={ticket.status} /><button className="primary-button" onClick={respond}><MessageCircle size={17} /> Responder</button></div>
      </div>
      <div className="detail-grid">
        <section className="panel detail-main">
          <div className="section-title"><span><FileText size={19} /></span><div><h2>Detalhes do caso</h2><p>Informações do cliente</p></div></div>
          <div className="info-grid"><div><small>Cliente</small><strong>{ticket.cliente}</strong></div><div><small>Canal de atendimento</small><strong>{ticket.canal}</strong></div></div>
          <div className="description"><small>Descrição</small><p>{ticket.descricao}</p></div>
          {ticket.anexo ? (
            <div className="attachment"><span><FileText size={18} /></span><div><strong>{ticket.anexo.name}</strong><small>{ticket.anexo.size} · {ticket.anexo.type} · demonstrativo</small></div><button onClick={() => notify('O conteúdo dos anexos estará disponível após a integração com o armazenamento.')}>Visualizar</button></div>
          ) : <div className="attachment-empty">Este registro não tem anexo demonstrativo.</div>}
          {localAttachment && <p className="local-file-note" role="status">Arquivo selecionado neste dispositivo: {localAttachment}. Ele não foi enviado.</p>}
          <input ref={attachmentInput} type="file" className="sr-only" onChange={(event) => setLocalAttachment(event.target.files?.[0]?.name ?? null)} />
          <button className="text-action" onClick={() => attachmentInput.current?.click()}><Paperclip size={15} /> Selecionar arquivo local</button>
          <TicketTimeline events={ticket.eventos} />
        </section>
        <aside className="detail-side">
          <article className="panel">
            <h2>Dados do cliente</h2>
            <div className="client-card"><span>{initials(ticket.cliente)}</span><div><strong>{ticket.cliente}</strong><small>{ticket.email}</small></div></div>
            <dl><div><dt>Telefone</dt><dd>{ticket.telefone}</dd></div><div><dt>Documento</dt><dd>{ticket.documento}</dd></div></dl>
            <button className="text-action" onClick={openChat}><MessageCircle size={15} /> Abrir conversa deste atendimento</button>
          </article>
          <article className="panel status-card">
            <h2>Atualizar andamento</h2>
            <p>A alteração será aplicada apenas aos dados desta demonstração.</p>
            <label htmlFor="ticket-status" className="sr-only">Status do atendimento</label>
            <select id="ticket-status" value={ticket.status} onChange={(event) => updateStatus(event.target.value as TicketStatus)}>{ticketStatuses.map((item) => <option key={item}>{item}</option>)}</select>
            <p className="local-file-note" role="status">Status atual: {ticket.status}</p>
          </article>
        </aside>
      </div>
    </>
  )
}

export default TicketDetailPage
