export type TicketStatus = 'Em andamento' | 'Em mediação' | 'Aguardando' | 'Encerrado'
export type TicketPriority = 'Alta' | 'Média' | 'Normal'

export type TicketEvent = {
  id: string
  title: string
  date: string
}

export type ChatMessage = {
  id: string
  author: 'staff' | 'client'
  text: string
  time: string
  attachmentName?: string
}

export type Ticket = {
  id: string
  assunto: string
  cliente: string
  email: string
  telefone: string
  documento: string
  status: TicketStatus
  data: string
  prioridade: TicketPriority
  canal: string
  descricao: string
  anexo: { name: string; size: string; type: string } | null
  eventos: TicketEvent[]
  mensagens: ChatMessage[]
}
