import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleUserRound,
  Clock3,
  FileText,
  Headphones,
  Home,
  LogOut,
  Menu,
  MessageCircle,
  Paperclip,
  Search,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  X,
} from 'lucide-react'

type Screen = 'inicio' | 'atendimentos' | 'detalhe' | 'responder' | 'conversas' | 'chat' | 'perfil'
type Ticket = {
  id: string
  assunto: string
  cliente: string
  status: 'Em andamento' | 'Em mediação' | 'Aguardando' | 'Encerrado'
  data: string
  prioridade: 'Alta' | 'Média' | 'Normal'
}

const tickets: Ticket[] = [
  { id: '12548', assunto: 'Produto com defeito', cliente: 'João Santos', status: 'Em andamento', data: '12/04/2025', prioridade: 'Alta' },
  { id: '12547', assunto: 'Cobrança indevida', cliente: 'Ana Costa', status: 'Aguardando', data: '11/04/2025', prioridade: 'Média' },
  { id: '12546', assunto: 'Entrega atrasada', cliente: 'Carlos Lima', status: 'Em mediação', data: '10/04/2025', prioridade: 'Alta' },
  { id: '12545', assunto: 'Produto danificado', cliente: 'Fernanda Rocha', status: 'Encerrado', data: '08/04/2025', prioridade: 'Normal' },
  { id: '12544', assunto: 'Cancelamento', cliente: 'Bruno Alves', status: 'Em andamento', data: '07/04/2025', prioridade: 'Média' },
  { id: '12543', assunto: 'Cobrança duplicada', cliente: 'Juliana Martins', status: 'Em andamento', data: '05/04/2025', prioridade: 'Normal' },
]

const initials = (name: string) => name.split(' ').map((part) => part[0]).slice(0, 2).join('')

function Status({ value }: { value: Ticket['status'] }) {
  return <span className={`status status-${value.toLowerCase().replace(' ', '-').replace('ç', 'c')}`}><i />{value}</span>
}

function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className={`logo ${light ? 'logo-light' : ''}`}>
      <span className="logo-mark"><span /></span>
      <strong>ODR</strong>
    </div>
  )
}

function Login({ onLogin }: { onLogin: () => void }) {
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')

  function submit(e: FormEvent) {
    e.preventDefault()
    const form = new FormData(e.currentTarget as HTMLFormElement)
    if (!form.get('email') || !form.get('senha')) {
      setError('Preencha o e-mail e a senha para continuar.')
      return
    }
    onLogin()
  }

  return (
    <main className="login-page">
      <section className="login-brand">
        <Logo light />
        <div className="brand-copy">
          <span className="eyebrow">PLATAFORMA DE ATENDIMENTO</span>
          <h1>Gestão e resolução de conflitos de forma simples e segura.</h1>
          <p>Acesse o ambiente de atendimento para acompanhar e resolver seus casos.</p>
        </div>
        <div className="brand-orb brand-orb-one" />
        <div className="brand-orb brand-orb-two" />
      </section>
      <section className="login-form-wrap">
        <form className="login-card" onSubmit={submit}>
          <div className="mobile-logo"><Logo /></div>
          <span className="card-icon"><ShieldCheck size={22} /></span>
          <h2>Entrar</h2>
          <p>Acesse sua conta de funcionário</p>
          <label>
            E-mail
            <input name="email" type="email" placeholder="seu@email.com" defaultValue="nome@odr.gov.br" />
          </label>
          <label>
            Senha
            <div className="password-field">
              <input name="senha" type={showPassword ? 'text' : 'password'} placeholder="Digite sua senha" defaultValue="odr2025" />
              <button type="button" onClick={() => setShowPassword(!showPassword)}>{showPassword ? 'Ocultar' : 'Mostrar'}</button>
            </div>
          </label>
          <div className="form-meta">
            <label className="checkbox"><input type="checkbox" defaultChecked /> <span>Lembrar de mim</span></label>
            <button type="button" className="text-button">Esqueci minha senha</button>
          </div>
          {error && <p className="form-error">{error}</p>}
          <button className="primary-button wide" type="submit">Entrar <ArrowRight size={17} /></button>
          <div className="divider"><span>ou</span></div>
          <button className="gov-button" type="button" onClick={onLogin}><span>gov.br</span> Entrar com Gov.br</button>
          <p className="safe-note"><ShieldCheck size={14} /> Acesso seguro destinado a funcionários cadastrados</p>
        </form>
      </section>
    </main>
  )
}

function Sidebar({ screen, setScreen, open, setOpen, logout }: {
  screen: Screen
  setScreen: (s: Screen) => void
  open: boolean
  setOpen: (v: boolean) => void
  logout: () => void
}) {
  const nav = [
    { id: 'inicio' as Screen, label: 'Início', icon: Home },
    { id: 'atendimentos' as Screen, label: 'Meus atendimentos', icon: Headphones },
    { id: 'conversas' as Screen, label: 'Conversas', icon: MessageCircle, badge: '3' },
    { id: 'perfil' as Screen, label: 'Perfil', icon: UserRound },
  ]
  const active = screen === 'detalhe' || screen === 'responder' ? 'atendimentos' : screen === 'chat' ? 'conversas' : screen
  return (
    <>
      {open && <button className="sidebar-backdrop" onClick={() => setOpen(false)} aria-label="Fechar menu" />}
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-head"><Logo /><button onClick={() => setOpen(false)} className="mobile-close"><X size={20} /></button></div>
        <nav>
          <span className="nav-label">MENU PRINCIPAL</span>
          {nav.map((item) => (
            <button key={item.id} className={active === item.id ? 'active' : ''} onClick={() => { setScreen(item.id); setOpen(false) }}>
              <item.icon size={18} /><span>{item.label}</span>{item.badge && <b>{item.badge}</b>}
            </button>
          ))}
        </nav>
        <div className="support-box">
          <span><Headphones size={17} /></span>
          <strong>Precisa de ajuda?</strong>
          <small>Fale com o suporte interno.</small>
          <button>Entrar em contato</button>
        </div>
        <button className="logout-button" onClick={logout}><LogOut size={18} /> Sair</button>
      </aside>
    </>
  )
}

function Header({ title, onMenu }: { title: string; onMenu: () => void }) {
  return (
    <header className="topbar">
      <div className="header-title"><button className="menu-button" onClick={onMenu}><Menu size={21} /></button><span>{title}</span></div>
      <div className="header-search"><Search size={17} /><input placeholder="Buscar na plataforma..." /></div>
      <button className="icon-button" aria-label="Notificações"><Bell size={19} /><i /></button>
      <div className="user-chip"><span>MF</span><div><strong>Marina Freitas</strong><small>Funcionária ODR</small></div><ChevronDown size={15} /></div>
    </header>
  )
}

function Metric({ icon: Icon, label, value, tone, detail }: { icon: typeof Home; label: string; value: string; tone: string; detail: string }) {
  return (
    <article className="metric-card">
      <span className={`metric-icon ${tone}`}><Icon size={20} /></span>
      <div><p>{label}</p><strong>{value}</strong><small>{detail}</small></div>
    </article>
  )
}

function TicketTable({ rows, onOpen }: { rows: Ticket[]; onOpen: (t: Ticket) => void }) {
  return (
    <div className="table-wrap">
      <table>
        <thead><tr><th>Protocolo</th><th>Assunto</th><th>Cliente</th><th>Status</th><th>Data</th><th /></tr></thead>
        <tbody>{rows.map((ticket) => (
          <tr key={ticket.id} onClick={() => onOpen(ticket)}>
            <td><strong>#{ticket.id}</strong></td>
            <td>{ticket.assunto}</td>
            <td>{ticket.cliente}</td>
            <td><Status value={ticket.status} /></td>
            <td>{ticket.data}</td>
            <td><ArrowRight size={16} /></td>
          </tr>
        ))}</tbody>
      </table>
      {!rows.length && <div className="empty-state"><Search size={26} /><strong>Nenhum atendimento encontrado</strong><span>Tente alterar os termos da busca.</span></div>}
    </div>
  )
}

function Dashboard({ setScreen, openTicket }: { setScreen: (s: Screen) => void; openTicket: (t: Ticket) => void }) {
  return (
    <>
      <div className="page-heading">
        <div><span className="eyebrow blue">VISÃO GERAL</span><h1>Olá, Marina!</h1><p>Acompanhe seus atendimentos e conversas em um só lugar.</p></div>
        <button className="primary-button" onClick={() => setScreen('atendimentos')}>Ver atendimentos <ArrowRight size={17} /></button>
      </div>
      <section className="metrics-grid">
        <Metric icon={Headphones} label="Atendimentos em aberto" value="5" tone="blue" detail="+2 desde ontem" />
        <Metric icon={Clock3} label="Em mediação" value="2" tone="purple" detail="1 aguardando retorno" />
        <Metric icon={CheckCircle2} label="Concluídos hoje" value="8" tone="green" detail="+14% esta semana" />
      </section>
      <section className="dashboard-grid">
        <article className="panel">
          <div className="panel-head"><div><h2>Meus atendimentos</h2><p>Casos atualizados recentemente</p></div><button onClick={() => setScreen('atendimentos')}>Ver todos <ArrowRight size={15} /></button></div>
          <TicketTable rows={tickets.slice(0, 5)} onOpen={openTicket} />
        </article>
        <article className="panel conversations-panel">
          <div className="panel-head"><div><h2>Conversas recentes</h2><p>Mensagens que precisam de atenção</p></div><button onClick={() => setScreen('conversas')}>Ver todas</button></div>
          <div className="conversation-list">{tickets.slice(0, 5).map((ticket, index) => (
            <button key={ticket.id} onClick={() => setScreen('chat')}>
              <span className={`avatar avatar-${index}`}>{initials(ticket.cliente)}</span>
              <div><strong>{ticket.cliente}</strong><small>{ticket.assunto}</small></div>
              <time>{['2 min', '15 min', '1 h', '2 h', '3 h'][index]}</time>
            </button>
          ))}</div>
        </article>
      </section>
    </>
  )
}

function Tickets({ openTicket }: { openTicket: (t: Ticket) => void }) {
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('Todos')
  const filtered = useMemo(() => tickets.filter((t) =>
    (status === 'Todos' || t.status === status) &&
    `${t.id} ${t.assunto} ${t.cliente}`.toLowerCase().includes(query.toLowerCase())
  ), [query, status])
  return (
    <>
      <div className="page-heading"><div><span className="eyebrow blue">ATENDIMENTOS</span><h1>Meus atendimentos</h1><p>Consulte, filtre e acompanhe todos os casos atribuídos a você.</p></div><button className="primary-button"><FileText size={17} /> Novo atendimento</button></div>
      <article className="panel tickets-panel">
        <div className="filters">
          <div className="search-input"><Search size={17} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por protocolo, assunto ou cliente..." /></div>
          <div className="select-wrap"><SlidersHorizontal size={16} /><select value={status} onChange={(e) => setStatus(e.target.value)}><option>Todos</option><option>Em andamento</option><option>Aguardando</option><option>Em mediação</option><option>Encerrado</option></select></div>
        </div>
        <div className="table-summary"><strong>{filtered.length} atendimentos</strong><span>Ordenados por atualização mais recente</span></div>
        <TicketTable rows={filtered} onOpen={openTicket} />
      </article>
    </>
  )
}

function TicketDetail({ ticket, back, respond, notify }: { ticket: Ticket; back: () => void; respond: () => void; notify: (m: string) => void }) {
  const [status, setStatus] = useState<Ticket['status']>(ticket.status)
  return (
    <>
      <button className="back-button" onClick={back}><ArrowLeft size={17} /> Voltar para atendimentos</button>
      <div className="page-heading compact">
        <div><span className="eyebrow blue">ATENDIMENTO #{ticket.id}</span><h1>{ticket.assunto}</h1><p>Aberto em {ticket.data} · atualizado há 2 minutos</p></div>
        <div className="heading-actions"><Status value={status} /><button className="primary-button" onClick={respond}><MessageCircle size={17} /> Responder</button></div>
      </div>
      <div className="detail-grid">
        <section className="panel detail-main">
          <div className="section-title"><span><FileText size={19} /></span><div><h2>Detalhes do caso</h2><p>Informações enviadas pelo cliente</p></div></div>
          <div className="info-grid"><div><small>Cliente</small><strong>{ticket.cliente}</strong></div><div><small>Canal de atendimento</small><strong>Portal do consumidor</strong></div></div>
          <div className="description"><small>Descrição</small><p>O cliente relatou que o produto apresentou defeito após 3 dias de uso. Solicita a troca do item ou o reembolso integral do valor pago.</p></div>
          <div className="attachment"><span><FileText size={18} /></span><div><strong>comprovante-compra.pdf</strong><small>2,4 MB · Documento PDF</small></div><button>Visualizar</button></div>
          <div className="timeline">
            <h3>Histórico do atendimento</h3>
            <div><i /><span><strong>Atendimento recebido</strong><small>12/04/2025 às 09:42</small></span></div>
            <div><i /><span><strong>Caso atribuído a Marina Freitas</strong><small>12/04/2025 às 10:05</small></span></div>
            <div><i /><span><strong>Cliente aguarda retorno</strong><small>Hoje às 10:24</small></span></div>
          </div>
        </section>
        <aside className="detail-side">
          <article className="panel">
            <h2>Dados do cliente</h2>
            <div className="client-card"><span>JS</span><div><strong>{ticket.cliente}</strong><small>joao.santos@email.com</small></div></div>
            <dl><div><dt>Telefone</dt><dd>(11) 98765-4321</dd></div><div><dt>Documento</dt><dd>***.482.***-09</dd></div></dl>
          </article>
          <article className="panel status-card">
            <h2>Atualizar andamento</h2>
            <p>Defina a próxima etapa deste caso.</p>
            <select value={status} onChange={(e) => setStatus(e.target.value as Ticket['status'])}><option>Em andamento</option><option>Aguardando</option><option>Em mediação</option><option>Encerrado</option></select>
            <button className="secondary-button" onClick={() => notify('Andamento atualizado com sucesso.')}>Salvar alteração</button>
          </article>
        </aside>
      </div>
    </>
  )
}

function Respond({ ticket, back, success }: { ticket: Ticket; back: () => void; success: () => void }) {
  const [message, setMessage] = useState('Olá, João! Já recebemos seu atendimento e estamos analisando o caso. Em breve retornaremos com a melhor solução para você.')
  return (
    <div className="form-page">
      <button className="back-button" onClick={back}><ArrowLeft size={17} /> Voltar ao atendimento</button>
      <div className="page-heading compact"><div><span className="eyebrow blue">RESPOSTA AO CLIENTE</span><h1>Responder atendimento #{ticket.id}</h1><p>Envie uma atualização clara sobre o andamento do caso.</p></div></div>
      <article className="panel reply-card">
        <div className="reply-recipient"><span>JS</span><div><small>Respondendo para</small><strong>{ticket.cliente}</strong><p>{ticket.assunto}</p></div></div>
        <label>Sua resposta<textarea value={message} maxLength={500} onChange={(e) => setMessage(e.target.value)} placeholder="Digite sua mensagem..." /></label>
        <div className="textarea-meta"><button><Paperclip size={16} /> Anexar arquivo</button><span>{message.length}/500</span></div>
        <div className="form-actions"><button className="ghost-button" onClick={back}>Cancelar</button><button className="primary-button" disabled={!message.trim()} onClick={success}>Enviar resposta <Send size={16} /></button></div>
      </article>
    </div>
  )
}

function Conversations({ openChat }: { openChat: () => void }) {
  const [query, setQuery] = useState('')
  const people = tickets.filter((t) => `${t.cliente} ${t.assunto}`.toLowerCase().includes(query.toLowerCase()))
  return (
    <>
      <div className="page-heading"><div><span className="eyebrow blue">MENSAGENS</span><h1>Conversas</h1><p>Fale diretamente com os clientes dos seus atendimentos.</p></div></div>
      <article className="panel chats-card">
        <div className="search-input"><Search size={17} /><input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar conversa..." /></div>
        <div className="conversation-list large">{people.map((ticket, index) => (
          <button key={ticket.id} onClick={openChat}>
            <span className={`avatar avatar-${index}`}>{initials(ticket.cliente)}</span>
            <div><strong>{ticket.cliente}</strong><small>{index === 0 ? 'Ok, obrigado! Vou aguardar o retorno.' : ticket.assunto}</small></div>
            <span className="chat-meta"><time>{['2 min', '15 min', '1 h', '2 h', '3 h', '5 h'][index]}</time>{index < 2 && <b>{index + 1}</b>}</span>
          </button>
        ))}</div>
      </article>
    </>
  )
}

function Chat({ back }: { back: () => void }) {
  const [text, setText] = useState('')
  const [messages, setMessages] = useState(['Olá, João! Já estou analisando o caso.', 'Vou verificar a melhor solução para você.'])
  function send() { if (text.trim()) { setMessages([...messages, text.trim()]); setText('') } }
  return (
    <div className="chat-page">
      <button className="back-button" onClick={back}><ArrowLeft size={17} /> Todas as conversas</button>
      <article className="panel chat-window">
        <header><span className="avatar">JS</span><div><strong>João Santos</strong><small><i /> Online agora</small></div><button><CircleUserRound size={19} /> Ver atendimento</button></header>
        <div className="messages">
          <div className="day-divider"><span>Hoje</span></div>
          <div className="message incoming">Olá, meu produto chegou com defeito.<time>10:24</time></div>
          {messages.map((message, index) => <div className="message outgoing" key={`${message}-${index}`}>{message}<time>10:{27 + index} <Check size={13} /></time></div>)}
        </div>
        <footer><button className="attach-button"><Paperclip size={19} /></button><input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') send() }} placeholder="Digite sua mensagem..." /><button className="send-button" onClick={send}><Send size={18} /></button></footer>
      </article>
    </div>
  )
}

function Profile({ notify }: { notify: (m: string) => void }) {
  return (
    <>
      <div className="page-heading"><div><span className="eyebrow blue">MINHA CONTA</span><h1>Perfil</h1><p>Gerencie seus dados e preferências de atendimento.</p></div></div>
      <div className="profile-grid">
        <article className="panel profile-card"><div className="profile-avatar">MF</div><h2>Marina Freitas</h2><p>Funcionária ODR</p><span>Ativa</span><hr /><small>Atendimentos concluídos</small><strong>248</strong></article>
        <article className="panel profile-form"><h2>Informações pessoais</h2><p>Atualize seus dados de contato.</p><div className="form-grid"><label>Nome completo<input defaultValue="Marina Freitas" /></label><label>E-mail institucional<input defaultValue="marina.freitas@odr.gov.br" /></label><label>Telefone<input defaultValue="(11) 99842-1730" /></label><label>Setor<input defaultValue="Atendimento ao consumidor" disabled /></label></div><div className="form-actions"><button className="primary-button" onClick={() => notify('Perfil atualizado com sucesso.')}>Salvar alterações</button></div></article>
      </div>
    </>
  )
}

function App() {
  const [logged, setLogged] = useState(false)
  const [screen, setScreen] = useState<Screen>('inicio')
  const [selectedTicket, setSelectedTicket] = useState(tickets[0])
  const [menuOpen, setMenuOpen] = useState(false)
  const [toast, setToast] = useState('')

  function notify(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(''), 3200)
  }
  function openTicket(ticket: Ticket) { setSelectedTicket(ticket); setScreen('detalhe') }
  if (!logged) return <Login onLogin={() => setLogged(true)} />

  const titles: Record<Screen, string> = { inicio: 'Início', atendimentos: 'Atendimentos', detalhe: 'Detalhes do atendimento', responder: 'Responder', conversas: 'Conversas', chat: 'Conversa', perfil: 'Perfil' }
  return (
    <div className="app-shell">
      <Sidebar screen={screen} setScreen={setScreen} open={menuOpen} setOpen={setMenuOpen} logout={() => setLogged(false)} />
      <div className="app-main">
        <Header title={titles[screen]} onMenu={() => setMenuOpen(true)} />
        <main className="content">
          {screen === 'inicio' && <Dashboard setScreen={setScreen} openTicket={openTicket} />}
          {screen === 'atendimentos' && <Tickets openTicket={openTicket} />}
          {screen === 'detalhe' && <TicketDetail ticket={selectedTicket} back={() => setScreen('atendimentos')} respond={() => setScreen('responder')} notify={notify} />}
          {screen === 'responder' && <Respond ticket={selectedTicket} back={() => setScreen('detalhe')} success={() => { notify('Resposta enviada com sucesso.'); setScreen('detalhe') }} />}
          {screen === 'conversas' && <Conversations openChat={() => setScreen('chat')} />}
          {screen === 'chat' && <Chat back={() => setScreen('conversas')} />}
          {screen === 'perfil' && <Profile notify={notify} />}
        </main>
      </div>
      {toast && <div className="toast"><CheckCircle2 size={19} /><span>{toast}</span><button onClick={() => setToast('')}><X size={16} /></button></div>}
    </div>
  )
}

export default App
