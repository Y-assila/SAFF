import type { Locale } from '../../i18n/config'
import { COMPANY } from './company'
import { LEGAL_VERSION } from './version'

/**
 * Privacy policy and terms of use (not reviewed by a lawyer yet: blocker B-6, to do when SAFF earns money).
 * Bump LEGAL_VERSION whenever the wording changes in any language:
 * barbers then accept the new version at their next sign in (public.terms_acceptances).
 */
export { COMPANY, LEGAL_VERSION }
export const LEGAL_UPDATED = '2026-12-15'


export interface LegalSection {
  heading: string
  paragraphs?: string[]
  bullets?: string[]
}

export interface LegalDocument {
  title: string
  intro: string
  sections: LegalSection[]
}

const c = COMPANY

const privacy: Record<Locale, LegalDocument> = {
  en: {
    title: 'Privacy policy',
    intro: `SAFF is a digital queue for barbershops. This page explains which personal data SAFF uses, why, for how long, and how you can exercise your rights under Moroccan Law 09-08.`,
    sections: [
      {
        heading: 'Who is responsible',
        paragraphs: [
          `SAFF is operated by ${c.name}, ${c.address.en} (${c.registration.en}). Contact: ${c.email}.`,
          `SAFF is the data controller (responsable du traitement) for the queue service, in every shop that uses it. The barbershop you join receives your first name and ticket to serve you.`,
          `CNDP: ${c.cndp.en}.`,
        ],
      },
      {
        heading: 'What we collect',
        bullets: [
          'Customers: your first name, your mobile number, your consent (with its time and text version), your language, and the times your ticket was created, called and served. No account, no email address, no location.',
          'Barbers: email address, optional name, the shops you work in, and sign-in times.',
          'Security: a coded (one-way hashed) form of your IP address and number to limit abuse, and the Cloudflare Turnstile check that stops bots.',
          'Alerts, only if you turn them on: the notification address and key your browser creates for this ticket. They contain no name or number, and are deleted once your ticket ends.',
        ],
      },
      {
        heading: 'Why we use it',
        bullets: [
          'To keep your place in the queue and show you your ticket.',
          'With your consent, to send WhatsApp messages about this ticket only: your ticket link and when your turn is close. Never advertising.',
          'If you turn on alerts, to notify this phone when your turn comes, even when the page is closed.',
          'To prevent abuse and keep the service secure.',
          'To give the shop statistics (numbers of customers and waiting times), without names.',
        ],
      },
      {
        heading: 'Who can see it',
        paragraphs: [
          'The barbers of the shop see your first name and ticket number. Your phone number stays hidden: a barber can display it only to call you about your ticket, and every display is recorded.',
          'The SAFF team can access data only to provide support or keep the service secure.',
          'Your data is never sold, never used for advertising, and never used to train artificial intelligence.',
        ],
      },
      {
        heading: 'Service providers and storage',
        bullets: [
          'Supabase (United States company; data hosted in the European Union): database and sign-in.',
          'Cloudflare (United States): website hosting and the anti-bot check.',
          'Meta Platforms Ireland (Ireland; with Meta in the United States) — WhatsApp Business Platform: sending the WhatsApp messages you agreed to.',
          'Your browser’s notification service (Google, Mozilla, Apple or Microsoft): delivering the alert you turned on. It is encrypted, so they cannot read it.',
          'GitHub (United States): storage of our encrypted backups, which cannot be read without our private key.',
        ],
        paragraphs: ['These transfers abroad are notified to the CNDP (transfer request). The European Union countries and Ireland are recognised by the CNDP as protecting personal data sufficiently. For the United States, data is protected by the providers’ contractual clauses, and for notifications by your express consent when you turn alerts on.'],
      },
      {
        heading: 'How long we keep it',
        bullets: [
          'Your name and phone number are deleted automatically 30 days after your ticket ends. Statistics without names are kept.',
          'Encrypted backups, used only to restore the service after an incident, keep a copy for at most 7 more days. The same applies after a deletion request.',
          'Our providers keep short technical logs (such as IP addresses) for security, usually a few days.',
          'Barber accounts are kept while the shop uses SAFF, and deleted on request when it stops.',
        ],
      },
      {
        heading: 'Your rights',
        paragraphs: [
          `You can ask to access, correct or delete your data, and object to its use, by writing to ${c.email}. We answer within 30 days. You can also leave the queue at any time from your ticket.`,
          'You can file a complaint with the CNDP (www.cndp.ma).',
        ],
      },
      {
        heading: 'Storage on your device',
        paragraphs: ['SAFF uses no advertising cookies and no trackers. Your browser stores only what the app needs to work: your ticket link, your language and, for barbers, the sign-in session.'],
      },
      {
        heading: 'Children',
        paragraphs: ['For a child under 16, a parent or guardian joins the queue with their own name and number.'],
      },
      {
        heading: 'Changes',
        paragraphs: ['When this policy changes, we update this page and its date. Important changes are announced in the app.'],
      },
    ],
  },
  fr: {
    title: 'Politique de confidentialité',
    intro: `SAFF est une file d’attente numérique pour les salons de coiffure. Cette page explique quelles données personnelles SAFF utilise, pourquoi, pendant combien de temps, et comment exercer vos droits selon la loi marocaine 09-08.`,
    sections: [
      {
        heading: 'Qui est responsable',
        paragraphs: [
          `SAFF est exploité par ${c.name}, ${c.address.fr} (${c.registration.fr}). Contact : ${c.email}.`,
          `SAFF est le responsable du traitement pour le service de file d’attente, dans tous les salons qui l’utilisent. Le salon que vous rejoignez reçoit votre prénom et votre ticket pour vous servir.`,
          `CNDP : ${c.cndp.fr}.`,
        ],
      },
      {
        heading: 'Ce que nous collectons',
        bullets: [
          'Clients : votre prénom, votre numéro de mobile, votre consentement (avec son heure et la version du texte), votre langue, et les heures de création, d’appel et de service de votre ticket. Pas de compte, pas d’e-mail, pas de localisation.',
          'Coiffeurs : adresse e-mail, nom facultatif, les salons où vous travaillez, et les heures de connexion.',
          'Sécurité : une forme codée (hachée, irréversible) de votre adresse IP et de votre numéro pour limiter les abus, et le contrôle Cloudflare Turnstile qui bloque les robots.',
          'Alertes, seulement si vous les activez : l’adresse de notification et la clé que votre navigateur crée pour ce ticket. Elles ne contiennent ni nom ni numéro, et sont supprimées dès la fin de votre ticket.',
        ],
      },
      {
        heading: 'Pourquoi nous les utilisons',
        bullets: [
          'Pour garder votre place dans la file et vous montrer votre ticket.',
          'Avec votre accord, pour envoyer des messages WhatsApp sur ce ticket uniquement : le lien du ticket et l’approche de votre tour. Jamais de publicité.',
          'Si vous activez les alertes, pour prévenir ce téléphone quand votre tour arrive, même page fermée.',
          'Pour éviter les abus et sécuriser le service.',
          'Pour donner au salon des statistiques (nombre de clients, temps d’attente), sans noms.',
        ],
      },
      {
        heading: 'Qui peut les voir',
        paragraphs: [
          'Les coiffeurs du salon voient votre prénom et votre numéro de ticket. Votre numéro de téléphone reste masqué : un coiffeur peut l’afficher uniquement pour vous appeler au sujet de votre ticket, et chaque affichage est enregistré.',
          'L’équipe SAFF n’accède aux données que pour l’assistance ou la sécurité du service.',
          'Vos données ne sont jamais vendues, jamais utilisées pour la publicité, et jamais utilisées pour entraîner une intelligence artificielle.',
        ],
      },
      {
        heading: 'Prestataires et hébergement',
        bullets: [
          'Supabase (société américaine ; données hébergées dans l’Union européenne) : base de données et connexion.',
          'Cloudflare (États-Unis) : hébergement du site et contrôle anti-robots.',
          'Meta Platforms Ireland (Irlande ; avec Meta aux États-Unis) — WhatsApp Business Platform : envoi des messages WhatsApp que vous avez acceptés.',
          'Le service de notifications de votre navigateur (Google, Mozilla, Apple ou Microsoft) : livraison de l’alerte que vous avez activée. Elle est chiffrée : ils ne peuvent pas la lire.',
          'GitHub (États-Unis) : stockage de nos sauvegardes chiffrées, illisibles sans notre clé privée.',
        ],
        paragraphs: ['Ces transferts à l’étranger sont notifiés à la CNDP (demande de transfert). Les pays de l’Union européenne et l’Irlande sont reconnus par la CNDP comme assurant une protection suffisante. Pour les États-Unis, les données sont protégées par les clauses contractuelles des prestataires et, pour les notifications, par votre consentement exprès quand vous activez les alertes.'],
      },
      {
        heading: 'Durée de conservation',
        bullets: [
          'Votre prénom et votre numéro sont supprimés automatiquement 30 jours après la fin de votre ticket. Les statistiques sans noms sont conservées.',
          'Les sauvegardes chiffrées, utilisées uniquement pour rétablir le service après un incident, en gardent une copie 7 jours de plus au maximum. Il en va de même après une demande de suppression.',
          'Nos prestataires conservent de courts journaux techniques (comme les adresses IP) pour la sécurité, en général quelques jours.',
          'Les comptes coiffeurs sont conservés tant que le salon utilise SAFF, et supprimés sur demande ensuite.',
        ],
      },
      {
        heading: 'Vos droits',
        paragraphs: [
          `Vous pouvez demander l’accès, la rectification ou la suppression de vos données, et vous opposer à leur utilisation, en écrivant à ${c.email}. Nous répondons sous 30 jours. Vous pouvez aussi quitter la file à tout moment depuis votre ticket.`,
          'Vous pouvez déposer une plainte auprès de la CNDP (www.cndp.ma).',
        ],
      },
      {
        heading: 'Stockage sur votre appareil',
        paragraphs: ['SAFF n’utilise aucun cookie publicitaire ni traceur. Votre navigateur garde seulement ce qui est nécessaire au fonctionnement : le lien de votre ticket, votre langue et, pour les coiffeurs, la session de connexion.'],
      },
      {
        heading: 'Enfants',
        paragraphs: ['Pour un enfant de moins de 16 ans, un parent ou tuteur rejoint la file avec son propre nom et numéro.'],
      },
      {
        heading: 'Modifications',
        paragraphs: ['Quand cette politique change, nous mettons à jour cette page et sa date. Les changements importants sont annoncés dans l’application.'],
      },
    ],
  },
  ar: {
    title: 'سياسة الخصوصية',
    intro: 'SAFF طابور رقمي لصالونات الحلاقة. توضح هذه الصفحة البيانات الشخصية التي يستعملها SAFF، ولماذا، ولأي مدة، وكيف تمارس حقوقك وفق القانون المغربي 09-08.',
    sections: [
      {
        heading: 'المسؤول عن البيانات',
        paragraphs: [
          `يُشغَّل SAFF من طرف ${c.name}، ${c.address.ar} (${c.registration.ar}). للتواصل: ${c.email}.`,
          'SAFF هو المسؤول عن معالجة البيانات في خدمة الطابور، في كل الصالونات التي تستعمله. يتلقى الصالون الذي تنضم إليه اسمك الشخصي وتذكرتك لخدمتك.',
          `اللجنة الوطنية لمراقبة حماية المعطيات (CNDP): ${c.cndp.ar}.`,
        ],
      },
      {
        heading: 'ما الذي نجمعه',
        bullets: [
          'الزبائن: اسمك الشخصي، رقم هاتفك المحمول، موافقتك (مع وقتها ونسخة النص)، لغتك، وأوقات إنشاء تذكرتك والمناداة عليك وخدمتك. بدون حساب، بدون بريد إلكتروني، بدون تحديد الموقع.',
          'الحلاقون: البريد الإلكتروني، الاسم (اختياري)، الصالونات التي تعمل بها، وأوقات تسجيل الدخول.',
          'الأمان: صيغة مشفّرة (غير قابلة للاسترجاع) من عنوان IP ورقمك للحد من سوء الاستعمال، وفحص Cloudflare Turnstile الذي يمنع البرامج الآلية.',
          'التنبيهات، فقط إذا فعّلتها: عنوان الإشعارات والمفتاح اللذان ينشئهما متصفحك لهذه التذكرة. لا يحتويان على اسم أو رقم، ويُحذفان بعد انتهاء تذكرتك.',
        ],
      },
      {
        heading: 'لماذا نستعملها',
        bullets: [
          'للاحتفاظ بمكانك في الطابور وعرض تذكرتك.',
          'بموافقتك، لإرسال رسائل واتساب حول هذه التذكرة فقط: رابط التذكرة واقتراب دورك. بدون إعلانات أبدًا.',
          'إذا فعّلت التنبيهات، لتنبيه هذا الهاتف عندما يحين دورك، حتى لو كانت الصفحة مغلقة.',
          'لمنع سوء الاستعمال وتأمين الخدمة.',
          'لتقديم إحصائيات للصالون (عدد الزبائن ومدة الانتظار) بدون أسماء.',
        ],
      },
      {
        heading: 'من يمكنه رؤيتها',
        paragraphs: [
          'يرى حلاقو الصالون اسمك ورقم تذكرتك. يبقى رقم هاتفك مخفيًا: لا يمكن للحلاق إظهاره إلا للاتصال بك بخصوص تذكرتك، ويُسجَّل كل إظهار.',
          'لا يطّلع فريق SAFF على البيانات إلا لتقديم المساعدة أو لتأمين الخدمة.',
          'لا تُباع بياناتك أبدًا، ولا تُستعمل للإعلانات، ولا لتدريب الذكاء الاصطناعي.',
        ],
      },
      {
        heading: 'مقدمو الخدمات والاستضافة',
        bullets: [
          'Supabase (شركة أمريكية؛ البيانات مستضافة في الاتحاد الأوروبي): قاعدة البيانات وتسجيل الدخول.',
          'Cloudflare (الولايات المتحدة): استضافة الموقع وفحص مكافحة البرامج الآلية.',
          'Meta Platforms Ireland (إيرلندا؛ مع Meta في الولايات المتحدة) — منصة واتساب للأعمال: إرسال رسائل واتساب التي وافقت عليها.',
          'خدمة الإشعارات في متصفحك (Google أو Mozilla أو Apple أو Microsoft): إيصال التنبيه الذي فعّلته. التنبيه مشفّر، فلا يمكنهم قراءته.',
          'GitHub (الولايات المتحدة): تخزين نسخنا الاحتياطية المشفّرة، التي لا يمكن قراءتها بدون مفتاحنا الخاص.',
        ],
        paragraphs: ['يتم إشعار اللجنة الوطنية (CNDP) بهذا النقل إلى الخارج (طلب النقل). تعترف اللجنة بأن دول الاتحاد الأوروبي وإيرلندا توفر حماية كافية للبيانات. أما بالنسبة للولايات المتحدة، فالبيانات محمية بالبنود التعاقدية لمقدمي الخدمات، وبالنسبة للإشعارات بموافقتك الصريحة عند تفعيل التنبيهات.'],
      },
      {
        heading: 'مدة الاحتفاظ',
        bullets: [
          'يُحذف اسمك ورقمك تلقائيًا بعد 30 يومًا من انتهاء تذكرتك. تُحفظ الإحصائيات بدون أسماء.',
          'النسخ الاحتياطية المشفّرة، المستعملة فقط لاستعادة الخدمة بعد حادث، تحتفظ بنسخة لمدة 7 أيام إضافية على الأكثر. وينطبق الأمر نفسه بعد طلب الحذف.',
          'يحتفظ مقدمو خدماتنا بسجلات تقنية قصيرة (مثل عناوين IP) لأغراض الأمان، عادةً لبضعة أيام.',
          'تُحفظ حسابات الحلاقين ما دام الصالون يستعمل SAFF، وتُحذف عند الطلب بعد ذلك.',
        ],
      },
      {
        heading: 'حقوقك',
        paragraphs: [
          `يمكنك طلب الاطلاع على بياناتك أو تصحيحها أو حذفها، والاعتراض على استعمالها، بمراسلة ${c.email}. نجيب خلال 30 يومًا. ويمكنك أيضًا مغادرة الطابور في أي وقت من تذكرتك.`,
          'يمكنك تقديم شكاية لدى اللجنة الوطنية لمراقبة حماية المعطيات (www.cndp.ma).',
        ],
      },
      {
        heading: 'التخزين على جهازك',
        paragraphs: ['لا يستعمل SAFF أي ملفات تعريف إعلانية ولا أدوات تتبّع. يحتفظ متصفحك فقط بما يلزم لعمل التطبيق: رابط تذكرتك، لغتك، وجلسة تسجيل الدخول بالنسبة للحلاقين.'],
      },
      {
        heading: 'الأطفال',
        paragraphs: ['بالنسبة للطفل دون 16 سنة، ينضم أحد الوالدين أو الوصي إلى الطابور باسمه ورقمه.'],
      },
      {
        heading: 'التعديلات',
        paragraphs: ['عند تغيير هذه السياسة نحدّث هذه الصفحة وتاريخها، ونعلن التغييرات المهمة داخل التطبيق.'],
      },
    ],
  },
}

const terms: Record<Locale, LegalDocument> = {
  en: {
    title: 'Terms of use',
    intro: `These terms apply to everyone who uses SAFF: customers who join a queue and barbershops that manage one. SAFF is provided by ${c.name}.`,
    sections: [
      {
        heading: 'The service',
        paragraphs: ['SAFF lets a barbershop run a digital queue: customers join by scanning the shop’s QR code, receive a ticket and follow their turn; barbers call customers from a dashboard.'],
      },
      {
        heading: 'For customers',
        bullets: [
          'SAFF is free for customers.',
          'Give your real first name and a mobile number you use. Your ticket link is personal: do not share it.',
          'Waiting times are estimates. Customers are served in the order they joined; the barber may skip a ticket if its holder does not arrive within the shop’s grace period.',
          'You can leave the queue at any time from your ticket.',
        ],
      },
      {
        heading: 'For barbershops',
        bullets: [
          'Accounts are created by the SAFF team. Keep your password secret and tell us if you think it has been used by someone else.',
          'Use customer data only to manage the queue. Never contact customers for other purposes, and respect the privacy policy.',
          'You are responsible for how your staff use SAFF.',
          'Prices, duration and other commercial conditions are set in a separate agreement with each shop.',
        ],
      },
      {
        heading: 'Acceptable use',
        paragraphs: ['Do not create fake tickets, disrupt a queue, use someone else’s number without permission, or try to bypass SAFF’s security.'],
      },
      {
        heading: 'Availability',
        paragraphs: ['We work to keep SAFF available and secure, but we cannot guarantee uninterrupted service. Maintenance or network problems can happen; shops should keep a simple fallback (for example, paper numbers).'],
      },
      {
        heading: 'Responsibility',
        paragraphs: ['To the extent allowed by law, SAFF is not responsible for losses caused by an interruption of the service. The haircut or other service itself is provided by the shop, under its own responsibility.'],
      },
      {
        heading: 'WhatsApp messages',
        paragraphs: ['If you agree, SAFF sends messages through Meta’s official WhatsApp Business Platform, only about your ticket.'],
      },
      {
        heading: 'Suspension',
        paragraphs: ['We may suspend an account or block a number that breaks these terms or puts the service at risk.'],
      },
      {
        heading: 'Changes',
        paragraphs: ['We may update these terms. The new version is published here with its date; barbers accept it at their next sign in.'],
      },
      {
        heading: 'Applicable law',
        paragraphs: [`These terms are governed by Moroccan law. Disputes go to the competent courts of ${c.courts.en}.`],
      },
      {
        heading: 'Contact',
        paragraphs: [`${c.name}, ${c.address.en}. ${c.email}.`],
      },
    ],
  },
  fr: {
    title: 'Conditions d’utilisation',
    intro: `Ces conditions s’appliquent à toute personne qui utilise SAFF : les clients qui rejoignent une file et les salons qui en gèrent une. SAFF est fourni par ${c.name}.`,
    sections: [
      {
        heading: 'Le service',
        paragraphs: ['SAFF permet à un salon de gérer une file d’attente numérique : les clients la rejoignent en scannant le QR code du salon, reçoivent un ticket et suivent leur tour ; les coiffeurs appellent les clients depuis un tableau de bord.'],
      },
      {
        heading: 'Pour les clients',
        bullets: [
          'SAFF est gratuit pour les clients.',
          'Indiquez votre vrai prénom et un numéro de mobile que vous utilisez. Le lien de votre ticket est personnel : ne le partagez pas.',
          'Les temps d’attente sont des estimations. Les clients sont servis dans l’ordre d’inscription ; le coiffeur peut passer un ticket si son titulaire n’arrive pas dans le délai de grâce du salon.',
          'Vous pouvez quitter la file à tout moment depuis votre ticket.',
        ],
      },
      {
        heading: 'Pour les salons',
        bullets: [
          'Les comptes sont créés par l’équipe SAFF. Gardez votre mot de passe secret et prévenez-nous si vous pensez qu’il a été utilisé par quelqu’un d’autre.',
          'N’utilisez les données des clients que pour gérer la file. Ne contactez jamais les clients pour d’autres raisons, et respectez la politique de confidentialité.',
          'Vous êtes responsable de l’utilisation de SAFF par votre personnel.',
          'Les prix, la durée et les autres conditions commerciales sont fixés dans un accord séparé avec chaque salon.',
        ],
      },
      {
        heading: 'Utilisation acceptable',
        paragraphs: ['Ne créez pas de faux tickets, ne perturbez pas une file, n’utilisez pas le numéro de quelqu’un d’autre sans son accord, et n’essayez pas de contourner la sécurité de SAFF.'],
      },
      {
        heading: 'Disponibilité',
        paragraphs: ['Nous faisons le nécessaire pour que SAFF reste disponible et sécurisé, mais nous ne pouvons pas garantir un service sans interruption. Une maintenance ou un problème de réseau peut arriver ; les salons doivent garder une solution de secours simple (par exemple des numéros papier).'],
      },
      {
        heading: 'Responsabilité',
        paragraphs: ['Dans les limites permises par la loi, SAFF n’est pas responsable des pertes causées par une interruption du service. La coupe ou toute autre prestation est fournie par le salon, sous sa propre responsabilité.'],
      },
      {
        heading: 'Messages WhatsApp',
        paragraphs: ['Si vous l’acceptez, SAFF envoie des messages par la plateforme officielle WhatsApp Business de Meta, uniquement au sujet de votre ticket.'],
      },
      {
        heading: 'Suspension',
        paragraphs: ['Nous pouvons suspendre un compte ou bloquer un numéro qui ne respecte pas ces conditions ou qui met le service en danger.'],
      },
      {
        heading: 'Modifications',
        paragraphs: ['Nous pouvons mettre à jour ces conditions. La nouvelle version est publiée ici avec sa date ; les coiffeurs l’acceptent à leur prochaine connexion.'],
      },
      {
        heading: 'Droit applicable',
        paragraphs: [`Ces conditions sont régies par le droit marocain. Les litiges relèvent des tribunaux compétents de ${c.courts.fr}.`],
      },
      {
        heading: 'Contact',
        paragraphs: [`${c.name}, ${c.address.fr}. ${c.email}.`],
      },
    ],
  },
  ar: {
    title: 'شروط الاستخدام',
    intro: `تنطبق هذه الشروط على كل من يستعمل SAFF: الزبائن الذين ينضمون إلى طابور، والصالونات التي تديره. يقدّم SAFF من طرف ${c.name}.`,
    sections: [
      {
        heading: 'الخدمة',
        paragraphs: ['يتيح SAFF للصالون تنظيم طابور رقمي: ينضم الزبائن بمسح رمز QR الخاص بالصالون، ويحصلون على تذكرة ويتابعون دورهم، ويُنادي الحلاقون الزبائن من لوحة التحكم.'],
      },
      {
        heading: 'بالنسبة للزبائن',
        bullets: [
          'SAFF مجاني للزبائن.',
          'أدخل اسمك الحقيقي ورقم هاتف محمول تستعمله. رابط تذكرتك شخصي: لا تشاركه.',
          'أوقات الانتظار تقديرية. يُخدم الزبائن حسب ترتيب انضمامهم، ويمكن للحلاق تجاوز تذكرة إذا لم يحضر صاحبها خلال مهلة الصالون.',
          'يمكنك مغادرة الطابور في أي وقت من تذكرتك.',
        ],
      },
      {
        heading: 'بالنسبة للصالونات',
        bullets: [
          'ينشئ فريق SAFF الحسابات. احتفظ بكلمة مرورك سرية وأخبرنا إذا ظننت أن شخصًا آخر استعملها.',
          'لا تستعمل بيانات الزبائن إلا لتنظيم الطابور. لا تتصل بالزبائن لأي غرض آخر، واحترم سياسة الخصوصية.',
          'أنت مسؤول عن استعمال موظفيك لـ SAFF.',
          'تُحدَّد الأسعار والمدة والشروط التجارية الأخرى في اتفاق منفصل مع كل صالون.',
        ],
      },
      {
        heading: 'الاستعمال المقبول',
        paragraphs: ['لا تنشئ تذاكر وهمية، ولا تعرقل طابورًا، ولا تستعمل رقم شخص آخر دون إذنه، ولا تحاول تجاوز حماية SAFF.'],
      },
      {
        heading: 'توفر الخدمة',
        paragraphs: ['نعمل على إبقاء SAFF متاحًا وآمنًا، لكن لا يمكننا ضمان خدمة دون انقطاع. قد تحدث صيانة أو مشاكل في الشبكة، لذا على الصالونات الاحتفاظ بحل بديل بسيط (مثل أرقام ورقية).'],
      },
      {
        heading: 'المسؤولية',
        paragraphs: ['في الحدود التي يسمح بها القانون، لا يتحمل SAFF مسؤولية الخسائر الناتجة عن انقطاع الخدمة. أما الحلاقة أو أي خدمة أخرى فيقدّمها الصالون تحت مسؤوليته.'],
      },
      {
        heading: 'رسائل واتساب',
        paragraphs: ['إذا وافقت، يرسل SAFF رسائل عبر منصة واتساب للأعمال الرسمية التابعة لـ Meta، حول تذكرتك فقط.'],
      },
      {
        heading: 'الإيقاف',
        paragraphs: ['يمكننا إيقاف حساب أو حظر رقم يخالف هذه الشروط أو يعرّض الخدمة للخطر.'],
      },
      {
        heading: 'التعديلات',
        paragraphs: ['يمكننا تحديث هذه الشروط. تُنشر النسخة الجديدة هنا مع تاريخها، ويوافق عليها الحلاقون عند تسجيل دخولهم التالي.'],
      },
      {
        heading: 'القانون المطبق',
        paragraphs: [`تخضع هذه الشروط للقانون المغربي، وتختص بالنزاعات المحاكم المختصة بـ ${c.courts.ar}.`],
      },
      {
        heading: 'التواصل',
        paragraphs: [`${c.name}، ${c.address.ar}. ${c.email}.`],
      },
    ],
  },
}

export const LEGAL_DOCUMENTS = { privacy, terms }
export type LegalDocumentKind = keyof typeof LEGAL_DOCUMENTS
