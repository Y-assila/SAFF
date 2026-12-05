import type { Database } from '../../lib/database.types'

export type TicketStatus = Database['public']['Enums']['ticket_status']
export type QueueStatus = Database['public']['Enums']['queue_status']
export type SkipReason = Database['public']['Enums']['skip_reason']
export type LineStatus = Database['public']['Enums']['line_status']

export const ACTIVE_STATUSES = ['waiting', 'getting_ready', 'on_the_way', 'arrived', 'in_service'] as const
export const CALLED_STATUSES: readonly TicketStatus[] = ['getting_ready', 'on_the_way', 'arrived']
export const SKIP_REASONS: readonly SkipReason[] = ['no_show_after_grace', 'unreachable', 'invalid_phone', 'barber_override']

export interface QueueSession {
  id: string
  shop_id: string
  queue_date: string
  status: QueueStatus
  version: number
}

/** One barber's line in today's shop day (decision D-19). */
export interface QueueLine {
  id: string
  barber_id: string | null
  display_name: string
  status: LineStatus
}

/** Barber-visible ticket columns only (the phone column is not granted; never select *). */
export interface QueueTicket {
  id: string
  ticket_number: number
  /** What people see and hear: the barber's letter and his own count, e.g. "S-001" (D-20). Null on old tickets. */
  ticket_code?: string | null
  customer_name: string | null
  status: TicketStatus
  /** The barber's line; null only for tickets from before per-barber queues. */
  line_id?: string | null
  joined_at?: string | null
  called_at: string | null
  service_started_at: string | null
}

export interface QueueStats {
  status: QueueStatus
  counts: Partial<Record<TicketStatus, number>>
  next_join_estimate: { available: boolean; minutes?: number }
}

/** Ticket numbers are padded to at least 3 digits and never capped (TD issue 13). */
export function formatTicketNumber(n: number): string {
  return String(n).padStart(3, '0')
}

/** The label of a ticket: its per-barber code ("S-001"), or the padded shop number for tickets without one. */
export function ticketLabel(t: { ticket_number: number; ticket_code?: string | null }): string {
  return t.ticket_code ?? formatTicketNumber(t.ticket_number)
}
