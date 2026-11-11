import { Check, Paperclip } from 'lucide-react'
import type { ChatMessage as ChatMessageType } from '../../features/tickets/ticket-types'

function Message({ message }: { message: ChatMessageType }) {
  return <div className={`message ${message.author === 'staff' ? 'outgoing' : 'incoming'}`}>
    {message.text}{message.attachmentName && <small className="message-attachment"><Paperclip size={12} /> {message.attachmentName} · local</small>}
    <time>{message.time}{message.author === 'staff' && <> <Check size={13} aria-label="Adicionada localmente" /></>}</time>
  </div>
}

export default Message
