import { useState, type ReactNode } from 'react'
import {
  Bell,
  CheckCircle2,
  ChevronDown,
  Headphones,
  Home,
  LogOut,
  Menu,
  MessageCircle,
  Search,
  UserRound,
  X,
} from 'lucide-react'
import Logo from '../components/common/Logo'
import type { Screen } from '../features/navigation/navigation-types'
import { initials } from '../lib/utils'

type AppShellProps = {
  screen: Screen
  setScreen: (screen: Screen) => void
  title: string
  name: string
  search: string
  onSearch: (value: string) => void
  onSearchSubmit: () => void
  onLogout: () => void
  toast: string
  onDismissToast: () => void
  children: ReactNode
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
        <button className="logout-button" onClick={logout}><LogOut size={18} /> Sair</button>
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
      <div className="user-chip"><span>{initials(name)}</span><div><strong>{name}</strong><small>Funcionária ODR</small></div><ChevronDown size={15} aria-hidden="true" /></div>
    </header>
  )
}

function AppShell({ screen, setScreen, title, name, search, onSearch, onSearchSubmit, onLogout, toast, onDismissToast, children }: AppShellProps) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <div className="app-shell">
      <Sidebar screen={screen} setScreen={setScreen} open={menuOpen} setOpen={setMenuOpen} logout={onLogout} />
      <div className="app-main">
        <Header title={title} name={name} search={search} onSearch={onSearch} onSearchSubmit={onSearchSubmit} onMenu={() => setMenuOpen(true)} />
        <main className="content">{children}</main>
      </div>
      {toast && <div className="toast" role="status"><CheckCircle2 size={19} /><span>{toast}</span><button onClick={onDismissToast} aria-label="Fechar aviso"><X size={16} /></button></div>}
    </div>
  )
}

export default AppShell
