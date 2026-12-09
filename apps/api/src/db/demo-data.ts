import { createHash, randomUUID } from 'node:crypto';

import type {
  ActorKind,
  AgreementParty,
  AgreementStatus,
  ConversationType,
  MediationStatus,
  NotificationType,
  ResolutionPath,
  RoleCode,
  SatisfactionStatus,
  TicketEventKind,
  TicketPriority,
  TicketStatus,
  TicketType,
} from '@residencia/contracts';
import { and, eq, isNull, sql } from 'drizzle-orm';

import { hashVerifier } from '../modules/auth/access-key';
import { hashPassword } from '../modules/auth/password';
import { createCompany } from '../modules/companies/companies';
import { SEEDED_ROLES } from '../modules/permissions/permissions';
import { type Database, withCompany } from './index';
import {
  agreement,
  agreementAcceptance,
  category,
  company,
  companyBranding,
  consumer,
  conversation,
  employee,
  mediation,
  message,
  notification,
  role,
  satisfactionSurvey,
  sector,
  ticket,
  ticketEvent,
} from './schema';

// Data for demonstrations and local development. The CPFs pass the check digits but belong to
// no one in particular; they are public, so this never runs where real staff exist.

export const DEMO_COMPANY = {
  slug: 'demo-residencia',
  legalName: 'Demo Residência Ltda',
  tradeName: 'Demo Residência',
  cpfCnpj: '11222333000181',
} as const;

const SECTORS = [
  { name: 'Atendimento', description: 'Primeiro contato e dúvidas gerais dos consumidores.' },
  { name: 'Financeiro', description: 'Cobranças, estornos e reembolsos.' },
] as const;

type SectorName = (typeof SECTORS)[number]['name'];

const CATEGORIES: readonly {
  name: string;
  description: string;
  sector: SectorName;
  priority: TicketPriority;
}[] = [
  {
    name: 'Cobrança indevida',
    description: 'Valor cobrado que o consumidor não reconhece ou já pagou.',
    sector: 'Financeiro',
    priority: 'HIGH',
  },
  {
    name: 'Produto com defeito',
    description: 'Produto entregue com defeito ou que deixou de funcionar.',
    sector: 'Atendimento',
    priority: 'MEDIUM',
  },
  {
    name: 'Atraso na entrega',
    description: 'Pedido que não chegou no prazo combinado.',
    sector: 'Atendimento',
    priority: 'MEDIUM',
  },
  {
    name: 'Atendimento',
    description: 'Problemas com o atendimento recebido: demora, má orientação ou falta de retorno.',
    sector: 'Atendimento',
    priority: 'LOW',
  },
  {
    name: 'Cancelamento',
    description: 'Dificuldade para cancelar um contrato, assinatura ou pedido.',
    sector: 'Financeiro',
    priority: 'MEDIUM',
  },
];

const DEMO_ADMIN = { name: 'Administrador Demo', cpf: '11144477735' } as const;

export const DEMO_STAFF: readonly {
  name: string;
  cpf: string;
  code: RoleCode;
  sector: SectorName | null;
}[] = [
  { ...DEMO_ADMIN, code: 'ADMIN', sector: null },
  { name: 'Gerente Demo', cpf: '12345678909', code: 'MANAGER', sector: 'Atendimento' },
  { name: 'Mediador Demo Um', cpf: '39053344705', code: 'MEDIATOR', sector: 'Atendimento' },
  { name: 'Mediador Demo Dois', cpf: '16899535009', code: 'MEDIATOR', sector: 'Financeiro' },
];

/** Every demo employee's password. Public, like the CPFs: demo data only. */
export const DEMO_STAFF_PASSWORD = 'SenhaDemo123!';

export const DEMO_CONSUMER = {
  name: 'Consumidor Demo',
  email: 'consumidor@demo.residencia.test',
  password: 'SenhaDemo123!',
} as const;

const DEMO_ANONYMOUS_SELECTOR = 'demo-anon-showcase';
const DEMO_ANONYMOUS_VERIFIER = 'demo-anon-showcase-verifier-2026';

export const DEMO_TRACKING_CODES = [
  'DEMO-0001',
  'DEMO-0002',
  'DEMO-0003',
  'DEMO-0004',
  'DEMO-0005',
  'DEMO-0006',
  'DEMO-0007',
  'DEMO-0008',
] as const;

const DEMO_BRANDING = {
  logoUrl: null,
  primaryColor: null,
  secondaryColor: null,
  backgroundColor: null,
  supportChannels: [
    'E-mail: atendimento@demo.residencia.test',
    'Telefone: 0800 555 0199 (segunda a sexta, 8h às 18h)',
    'Presencial: Av. Central, 1000 — Sala 402',
  ].join('\n'),
  termsOfUse: [
    'Termos de Uso — Demo Residência',
    '',
    'Este canal recebe reclamações e denúncias de consumidores para tratamento direto, negociação ou mediação.',
    'Os dados fornecidos são utilizados exclusivamente para análise, comunicação sobre o andamento e formalização de acordos.',
  ].join('\n'),
} as const;

export interface DemoSeedResult {
  companyId: string;
  companyCreated: boolean;
  sectorsCreated: number;
  categoriesCreated: number;
  staffCreated: number;
  /** What the database holds for each demo CPF, which may differ if the row already existed. */
  staff: { name: string; roleName: string; cpf: string; existing: boolean }[];
}

export interface DemoShowcaseSeedResult {
  companyId: string;
  brandingCreated: boolean;
  consumersCreated: number;
  ticketsCreated: number;
  consumer: {
    name: string;
    email: string;
    password: string;
    existing: boolean;
  };
}

/**
 * Makes sure the demo company and its data exist, adding only what is missing: an existing
 * company, sector, category or employee is left as it is, except that a demo employee with no
 * password gets the demo one. Safe to run repeatedly.
 */
export async function seedDemo(db: Database): Promise<DemoSeedResult> {
  // Owner access, like signup: there is no company yet to scope a transaction to.
  const [existing] = await db.select().from(company).where(eq(company.slug, DEMO_COMPANY.slug));
  const companyCreated = !existing;
  const { id: companyId } =
    existing ??
    (await createCompany(db, {
      ...DEMO_COMPANY,
      admin: { name: DEMO_ADMIN.name, cpf: DEMO_ADMIN.cpf, password: DEMO_STAFF_PASSWORD },
    }));

  return withCompany(db, companyId, async (tx) => {
    const now = new Date();
    const timestamps = { createdAt: now, updatedAt: now };

    const createdSectors = await tx
      .insert(sector)
      .values(
        SECTORS.map((row) => ({
          id: randomUUID(),
          version: 0,
          companyId,
          name: row.name,
          description: row.description,
          ...timestamps,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: sector.id });
    const sectorIds = new Map(
      (await tx.select({ id: sector.id, name: sector.name }).from(sector)).map((row) => [
        row.name,
        row.id,
      ]),
    );

    const createdCategories = await tx
      .insert(category)
      .values(
        CATEGORIES.map((row) => ({
          id: randomUUID(),
          version: 0,
          companyId,
          name: row.name,
          description: row.description,
          defaultSectorId: sectorIds.get(row.sector) ?? null,
          defaultPriority: row.priority,
          ...timestamps,
        })),
      )
      .onConflictDoNothing()
      .returning({ id: category.id });

    const roles = new Map(
      (await tx.select().from(role)).flatMap((row) => (row.code ? [[row.code, row] as const] : [])),
    );
    let staffCreated = 0;
    const staff: DemoSeedResult['staff'] = [];
    const passwordHash = await hashPassword(DEMO_STAFF_PASSWORD);
    for (const wanted of DEMO_STAFF) {
      const seededRole = roles.get(wanted.code);
      if (!seededRole) {
        throw new Error(`Company ${DEMO_COMPANY.slug} has no ${wanted.code} role`);
      }
      const [inserted] = await tx
        .insert(employee)
        .values({
          id: randomUUID(),
          version: 0,
          companyId,
          name: wanted.name,
          cpf: wanted.cpf,
          passwordHash,
          roleId: seededRole.id,
          sectorId: wanted.sector ? (sectorIds.get(wanted.sector) ?? null) : null,
          ...timestamps,
        })
        .onConflictDoNothing()
        .returning({ id: employee.id });
      // Demo staff seeded before passwords existed get one; a password already set is kept.
      await tx
        .update(employee)
        .set({ passwordHash, updatedAt: now, version: sql`${employee.version} + 1` })
        .where(and(eq(employee.cpf, wanted.cpf), isNull(employee.passwordHash)));
      const [stored] = await tx
        .select({ name: employee.name, roleName: role.name, id: employee.id })
        .from(employee)
        .innerJoin(role, and(eq(role.companyId, employee.companyId), eq(role.id, employee.roleId)))
        .where(eq(employee.cpf, wanted.cpf));
      // Signup creates the first administrator with the company, so it is new in that case too.
      const createdNow = Boolean(inserted) || (companyCreated && wanted.code === 'ADMIN');
      staffCreated += createdNow ? 1 : 0;
      staff.push({
        name: stored?.name ?? wanted.name,
        roleName: stored?.roleName ?? SEEDED_ROLES[wanted.code].name,
        cpf: wanted.cpf,
        existing: !createdNow,
      });
    }

    return {
      companyId,
      companyCreated,
      sectorsCreated: createdSectors.length,
      categoriesCreated: createdCategories.length,
      staffCreated,
      staff,
    };
  });
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const sha256Hex = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex');

const isoDateOffset = (base: Date, daysAgo: number): string => {
  const date = new Date(base.getTime() - daysAgo * DAY_MS);
  return date.toISOString().slice(0, 10);
};

type StaffKey = 'admin' | 'manager' | 'mediatorOne' | 'mediatorTwo';
type ConsumerKey = 'identified' | 'anonymous';

interface ShowcaseEventSpec {
  kind: TicketEventKind;
  actor: 'consumer' | StaffKey | 'system';
  note: string | null;
  hoursAgo: number;
}

interface ShowcaseMessageSpec {
  author: 'consumer' | StaffKey;
  content: string;
  hoursAgo: number;
}

interface ShowcaseConversationSpec {
  type: ConversationType;
  openedHoursAgo: number;
  closedHoursAgo: number | null;
  messages: readonly ShowcaseMessageSpec[];
}

interface ShowcaseAgreementSpec {
  terms: string;
  status: AgreementStatus;
  createdHoursAgo: number;
  deadlineHoursFromNow: number;
  effectiveHoursAgo: number | null;
  acceptances: readonly {
    party: AgreementParty;
    accepted: boolean | null;
    acceptedHoursAgo: number | null;
  }[];
}

interface ShowcaseMediationSpec {
  mediator: StaffKey;
  status: MediationStatus;
  createdHoursAgo: number;
  startedHoursAgo: number;
  closedHoursAgo: number | null;
  agreement?: ShowcaseAgreementSpec;
}

interface ShowcaseSurveySpec {
  status: SatisfactionStatus;
  score: number | null;
  comment: string | null;
  createdHoursAgo: number;
  answeredHoursAgo: number | null;
}

interface ShowcaseNotificationSpec {
  recipient: 'consumer' | StaffKey;
  type: NotificationType;
  content: string;
  read: boolean;
  hoursAgo: number;
}

interface ShowcaseTicketSpec {
  trackingCode: (typeof DEMO_TRACKING_CODES)[number];
  type: TicketType;
  category: string;
  problem: string;
  details: string;
  incidentDaysAgo: number;
  involved: string;
  proposedSolution: string;
  status: TicketStatus;
  priority: TicketPriority;
  consumer: ConsumerKey;
  sector: SectorName | null;
  assignee: StaffKey | null;
  resolutionPath: ResolutionPath | null;
  resolution: string | null;
  createdHoursAgo: number;
  updatedHoursAgo: number;
  resolvedHoursAgo: number | null;
  closedHoursAgo: number | null;
  events: readonly ShowcaseEventSpec[];
  conversations: readonly ShowcaseConversationSpec[];
  mediation?: ShowcaseMediationSpec;
  survey?: ShowcaseSurveySpec;
  notifications: readonly ShowcaseNotificationSpec[];
}

const SHOWCASE_TICKETS: readonly ShowcaseTicketSpec[] = [
  {
    trackingCode: 'DEMO-0001',
    type: 'RECLAMACAO',
    category: 'Atraso na entrega',
    problem: 'Pedido #88412 com entrega atrasada há sete dias úteis.',
    details:
      'A compra foi confirmada com prazo máximo de cinco dias úteis, mas o rastreamento permanece parado no centro de distribuição.',
    incidentDaysAgo: 8,
    involved: 'Transportadora parceira e central de logística',
    proposedSolution: 'Confirmar nova data de entrega ou estornar o valor do frete.',
    status: 'SUBMITTED',
    priority: 'MEDIUM',
    consumer: 'identified',
    sector: null,
    assignee: null,
    resolutionPath: null,
    resolution: null,
    createdHoursAgo: 4,
    updatedHoursAgo: 4,
    resolvedHoursAgo: null,
    closedHoursAgo: null,
    events: [
      {
        kind: 'SUBMITTED',
        actor: 'consumer',
        note: 'Chamado registrado pelo consumidor.',
        hoursAgo: 4,
      },
    ],
    conversations: [],
    notifications: [
      {
        recipient: 'consumer',
        type: 'STATUS_CHANGED',
        content: 'Seu chamado DEMO-0001 foi registrado e aguarda triagem.',
        read: false,
        hoursAgo: 4,
      },
    ],
  },
  {
    trackingCode: 'DEMO-0002',
    type: 'DENUNCIA',
    category: 'Atendimento',
    problem: 'Recusa de emissão de comprovante fiscal em atendimento presencial.',
    details:
      'Durante o atendimento na unidade central, o comprovante de solicitação não foi entregue mesmo após pedido expresso.',
    incidentDaysAgo: 6,
    involved: 'Guichê 03 — Unidade Central',
    proposedSolution: 'Orientar a equipe e disponibilizar comprovante em todos os atendimentos.',
    status: 'ROUTED',
    priority: 'HIGH',
    consumer: 'anonymous',
    sector: 'Atendimento',
    assignee: null,
    resolutionPath: null,
    resolution: null,
    createdHoursAgo: 30,
    updatedHoursAgo: 26,
    resolvedHoursAgo: null,
    closedHoursAgo: null,
    events: [
      {
        kind: 'SUBMITTED',
        actor: 'consumer',
        note: 'Denúncia registrada de forma anônima.',
        hoursAgo: 30,
      },
      {
        kind: 'ROUTED',
        actor: 'manager',
        note: 'Encaminhado ao setor Atendimento para apuração prioritária.',
        hoursAgo: 27,
      },
      {
        kind: 'PRIORITISED',
        actor: 'manager',
        note: 'Prioridade definida como Alta por envolver atendimento presencial.',
        hoursAgo: 26,
      },
    ],
    conversations: [],
    notifications: [
      {
        recipient: 'consumer',
        type: 'STATUS_CHANGED',
        content: 'Sua denúncia DEMO-0002 foi encaminhada ao setor Atendimento.',
        read: true,
        hoursAgo: 27,
      },
    ],
  },
  {
    trackingCode: 'DEMO-0003',
    type: 'RECLAMACAO',
    category: 'Produto com defeito',
    problem: 'Cafeteira elétrica apresentou falha de aquecimento no segundo dia de uso.',
    details:
      'O equipamento liga o indicador luminoso, porém a água não aquece e o reservatório apresenta vazamento na base.',
    incidentDaysAgo: 10,
    involved: 'Loja virtual e assistência técnica',
    proposedSolution: 'Troca imediata por produto novo ou devolução integral do valor pago.',
    status: 'IN_SERVICE',
    priority: 'MEDIUM',
    consumer: 'identified',
    sector: 'Atendimento',
    assignee: 'mediatorOne',
    resolutionPath: null,
    resolution: null,
    createdHoursAgo: 52,
    updatedHoursAgo: 18,
    resolvedHoursAgo: null,
    closedHoursAgo: null,
    events: [
      { kind: 'SUBMITTED', actor: 'consumer', note: null, hoursAgo: 52 },
      { kind: 'ROUTED', actor: 'manager', note: 'Encaminhado ao setor Atendimento.', hoursAgo: 50 },
      {
        kind: 'ASSIGNED',
        actor: 'mediatorOne',
        note: 'Atendimento assumido por Mediador Demo Um.',
        hoursAgo: 48,
      },
      {
        kind: 'REPLIED',
        actor: 'mediatorOne',
        note: 'Solicitado número de série e foto da etiqueta do aparelho.',
        hoursAgo: 46,
      },
    ],
    conversations: [
      {
        type: 'ATTENDANCE',
        openedHoursAgo: 48,
        closedHoursAgo: null,
        messages: [
          {
            author: 'mediatorOne',
            content:
              'Olá! Já iniciamos a análise do defeito relatado. Pode confirmar o número de série na base do produto?',
            hoursAgo: 46,
          },
          {
            author: 'consumer',
            content:
              'Claro, o número de série é CF-2026-99410. O vazamento continua sempre que ligo.',
            hoursAgo: 32,
          },
          {
            author: 'mediatorOne',
            content:
              'Recebido! Validamos a garantia e estamos gerando a autorização de postagem reversa para substituição.',
            hoursAgo: 18,
          },
        ],
      },
    ],
    notifications: [
      {
        recipient: 'consumer',
        type: 'NEW_MESSAGE',
        content: 'Você recebeu uma nova mensagem no chamado DEMO-0003.',
        read: false,
        hoursAgo: 18,
      },
      {
        recipient: 'mediatorOne',
        type: 'NEW_MESSAGE',
        content: 'O consumidor respondeu no chamado DEMO-0003.',
        read: false,
        hoursAgo: 32,
      },
    ],
  },
  {
    trackingCode: 'DEMO-0004',
    type: 'RECLAMACAO',
    category: 'Cobrança indevida',
    problem: 'Lançamento duplicado na fatura mensal de outubro.',
    details:
      'Foram debitadas duas parcelas de R$ 149,90 no mesmo dia referentes à mesma assinatura.',
    incidentDaysAgo: 14,
    involved: 'Equipe de faturamento',
    proposedSolution: 'Estorno da cobrança duplicada na próxima fatura ou via PIX.',
    status: 'IN_NEGOTIATION',
    priority: 'HIGH',
    consumer: 'identified',
    sector: 'Financeiro',
    assignee: 'mediatorTwo',
    resolutionPath: 'NEGOTIATION',
    resolution: null,
    createdHoursAgo: 76,
    updatedHoursAgo: 20,
    resolvedHoursAgo: null,
    closedHoursAgo: null,
    events: [
      { kind: 'SUBMITTED', actor: 'consumer', note: null, hoursAgo: 76 },
      { kind: 'ROUTED', actor: 'admin', note: 'Encaminhado ao setor Financeiro.', hoursAgo: 74 },
      { kind: 'ASSIGNED', actor: 'mediatorTwo', note: null, hoursAgo: 72 },
      {
        kind: 'REPLIED',
        actor: 'mediatorTwo',
        note: 'Duplicidade confirmada no sistema.',
        hoursAgo: 70,
      },
      {
        kind: 'RESOLUTION_PATH_CHOSEN',
        actor: 'mediatorTwo',
        note: 'Caminho de negociação direta selecionado para ajuste financeiro.',
        hoursAgo: 68,
      },
    ],
    conversations: [
      {
        type: 'ATTENDANCE',
        openedHoursAgo: 72,
        closedHoursAgo: null,
        messages: [
          {
            author: 'mediatorTwo',
            content:
              'Confirmamos a cobrança duplicada de R$ 149,90. Podemos realizar o estorno integral via PIX em 48 horas ou crédito em dobro na fatura seguinte. Qual prefere?',
            hoursAgo: 70,
          },
          {
            author: 'consumer',
            content: 'Prefiro o estorno via PIX para a mesma conta utilizada no pagamento.',
            hoursAgo: 20,
          },
        ],
      },
    ],
    notifications: [
      {
        recipient: 'consumer',
        type: 'STATUS_CHANGED',
        content: 'Seu chamado DEMO-0004 entrou em negociação.',
        read: false,
        hoursAgo: 68,
      },
    ],
  },
  {
    trackingCode: 'DEMO-0005',
    type: 'RECLAMACAO',
    category: 'Cancelamento',
    problem: 'Multa rescisória cobrada após cancelamento dentro do prazo de arrependimento.',
    details:
      'Solicitei o cancelamento no quinto dia após a contratação online, mas foi gerada multa de fidelidade.',
    incidentDaysAgo: 12,
    involved: 'Central de retenção e cobrança',
    proposedSolution: 'Cancelamento imediato sem multa e devolução do valor pago.',
    status: 'IN_MEDIATION',
    priority: 'HIGH',
    consumer: 'identified',
    sector: 'Financeiro',
    assignee: 'mediatorTwo',
    resolutionPath: 'MEDIATION',
    resolution: null,
    createdHoursAgo: 96,
    updatedHoursAgo: 6,
    resolvedHoursAgo: null,
    closedHoursAgo: null,
    events: [
      { kind: 'SUBMITTED', actor: 'consumer', note: null, hoursAgo: 96 },
      { kind: 'ROUTED', actor: 'admin', note: 'Encaminhado ao setor Financeiro.', hoursAgo: 94 },
      { kind: 'ASSIGNED', actor: 'mediatorTwo', note: null, hoursAgo: 92 },
      {
        kind: 'REPLIED',
        actor: 'mediatorTwo',
        note: 'Caso encaminhado para mediação.',
        hoursAgo: 88,
      },
      {
        kind: 'RESOLUTION_PATH_CHOSEN',
        actor: 'mediatorTwo',
        note: 'Encaminhado para sessão de mediação.',
        hoursAgo: 84,
      },
      {
        kind: 'MEDIATION_ACCEPTED',
        actor: 'mediatorTwo',
        note: 'Mediação aceita por Mediador Demo Dois.',
        hoursAgo: 80,
      },
      {
        kind: 'AGREEMENT_RECORDED',
        actor: 'mediatorTwo',
        note: 'Proposta de acordo enviada para aceite do consumidor.',
        hoursAgo: 6,
      },
    ],
    conversations: [
      {
        type: 'ATTENDANCE',
        openedHoursAgo: 92,
        closedHoursAgo: null,
        messages: [
          {
            author: 'mediatorTwo',
            content:
              'Recebemos sua contestação de multa rescisória e encaminhamos o caso para mediação para formalizar o cancelamento sem ônus.',
            hoursAgo: 88,
          },
          {
            author: 'consumer',
            content: 'Obrigado, aguardo os termos formais para confirmar.',
            hoursAgo: 85,
          },
        ],
      },
      {
        type: 'MEDIATION',
        openedHoursAgo: 80,
        closedHoursAgo: null,
        messages: [
          {
            author: 'mediatorTwo',
            content:
              'Iniciamos a mediação. A empresa concorda com o cancelamento sem multa e reembolso total em até 5 dias úteis.',
            hoursAgo: 40,
          },
          {
            author: 'consumer',
            content:
              'Concordo com as condições apresentadas. Pode disponibilizar o termo para aceite.',
            hoursAgo: 12,
          },
        ],
      },
    ],
    mediation: {
      mediator: 'mediatorTwo',
      status: 'AGREEMENT_PENDING',
      createdHoursAgo: 84,
      startedHoursAgo: 80,
      closedHoursAgo: null,
      agreement: {
        terms:
          'A Demo Residência cancela integralmente o contrato sem cobrança de multa rescisória e realiza o estorno de R$ 289,00 em até 5 dias úteis na mesma conta de origem.',
        status: 'PENDING',
        createdHoursAgo: 6,
        deadlineHoursFromNow: 14 * 24,
        effectiveHoursAgo: null,
        acceptances: [
          { party: 'COMPANY', accepted: true, acceptedHoursAgo: 6 },
          { party: 'CONSUMER', accepted: null, acceptedHoursAgo: null },
        ],
      },
    },
    notifications: [
      {
        recipient: 'consumer',
        type: 'MEDIATION_STARTED',
        content: 'A mediação do chamado DEMO-0005 foi iniciada.',
        read: true,
        hoursAgo: 80,
      },
      {
        recipient: 'consumer',
        type: 'AGREEMENT_PENDING',
        content: 'Há uma proposta de acordo aguardando seu aceite no chamado DEMO-0005.',
        read: false,
        hoursAgo: 6,
      },
      {
        recipient: 'mediatorTwo',
        type: 'NEW_MESSAGE',
        content: 'O consumidor respondeu na mediação do chamado DEMO-0005.',
        read: true,
        hoursAgo: 12,
      },
    ],
  },
  {
    trackingCode: 'DEMO-0006',
    type: 'RECLAMACAO',
    category: 'Cobrança indevida',
    problem: 'Cobrança de seguro opcional incluído sem autorização na fatura.',
    details:
      'Identifiquei a taxa mensal de proteção estendida de R$ 29,90 por três meses consecutivos sem contratação prévia.',
    incidentDaysAgo: 20,
    involved: 'Financeiro e comercial',
    proposedSolution: 'Cancelamento do seguro e reembolso das três parcelas cobradas.',
    status: 'RESOLVED',
    priority: 'HIGH',
    consumer: 'identified',
    sector: 'Financeiro',
    assignee: 'mediatorTwo',
    resolutionPath: 'MEDIATION',
    resolution:
      'Acordo formalizado entre as partes com cancelamento do adicional e estorno de R$ 89,70.',
    createdHoursAgo: 140,
    updatedHoursAgo: 24,
    resolvedHoursAgo: 24,
    closedHoursAgo: null,
    events: [
      { kind: 'SUBMITTED', actor: 'consumer', note: null, hoursAgo: 140 },
      { kind: 'ROUTED', actor: 'admin', note: 'Encaminhado ao setor Financeiro.', hoursAgo: 136 },
      { kind: 'ASSIGNED', actor: 'mediatorTwo', note: null, hoursAgo: 132 },
      {
        kind: 'REPLIED',
        actor: 'mediatorTwo',
        note: 'Análise das faturas concluída.',
        hoursAgo: 128,
      },
      {
        kind: 'RESOLUTION_PATH_CHOSEN',
        actor: 'mediatorTwo',
        note: 'Mediação escolhida.',
        hoursAgo: 120,
      },
      { kind: 'MEDIATION_ACCEPTED', actor: 'mediatorTwo', note: null, hoursAgo: 116 },
      { kind: 'AGREEMENT_RECORDED', actor: 'mediatorTwo', note: null, hoursAgo: 72 },
      {
        kind: 'RESULT_FORMALISED',
        actor: 'consumer',
        note: 'Acordo aceito por ambas as partes.',
        hoursAgo: 48,
      },
      {
        kind: 'RESOLVED',
        actor: 'mediatorTwo',
        note: 'Estorno processado e comprovante encaminhado ao consumidor.',
        hoursAgo: 24,
      },
    ],
    conversations: [
      {
        type: 'ATTENDANCE',
        openedHoursAgo: 132,
        closedHoursAgo: 24,
        messages: [
          {
            author: 'mediatorTwo',
            content: 'Auditamos as três faturas e confirmamos a ausência de adesão ao seguro.',
            hoursAgo: 128,
          },
        ],
      },
      {
        type: 'MEDIATION',
        openedHoursAgo: 116,
        closedHoursAgo: 40,
        messages: [
          {
            author: 'mediatorTwo',
            content:
              'Registramos o termo com estorno integral das três cobranças e exclusão definitiva.',
            hoursAgo: 72,
          },
          {
            author: 'consumer',
            content: 'Acordo aceito! Agradeço a transparência na condução.',
            hoursAgo: 48,
          },
        ],
      },
    ],
    mediation: {
      mediator: 'mediatorTwo',
      status: 'CLOSED',
      createdHoursAgo: 120,
      startedHoursAgo: 116,
      closedHoursAgo: 40,
      agreement: {
        terms:
          'Cancelamento imediato do serviço de proteção estendida e estorno integral de R$ 89,70 em conta bancária indicada pelo consumidor.',
        status: 'EFFECTIVE',
        createdHoursAgo: 72,
        deadlineHoursFromNow: 7 * 24,
        effectiveHoursAgo: 48,
        acceptances: [
          { party: 'COMPANY', accepted: true, acceptedHoursAgo: 72 },
          { party: 'CONSUMER', accepted: true, acceptedHoursAgo: 48 },
        ],
      },
    },
    survey: {
      status: 'PENDING',
      score: null,
      comment: null,
      createdHoursAgo: 24,
      answeredHoursAgo: null,
    },
    notifications: [
      {
        recipient: 'consumer',
        type: 'STATUS_CHANGED',
        content: 'Seu chamado DEMO-0006 foi resolvido. Responda à pesquisa de satisfação.',
        read: false,
        hoursAgo: 24,
      },
    ],
  },
  {
    trackingCode: 'DEMO-0007',
    type: 'RECLAMACAO',
    category: 'Produto com defeito',
    problem: 'Fone sem fio recebido com o lado esquerdo sem áudio.',
    details:
      'Mesmo após carga completa e pareamento em dois aparelhos diferentes, o lado esquerdo não reproduz som.',
    incidentDaysAgo: 18,
    involved: 'Setor de pós-venda',
    proposedSolution: 'Envio de novo produto em perfeito funcionamento.',
    status: 'CLOSED',
    priority: 'LOW',
    consumer: 'identified',
    sector: 'Atendimento',
    assignee: 'mediatorOne',
    resolutionPath: 'OTHER',
    resolution: 'Unidade defeituosa recolhida e novo produto entregue e testado pelo consumidor.',
    createdHoursAgo: 190,
    updatedHoursAgo: 48,
    resolvedHoursAgo: 72,
    closedHoursAgo: 48,
    events: [
      { kind: 'SUBMITTED', actor: 'consumer', note: null, hoursAgo: 190 },
      { kind: 'ROUTED', actor: 'manager', note: null, hoursAgo: 186 },
      { kind: 'ASSIGNED', actor: 'mediatorOne', note: null, hoursAgo: 184 },
      { kind: 'REPLIED', actor: 'mediatorOne', note: 'Troca expressa autorizada.', hoursAgo: 180 },
      {
        kind: 'RESOLUTION_PATH_CHOSEN',
        actor: 'mediatorOne',
        note: 'Troca direta pelo pós-venda.',
        hoursAgo: 176,
      },
      {
        kind: 'RESOLVED',
        actor: 'mediatorOne',
        note: 'Novo fone entregue ao consumidor.',
        hoursAgo: 72,
      },
      {
        kind: 'CLOSED',
        actor: 'mediatorOne',
        note: 'Caso encerrado após confirmação.',
        hoursAgo: 48,
      },
    ],
    conversations: [
      {
        type: 'ATTENDANCE',
        openedHoursAgo: 184,
        closedHoursAgo: 48,
        messages: [
          {
            author: 'mediatorOne',
            content:
              'Autorizamos o envio de uma unidade nova sem custo adicional. Código de rastreio enviado.',
            hoursAgo: 180,
          },
          {
            author: 'consumer',
            content: 'Produto chegou hoje e está funcionando perfeitamente. Muito obrigado!',
            hoursAgo: 75,
          },
        ],
      },
    ],
    survey: {
      status: 'ANSWERED',
      score: 5,
      comment: 'Atendimento rápido e troca feita sem burocracia.',
      createdHoursAgo: 72,
      answeredHoursAgo: 60,
    },
    notifications: [
      {
        recipient: 'consumer',
        type: 'STATUS_CHANGED',
        content: 'Seu chamado DEMO-0007 foi encerrado.',
        read: true,
        hoursAgo: 48,
      },
    ],
  },
  {
    trackingCode: 'DEMO-0008',
    type: 'DENUNCIA',
    category: 'Atendimento',
    problem: 'Oferta de serviço com informação divergente sobre carência contratual.',
    details:
      'No atendimento telefônico foi informado que não havia carência, porém o contrato enviado exigia permanência de 12 meses.',
    incidentDaysAgo: 25,
    involved: 'Equipe de televendas',
    proposedSolution: 'Revisão do roteiro de vendas e correção das condições ofertadas.',
    status: 'CLOSED',
    priority: 'MEDIUM',
    consumer: 'anonymous',
    sector: 'Atendimento',
    assignee: 'mediatorOne',
    resolutionPath: 'MEDIATION',
    resolution:
      'Mediação encerrada sem acordo formal; auditoria interna aplicada e roteiro de vendas corrigido.',
    createdHoursAgo: 240,
    updatedHoursAgo: 96,
    resolvedHoursAgo: 120,
    closedHoursAgo: 96,
    events: [
      { kind: 'SUBMITTED', actor: 'consumer', note: null, hoursAgo: 240 },
      { kind: 'ROUTED', actor: 'manager', note: null, hoursAgo: 236 },
      { kind: 'ASSIGNED', actor: 'mediatorOne', note: null, hoursAgo: 232 },
      {
        kind: 'REPLIED',
        actor: 'mediatorOne',
        note: 'Gravação da chamada solicitada para análise.',
        hoursAgo: 226,
      },
      {
        kind: 'RESOLUTION_PATH_CHOSEN',
        actor: 'mediatorOne',
        note: 'Encaminhado para mediação.',
        hoursAgo: 210,
      },
      { kind: 'MEDIATION_ACCEPTED', actor: 'mediatorOne', note: null, hoursAgo: 204 },
      {
        kind: 'NO_AGREEMENT_RECORDED',
        actor: 'mediatorOne',
        note: 'Partes não chegaram a consenso sobre compensação adicional.',
        hoursAgo: 150,
      },
      {
        kind: 'RESOLVED',
        actor: 'mediatorOne',
        note: 'Medida corretiva interna concluída e comunicada.',
        hoursAgo: 120,
      },
      { kind: 'CLOSED', actor: 'mediatorOne', note: 'Denúncia encerrada.', hoursAgo: 96 },
    ],
    conversations: [
      {
        type: 'ATTENDANCE',
        openedHoursAgo: 232,
        closedHoursAgo: 96,
        messages: [
          {
            author: 'mediatorOne',
            content:
              'Obrigado pelo relato. Solicitamos a gravação do atendimento para verificação.',
            hoursAgo: 226,
          },
        ],
      },
      {
        type: 'MEDIATION',
        openedHoursAgo: 204,
        closedHoursAgo: 150,
        messages: [
          {
            author: 'mediatorOne',
            content:
              'Apresentamos a proposta de isenção de carência e revisão do contrato, porém não houve aceite quanto ao prazo de adequação.',
            hoursAgo: 156,
          },
        ],
      },
    ],
    mediation: {
      mediator: 'mediatorOne',
      status: 'CLOSED',
      createdHoursAgo: 210,
      startedHoursAgo: 204,
      closedHoursAgo: 150,
    },
    survey: {
      status: 'ANSWERED',
      score: 4,
      comment: 'O relato foi tratado com seriedade e retorno claro.',
      createdHoursAgo: 120,
      answeredHoursAgo: 108,
    },
    notifications: [
      {
        recipient: 'consumer',
        type: 'STATUS_CHANGED',
        content: 'Sua denúncia DEMO-0008 foi encerrada.',
        read: true,
        hoursAgo: 96,
      },
    ],
  },
];

/**
 * Populates a complete, presentation-ready showcase inside `demo-residencia`:
 * company branding, an identified + anonymous demo consumer, and 8 deterministic
 * chamados (`DEMO-0001`..`DEMO-0008`) spanning every lifecycle status, conversations,
 * mediations, agreements, notifications, and satisfaction surveys.
 * Strictly idempotent: rerunning adds nothing and produces zero duplicates.
 */
export async function seedDemoShowcase(db: Database): Promise<DemoShowcaseSeedResult> {
  const base = await seedDemo(db);
  const { companyId } = base;

  return withCompany(db, companyId, async (tx) => {
    const now = new Date();
    const atHoursAgo = (hours: number) => new Date(now.getTime() - hours * HOUR_MS);
    const timestamps = { createdAt: now, updatedAt: now };

    const insertedBranding = await tx
      .insert(companyBranding)
      .values({
        id: randomUUID(),
        version: 0,
        companyId,
        ...DEMO_BRANDING,
        ...timestamps,
      })
      .onConflictDoNothing()
      .returning({ id: companyBranding.id });
    const brandingCreated = insertedBranding.length > 0;

    let consumersCreated = 0;
    const [existingIdentified] = await tx
      .select()
      .from(consumer)
      .where(eq(consumer.email, DEMO_CONSUMER.email));
    let identifiedConsumerId = existingIdentified?.id;
    const identifiedExisted = Boolean(existingIdentified);
    if (!identifiedConsumerId) {
      const passwordHash = await hashPassword(DEMO_CONSUMER.password);
      const [created] = await tx
        .insert(consumer)
        .values({
          id: randomUUID(),
          version: 0,
          companyId,
          name: DEMO_CONSUMER.name,
          email: DEMO_CONSUMER.email,
          passwordHash,
          ...timestamps,
        })
        .onConflictDoNothing()
        .returning({ id: consumer.id });
      if (created) {
        consumersCreated += 1;
        identifiedConsumerId = created.id;
      } else {
        const [refetched] = await tx
          .select({ id: consumer.id })
          .from(consumer)
          .where(eq(consumer.email, DEMO_CONSUMER.email));
        identifiedConsumerId = refetched?.id;
      }
    }
    if (!identifiedConsumerId) {
      throw new Error('Failed to ensure demo identified consumer');
    }

    const [createdAnon] = await tx
      .insert(consumer)
      .values({
        id: randomUUID(),
        version: 0,
        companyId,
        keySelector: DEMO_ANONYMOUS_SELECTOR,
        keyVerifierHash: hashVerifier(DEMO_ANONYMOUS_VERIFIER),
        ...timestamps,
      })
      .onConflictDoNothing()
      .returning({ id: consumer.id });
    if (createdAnon) {
      consumersCreated += 1;
    }
    const [storedAnon] = await tx
      .select({ id: consumer.id })
      .from(consumer)
      .where(eq(consumer.keySelector, DEMO_ANONYMOUS_SELECTOR));
    if (!storedAnon) {
      throw new Error('Failed to ensure demo anonymous consumer');
    }

    const consumers: Record<ConsumerKey, string> = {
      identified: identifiedConsumerId,
      anonymous: storedAnon.id,
    };

    const sectorIds = new Map(
      (await tx.select({ id: sector.id, name: sector.name }).from(sector)).map((row) => [
        row.name,
        row.id,
      ]),
    );
    const categoryIds = new Map(
      (await tx.select({ id: category.id, name: category.name }).from(category)).map((row) => [
        row.name,
        row.id,
      ]),
    );
    const employeeByCpf = new Map(
      (await tx.select({ id: employee.id, cpf: employee.cpf }).from(employee)).map((row) => [
        row.cpf,
        row.id,
      ]),
    );

    const staffIdOf = (cpf: string): string => {
      const id = employeeByCpf.get(cpf);
      if (!id) throw new Error(`Demo staff with CPF ${cpf} not found`);
      return id;
    };
    const staffIds: Record<StaffKey, string> = {
      admin: staffIdOf('11144477735'),
      manager: staffIdOf('12345678909'),
      mediatorOne: staffIdOf('39053344705'),
      mediatorTwo: staffIdOf('16899535009'),
    };

    const resolveActor = (
      actor: 'consumer' | StaffKey | 'system',
      consumerId: string,
    ): { kind: ActorKind; id: string | null } => {
      if (actor === 'system') return { kind: 'SYSTEM', id: null };
      if (actor === 'consumer') return { kind: 'CONSUMER', id: consumerId };
      return { kind: 'EMPLOYEE', id: staffIds[actor] };
    };

    let ticketsCreated = 0;

    for (const spec of SHOWCASE_TICKETS) {
      const categoryId = categoryIds.get(spec.category);
      if (!categoryId) {
        throw new Error(`Demo category "${spec.category}" not found`);
      }
      const consumerId = consumers[spec.consumer];
      const sectorId = spec.sector ? (sectorIds.get(spec.sector) ?? null) : null;
      const assigneeId = spec.assignee ? staffIds[spec.assignee] : null;
      let ticketId: string = randomUUID();

      const createdAt = atHoursAgo(spec.createdHoursAgo);
      const resolvedAt = spec.resolvedHoursAgo !== null ? atHoursAgo(spec.resolvedHoursAgo) : null;
      const closedAt = spec.closedHoursAgo !== null ? atHoursAgo(spec.closedHoursAgo) : null;
      const firstResponseDueAt = new Date(createdAt.getTime() + 10 * 24 * 60 * 60 * 1000);
      const consumerReplyDueAt =
        resolvedAt !== null ? new Date(resolvedAt.getTime() + 10 * 24 * 60 * 60 * 1000) : null;

      const [insertedTicket] = await tx
        .insert(ticket)
        .values({
          id: ticketId,
          version: 0,
          companyId,
          type: spec.type,
          categoryId,
          problem: spec.problem,
          details: spec.details,
          incidentDate: isoDateOffset(now, spec.incidentDaysAgo),
          involved: spec.involved,
          proposedSolution: spec.proposedSolution,
          status: spec.status,
          priority: spec.priority,
          consumerId,
          trackingCode: spec.trackingCode,
          sectorId,
          assigneeId,
          resolutionPath: spec.resolutionPath,
          resolution: spec.resolution,
          createdAt,
          updatedAt: atHoursAgo(spec.updatedHoursAgo),
          resolvedAt,
          closedAt,
          firstResponseDueAt,
          firstRespondedAt: resolvedAt,
          consumerReplyDueAt,
        })
        .onConflictDoNothing()
        .returning({ id: ticket.id });

      if (insertedTicket) {
        ticketsCreated += 1;
      } else {
        const [existingTicket] = await tx
          .select({ id: ticket.id })
          .from(ticket)
          .where(and(eq(ticket.companyId, companyId), eq(ticket.trackingCode, spec.trackingCode)));
        if (!existingTicket) {
          throw new Error(`Existing demo ticket "${spec.trackingCode}" not found`);
        }
        ticketId = existingTicket.id;
      }

      if (spec.events.length > 0) {
        const existingEvent = await tx
          .select({ id: ticketEvent.id })
          .from(ticketEvent)
          .where(eq(ticketEvent.ticketId, ticketId))
          .limit(1);
        if (existingEvent.length === 0) {
          await tx.insert(ticketEvent).values(
            spec.events.map((event) => {
              const actor = resolveActor(event.actor, consumerId);
              return {
                id: randomUUID(),
                version: 0,
                companyId,
                ticketId,
                kind: event.kind,
                actorKind: actor.kind,
                actorId: actor.id,
                note: event.note,
                occurredAt: atHoursAgo(event.hoursAgo),
              };
            }),
          );
        }
      }

      let mediationConversationId: string | null = null;
      for (const convSpec of spec.conversations) {
        const [existingConversation] = await tx
          .select({ id: conversation.id })
          .from(conversation)
          .where(and(eq(conversation.ticketId, ticketId), eq(conversation.type, convSpec.type)));
        const conversationId = existingConversation?.id ?? randomUUID();
        if (convSpec.type === 'MEDIATION') {
          mediationConversationId = conversationId;
        }
        if (!existingConversation) {
          await tx.insert(conversation).values({
            id: conversationId,
            version: 0,
            companyId,
            ticketId,
            type: convSpec.type,
            openedAt: atHoursAgo(convSpec.openedHoursAgo),
            closedAt: convSpec.closedHoursAgo !== null ? atHoursAgo(convSpec.closedHoursAgo) : null,
          });
        }
        if (convSpec.messages.length > 0) {
          const existingMessage = await tx
            .select({ id: message.id })
            .from(message)
            .where(eq(message.conversationId, conversationId))
            .limit(1);
          if (existingMessage.length === 0) {
            await tx.insert(message).values(
              convSpec.messages.map((msg) => {
                const author = resolveActor(msg.author, consumerId);
                return {
                  id: randomUUID(),
                  version: 0,
                  companyId,
                  conversationId,
                  authorKind: author.kind,
                  authorId: author.id,
                  content: msg.content,
                  sentAt: atHoursAgo(msg.hoursAgo),
                };
              }),
            );
          }
        }
      }

      if (spec.mediation) {
        const med = spec.mediation;
        const [existingMediation] = await tx
          .select({ id: mediation.id })
          .from(mediation)
          .where(eq(mediation.ticketId, ticketId))
          .limit(1);
        const mediationId = existingMediation?.id ?? randomUUID();
        if (!existingMediation) {
          const createdAt = atHoursAgo(med.createdHoursAgo);
          const closedAt = med.closedHoursAgo !== null ? atHoursAgo(med.closedHoursAgo) : null;
          await tx.insert(mediation).values({
            id: mediationId,
            version: 0,
            companyId,
            ticketId,
            mediatorId: staffIds[med.mediator],
            conversationId: mediationConversationId,
            status: med.status,
            refusalJustification: null,
            responseDeadlineAt: null,
            startedAt: atHoursAgo(med.startedHoursAgo),
            closedAt,
            createdAt,
            updatedAt: closedAt ?? atHoursAgo(med.startedHoursAgo),
          });
        }

        if (med.agreement) {
          const agr = med.agreement;
          const [existingAgreement] = await tx
            .select({ id: agreement.id })
            .from(agreement)
            .where(eq(agreement.mediationId, mediationId))
            .limit(1);
          const agreementId = existingAgreement?.id ?? randomUUID();
          if (!existingAgreement) {
            await tx.insert(agreement).values({
              id: agreementId,
              version: 0,
              companyId,
              ticketId,
              mediationId,
              terms: agr.terms,
              termsHash: sha256Hex(agr.terms),
              status: agr.status,
              acceptanceDeadlineAt: new Date(now.getTime() + agr.deadlineHoursFromNow * HOUR_MS),
              createdAt: atHoursAgo(agr.createdHoursAgo),
              effectiveAt:
                agr.effectiveHoursAgo !== null ? atHoursAgo(agr.effectiveHoursAgo) : null,
            });
          }

          const existingParties = new Set(
            (
              await tx
                .select({ party: agreementAcceptance.party })
                .from(agreementAcceptance)
                .where(eq(agreementAcceptance.agreementId, agreementId))
            ).map((row) => row.party),
          );
          const missingAcceptances = agr.acceptances.filter(
            (acceptance) => !existingParties.has(acceptance.party),
          );
          if (missingAcceptances.length > 0) {
            await tx.insert(agreementAcceptance).values(
              missingAcceptances.map((acceptance) => ({
                id: randomUUID(),
                version: 0,
                companyId,
                agreementId,
                party: acceptance.party,
                accepted: acceptance.accepted,
                acceptedAt:
                  acceptance.acceptedHoursAgo !== null
                    ? atHoursAgo(acceptance.acceptedHoursAgo)
                    : null,
              })),
            );
          }
        }
      }

      if (spec.survey) {
        const srv = spec.survey;
        const existingSurvey = await tx
          .select({ id: satisfactionSurvey.id })
          .from(satisfactionSurvey)
          .where(eq(satisfactionSurvey.ticketId, ticketId))
          .limit(1);
        if (existingSurvey.length === 0) {
          await tx.insert(satisfactionSurvey).values({
            id: randomUUID(),
            version: 0,
            companyId,
            ticketId,
            consumerId,
            status: srv.status,
            score: srv.score,
            comment: srv.comment,
            createdAt: atHoursAgo(srv.createdHoursAgo),
            answeredAt: srv.answeredHoursAgo !== null ? atHoursAgo(srv.answeredHoursAgo) : null,
          });
        }
      }

      if (spec.notifications.length > 0) {
        const existingNotification = await tx
          .select({ id: notification.id })
          .from(notification)
          .where(eq(notification.ticketId, ticketId))
          .limit(1);
        if (existingNotification.length === 0) {
          await tx.insert(notification).values(
            spec.notifications.map((item) => {
              const createdAt = atHoursAgo(item.hoursAgo);
              return {
                id: randomUUID(),
                version: 0,
                companyId,
                consumerId: item.recipient === 'consumer' ? consumerId : null,
                employeeId: item.recipient === 'consumer' ? null : staffIds[item.recipient],
                ticketId,
                type: item.type,
                content: item.content,
                readAt: item.read ? createdAt : null,
                createdAt,
              };
            }),
          );
        }
      }
    }

    return {
      companyId,
      brandingCreated,
      consumersCreated,
      ticketsCreated,
      consumer: {
        name: DEMO_CONSUMER.name,
        email: DEMO_CONSUMER.email,
        password: DEMO_CONSUMER.password,
        existing: identifiedExisted,
      },
    };
  });
}
