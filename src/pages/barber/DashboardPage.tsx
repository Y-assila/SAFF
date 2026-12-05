import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router'
import { Button, EmptyState, ErrorState, LoadingState } from '../../components/ui'
import { useAuth } from '../../features/auth/authContext'
import { shopToday } from '../../features/queue/api'
import { LiveQueue } from '../../features/queue/components/LiveQueue'
import { NameDialog } from '../../features/queue/components/QueueDialogs'
import { TeamOverview } from '../../features/queue/components/TeamOverview'
import { errorMessageKey, RpcError } from '../../features/queue/errors'
import { useActiveTickets, useLatestSession, useLines, useQueueAction, useQueueRealtime } from '../../features/queue/useQueue'
import { useMembership } from '../../features/shops/useMemberships'
import { useDocumentTitle } from '../../lib/useDocumentTitle'

/**
 * The barber's home screen (decision D-19). Each barber opens and runs his own line; the first one
 * to open starts the shop day. Owners also see every barber's line and close the shop at night.
 */
export function DashboardPage() {
  const { t } = useTranslation()
  useDocumentTitle(t('queue.title'))
  const { shopId = '' } = useParams()
  const { session: auth } = useAuth()
  const me = auth?.user.id
  const memberships = useMembership(shopId)
  const session = useLatestSession(shopId)
  const current = session.data
  const liveId = current && current.status !== 'finished' ? current.id : undefined
  const lines = useLines(shopId, liveId)
  const tickets = useActiveTickets(shopId, liveId)
  useQueueRealtime(shopId, liveId)
  const action = useQueueAction(shopId)
  const [askName, setAskName] = useState(false)
  const [nameError, setNameError] = useState<string | undefined>()

  if (memberships.isPending || session.isPending) return <LoadingState />
  if (!memberships.membership) return <EmptyState title={t('errors.not_authorized')} />
  if (session.isError) return <ErrorState onRetry={() => void session.refetch()} />

  const isOwner = memberships.membership.role === 'owner'
  const today = shopToday(memberships.membership.shop.timezone)
  const actionError = action.error && !(action.error instanceof RpcError && action.error.code === 'display_name_required')
    ? <p role="alert" className="text-sm text-danger">{t(errorMessageKey(action.error))}</p> : null

  // Opening my line also starts the shop day when nobody has yet. First time: ask for the name customers see.
  const openMine = () => action.mutate({ name: 'start_queue', args: { p_shop_id: shopId } }, {
    onError: (e) => { if (e instanceof RpcError && e.code === 'display_name_required') setAskName(true) },
  })
  const saveNameAndOpen = (name: string) => {
    setNameError(undefined)
    action.mutate({ name: 'set_display_name', args: { p_name: name } }, {
      onSuccess: () => { setAskName(false); openMine() },
      onError: (e) => setNameError(t(errorMessageKey(e))),
    })
  }
  const nameDialog = (
    <NameDialog open={askName} busy={action.isPending} error={nameError} onSave={saveNameAndOpen}
      onClose={() => { setAskName(false); setNameError(undefined) }} />
  )
  const openMineState = (
    <EmptyState title={current && liveId ? t('queue.openMineTitle') : t('queue.noSessionTitle')} description={t('queue.openMineBody')}
      action={<div className="flex flex-col items-center gap-3">
        <Button size="lg" loading={action.isPending && action.variables?.name === 'start_queue'} onClick={openMine}>{t('queue.openMine')}</Button>
        {actionError}
      </div>} />
  )

  if (current && liveId) {
    if (lines.isPending || tickets.isPending) return <LoadingState />
    if (lines.isError) return <ErrorState onRetry={() => void lines.refetch()} />
    const all = lines.data
    const mine = all.find((l) => l.barber_id === me && l.status !== 'closed')
    return (
      <div className="flex flex-col gap-10">
        {mine ? <LiveQueue shopId={shopId} session={current} line={mine} lines={all} /> : openMineState}
        {isOwner && <TeamOverview shopId={shopId} session={current} lines={all} tickets={tickets.data ?? []} me={me} />}
        {nameDialog}
      </div>
    )
  }

  if (current && current.status === 'finished' && current.queue_date === today) {
    if (!isOwner) return <EmptyState title={t('queue.closedByOwnerTitle')} description={t('queue.closedByOwnerBody')} />
    return (
      <EmptyState title={t('queue.closedTodayTitle')} description={t('queue.closedTodayBody')}
        action={<div className="flex flex-col items-center gap-3">
          <Button loading={action.isPending} onClick={() => action.mutate({ name: 'reopen_queue', args: { p_session_id: current.id } })}>
            {t('queue.reopen')}
          </Button>
          {actionError}
        </div>} />
    )
  }

  return <>{openMineState}{nameDialog}</>
}
