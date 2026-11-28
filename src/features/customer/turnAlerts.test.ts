import { describe, expect, it } from 'vitest'
import { alertFor } from './turnAlerts'

describe('alertFor', () => {
  it('never alerts on first load', () => {
    expect(alertFor(undefined, { status: 'getting_ready', people_ahead: 0 })).toBeNull()
  })
  it('alerts strongly when the customer is called', () => {
    expect(alertFor({ status: 'waiting', people_ahead: 0 }, { status: 'getting_ready', people_ahead: 0 })).toBe('called')
  })
  it('alerts gently when nobody is ahead any more', () => {
    expect(alertFor({ status: 'waiting', people_ahead: 1 }, { status: 'waiting', people_ahead: 0 })).toBe('next')
  })
  it('does not repeat an alert', () => {
    expect(alertFor({ status: 'waiting', people_ahead: 0 }, { status: 'waiting', people_ahead: 0 })).toBeNull()
    expect(alertFor({ status: 'getting_ready', people_ahead: 0 }, { status: 'getting_ready', people_ahead: 0 })).toBeNull()
    expect(alertFor({ status: 'on_the_way', people_ahead: 0 }, { status: 'getting_ready', people_ahead: 0 })).toBeNull()
    expect(alertFor({ status: 'waiting', people_ahead: 3 }, { status: 'waiting', people_ahead: 2 })).toBeNull()
  })
})
