import { useMemo, useState } from 'react'
import { FileText, Search, SlidersHorizontal } from 'lucide-react'
import TicketTable from '../components/tickets/TicketTable'
import { ticketStatuses } from '../data/demo-data'
import type { Ticket } from '../features/tickets/ticket-types'

type TicketsPageProps = {
  tickets: Ticket[]
  search: string
  onSearch: (query: string) => void
  openTicket: (ticket: Ticket) => void
  createTicket: () => void
}

function TicketsPage({ tickets, search, onSearch, openTicket, createTicket }: TicketsPageProps) {
  const [status, setStatus] = useState('Todos')
  const query = search.trim().toLowerCase()
  const filtered = useMemo(() => tickets.filter((ticket) =>
    (status === 'Todos' || ticket.status === status) &&
    `${ticket.id} ${ticket.assunto} ${ticket.cliente}`.toLowerCase().includes(query),
  ), [query, status, tickets])

  return (
    <>
      <div className="page-heading"><div><span className="eyebrow blue">ATENDIMENTOS</span><h1>Meus atendimentos</h1><p>Consulte, filtre e acompanhe os casos.</p></div><button className="primary-button" onClick={createTicket}><FileText size={17} /> Novo atendimento</button></div>
      <article className="panel tickets-panel">
        <div className="filters">
          <label className="search-input"><Search size={17} /><span className="sr-only">Buscar por protocolo, assunto ou cliente</span><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Buscar por protocolo, assunto ou cliente..." /></label>
          <label className="select-wrap"><SlidersHorizontal size={16} /><span className="sr-only">Filtrar por status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option>Todos</option>{ticketStatuses.map((item) => <option key={item}>{item}</option>)}</select></label>
        </div>
        <div className="table-summary"><strong>{filtered.length} atendimentos</strong><span>Dados fictícios · alterações ficam nesta sessão</span></div>
        <TicketTable rows={filtered} onOpen={openTicket} responsive />
      </article>
    </>
  )
}

export default TicketsPage
