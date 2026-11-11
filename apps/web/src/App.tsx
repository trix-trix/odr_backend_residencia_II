import { useRef, useState } from 'react'
import AppShell from './layouts/AppShell'
import DashboardPage from './pages/DashboardPage'
import ChatPage from './pages/ChatPage'
import ConversationsPage from './pages/ConversationsPage'
import LoginPage from './pages/LoginPage'
import NewTicketPage from './pages/NewTicketPage'
import ProfilePage from './pages/ProfilePage'
import RespondPage from './pages/RespondPage'
import TicketDetailPage from './pages/TicketDetailPage'
import TicketsPage from './pages/TicketsPage'
import {
  initialProfile,
  initialTickets,
} from './data/demo-data'
import { formatDate, formatDateTime, formatTime } from './lib/formatters'
import { nextTicketId } from './features/tickets/ticket-utils'
import type {
  ChatMessage,
  Ticket,
  TicketEvent,
  TicketStatus,
} from './features/tickets/ticket-types'
import type { Screen } from './features/navigation/navigation-types'

const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

function App() {
  const [logged, setLogged] = useState(false)
  const [screen, setScreen] = useState<Screen>('inicio')
  const [tickets, setTickets] = useState(initialTickets)
  const [selectedTicketId, setSelectedTicketId] = useState(initialTickets[0].id)
  const [globalSearch, setGlobalSearch] = useState('')
  const [toast, setToast] = useState('')
  const [profile, setProfile] = useState(initialProfile)
  const toastTimer = useRef<number | undefined>(undefined)
  const selectedTicket = tickets.find((ticket) => ticket.id === selectedTicketId) ?? tickets[0]
  const completedCount = tickets.filter((ticket) => ticket.status === 'Encerrado').length

  function notify(message: string) {
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 3200)
  }

  function openTicket(ticket: Ticket) {
    setSelectedTicketId(ticket.id)
    setScreen('detalhe')
  }

  function updateTicket(ticketId: string, update: (ticket: Ticket) => Ticket) {
    setTickets((current) => current.map((ticket) => ticket.id === ticketId ? update(ticket) : ticket))
  }

  function updateStatus(status: TicketStatus) {
    updateTicket(selectedTicket.id, (ticket) => {
      if (ticket.status === status) return ticket
      const event: TicketEvent = {
        id: makeId(),
        title: `Status alterado para ${status}`,
        date: formatDateTime(new Date()),
      }
      return { ...ticket, status, eventos: [...ticket.eventos, event] }
    })
  }

  function addReply(message: string, attachmentName?: string) {
    recordMessage(selectedTicket.id, message, attachmentName, 'Resposta adicionada')
    setScreen('detalhe')
    notify('Resposta adicionada à conversa local.')
  }

  function sendMessage(text: string, attachmentName?: string) {
    recordMessage(selectedTicket.id, text, attachmentName, 'Mensagem enviada na conversa local')
  }

  function recordMessage(ticketId: string, text: string, attachmentName: string | undefined, eventTitle: string) {
    const message: ChatMessage = {
      id: makeId(),
      author: 'staff',
      text,
      time: formatTime(new Date()),
      ...(attachmentName ? { attachmentName } : {}),
    }
    const event: TicketEvent = {
      id: makeId(),
      title: eventTitle,
      date: formatDateTime(new Date()),
    }
    updateTicket(ticketId, (ticket) => ({ ...ticket, mensagens: [...ticket.mensagens, message], eventos: [...ticket.eventos, event] }))
  }

  function createTicket(values: Pick<Ticket, 'assunto' | 'cliente' | 'descricao' | 'prioridade'>) {
    const id = nextTicketId(tickets)
    const ticket: Ticket = {
      ...values, id, email: 'cliente.demonstracao@email.com', telefone: 'Não informado',
      documento: 'Não informado',
      status: 'Em andamento',
      data: formatDate(new Date()),
      canal: 'Demonstração local', anexo: null,
      eventos: [{ id: makeId(), title: 'Registro criado', date: formatDateTime(new Date()) }],
      mensagens: [],
    }
    setTickets((current) => [ticket, ...current])
    setSelectedTicketId(id)
    setScreen('detalhe')
    notify('Registro criado.')
  }

  if (!logged) return <LoginPage onLogin={() => setLogged(true)} />

  const titles: Record<Screen, string> = {
    inicio: 'Início', atendimentos: 'Atendimentos', detalhe: 'Detalhes do atendimento',
    novo: 'Novo atendimento', responder: 'Responder', conversas: 'Conversas', chat: 'Conversa', perfil: 'Perfil',
  }

  return (
    <AppShell screen={screen} setScreen={setScreen} title={titles[screen]} name={profile.name} search={globalSearch} onSearch={setGlobalSearch} onSearchSubmit={() => setScreen('atendimentos')} onLogout={() => { setLogged(false); setScreen('inicio') }} toast={toast} onDismissToast={() => setToast('')}>
          {screen === 'inicio' && <DashboardPage tickets={tickets} search={globalSearch} name={profile.name} setScreen={setScreen} openTicket={openTicket} openChat={(ticket) => { setSelectedTicketId(ticket.id); setScreen('chat') }} />}
          {screen === 'atendimentos' && <TicketsPage tickets={tickets} search={globalSearch} onSearch={setGlobalSearch} openTicket={openTicket} createTicket={() => setScreen('novo')} />}
          {screen === 'novo' && <NewTicketPage back={() => setScreen('atendimentos')} create={createTicket} />}
          {screen === 'detalhe' && <TicketDetailPage ticket={selectedTicket} back={() => setScreen('atendimentos')} respond={() => setScreen('responder')} updateStatus={updateStatus} notify={notify} openChat={() => setScreen('chat')} />}
          {screen === 'responder' && <RespondPage ticket={selectedTicket} back={() => setScreen('detalhe')} success={addReply} />}
          {screen === 'conversas' && <ConversationsPage tickets={tickets} search={globalSearch} onSearch={setGlobalSearch} openChat={(ticket) => { setSelectedTicketId(ticket.id); setScreen('chat') }} />}
          {screen === 'chat' && <ChatPage ticket={selectedTicket} back={() => setScreen('conversas')} openTicket={() => setScreen('detalhe')} sendMessage={sendMessage} />}
          {screen === 'perfil' && <ProfilePage profile={profile} completedCount={completedCount} save={setProfile} />}
    </AppShell>
  )
}

export default App
