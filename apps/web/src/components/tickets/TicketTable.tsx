import { ArrowRight, Search } from 'lucide-react'
import type { Ticket } from '../../features/tickets/ticket-types'
import Status from './Status'

function TicketTable({ rows, onOpen, responsive = false }: {
  rows: Ticket[]
  onOpen: (ticket: Ticket) => void
  responsive?: boolean
}) {
  return (
    <div className={`table-wrap${responsive ? ' responsive-ticket-table' : ''}`} role="region" aria-label="Tabela de atendimentos" tabIndex={0}>
      <table>
        <thead><tr><th scope="col">Protocolo</th><th scope="col">Assunto</th><th scope="col">Cliente</th><th scope="col">Status</th><th scope="col">Data</th><th scope="col"><span className="sr-only">Ação</span></th></tr></thead>
        <tbody>{rows.map((ticket) => (
          <tr key={ticket.id}>
            <td><button className="table-open" aria-label={`Abrir atendimento ${ticket.id}: ${ticket.assunto}`} onClick={() => onOpen(ticket)}>#{ticket.id}</button></td>
            <td>{ticket.assunto}</td>
            <td>{ticket.cliente}</td>
            <td><Status value={ticket.status} /></td>
            <td>{ticket.data}</td>
            <td><button className="row-open" aria-label={`Ver detalhes do atendimento ${ticket.id}`} onClick={() => onOpen(ticket)}><ArrowRight size={16} /></button></td>
          </tr>
        ))}</tbody>
      </table>
      {responsive && <div className="mobile-ticket-list">
        {rows.map((ticket) => (
          <button key={ticket.id} className="mobile-ticket-card" onClick={() => onOpen(ticket)} aria-label={`Abrir atendimento ${ticket.id}: ${ticket.assunto}`}>
            <span className="mobile-ticket-card-head"><strong>#{ticket.id}</strong><ArrowRight size={16} aria-hidden="true" /></span>
            <strong className="mobile-ticket-subject">{ticket.assunto}</strong>
            <span className="mobile-ticket-meta">
              <span><small>Cliente</small><strong>{ticket.cliente}</strong></span>
              <span><small>Status</small><Status value={ticket.status} /></span>
              <span><small>Data</small><strong>{ticket.data}</strong></span>
            </span>
          </button>
        ))}
      </div>}
      {!rows.length && <div className="empty-state"><Search size={26} /><strong>Nenhum atendimento encontrado</strong><span>Tente alterar os termos da busca ou o status selecionado.</span></div>}
    </div>
  )
}

export default TicketTable
