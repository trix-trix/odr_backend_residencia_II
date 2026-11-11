import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowRight, ShieldCheck } from 'lucide-react'
import Logo from '../components/common/Logo'

type LoginPageProps = {
  onLogin: () => void
}

function LoginPage({ onLogin }: LoginPageProps) {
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

export default LoginPage
