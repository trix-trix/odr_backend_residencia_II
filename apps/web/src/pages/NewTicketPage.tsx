import { useState } from 'react'
import type { FormEvent } from 'react'
import { ArrowLeft, FileText } from 'lucide-react'
import type { Ticket, TicketPriority } from '../features/tickets/ticket-types'

type NewTicketPageProps = {
  back: () => void
  create: (ticket: Pick<Ticket, 'assunto' | 'cliente' | 'descricao' | 'prioridade'>) => void
}

function NewTicketPage({ back, create }: NewTicketPageProps) {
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

export default NewTicketPage
