import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { RpcError } from '../errors'
import type { QueueLine, QueueSession, QueueTicket } from '../types'
import { LiveQueue } from './LiveQueue'

const mutate = vi.fn()
let tickets: QueueTicket[] = []

vi.mock('../useQueue', () => ({
  useActiveTickets: () => ({ isPending: false, isError: false, data: tickets }),
  useQueueStats: () => ({ data: { next_join_estimate: { available: true, minutes: 50 } } }),
  useGracePeriod: () => ({ data: 10 }),
  useNow: () => Date.parse('2026-11-19T10:15:00Z'),
  useQueueAction: () => ({ mutate, mutateAsync: vi.fn(), isPending: false, variables: undefined }),
}))

const session: QueueSession = { id: 'sess-1', shop_id: 'shop-1', queue_date: '2026-11-19', status: 'open', version: 1 }
const mine: QueueLine = { id: 'line-h', barber_id: 'u-h', display_name: 'Hassan', status: 'open' }
const karim: QueueLine = { id: 'line-k', barber_id: 'u-k', display_name: 'Karim', status: 'open' }
let lines: QueueLine[] = [mine]
const ticket = (n: number, status: QueueTicket['status'], extra: Partial<QueueTicket> = {}): QueueTicket =>
  ({ id: `t${n}`, ticket_number: n, customer_name: `Client ${n}`, status, line_id: 'line-h', called_at: null, service_started_at: null, ...extra })
const renderQueue = () => render(<LiveQueue shopId="shop-1" session={session} line={lines[0]} lines={lines} />)

beforeEach(() => {
  mutate.mockReset()
  lines = [mine]
})

describe('LiveQueue', () => {
  it('shows each ticket by its per-barber label when it has one (D-20)', () => {
    tickets = [ticket(4, 'in_service', { ticket_code: 'H-001' }), ticket(7, 'waiting', { ticket_code: 'H-002' })]
    renderQueue()
    expect(within(screen.getByRole('region', { name: 'In service' })).getByText('H-001')).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Waiting' })).getByText('H-002')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Call next/ })).toHaveTextContent('H-002')
    expect(screen.queryByText('007')).toBeNull()
  })

  it('shows the slots, the waiting list and the next number on CALL NEXT', () => {
    tickets = [ticket(1, 'in_service'), ticket(2, 'waiting'), ticket(3, 'waiting')]
    renderQueue()
    expect(within(screen.getByRole('region', { name: 'In service' })).getByText('001')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Called' })).toBeNull() // nobody called: no empty box
    expect(within(screen.getByRole('region', { name: 'Waiting' })).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('button', { name: /Call next/ })).toHaveTextContent('002')
    expect(screen.getByText(/2 waiting · A new customer waits about 50 min/)).toBeInTheDocument()
  })

  it('never renders phone numbers (none are fetched)', () => {
    tickets = [ticket(1, 'waiting')]
    const { container } = renderQueue()
    expect(container.textContent).not.toMatch(/\+?\d{9,}/)
  })

  it('hides CALL NEXT while someone is called (one called customer at a time)', () => {
    tickets = [ticket(1, 'getting_ready', { called_at: '2026-11-19T10:12:00Z' }), ticket(2, 'waiting')]
    renderQueue()
    expect(screen.queryByRole('button', { name: /Call next/ })).toBeNull()
    expect(screen.getByText(/Called 3 min ago · 7 min left to arrive/)).toBeInTheDocument()
  })

  it('sends the right RPC for CALL NEXT and COMPLETE', async () => {
    tickets = [ticket(1, 'in_service'), ticket(2, 'waiting')]
    renderQueue()
    await userEvent.click(screen.getByRole('button', { name: /Call next/ }))
    expect(mutate).toHaveBeenLastCalledWith({ name: 'call_next_customer', args: { p_session_id: 'sess-1', p_line_id: 'line-h' } }, expect.anything())
    await userEvent.click(screen.getByRole('button', { name: 'Complete service' }))
    expect(mutate).toHaveBeenLastCalledWith(
      { name: 'complete_service', args: { p_session_id: 'sess-1', p_ticket_id: 't1' } }, expect.anything())
  })

  it('shows only the barber’s own customers (decision D-19)', () => {
    lines = [mine, karim]
    tickets = [ticket(1, 'waiting'), ticket(2, 'waiting', { line_id: 'line-k' }), ticket(3, 'waiting')]
    renderQueue()
    const list = within(screen.getByRole('region', { name: 'Waiting' }))
    expect(list.getAllByRole('listitem')).toHaveLength(2)
    expect(list.queryByText('002')).toBeNull()
  })

  it('pauses only my line', async () => {
    tickets = []
    renderQueue()
    await userEvent.click(screen.getByRole('button', { name: 'Pause joining' }))
    expect(mutate).toHaveBeenLastCalledWith(
      { name: 'set_line_paused', args: { p_session_id: 'sess-1', p_line_id: 'line-h', p_paused: true } }, expect.anything())
  })

  it('closes my line after a confirmation when nobody waits', async () => {
    tickets = []
    renderQueue()
    await userEvent.click(screen.getByRole('button', { name: 'Close my queue' }))
    const dialog = screen.getByRole('dialog', { name: 'Close your queue?' })
    expect(mutate).not.toHaveBeenCalled()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close my queue' }))
    expect(mutate).toHaveBeenLastCalledWith({ name: 'close_line', args: { p_session_id: 'sess-1', p_line_id: 'line-h' } }, expect.anything())
  })

  it('with customers waiting, closing moves them to the barber I choose', async () => {
    lines = [mine, karim]
    tickets = [ticket(1, 'waiting'), ticket(2, 'waiting')]
    renderQueue()
    await userEvent.click(screen.getByRole('button', { name: 'Close my queue' }))
    const dialog = screen.getByRole('dialog', { name: 'Close your queue?' })
    expect(dialog).toHaveTextContent('Customers waiting: 2.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move and close' }))  // the only other barber is preselected
    expect(mutate).toHaveBeenLastCalledWith(
      { name: 'close_line', args: { p_session_id: 'sess-1', p_line_id: 'line-h', p_move_to_line_id: 'line-k' } }, expect.anything())
  })

  it('cannot close with customers waiting when no other barber is open', async () => {
    tickets = [ticket(1, 'waiting')]
    renderQueue()
    await userEvent.click(screen.getByRole('button', { name: 'Close my queue' }))
    const dialog = screen.getByRole('dialog', { name: 'Close your queue?' })
    expect(dialog).toHaveTextContent('No other barber is taking customers.')
    expect(within(dialog).queryByRole('button', { name: 'Move and close' })).toBeNull()
  })

  it('moves one waiting customer to a colleague', async () => {
    lines = [mine, karim]
    tickets = [ticket(4, 'waiting')]
    renderQueue()
    await userEvent.click(screen.getByRole('button', { name: 'More actions for ticket 004' }))
    await userEvent.click(screen.getByRole('button', { name: 'Move to another barber' }))
    const dialog = screen.getByRole('dialog', { name: 'Move ticket 004' })
    await userEvent.click(within(dialog).getByRole('radio', { name: 'Karim' }))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Move' }))
    expect(mutate).toHaveBeenLastCalledWith(
      { name: 'move_ticket', args: { p_session_id: 'sess-1', p_ticket_id: 't4', p_to_line_id: 'line-k' } }, expect.anything())
  })

  it('requires a reason to skip, and hides no-show for a waiting customer', async () => {
    tickets = [ticket(4, 'waiting')]
    renderQueue()
    await userEvent.click(screen.getByRole('button', { name: 'More actions for ticket 004' }))
    await userEvent.click(screen.getByRole('button', { name: 'Skip' }))
    const dialog = screen.getByRole('dialog', { name: 'Skip ticket 004' })
    expect(within(dialog).queryByLabelText('Did not arrive after the grace period')).toBeNull()
    expect(within(dialog).getByRole('button', { name: 'Skip' })).toBeDisabled()
    await userEvent.click(within(dialog).getByLabelText('Unreachable'))
    await userEvent.click(within(dialog).getByRole('button', { name: 'Skip' }))
    expect(mutate).toHaveBeenLastCalledWith(
      { name: 'skip_ticket', args: { p_session_id: 'sess-1', p_ticket_id: 't4', p_reason: 'unreachable' } }, expect.anything())
  })

  it('shows a translated message when the database refuses an action', async () => {
    tickets = [ticket(2, 'waiting')]
    mutate.mockImplementation((_vars, opts) => opts.onError(new RpcError('called_slot_occupied')))
    renderQueue()
    await userEvent.click(screen.getByRole('button', { name: /Call next/ }))
    expect(screen.getByRole('alert')).toHaveTextContent('A customer is already called. Start, skip or cancel them first.')
  })
})
