export type Screen =
  | 'inicio'
  | 'atendimentos'
  | 'detalhe'
  | 'novo'
  | 'responder'
  | 'conversas'
  | 'chat'
  | 'perfil'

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

export type StaffProfile = {
  name: string
  email: string
  phone: string
  sector: string
}

export const initialProfile: StaffProfile = {
  name: 'Marina Freitas',
  email: 'marina.freitas@odr.gov.br',
  phone: '(11) 99842-1730',
  sector: 'Atendimento ao consumidor',
}

const sharedEvents = (day: string, client: string): TicketEvent[] => [
  { id: `${day}-received`, title: 'Atendimento recebido', date: `${day} às 09:42` },
  { id: `${day}-assigned`, title: `Caso atribuído a ${initialProfile.name}`, date: `${day} às 10:05` },
  { id: `${day}-reply`, title: `${client} aguarda retorno`, date: `${day} às 10:24` },
]

export const initialTickets: Ticket[] = [
  {
    id: '12548', assunto: 'Produto com defeito', cliente: 'João Santos',
    email: 'joao.santos@email.com', telefone: '(11) 98765-4321',
    documento: '***.482.***-09', status: 'Em andamento', data: '12/04/2025',
    prioridade: 'Alta', canal: 'Portal do consumidor',
    descricao: 'O cliente relatou que o produto apresentou defeito após 3 dias de uso. Solicita a troca do item ou o reembolso integral do valor pago.',
    anexo: { name: 'comprovante-compra.pdf', size: '2,4 MB', type: 'Documento PDF' },
    eventos: sharedEvents('12/04/2025', 'João Santos'),
    mensagens: [
      { id: '12548-m1', author: 'client', text: 'Olá, meu produto chegou com defeito.', time: '10:24' },
      { id: '12548-m2', author: 'staff', text: 'Olá, João! Já estou analisando o caso.', time: '10:27' },
      { id: '12548-m3', author: 'staff', text: 'Vou verificar a melhor solução para você.', time: '10:28' },
    ],
  },
  {
    id: '12547', assunto: 'Cobrança indevida', cliente: 'Ana Costa',
    email: 'ana.costa@email.com', telefone: '(21) 98765-1000',
    documento: '***.763.***-41', status: 'Aguardando', data: '11/04/2025',
    prioridade: 'Média', canal: 'Portal do consumidor',
    descricao: 'A cliente identificou uma cobrança que não reconhece na fatura e solicita esclarecimentos.',
    anexo: { name: 'fatura-abril.pdf', size: '1,1 MB', type: 'Documento PDF' },
    eventos: sharedEvents('11/04/2025', 'Ana Costa'), mensagens: [
      { id: '12547-m1', author: 'client', text: 'Enviei a fatura para conferência.', time: '09:15' },
      { id: '12547-m2', author: 'staff', text: 'Recebemos o documento. Vamos analisar a cobrança.', time: '09:32' },
    ],
  },
  {
    id: '12546', assunto: 'Entrega atrasada', cliente: 'Carlos Lima',
    email: 'carlos.lima@email.com', telefone: '(31) 99871-2288',
    documento: '***.154.***-72', status: 'Em mediação', data: '10/04/2025',
    prioridade: 'Alta', canal: 'Portal do consumidor',
    descricao: 'O pedido está atrasado. O cliente deseja uma previsão atualizada de entrega.',
    anexo: null, eventos: sharedEvents('10/04/2025', 'Carlos Lima'), mensagens: [
      { id: '12546-m1', author: 'client', text: 'Ainda não recebi o pedido. Podem verificar?', time: '08:50' },
      { id: '12546-m2', author: 'staff', text: 'O caso foi encaminhado para mediação.', time: '09:10' },
    ],
  },
  {
    id: '12545', assunto: 'Produto danificado', cliente: 'Fernanda Rocha',
    email: 'fernanda.rocha@email.com', telefone: '(41) 98714-2230',
    documento: '***.905.***-18', status: 'Encerrado', data: '08/04/2025',
    prioridade: 'Normal', canal: 'Portal do consumidor',
    descricao: 'A embalagem chegou danificada. O atendimento foi concluído após acordo entre as partes.',
    anexo: { name: 'foto-produto.png', size: '840 KB', type: 'Imagem PNG' },
    eventos: [
      { id: '12545-received', title: 'Atendimento recebido', date: '08/04/2025 às 09:42' },
      { id: '12545-assigned', title: `Caso atribuído a ${initialProfile.name}`, date: '08/04/2025 às 10:05' },
      { id: '12545-agreement', title: 'Solução acordada com a cliente', date: '08/04/2025 às 16:42' },
      { id: '12545-closed', title: 'Atendimento encerrado', date: '08/04/2025 às 16:50' },
    ], mensagens: [
      { id: '12545-m1', author: 'client', text: 'Recebi o produto e está tudo certo agora. Obrigada!', time: '16:42' },
      { id: '12545-m2', author: 'staff', text: 'Que bom! O atendimento foi encerrado.', time: '16:50' },
    ],
  },
  {
    id: '12544', assunto: 'Cancelamento', cliente: 'Bruno Alves',
    email: 'bruno.alves@email.com', telefone: '(51) 99102-7755',
    documento: '***.624.***-30', status: 'Em andamento', data: '07/04/2025',
    prioridade: 'Média', canal: 'Portal do consumidor',
    descricao: 'O cliente solicitou o cancelamento do serviço e aguarda confirmação.',
    anexo: null, eventos: sharedEvents('07/04/2025', 'Bruno Alves'), mensagens: [
      { id: '12544-m1', author: 'client', text: 'Gostaria de confirmar o cancelamento.', time: '14:12' },
    ],
  },
  {
    id: '12543', assunto: 'Cobrança duplicada', cliente: 'Juliana Martins',
    email: 'juliana.martins@email.com', telefone: '(61) 98421-1900',
    documento: '***.317.***-65', status: 'Em andamento', data: '05/04/2025',
    prioridade: 'Normal', canal: 'Portal do consumidor',
    descricao: 'A cliente relata que houve duas cobranças pelo mesmo serviço.',
    anexo: null, eventos: sharedEvents('05/04/2025', 'Juliana Martins'), mensagens: [
      { id: '12543-m1', author: 'client', text: 'Anexei os comprovantes das duas cobranças.', time: '11:07' },
    ],
  },
]

export const ticketStatuses: TicketStatus[] = [
  'Em andamento', 'Aguardando', 'Em mediação', 'Encerrado',
]

export const nextTicketId = (items: Ticket[]) =>
  String(Math.max(12542, ...items.map((ticket) => Number(ticket.id))) + 1)
