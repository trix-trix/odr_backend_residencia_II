import type { TicketEvent } from '../../features/tickets/ticket-types'

function TicketTimeline({ events }: { events: TicketEvent[] }) {
  return (
    <div className="timeline">
      <h3>Histórico do atendimento</h3>
      {events.map((event) => <div key={event.id}><i /><span><strong>{event.title}</strong><small>{event.date}</small></span></div>)}
    </div>
  )
}

export default TicketTimeline
