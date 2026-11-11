import type { TicketStatus } from '../../features/tickets/ticket-types'

function Status({ value }: { value: TicketStatus }) {
  return <span className={`status status-${value.toLowerCase().replace(' ', '-').replace('ç', 'c')}`}><i />{value}</span>
}

export default Status
