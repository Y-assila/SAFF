import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { LEGAL_DOCUMENTS, LEGAL_UPDATED, LEGAL_VERSION, type LegalDocumentKind } from '../features/legal/content'
import { currentLocale } from '../i18n'
import { useDocumentTitle } from '../lib/useDocumentTitle'

/** /privacy and /terms — readable on a phone, in the reader's language. */
export function LegalPage({ kind }: { kind: LegalDocumentKind }) {
  const { t } = useTranslation()
  const doc = LEGAL_DOCUMENTS[kind][currentLocale()]
  useDocumentTitle(doc.title)
  return (
    <article className="mx-auto max-w-2xl px-4 py-12 sm:px-6 sm:py-16">
      <p className="w-fit rounded-full border border-line px-3 py-1 text-xs font-semibold text-muted">{t('legal.draft')}</p>
      <h1 className="mt-5 text-4xl font-extrabold tracking-tighter sm:text-5xl">{doc.title}</h1>
      <p className="mt-3 text-sm text-graphite">
        {t('legal.updated', { date: LEGAL_UPDATED })} · <span dir="ltr">{LEGAL_VERSION}</span>
      </p>
      <p className="mt-6 text-lg leading-relaxed text-muted">{doc.intro}</p>
      {doc.sections.map((section) => (
        <section key={section.heading} className="mt-10 border-t border-line pt-8">
          <h2 className="text-xl font-bold tracking-tight">{section.heading}</h2>
          {section.bullets && (
            <ul className="mt-4 flex flex-col gap-3">
              {section.bullets.map((item) => (
                <li key={item} className="flex gap-3 leading-relaxed text-muted">
                  <span aria-hidden="true" className="mt-2.5 size-1.5 shrink-0 rounded-full bg-signal" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          )}
          {section.paragraphs?.map((p) => <p key={p} className="mt-4 leading-relaxed text-muted">{p}</p>)}
        </section>
      ))}
      <p className="mt-12 flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted">
        <a href="/licenses/THIRD-PARTY-NOTICES.txt" className="underline underline-offset-4 hover:text-soft">{t('legal.licenses')}</a>
        <Link to={kind === 'privacy' ? '/terms' : '/privacy'} className="font-semibold text-soft underline underline-offset-4">
          {kind === 'privacy' ? t('legal.terms') : t('legal.privacy')}
        </Link>
      </p>
    </article>
  )
}
