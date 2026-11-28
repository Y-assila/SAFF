import type { ReactNode } from 'react'
import { NavLink } from 'react-router'
import { cn } from '../../lib/cn'

/** Section tabs for signed-in areas: one pill row, the current section filled. */
export function AppTabs({ label, items }: { label: string; items: { to: string; end?: boolean; children: ReactNode }[] }) {
  return (
    <nav aria-label={label} className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-3">
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end}
          className={({ isActive }) => cn('press flex h-10 shrink-0 items-center rounded-full px-4 text-sm font-semibold',
            isActive ? 'bg-surface text-soft' : 'text-muted hover:text-soft')}>
          {item.children}
        </NavLink>
      ))}
    </nav>
  )
}
