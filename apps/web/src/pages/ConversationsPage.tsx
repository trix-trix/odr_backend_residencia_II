import { Search } from 'lucide-react'
import ConversationList from '../components/conversations/ConversationList'
import type { Ticket } from '../features/tickets/ticket-types'

type ConversationsPageProps = {
  tickets: Ticket[]
  search: string
  onSearch: (query: string) => void
  openChat: (ticket: Ticket) => void
}

function ConversationsPage({ tickets, search, onSearch, openChat }: ConversationsPageProps) {
  const query = search.trim().toLowerCase()
  const filtered = tickets.filter((ticket) => `${ticket.cliente} ${ticket.assunto} ${ticket.id}`.toLowerCase().includes(query))

  return (
    <>
      <div className="page-heading"><div><span className="eyebrow blue">MENSAGENS</span><h1>Conversas</h1><p>Conversas vinculadas aos atendimentos.</p></div></div>
      <article className="panel chats-card">
        <label className="search-input"><Search size={17} /><span className="sr-only">Buscar conversa</span><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Buscar conversa..." /></label>
        <ConversationList tickets={filtered} openChat={openChat} />
      </article>
    </>
  )
}

export default ConversationsPage
