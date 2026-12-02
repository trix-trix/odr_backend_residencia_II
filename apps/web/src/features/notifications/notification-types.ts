import type { NotificationType } from '@residencia/contracts';
import {
  CircleAlertIcon,
  ClipboardListIcon,
  FileSignatureIcon,
  HandshakeIcon,
  MailWarningIcon,
  MessageSquareIcon,
  type LucideIcon,
} from 'lucide-react';

export const notificationTypes = {
  STATUS_CHANGED: { label: 'Alteração de situação', icon: ClipboardListIcon },
  MEDIATION_STARTED: { label: 'Mediação iniciada', icon: HandshakeIcon },
  AGREEMENT_PENDING: { label: 'Acordo pendente', icon: FileSignatureIcon },
  NEW_MESSAGE: { label: 'Nova mensagem', icon: MessageSquareIcon },
  MISSING_TOP_LEVEL_ALERT: { label: 'Alerta pendente', icon: CircleAlertIcon },
  EMAIL_DELIVERY_FAILED: { label: 'Falha no envio de e-mail', icon: MailWarningIcon },
} satisfies Record<NotificationType, { label: string; icon: LucideIcon }>;
