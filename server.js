import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import dotenv from 'dotenv'
import pg from 'pg'
import { google } from 'googleapis'
import { createWorker } from 'tesseract.js'
import nodemailer from 'nodemailer'
import QRCode from 'qrcode'
import dns from 'node:dns/promises'

dotenv.config()

const app = express()
const port = process.env.PORT || 4173
const rootDir = path.dirname(fileURLToPath(import.meta.url))
const payuKey = process.env.PAYU_KEY
const payuSalt = process.env.PAYU_SALT
const payuUrl = process.env.PAYU_ENV === 'production' ? 'https://secure.payu.in/_payment' : 'https://test.payu.in/_payment'
const baseUrl = (process.env.PUBLIC_BASE_URL || `http://localhost:${port}`).replace(/\/$/, '')
const participants = new Map()
const EVENT_AMOUNT = '399.00'
const PRODUCT_INFO = '31 January 2027 Kinaara Circle'

app.use(express.json())
app.use(express.urlencoded({ extended: false }))

if (!payuKey || !payuSalt) console.error('Missing PAYU_KEY or PAYU_SALT')

const sha512 = (value) => crypto.createHash('sha512').update(value).digest('hex')

const pool = process.env.DATABASE_URL
  ? new pg.Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.PGSSLMODE === 'require' ? { rejectUnauthorized: false } : undefined,
    })
  : null

async function ensureParticipantTable() {
  if (!pool) return
  await pool.query(`
    CREATE TABLE IF NOT EXISTS kinaara_participants (
      id UUID PRIMARY KEY,
      name TEXT NOT NULL,
      age INTEGER NOT NULL,
      gender TEXT NOT NULL,
      event_name TEXT NOT NULL,
      status TEXT NOT NULL,
      photo_consent BOOLEAN NOT NULL DEFAULT FALSE,
      payment_mode TEXT,
      payment_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS photo_consent BOOLEAN NOT NULL DEFAULT FALSE')
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS payment_mode TEXT')
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS payment_screenshot BYTEA')
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS screenshot_type TEXT')
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS upi_utr TEXT')
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS validation_note TEXT')
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS phone TEXT')
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS email TEXT')
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS email_sent_at TIMESTAMPTZ')
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS whatsapp TEXT')
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS ticket_code TEXT')
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ')
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS kinaara_ticket_code_unique ON kinaara_participants (ticket_code) WHERE ticket_code IS NOT NULL')
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS auto_confirmed BOOLEAN NOT NULL DEFAULT FALSE')
  await pool.query('ALTER TABLE kinaara_participants ADD COLUMN IF NOT EXISTS admin_verified BOOLEAN NOT NULL DEFAULT FALSE')
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS kinaara_upi_utr_unique ON kinaara_participants (upi_utr) WHERE upi_utr IS NOT NULL')
  const { rows } = await pool.query("SELECT 1 FROM information_schema.columns WHERE table_name = 'kinaara_participants' AND column_name = 'order_id'")
  if (rows.length) {
    await pool.query("UPDATE kinaara_participants SET payment_mode = 'upi_manual' WHERE order_id = 'upi' AND payment_mode IS NULL")
    await pool.query("UPDATE kinaara_participants SET payment_id = order_id WHERE payment_id IS NULL AND order_id IS NOT NULL AND order_id <> 'upi'")
    await pool.query('ALTER TABLE kinaara_participants DROP COLUMN order_id')
  }
}

async function appendToGoogleSheet(row) {
  const sheetId = process.env.GOOGLE_SHEET_ID
  const credentialsJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON
  if (!sheetId || !credentialsJson) return

  const credentials = JSON.parse(credentialsJson)
  const auth = new google.auth.GoogleAuth({
    credentials,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  })
  const sheets = google.sheets({ version: 'v4', auth })
  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId,
    range: process.env.GOOGLE_SHEET_RANGE || 'Sheet1!A:G',
    valueInputOption: 'USER_ENTERED',
    requestBody: { values: [row] },
  })
}

ensureParticipantTable().catch((error) => {
  console.error('Could not initialize participant table:', error.message)
})

async function loadParticipant(id) {
  if (!id) return null
  const cached = participants.get(id)
  if (cached) return cached
  if (!pool) return null
  try {
    const { rows } = await pool.query(
      'SELECT name, age, gender, email, event_name, status, payment_id FROM kinaara_participants WHERE id = $1',
      [id],
    )
    if (!rows[0]) return null
    const row = rows[0]
    const participant = { name: row.name, age: row.age, gender: row.gender, email: row.email, eventName: row.event_name, status: row.status, txnid: row.status === 'payment_pending' ? row.payment_id : null }
    participants.set(id, participant)
    return participant
  } catch (error) {
    console.error('Could not load participant:', error.message)
    return null
  }
}

app.post('/api/register-participant', async (request, response) => {
  const name = String(request.body?.name || '').trim()
  const age = Number(request.body?.age)
  const gender = String(request.body?.gender || '').trim()
  const eventName = String(request.body?.eventName || '31 January 2027 Kinaara Circle')
  const email = String(request.body?.email || '').trim().toLowerCase()

  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return response.status(400).json({ error: 'Please enter a valid email address.' })
  }
  if (!(await emailDomainCanReceiveMail(email))) {
    return response.status(400).json({ error: 'That email domain does not look right. Please check the spelling of your email address.' })
  }
  const whatsapp = String(request.body?.whatsapp || '').replace(/\D/g, '').slice(-10)
  if (!/^[6-9]\d{9}$/.test(whatsapp)) {
    return response.status(400).json({ error: 'Please enter a valid 10-digit WhatsApp number.' })
  }

  if (name.length < 2 || !Number.isInteger(age) || age < 18 || age > 100 || !gender) {
    return response.status(400).json({ error: 'Please provide a valid name, gender and an age of 18 or above.' })
  }

  const photoConsent = request.body?.photoConsent === true
  if (!photoConsent) {
    return response.status(400).json({ error: 'Photo and video consent is required to reserve a seat.' })
  }
  const participantId = crypto.randomUUID()
  participants.set(participantId, { name, age, gender, email, whatsapp, eventName, status: 'payment_pending' })

  try {
    if (pool) {
      await pool.query(`
        INSERT INTO kinaara_participants (id, name, age, gender, event_name, status, photo_consent, email, whatsapp)
        VALUES ($1, $2, $3, $4, $5, 'payment_pending', $6, $7, $8)
      `, [participantId, name, age, gender, eventName, photoConsent, email, whatsapp])
    }

    await appendToGoogleSheet([new Date().toISOString(), name, age, gender, eventName, 'payment_pending', participantId])
    return response.json({ participant_id: participantId, reference: `KIN-${participantId.slice(0, 6).toUpperCase()}` })
  } catch (error) {
    return response.status(500).json({ error: 'Could not register participant.' })
  }
})

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

// Rejects addresses whose domain has no mail server (typos such as "gmial.con"). Lookup hiccups never block a guest.
async function emailDomainCanReceiveMail(email) {
  const domain = email.split('@')[1]
  try {
    const records = await Promise.race([
      dns.resolveMx(domain),
      new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' })), 4000)),
    ])
    return records.length > 0
  } catch (error) {
    if (error.code === 'ENOTFOUND' || error.code === 'ENODATA') {
      try {
        return (await dns.resolve4(domain)).length > 0
      } catch {
        return false
      }
    }
    return true
  }
}

const publicBaseUrl = (process.env.PUBLIC_BASE_URL || `http://localhost:${port}`).replace(/\/$/, '')

const TICKET_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

// 8 characters, all caps, no look-alike characters (0/O, 1/I).
function newTicketCode() {
  return Array.from(crypto.randomBytes(8), (byte) => TICKET_ALPHABET[byte % TICKET_ALPHABET.length]).join('')
}

async function ensureTicketCode(participantId, participant) {
  if (participant.ticketCode) return participant.ticketCode
  if (!pool) {
    participant.ticketCode = newTicketCode()
    return participant.ticketCode
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      const { rows } = await pool.query(
        'UPDATE kinaara_participants SET ticket_code = COALESCE(ticket_code, $2) WHERE id = $1 RETURNING ticket_code',
        [participantId, newTicketCode()],
      )
      participant.ticketCode = rows[0].ticket_code
      return participant.ticketCode
    } catch (error) {
      if (error.code !== '23505') throw error
    }
  }
  throw new Error('Could not create a unique ticket code')
}

const mailUser = process.env.SMTP_USER
const mailPass = process.env.SMTP_PASS
const mailHost = process.env.SMTP_HOST || 'smtp.gmail.com'
const mailPort = Number(process.env.SMTP_PORT || 465)
const mailFrom = process.env.MAIL_FROM || 'Kinaara <hello@kinaarasafespace.in>'
let mailTransport = null

function getMailTransport() {
  if (!mailTransport && mailUser && mailPass) {
    mailTransport = nodemailer.createTransport({
      host: mailHost,
      port: mailPort,
      secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : mailPort === 465,
      requireTLS: mailPort === 587,
      auth: { user: mailUser, pass: mailPass },
    })
  } else if (!mailTransport && process.env.SMTP_HOST && !mailUser) {
    mailTransport = nodemailer.createTransport({ host: mailHost, port: mailPort, secure: false, ignoreTLS: true })
  }
  return mailTransport
}

const resendKey = process.env.RESEND_API_KEY
const resendBase = process.env.RESEND_API_BASE || 'https://api.resend.com'
const brevoKey = process.env.BREVO_API_KEY
const brevoBase = process.env.BREVO_API_BASE || 'https://api.brevo.com/v3'
const mailEnabled = () => Boolean(resendKey || brevoKey || getMailTransport())

function parseSender(from) {
  const match = /^(.*)<([^>]+)>\s*$/.exec(from.trim())
  return match ? { name: match[1].trim().replace(/^"|"$/g, '') || 'Kinaara', email: match[2].trim() } : { name: 'Kinaara', email: from.trim() }
}

// Sends through an HTTPS email API (Resend, then Brevo) when a key is set - these work on every Railway plan - otherwise SMTP.
async function deliverMail(mail) {
  if (resendKey) {
    const response = await fetch(`${resendBase}/emails`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${resendKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: mail.from, to: [mail.to], subject: mail.subject, html: mail.htmlForApi, text: mail.text }),
    })
    if (!response.ok) throw new Error(`Resend ${response.status}: ${(await response.text()).slice(0, 200)}`)
    return
  }
  if (brevoKey) {
    const response = await fetch(`${brevoBase}/smtp/email`, {
      method: 'POST',
      headers: { 'api-key': brevoKey, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        sender: parseSender(mail.from),
        to: [{ email: mail.to, name: mail.toName }],
        subject: mail.subject,
        htmlContent: mail.htmlForApi,
        textContent: mail.text,
      }),
    })
    if (!response.ok) throw new Error(`Brevo ${response.status}: ${(await response.text()).slice(0, 200)}`)
    return
  }
  await getMailTransport().sendMail(mail)
}

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

if (resendKey) console.log(`Email: sending confirmations through the Resend API as ${mailFrom}`)
else if (brevoKey) console.log(`Email: sending confirmations through the Brevo API as ${mailFrom}`)
else if (getMailTransport()) console.log(`Email: sending confirmations via SMTP ${mailHost}:${mailPort} as ${mailFrom}`)
else console.log('Email: not configured (set RESEND_API_KEY, or BREVO_API_KEY, or SMTP_USER and SMTP_PASS) - confirmation emails are disabled')

async function buildConfirmationMail(participant, ticketCode, subjectPrefix = '') {
  const name = escapeHtml(participant.name)
  const checkInUrl = `${publicBaseUrl}/admin.html?checkin=${encodeURIComponent(ticketCode)}`
  const qrPng = await QRCode.toBuffer(checkInUrl, { type: 'png', width: 640, margin: 4, errorCorrectionLevel: 'H' })
  const render = (qrSrc) => `<div style="font-family:Georgia,serif;color:#40242a;line-height:1.6;max-width:520px">
      <h2 style="font-weight:500">Your seat is confirmed</h2>
      <p>Hi ${name},</p>
      <p>Your seat at the Kinaara circle is confirmed.</p>
      <p><strong>Date:</strong> 31 January 2027, 4 PM&ndash;6 PM<br>
      <strong>Venue:</strong> Trinity Art Commune, Versova, Mumbai</p>
      <p><strong>Your entry pass</strong> &ndash; show this QR code at the door:</p>
      <p><img src="${qrSrc}" alt="Kinaara entry QR code" width="240" height="240" style="display:block"></p>
      <p>Ticket code: <strong>${escapeHtml(ticketCode)}</strong></p>
      <p>Questions? Call Ameya on 9152414173 or Aditi on 7559490406.</p>
      <p style="font-size:13px;color:#6b5a5e">Please do not reply to this email &ndash; this mailbox is not monitored.</p>
      <p>See you there,<br>Kinaara</p></div>`
  return {
    from: mailFrom,
    to: participant.email,
    toName: participant.name,
    subject: `${subjectPrefix}Your Kinaara seat is confirmed`,
    text: [
      `Hi ${participant.name},`,
      '',
      'Your seat at the Kinaara circle is confirmed.',
      '',
      'Date: 31 January 2027, 4 PM-6 PM',
      'Venue: Trinity Art Commune, Versova, Mumbai',
      '',
      `Your entry pass: show the QR code in this email at the door. Ticket code: ${ticketCode}`,
      '',
      'Questions? Call Ameya on 9152414173 or Aditi on 7559490406.',
      '',
      'Please do not reply to this email - this mailbox is not monitored.',
      '',
      'See you there,',
      'Kinaara',
    ].join('\n'),
    html: render('cid:kinaara-ticket'),
    htmlForApi: render(`${publicBaseUrl}/ticket-qr/${encodeURIComponent(ticketCode)}.png`),
    attachments: [{ filename: 'kinaara-ticket.png', content: qrPng, contentType: 'image/png', cid: 'kinaara-ticket', contentDisposition: 'inline' }],
  }
}

// Emails the seat confirmation once per participant. Never blocks or fails a payment.
async function sendSeatConfirmedEmail(participantId, participant) {
  if (!mailEnabled() || !participant?.email) return
  try {
    if (pool) {
      const claim = await pool.query(
        'UPDATE kinaara_participants SET email_sent_at = NOW() WHERE id = $1 AND email_sent_at IS NULL RETURNING id',
        [participantId],
      )
      if (claim.rowCount !== 1) return
    } else if (participant.emailSent) {
      return
    }

    const ticketCode = await ensureTicketCode(participantId, participant)
    await deliverMail(await buildConfirmationMail(participant, ticketCode))
    participant.emailSent = true
  } catch (error) {
    console.error('Confirmation email failed:', error.message)
    if (pool) await pool.query('UPDATE kinaara_participants SET email_sent_at = NULL WHERE id = $1', [participantId]).catch(() => {})
  }
}

async function markPaid(participantId, participant) {
  participant.status = 'paid'
  if (pool) {
    await pool.query("UPDATE kinaara_participants SET status = 'paid', updated_at = NOW() WHERE id = $1", [participantId])
  }
  await appendToGoogleSheet([
    new Date().toISOString(), participant.name, participant.age, participant.gender,
    participant.eventName, 'paid', participant.paymentId,
  ])
  sendSeatConfirmedEmail(participantId, participant)
}

const IMAGE_TYPES = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' }
const TICKET_AMOUNT = '399'

function looksLikeImage(buffer, type) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return false
  if (type === 'image/jpeg') return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  if (type === 'image/png') return buffer.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
  if (type === 'image/webp') return buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP'
  return false
}

let ocrWorkerPromise = null
function getOcrWorker() {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = createWorker('eng', 1, {
      langPath: path.join(rootDir, 'node_modules', '@tesseract.js-data', 'eng', '4.0.0_best_int'),
      gzip: true,
      cacheMethod: 'none',
    }).catch((error) => {
      ocrWorkerPromise = null
      throw error
    })
  }
  return ocrWorkerPromise
}

async function readScreenshot(buffer) {
  const worker = await getOcrWorker()
  const result = await Promise.race([
    worker.recognize(buffer),
    new Promise((_, reject) => setTimeout(() => reject(new Error('OCR timed out')), 25000)),
  ])
  return String(result.data?.text || '')
}

function analysePaymentText(text) {
  const flat = text.replace(/\s+/g, ' ')
  const utrMatches = [...flat.matchAll(/(?<!\d)(\d{12})(?!\d)/g)].map((match) => match[1])
  const amounts = [...flat.matchAll(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/gi)].map((match) => Number(match[1].replace(/,/g, '')))
  return {
    utr: utrMatches[0] || null,
    amountSeen: amounts.length > 0,
    amountOk: amounts.some((amount) => amount === Number(TICKET_AMOUNT)),
    payeeOk: /ameya|kanawade|okaxis/i.test(flat),
    failed: /(failed|declined|unsuccessful|not been debited|rejected|cancelled|canceled)/i.test(flat),
    succeeded: /(completed|successful|success|paid)/i.test(flat),
  }
}

app.post('/api/upi-screenshot', express.raw({ type: Object.keys(IMAGE_TYPES), limit: '5mb' }), async (request, response) => {
  const participantId = String(request.query.participant_id || '')
  const participant = await loadParticipant(participantId)
  if (!participant) return response.status(400).json({ error: 'Unknown participant.' })
  if (participant.status === 'paid') return response.json({ success: true, status: 'paid' })
  if (!pool) return response.status(503).json({ error: 'Screenshot upload is unavailable right now. Please contact us.' })

  const type = String(request.get('content-type') || '').split(';')[0].trim()
  if (!IMAGE_TYPES[type] || !looksLikeImage(request.body, type)) {
    return response.status(400).json({ error: 'Please upload a JPG, PNG or WebP screenshot under 5 MB.' })
  }

  let analysis = null
  try {
    analysis = analysePaymentText(await readScreenshot(request.body))
  } catch (error) {
    console.error('Could not read screenshot:', error.message)
  }

  if (analysis) {
    if (analysis.failed) {
      return response.status(422).json({ error: 'This screenshot shows a payment that did not go through. Please upload the screenshot of the completed payment.' })
    }
    if (analysis.amountSeen && !analysis.amountOk) {
      return response.status(422).json({ error: `We could not find a payment of ₹${TICKET_AMOUNT} in this screenshot. Please upload the correct one.` })
    }
    if (!analysis.utr) {
      return response.status(422).json({ error: 'We could not see the 12-digit transaction ID in this screenshot. Open the payment details in your UPI app so the transaction ID is visible, then upload it again.' })
    }
  }

  const reference = `KIN-${participantId.slice(0, 6).toUpperCase()}`
  const autoConfirm = Boolean(analysis && analysis.utr && analysis.amountOk && analysis.payeeOk && analysis.succeeded)
  const newStatus = autoConfirm ? 'paid' : 'upi_provisional'
  const notes = analysis
    ? [
        `UTR ${analysis.utr}`,
        analysis.amountOk ? 'amount matches' : 'amount not read',
        analysis.payeeOk ? 'payee matches' : 'payee not read',
        analysis.succeeded ? 'success wording seen' : 'success wording not seen',
      ].join(' · ')
    : 'Could not read screenshot automatically - check by eye'

  try {
    await pool.query(`
      UPDATE kinaara_participants
      SET status = $7, payment_id = $2, payment_mode = 'upi_manual',
          payment_screenshot = $3, screenshot_type = $4, upi_utr = $5, validation_note = $6,
          auto_confirmed = $8, updated_at = NOW()
      WHERE id = $1 AND status <> 'paid'
    `, [participantId, reference, request.body, type, analysis?.utr || null, notes, newStatus, autoConfirm])
  } catch (error) {
    if (error.code === '23505') {
      return response.status(409).json({ error: 'This transaction has already been used for another registration. Please contact us if you think this is a mistake.' })
    }
    console.error('Could not save UPI screenshot:', error.message)
    return response.status(500).json({ error: 'Could not save your screenshot. Please try again.' })
  }
  participant.status = newStatus
  participant.paymentId = reference
  if (autoConfirm) {
    try {
      await appendToGoogleSheet([
        new Date().toISOString(), participant.name, participant.age, participant.gender,
        participant.eventName, 'paid', reference,
      ])
    } catch (error) {
      console.error('Could not append UPI payment to sheet:', error.message)
    }
    sendSeatConfirmedEmail(participantId, participant)
  }
  return response.json({ success: true, status: newStatus })
})

app.get('/api/payment-status/:id', async (request, response) => {
  const participant = await loadParticipant(request.params.id)
  if (!participant) return response.status(404).json({ error: 'Unknown participant.' })
  return response.json({ status: participant.status })
})

function adminAuthError(request) {
  const adminToken = process.env.ADMIN_TOKEN
  if (!adminToken) return { status: 503, error: 'Admin confirmation is not configured.' }
  const provided = Buffer.from(String(request.get('x-admin-token') || ''))
  const expected = Buffer.from(adminToken)
  if (provided.length !== expected.length || !crypto.timingSafeEqual(provided, expected)) {
    return { status: 401, error: 'Unauthorized.' }
  }
  return null
}

app.get('/api/admin/pending-upi', async (request, response) => {
  const failure = adminAuthError(request)
  if (failure) return response.status(failure.status).json({ error: failure.error })
  if (!pool) return response.status(500).json({ error: 'Database is not configured.' })

  const { rows } = await pool.query(`
    SELECT name, age, gender, email, whatsapp, payment_id AS reference, created_at, upi_utr, validation_note, status, auto_confirmed,
           (payment_screenshot IS NOT NULL) AS has_screenshot
    FROM kinaara_participants
    WHERE payment_mode = 'upi_manual'
      AND (status = 'upi_provisional' OR (status = 'paid' AND auto_confirmed AND NOT admin_verified))
    ORDER BY created_at DESC
  `)
  return response.json({ pending: rows })
})

app.post('/api/admin/confirm-upi', async (request, response) => {
  const failure = adminAuthError(request)
  if (failure) return response.status(failure.status).json({ error: failure.error })

  const reference = String(request.body?.reference || '').trim().toUpperCase()
  if (!/^KIN-[0-9A-F]{6}$/.test(reference)) return response.status(400).json({ error: 'Invalid reference.' })
  if (!pool) return response.status(500).json({ error: 'Database is not configured.' })

  const { rows } = await pool.query(
    `SELECT id, status FROM kinaara_participants
     WHERE payment_mode = 'upi_manual' AND payment_id = $1
       AND (status = 'upi_provisional' OR (status = 'paid' AND auto_confirmed AND NOT admin_verified))`,
    [reference],
  )
  if (rows.length !== 1) return response.status(404).json({ error: 'No single pending UPI payment matches that reference.' })

  if (rows[0].status === 'paid') {
    await pool.query('UPDATE kinaara_participants SET admin_verified = TRUE, updated_at = NOW() WHERE id = $1', [rows[0].id])
    return response.json({ success: true })
  }

  const participant = await loadParticipant(rows[0].id)
  participant.paymentId = reference
  try {
    await markPaid(rows[0].id, participant)
  } catch (error) {
    console.error('Could not confirm UPI payment:', error.message)
    return response.status(500).json({ error: 'Could not confirm payment.' })
  }
  return response.json({ success: true })
})

app.get('/api/admin/screenshot/:reference', async (request, response) => {
  const failure = adminAuthError(request)
  if (failure) return response.status(failure.status).json({ error: failure.error })
  if (!pool) return response.status(500).json({ error: 'Database is not configured.' })

  const { rows } = await pool.query(
    'SELECT payment_screenshot, screenshot_type FROM kinaara_participants WHERE payment_id = $1 AND payment_screenshot IS NOT NULL',
    [String(request.params.reference || '').toUpperCase()],
  )
  if (rows.length !== 1) return response.status(404).json({ error: 'Screenshot not found.' })
  response.set('Content-Type', rows[0].screenshot_type)
  response.set('Cache-Control', 'no-store')
  return response.send(rows[0].payment_screenshot)
})

app.post('/api/admin/reject-upi', async (request, response) => {
  const failure = adminAuthError(request)
  if (failure) return response.status(failure.status).json({ error: failure.error })
  if (!pool) return response.status(500).json({ error: 'Database is not configured.' })

  const reference = String(request.body?.reference || '').trim().toUpperCase()
  const { rows } = await pool.query(
    "UPDATE kinaara_participants SET status = 'upi_rejected', updated_at = NOW() WHERE payment_mode = 'upi_manual' AND payment_id = $1 AND (status = 'upi_provisional' OR (status = 'paid' AND auto_confirmed AND NOT admin_verified)) RETURNING id",
    [reference],
  )
  if (rows.length !== 1) return response.status(404).json({ error: 'No pending UPI payment matches that reference.' })
  participants.delete(rows[0].id)
  return response.json({ success: true })
})

app.post('/api/admin/checkin', async (request, response) => {
  const failure = adminAuthError(request)
  if (failure) return response.status(failure.status).json({ error: failure.error })
  if (!pool) return response.status(500).json({ error: 'Database is not configured.' })

  const code = String(request.body?.code || '').trim().toUpperCase()
  if (!/^[A-Z0-9]{8}$/.test(code)) return response.status(400).json({ error: 'That is not a Kinaara ticket code.' })

  const { rows } = await pool.query(
    'SELECT id, name, status, checked_in_at FROM kinaara_participants WHERE ticket_code = $1',
    [code],
  )
  if (rows.length !== 1) return response.status(404).json({ error: 'Ticket not found.' })
  const guest = rows[0]
  if (guest.status !== 'paid') return response.status(409).json({ error: 'This ticket is not confirmed.', name: guest.name })
  if (guest.checked_in_at) return response.json({ ok: true, name: guest.name, alreadyCheckedIn: true, checkedInAt: guest.checked_in_at })

  await pool.query('UPDATE kinaara_participants SET checked_in_at = NOW() WHERE id = $1', [guest.id])
  return response.json({ ok: true, name: guest.name, alreadyCheckedIn: false })
})

app.post('/api/admin/test-email', async (request, response) => {
  const failure = adminAuthError(request)
  if (failure) return response.status(failure.status).json({ error: failure.error })

  if (!mailEnabled()) return response.status(503).json({ error: 'Email is not configured. Set RESEND_API_KEY (and MAIL_FROM) in Railway.' })

  const to = String(request.body?.to || '').trim().toLowerCase()
  if (!EMAIL_PATTERN.test(to)) return response.status(400).json({ error: 'Enter a valid email address.' })

  try {
    await deliverMail(await buildConfirmationMail({ name: 'Test Guest', email: to }, 'TEST2468', '[TEST] '))
    return response.json({ ok: true })
  } catch (error) {
    console.error('Test email failed:', error.message)
    return response.status(502).json({ error: `The email service refused it: ${error.message}` })
  }
})

app.get('/ticket-qr/:code.png', async (request, response) => {
  const code = String(request.params.code || '').toUpperCase()
  if (!/^[A-Z0-9]{8}$/.test(code)) return response.status(404).end()
  const png = await QRCode.toBuffer(`${publicBaseUrl}/admin.html?checkin=${encodeURIComponent(code)}`, { type: 'png', width: 640, margin: 4, errorCorrectionLevel: 'H' })
  response.set('Content-Type', 'image/png')
  response.set('Cache-Control', 'public, max-age=86400')
  return response.send(png)
})

app.post('/api/create-order', async (request, response) => {
  if (!payuKey || !payuSalt) return response.status(500).json({ error: 'PayU is not configured.' })

  const participant = await loadParticipant(request.body?.participant_id)
  if (!participant) return response.status(400).json({ error: 'Unknown participant.' })

  const txnid = `kin${Date.now()}${crypto.randomBytes(3).toString('hex')}`
  const fields = {
    key: payuKey,
    txnid,
    amount: EVENT_AMOUNT,
    productinfo: PRODUCT_INFO,
    firstname: participant.name.replace(/[^\p{L}\p{N} ]/gu, '').slice(0, 60) || 'Guest',
    email: participant.email || 'kinaarasafespace@gmail.com',
    phone: '9152414173',
    surl: `${baseUrl}/api/payu/callback`,
    furl: `${baseUrl}/api/payu/callback`,
    udf1: request.body.participant_id,
  }
  fields.hash = sha512(`${fields.key}|${txnid}|${fields.amount}|${fields.productinfo}|${fields.firstname}|${fields.email}|${fields.udf1}||||||||||${payuSalt}`)
  participant.txnid = txnid
  if (pool) {
    try {
      await pool.query("UPDATE kinaara_participants SET payment_id = $2, payment_mode = 'payu', updated_at = NOW() WHERE id = $1", [request.body.participant_id, txnid])
    } catch (error) {
      console.error('Could not save transaction id:', error.message)
    }
  }
  return response.json({ action: payuUrl, fields })
})

app.post('/api/payu/callback', async (request, response) => {
  const body = request.body || {}
  const reverse = sha512([
    payuSalt, body.status, '', '', '', '', '', '', '', '', '',
    body.udf1 || '', body.email, body.firstname, body.productinfo, body.amount, body.txnid, payuKey,
  ].join('|'))
  const received = Buffer.from(String(body.hash || ''))
  const expected = Buffer.from(reverse)
  const valid = received.length === expected.length && crypto.timingSafeEqual(received, expected)

  const participantId = body.udf1
  const participant = await loadParticipant(participantId)
  if (!valid || !participant || participant.txnid !== body.txnid || body.amount !== EVENT_AMOUNT) {
    return response.redirect(303, '/?payment=failed')
  }
  if (body.status !== 'success') return response.redirect(303, '/?payment=failed')
  if (participant.status === 'paid') return response.redirect(303, '/?payment=success')

  participant.status = 'paid'
  participant.paymentId = body.mihpayid
  try {
    if (pool) {
      await pool.query(`
        UPDATE kinaara_participants
        SET status = 'paid', payment_id = $2, payment_mode = $3, updated_at = NOW()
        WHERE id = $1
      `, [participantId, body.mihpayid, body.mode ? `payu_${String(body.mode).toLowerCase()}` : 'payu'])
    }
    await appendToGoogleSheet([
      new Date().toISOString(), participant.name, participant.age, participant.gender,
      participant.eventName, 'paid', participant.paymentId,
    ])
  } catch (error) {
    console.error('Could not persist payment participant:', error.message)
  }
  sendSeatConfirmedEmail(participantId, participant)
  return response.redirect(303, '/?payment=success')
})

app.use((error, _request, response, next) => {
  if (error?.type === 'entity.too.large') {
    return response.status(413).json({ error: 'That image is too large. Please upload a screenshot under 5 MB.' })
  }
  return next(error)
})

app.get('/admin.html', (_request, response, next) => {
  response.set('Cache-Control', 'no-store')
  next()
})

app.use(express.static(path.join(rootDir, 'dist')))
app.use((_request, response) => response.sendFile(path.join(rootDir, 'dist', 'index.html')))

app.listen(port, '0.0.0.0', () => {
  console.log(`Kinaara server listening on port ${port}`)
})
