import { useState } from 'react'
import type { FormEvent } from 'react'
import { initials } from '../lib/utils'
import type { StaffProfile } from '../features/profile/profile-types'

type ProfilePageProps = {
  profile: StaffProfile
  completedCount: number
  save: (next: StaffProfile) => void
}

function ProfilePage({ profile, completedCount, save }: ProfilePageProps) {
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
      <div className="page-heading"><div><span className="eyebrow blue">MINHA CONTA</span><h1>Perfil</h1><p>Edite os dados enquanto esta página estiver aberta.</p></div></div>
      <div className="profile-grid">
        <article className="panel profile-card"><div className="profile-avatar">{initials(profile.name)}</div><h2>{profile.name}</h2><p>Funcionária ODR</p><span>Dados locais</span><hr /><small>Atendimentos encerrados</small><strong>{completedCount}</strong></article>
        <form className="panel profile-form" onSubmit={submit}>
          <h2>Informações pessoais</h2><p>Alterações não são salvas no servidor.</p>
          <div className="form-grid">
            <label htmlFor="profile-name">Nome completo<input id="profile-name" value={draft.name} onChange={(event) => { setDraft({ ...draft, name: event.target.value }); setSaved(false) }} required maxLength={120} /></label>
            <label htmlFor="profile-email">E-mail institucional<input id="profile-email" type="email" value={draft.email} onChange={(event) => { setDraft({ ...draft, email: event.target.value }); setSaved(false) }} required maxLength={254} /></label>
            <label htmlFor="profile-phone">Telefone<input id="profile-phone" type="tel" value={draft.phone} onChange={(event) => { setDraft({ ...draft, phone: event.target.value }); setSaved(false) }} required maxLength={20} /></label>
            <label htmlFor="profile-sector">Setor<input id="profile-sector" value={draft.sector} disabled /></label>
          </div>
          {error && <p className="form-error" role="alert">{error}</p>}
          {saved && <p className="form-success" role="status">Dados atualizados.</p>}
          <div className="form-actions"><button className="primary-button" type="submit">Salvar</button></div>
        </form>
      </div>
    </>
  )
}

export default ProfilePage
