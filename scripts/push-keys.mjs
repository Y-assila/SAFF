// Prints a new VAPID key pair for web push (decision D-26). No dependency: Node's WebCrypto.
// Run it on YOUR computer, once per environment (staging, production). Never paste the private key
// into a chat, an issue or a commit: it goes only into `supabase secrets set`.
const { subtle } = globalThis.crypto
const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])
const publicKey = Buffer.from(await subtle.exportKey('raw', pair.publicKey)).toString('base64url')
const privateKey = (await subtle.exportKey('jwk', pair.privateKey)).d
console.log(`Public key (GitHub variable VITE_VAPID_PUBLIC_KEY, and VAPID_PUBLIC_KEY below):\n  ${publicKey}\n`)
console.log('Set the Edge Function secrets (replace <subject> with https://your-domain or mailto:address):')
console.log(`  npx supabase secrets set VAPID_PUBLIC_KEY=${publicKey} VAPID_PRIVATE_KEY=${privateKey} VAPID_SUBJECT=<subject>`)
