import { ArrowRight, CheckCircle2, Clock3, Headphones } from 'lucide-react'
import ConversationList from '../components/conversations/ConversationList'
import Metric from '../components/common/Metric'
import TicketTable from '../components/tickets/TicketTable'
import type { Screen } from '../features/navigation/navigation-types'
import type { Ticket } from '../features/tickets/ticket-types'

type DashboardPageProps = {
  tickets: Ticket[]
  search: string
  name: string
  setScreen: (screen: Screen) => void
  openTicket: (ticket: Ticket) => void
  openChat: (ticket: Ticket) => void
}

function DashboardPage({ tickets, search, name, setScreen, openTicket, openChat }: DashboardPageProps) {
  const query = search.trim().toLowerCase()
  const visible = tickets.filter((ticket) => !query || `${ticket.id} ${ticket.assunto} ${ticket.cliente}`.toLowerCase().includes(query))
  const openCount = tickets.filter((ticket) => ticket.status !== 'Encerrado').length
  const mediationCount = tickets.filter((ticket) => ticket.status === 'Em mediação').length
  const closedCount = tickets.filter((ticket) => ticket.status === 'Encerrado').length

  return (
    <>
      <div className="page-heading">
        <div><span className="eyebrow blue">VISÃO GERAL</span><h1>Olá, {name.split(' ')[0]}!</h1><p>Acompanhe seus atendimentos e conversas em um só lugar.</p></div>
        <button className="primary-button" onClick={() => setScreen('atendimentos')}>Ver atendimentos <ArrowRight size={17} /></button>
      </div>
      <section className="metrics-grid" aria-label="Resumo demonstrativo">
        <Metric icon={Headphones} label="Atendimentos em aberto" value={String(openCount)} tone="blue" detail="Dados desta demonstração" />
        <Metric icon={Clock3} label="Em mediação" value={String(mediationCount)} tone="purple" detail="Dados desta demonstração" />
        <Metric icon={CheckCircle2} label="Encerrados" value={String(closedCount)} tone="green" detail="Dados desta demonstração" />
      </section>
      <section className="dashboard-grid">
        <article className="panel">
          <div className="panel-head"><div><h2>Meus atendimentos</h2><p>Registros atualizados localmente</p></div><button onClick={() => setScreen('atendimentos')}>Ver todos <ArrowRight size={15} /></button></div>
          <TicketTable rows={visible.slice(0, 5)} onOpen={openTicket} responsive />
        </article>
        <article className="panel conversations-panel">
          <div className="panel-head"><div><h2>Conversas recentes</h2><p>Mensagens</p></div><button onClick={() => setScreen('conversas')}>Ver todas</button></div>
          <ConversationList tickets={visible.slice(0, 5)} openChat={openChat} />
        </article>
      </section>
    </>
  )
}

export default DashboardPage
