import type { Locale } from '../../i18n/config'

/**
 * Who runs SAFF. Until the business is registered (docs/LAUNCH-PLAN.md §2b), the operator is the founder
 * as a natural person; update `registration` and `cndp` once the numbers exist. City only, no street address.
 */
export const COMPANY = {
  name: 'Yassine Aassila',
  email: 'contact@joinsaff.app',
  address: { en: 'Fez, Morocco', fr: 'Fès, Maroc', ar: 'فاس، المغرب' },
  registration: { en: 'business registration in progress', fr: 'immatriculation en cours', ar: 'التسجيل قيد الإنجاز' },
  cndp: { en: 'declaration in progress', fr: 'déclaration en cours', ar: 'التصريح قيد الإنجاز' },
  courts: { en: 'Fez', fr: 'Fès', ar: 'فاس' },
} as const satisfies { name: string; email: string } & Record<'address' | 'registration' | 'cndp' | 'courts', Record<Locale, string>>
