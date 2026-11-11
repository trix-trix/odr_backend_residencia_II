import { MessageCircle } from 'lucide-react'
import type { Ticket } from '../../features/tickets/ticket-types'
import { initials } from '../../lib/utils'

function ConversationList({ tickets, openChat }: {
  tickets: Ticket[]
  openChat: (ticket: Ticket) => void
}) {
  return (
    <div className="conversation-list">
      {tickets.map((ticket, index) => {
        const latest = ticket.mensagens.at(-1)
        return <button key={ticket.id} onClick={() => openChat(ticket)}>
          <span className={`avatar avatar-${index % 5}`}>{initials(ticket.cliente)}</span>
          <div><strong>{ticket.cliente}</strong><small>{latest?.text ?? ticket.assunto}</small></div>
          <time>{latest?.time ?? ticket.data}</time>
        </button>
      })}
      {!tickets.length && <div className="empty-state"><MessageCircle size={24} /><strong>Nenhuma conversa encontrada</strong><span>Experimente outra busca.</span></div>}
    </div>
  )
}

export default ConversationList
