import { useMemo, useRef, useState } from 'react'
import type { FormEvent, KeyboardEvent } from 'react'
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
import {
  initialProfile,
  initialTickets,
  nextTicketId,
  ticketStatuses,
} from './demo-data'
import type {
  ChatMessage,
  Screen,
  StaffProfile,
  Ticket,
  TicketEvent,
  TicketPriority,
  TicketStatus,
} from './demo-data'

const initials = (name: string) => name.split(' ').map((part) => part[0]).slice(0, 2).join('')
const nowLabel = () => new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
}).format(new Date())
const clockLabel = () => new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit', minute: '2-digit',
}).format(new Date())
const makeId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

function Status({ value }: { value: TicketStatus }) {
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

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const email = String(form.get('email') ?? '').trim()
    const password = String(form.get('senha') ?? '')
    if (!email || !password) {
      setError('Preencha o e-mail e a senha para continuar.')
      return
    }
    setError('')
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
          <label htmlFor="login-email">E-mail
            <input id="login-email" name="email" type="email" autoComplete="username" placeholder="seu@email.com" required />
          </label>
          <label htmlFor="login-password">Senha
            <div className="password-field">
              <input id="login-password" name="senha" type={showPassword ? 'text' : 'password'} autoComplete="current-password" placeholder="Digite sua senha" required />
              <button type="button" className="password-toggle" aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)}>{showPassword ? 'Ocultar' : 'Mostrar'}</button>
            </div>
          </label>
          <div className="form-meta">
            <label className="checkbox"><input type="checkbox" /> <span>Lembrar de mim</span></label>
            <button type="button" className="text-button">Esqueci minha senha</button>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button wide" type="submit">Entrar <ArrowRight size={17} /></button>
          <div className="divider"><span>ou</span></div>
          <button className="gov-button" type="button" disabled><span>gov.br</span> Entrar com Gov.br</button>
          <p className="safe-note"><ShieldCheck size={14} /> Acesso seguro destinado a funcionários cadastrados</p>
        </form>
      </section>
    </main>
  )
}

function Sidebar({ screen, setScreen, open, setOpen, logout }: {
  screen: Screen
  setScreen: (screen: Screen) => void
  open: boolean
  setOpen: (open: boolean) => void
  logout: () => void
}) {
  const nav: { id: Screen; label: string; icon: typeof Home; badge?: string }[] = [
    { id: 'inicio', label: 'Início', icon: Home },
    { id: 'atendimentos', label: 'Meus atendimentos', icon: Headphones },
    { id: 'conversas', label: 'Conversas', icon: MessageCircle },
    { id: 'perfil', label: 'Perfil', icon: UserRound },
  ]
  const active = screen === 'detalhe' || screen === 'responder' || screen === 'novo'
    ? 'atendimentos'
    : screen === 'chat' ? 'conversas' : screen

  return (
    <>
      {open && <button className="sidebar-backdrop" onClick={() => setOpen(false)} aria-label="Fechar menu" />}
      <aside className={`sidebar ${open ? 'open' : ''}`} aria-label="Navegação principal">
        <div className="sidebar-head"><Logo /><button onClick={() => setOpen(false)} className="mobile-close" aria-label="Fechar menu"><X size={20} /></button></div>
        <nav>
          <span className="nav-label">MENU PRINCIPAL</span>
          {nav.map((item) => (
            <button key={item.id} className={active === item.id ? 'active' : ''} aria-current={active === item.id ? 'page' : undefined} onClick={() => { setScreen(item.id); setOpen(false) }}>
              <item.icon size={18} /><span>{item.label}</span>{item.badge && <b>{item.badge}</b>}
            </button>
          ))}
        </nav>
        <div className="support-box">
          <span><Headphones size={17} /></span>
          <strong>Precisa de ajuda?</strong>
          <small>Fale com o suporte interno.</small>
          <button onClick={() => window.alert('O contato com o suporte estará disponível após a integração.')}>Entrar em contato</button>
        </div>
        <button className="logout-button" onClick={logout}><LogOut size={18} /> Sair da demonstração</button>
      </aside>
    </>
  )
}

function Header({ title, name, search, onSearch, onSearchSubmit, onMenu }: {
  title: string
  name: string
  search: string
  onSearch: (value: string) => void
  onSearchSubmit: () => void
  onMenu: () => void
}) {
  return (
    <header className="topbar">
      <div className="header-title"><button className="menu-button" onClick={onMenu} aria-label="Abrir menu"><Menu size={21} /></button><span>{title}</span></div>
      <label className="header-search"><Search size={17} /><span className="sr-only">Buscar chamados e conversas</span><input value={search} onChange={(event) => onSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); onSearchSubmit() } }} placeholder="Buscar chamados e conversas..." /></label>
      <button className="icon-button" aria-label="Notificações disponíveis após integração" title="Notificações disponíveis após integração" onClick={() => window.alert('As notificações estarão disponíveis após a integração.')}><Bell size={19} /></button>
      <div className="user-chip"><span>{initials(name)}</span><div><strong>{name}</strong><small>Funcionária ODR · demonstração</small></div><ChevronDown size={15} aria-hidden="true" /></div>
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

function TicketTable({ rows, onOpen }: { rows: Ticket[]; onOpen: (ticket: Ticket) => void }) {
  return (
    <div className="table-wrap" role="region" aria-label="Tabela de atendimentos" tabIndex={0}>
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
      {!rows.length && <div className="empty-state"><Search size={26} /><strong>Nenhum atendimento encontrado</strong><span>Tente alterar os termos da busca ou o status selecionado.</span></div>}
    </div>
  )
}

function Dashboard({ tickets, search, name, setScreen, openTicket, openChat }: {
  tickets: Ticket[]
  search: string
  name: string
  setScreen: (screen: Screen) => void
  openTicket: (ticket: Ticket) => void
  openChat: (ticket: Ticket) => void
}) {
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
          <div className="panel-head"><div><h2>Meus atendimentos</h2><p>Registros demonstrativos atualizados localmente</p></div><button onClick={() => setScreen('atendimentos')}>Ver todos <ArrowRight size={15} /></button></div>
          <TicketTable rows={visible.slice(0, 5)} onOpen={openTicket} />
        </article>
        <article className="panel conversations-panel">
          <div className="panel-head"><div><h2>Conversas recentes</h2><p>Mensagens demonstrativas</p></div><button onClick={() => setScreen('conversas')}>Ver todas</button></div>
          <ConversationList tickets={visible.slice(0, 5)} openChat={openChat} />
        </article>
      </section>
    </>
  )
}

function Tickets({ tickets, search, onSearch, openTicket, createTicket }: {
  tickets: Ticket[]
  search: string
  onSearch: (query: string) => void
  openTicket: (ticket: Ticket) => void
  createTicket: () => void
}) {
  const [status, setStatus] = useState('Todos')
  const query = search.trim().toLowerCase()
  const filtered = useMemo(() => tickets.filter((ticket) =>
    (status === 'Todos' || ticket.status === status) &&
    `${ticket.id} ${ticket.assunto} ${ticket.cliente}`.toLowerCase().includes(query),
  ), [query, status, tickets])

  return (
    <>
      <div className="page-heading"><div><span className="eyebrow blue">ATENDIMENTOS</span><h1>Meus atendimentos</h1><p>Consulte, filtre e acompanhe os casos desta demonstração.</p></div><button className="primary-button" onClick={createTicket}><FileText size={17} /> Novo atendimento</button></div>
      <article className="panel tickets-panel">
        <div className="filters">
          <label className="search-input"><Search size={17} /><span className="sr-only">Buscar por protocolo, assunto ou cliente</span><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Buscar por protocolo, assunto ou cliente..." /></label>
          <label className="select-wrap"><SlidersHorizontal size={16} /><span className="sr-only">Filtrar por status</span><select value={status} onChange={(event) => setStatus(event.target.value)}><option>Todos</option>{ticketStatuses.map((item) => <option key={item}>{item}</option>)}</select></label>
        </div>
        <div className="table-summary"><strong>{filtered.length} atendimentos</strong><span>Dados fictícios · alterações ficam nesta sessão</span></div>
        <TicketTable rows={filtered} onOpen={openTicket} />
      </article>
    </>
  )
}

function TicketDetail({ ticket, back, respond, updateStatus, notify, openChat }: {
  ticket: Ticket
  back: () => void
  respond: () => void
  updateStatus: (status: TicketStatus) => void
  notify: (message: string) => void
  openChat: () => void
}) {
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
          <div className="section-title"><span><FileText size={19} /></span><div><h2>Detalhes do caso</h2><p>Informações demonstrativas do cliente</p></div></div>
          <div className="info-grid"><div><small>Cliente</small><strong>{ticket.cliente}</strong></div><div><small>Canal de atendimento</small><strong>{ticket.canal}</strong></div></div>
          <div className="description"><small>Descrição</small><p>{ticket.descricao}</p></div>
          {ticket.anexo ? (
            <div className="attachment"><span><FileText size={18} /></span><div><strong>{ticket.anexo.name}</strong><small>{ticket.anexo.size} · {ticket.anexo.type} · demonstrativo</small></div><button onClick={() => notify('O conteúdo dos anexos estará disponível após a integração com o armazenamento.')}>Visualizar</button></div>
          ) : <div className="attachment-empty">Este registro não tem anexo demonstrativo.</div>}
          {localAttachment && <p className="local-file-note" role="status">Arquivo selecionado neste dispositivo: {localAttachment}. Ele não foi enviado.</p>}
          <input ref={attachmentInput} type="file" className="sr-only" onChange={(event) => setLocalAttachment(event.target.files?.[0]?.name ?? null)} />
          <button className="text-action" onClick={() => attachmentInput.current?.click()}><Paperclip size={15} /> Selecionar arquivo local</button>
          <div className="timeline">
            <h3>Histórico do atendimento</h3>
            {ticket.eventos.map((event) => <div key={event.id}><i /><span><strong>{event.title}</strong><small>{event.date}</small></span></div>)}
          </div>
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

function Respond({ ticket, back, success }: { ticket: Ticket; back: () => void; success: (message: string, attachmentName?: string) => void }) {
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

function ConversationList({ tickets, openChat }: { tickets: Ticket[]; openChat: (ticket: Ticket) => void }) {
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

function Conversations({ tickets, search, onSearch, openChat }: {
  tickets: Ticket[]
  search: string
  onSearch: (query: string) => void
  openChat: (ticket: Ticket) => void
}) {
  const query = search.trim().toLowerCase()
  const filtered = tickets.filter((ticket) => `${ticket.cliente} ${ticket.assunto} ${ticket.id}`.toLowerCase().includes(query))
  return (
    <>
      <div className="page-heading"><div><span className="eyebrow blue">MENSAGENS</span><h1>Conversas</h1><p>Conversas demonstrativas vinculadas aos atendimentos.</p></div></div>
      <article className="panel chats-card">
        <label className="search-input"><Search size={17} /><span className="sr-only">Buscar conversa</span><input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Buscar conversa..." /></label>
        <ConversationList tickets={filtered} openChat={openChat} />
      </article>
    </>
  )
}

function Chat({ ticket, back, openTicket, sendMessage }: {
  ticket: Ticket
  back: () => void
  openTicket: () => void
  sendMessage: (text: string, attachmentName?: string) => void
}) {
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
        <header><span className="avatar">{initials(ticket.cliente)}</span><div><strong>{ticket.cliente}</strong><small>Conversa demonstrativa · #{ticket.id}</small></div><button onClick={openTicket}><CircleUserRound size={19} /><span>Ver atendimento</span></button></header>
        <div className="messages" role="log" aria-label={`Mensagens da conversa com ${ticket.cliente}`} aria-live="polite">
          <div className="day-divider"><span>Histórico demonstrativo</span></div>
          {ticket.mensagens.length
            ? ticket.mensagens.map((message) => <Message key={message.id} message={message} />)
            : <div className="empty-state"><MessageCircle size={24} /><strong>A conversa ainda não tem mensagens</strong><span>Adicione uma mensagem nesta demonstração.</span></div>}
        </div>
        <form className="chat-composer" onSubmit={(event) => { event.preventDefault(); send() }}>
          <input ref={attachmentInput} type="file" className="sr-only" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          <button type="button" className="attach-button" aria-label="Selecionar arquivo local" title="Selecionar arquivo local" onClick={() => attachmentInput.current?.click()}><Paperclip size={19} /></button>
          <label className="sr-only" htmlFor="chat-message">Mensagem</label>
          <input id="chat-message" value={text} onChange={(event) => setText(event.target.value)} onKeyDown={onKeyDown} placeholder="Digite sua mensagem..." />
          <button type="submit" className="send-button" aria-label="Adicionar mensagem à demonstração" disabled={!text.trim() && !file}><Send size={18} /></button>
          {file && <span className="composer-file">Selecionado: {file.name} · local</span>}
        </form>
        <p className="chat-demo-note">O envio atualiza somente esta demonstração; não envia mensagens nem arquivos ao cliente.</p>
      </article>
    </div>
  )
}

function Message({ message }: { message: ChatMessage }) {
  return <div className={`message ${message.author === 'staff' ? 'outgoing' : 'incoming'}`}>
    {message.text}{message.attachmentName && <small className="message-attachment"><Paperclip size={12} /> {message.attachmentName} · local</small>}
    <time>{message.time}{message.author === 'staff' && <> <Check size={13} aria-label="Adicionada localmente" /></>}</time>
  </div>
}

function Profile({ profile, completedCount, save }: { profile: StaffProfile; completedCount: number; save: (next: StaffProfile) => void }) {
  const [draft, setDraft] = useState(profile)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!draft.name.trim() || !draft.email.trim() || !draft.phone.trim()) {
      setError('Preencha nome, e-mail e telefone.')
      setSaved(false)
      return
    }
    save({ ...draft, name: draft.name.trim(), email: draft.email.trim(), phone: draft.phone.trim() })
    setError('')
    setSaved(true)
  }

  return (
    <>
      <div className="page-heading"><div><span className="eyebrow blue">MINHA CONTA</span><h1>Perfil</h1><p>Edite os dados demonstrativos enquanto esta página estiver aberta.</p></div></div>
      <div className="profile-grid">
        <article className="panel profile-card"><div className="profile-avatar">{initials(profile.name)}</div><h2>{profile.name}</h2><p>Funcionária ODR · demonstração</p><span>Dados locais</span><hr /><small>Atendimentos encerrados na demonstração</small><strong>{completedCount}</strong></article>
        <form className="panel profile-form" onSubmit={submit}>
          <h2>Informações pessoais</h2><p>Alterações não são salvas no servidor.</p>
          <div className="form-grid">
            <label htmlFor="profile-name">Nome completo<input id="profile-name" value={draft.name} onChange={(event) => { setDraft({ ...draft, name: event.target.value }); setSaved(false) }} required maxLength={120} /></label>
            <label htmlFor="profile-email">E-mail institucional<input id="profile-email" type="email" value={draft.email} onChange={(event) => { setDraft({ ...draft, email: event.target.value }); setSaved(false) }} required maxLength={254} /></label>
            <label htmlFor="profile-phone">Telefone<input id="profile-phone" type="tel" value={draft.phone} onChange={(event) => { setDraft({ ...draft, phone: event.target.value }); setSaved(false) }} required maxLength={20} /></label>
            <label htmlFor="profile-sector">Setor<input id="profile-sector" value={draft.sector} disabled /></label>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          {saved && <p className="form-success" role="status">Dados atualizados nesta demonstração.</p>}
          <div className="form-actions"><button className="primary-button" type="submit">Salvar nesta demonstração</button></div>
        </form>
      </div>
    </>
  )
}

function NewTicket({ back, create }: { back: () => void; create: (ticket: Pick<Ticket, 'assunto' | 'cliente' | 'descricao' | 'prioridade'>) => void }) {
  const [subject, setSubject] = useState('')
  const [client, setClient] = useState('')
  const [description, setDescription] = useState('')
  const [priority, setPriority] = useState<TicketPriority>('Normal')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!subject.trim() || !client.trim() || !description.trim()) return
    create({ assunto: subject.trim(), cliente: client.trim(), descricao: description.trim(), prioridade: priority })
  }

  return (
    <div className="form-page">
      <button className="back-button" onClick={back}><ArrowLeft size={17} /> Voltar para atendimentos</button>
      <div className="page-heading compact"><div><span className="eyebrow blue">NOVO REGISTRO</span><h1>Novo atendimento</h1><p>Crie um registro apenas para explorar a interface.</p></div></div>
      <form className="panel reply-card local-form" onSubmit={submit}>
        <div className="demo-notice" role="note">Este registro existe somente na demonstração e não abre um chamado real.</div>
        <label htmlFor="new-client">Cliente<input id="new-client" value={client} onChange={(event) => setClient(event.target.value)} required maxLength={120} /></label>
        <label htmlFor="new-subject">Assunto<input id="new-subject" value={subject} onChange={(event) => setSubject(event.target.value)} required maxLength={255} /></label>
        <label htmlFor="new-description">Descrição<textarea id="new-description" value={description} onChange={(event) => setDescription(event.target.value)} required maxLength={2000} /></label>
        <label htmlFor="new-priority">Prioridade<select id="new-priority" value={priority} onChange={(event) => setPriority(event.target.value as TicketPriority)}><option>Normal</option><option>Média</option><option>Alta</option></select></label>
        <div className="form-actions"><button type="button" className="ghost-button" onClick={back}>Cancelar</button><button type="submit" className="primary-button">Criar registro local <FileText size={16} /></button></div>
      </form>
    </div>
  )
}

function App() {
  const [logged, setLogged] = useState(false)
  const [screen, setScreen] = useState<Screen>('inicio')
  const [tickets, setTickets] = useState(initialTickets)
  const [selectedTicketId, setSelectedTicketId] = useState(initialTickets[0].id)
  const [menuOpen, setMenuOpen] = useState(false)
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
      const event: TicketEvent = { id: makeId(), title: `Status alterado para ${status}`, date: nowLabel() }
      return { ...ticket, status, eventos: [...ticket.eventos, event] }
    })
  }

  function addReply(message: string, attachmentName?: string) {
    recordMessage(selectedTicket.id, message, attachmentName, 'Resposta adicionada à demonstração')
    setScreen('detalhe')
    notify('Resposta adicionada à conversa demonstrativa local.')
  }

  function sendMessage(text: string, attachmentName?: string) {
    recordMessage(selectedTicket.id, text, attachmentName, 'Mensagem enviada na conversa demonstrativa')
  }

  function recordMessage(ticketId: string, text: string, attachmentName: string | undefined, eventTitle: string) {
    const message: ChatMessage = { id: makeId(), author: 'staff', text, time: clockLabel(), ...(attachmentName ? { attachmentName } : {}) }
    const event: TicketEvent = { id: makeId(), title: eventTitle, date: nowLabel() }
    updateTicket(ticketId, (ticket) => ({ ...ticket, mensagens: [...ticket.mensagens, message], eventos: [...ticket.eventos, event] }))
  }

  function createTicket(values: Pick<Ticket, 'assunto' | 'cliente' | 'descricao' | 'prioridade'>) {
    const id = nextTicketId(tickets)
    const ticket: Ticket = {
      ...values, id, email: 'cliente.demonstracao@email.com', telefone: 'Não informado',
      documento: 'Não informado', status: 'Em andamento', data: new Intl.DateTimeFormat('pt-BR').format(new Date()),
      canal: 'Demonstração local', anexo: null,
      eventos: [{ id: makeId(), title: 'Registro criado nesta demonstração', date: nowLabel() }],
      mensagens: [],
    }
    setTickets((current) => [ticket, ...current])
    setSelectedTicketId(id)
    setScreen('detalhe')
    notify('Registro criado somente nesta demonstração.')
  }

  if (!logged) return <Login onLogin={() => setLogged(true)} />

  const titles: Record<Screen, string> = {
    inicio: 'Início', atendimentos: 'Atendimentos', detalhe: 'Detalhes do atendimento',
    novo: 'Novo atendimento', responder: 'Responder', conversas: 'Conversas', chat: 'Conversa', perfil: 'Perfil',
  }

  return (
    <div className="app-shell">
      <Sidebar screen={screen} setScreen={setScreen} open={menuOpen} setOpen={setMenuOpen} logout={() => { setLogged(false); setScreen('inicio') }} />
      <div className="app-main">
        <Header title={titles[screen]} name={profile.name} search={globalSearch} onSearch={setGlobalSearch} onSearchSubmit={() => setScreen('atendimentos')} onMenu={() => setMenuOpen(true)} />
        <main className="content">
          {screen === 'inicio' && <Dashboard tickets={tickets} search={globalSearch} name={profile.name} setScreen={setScreen} openTicket={openTicket} openChat={(ticket) => { setSelectedTicketId(ticket.id); setScreen('chat') }} />}
          {screen === 'atendimentos' && <Tickets tickets={tickets} search={globalSearch} onSearch={setGlobalSearch} openTicket={openTicket} createTicket={() => setScreen('novo')} />}
          {screen === 'novo' && <NewTicket back={() => setScreen('atendimentos')} create={createTicket} />}
          {screen === 'detalhe' && <TicketDetail ticket={selectedTicket} back={() => setScreen('atendimentos')} respond={() => setScreen('responder')} updateStatus={updateStatus} notify={notify} openChat={() => setScreen('chat')} />}
          {screen === 'responder' && <Respond ticket={selectedTicket} back={() => setScreen('detalhe')} success={addReply} />}
          {screen === 'conversas' && <Conversations tickets={tickets} search={globalSearch} onSearch={setGlobalSearch} openChat={(ticket) => { setSelectedTicketId(ticket.id); setScreen('chat') }} />}
          {screen === 'chat' && <Chat ticket={selectedTicket} back={() => setScreen('conversas')} openTicket={() => setScreen('detalhe')} sendMessage={sendMessage} />}
          {screen === 'perfil' && <Profile profile={profile} completedCount={completedCount} save={setProfile} />}
        </main>
      </div>
      {toast && <div className="toast" role="status"><CheckCircle2 size={19} /><span>{toast}</span><button onClick={() => setToast('')} aria-label="Fechar aviso"><X size={16} /></button></div>}
    </div>
  )
}

export default App
