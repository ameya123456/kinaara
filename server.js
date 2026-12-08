import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import dotenv from 'dotenv'
import pg from 'pg'
import { google } from 'googleapis'
import { createWorker } from 'tesseract.js'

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
      'SELECT name, age, gender, event_name, status, payment_id FROM kinaara_participants WHERE id = $1',
      [id],
    )
    if (!rows[0]) return null
    const row = rows[0]
    const participant = { name: row.name, age: row.age, gender: row.gender, eventName: row.event_name, status: row.status, txnid: row.status === 'payment_pending' ? row.payment_id : null }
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

  if (name.length < 2 || !Number.isInteger(age) || age < 18 || age > 100 || !gender) {
    return response.status(400).json({ error: 'Please provide a valid name, gender and an age of 18 or above.' })
  }

  const photoConsent = request.body?.photoConsent === true
  if (!photoConsent) {
    return response.status(400).json({ error: 'Photo and video consent is required to reserve a seat.' })
  }
  const participantId = crypto.randomUUID()
  participants.set(participantId, { name, age, gender, eventName, status: 'payment_pending' })

  try {
    if (pool) {
      await pool.query(`
        INSERT INTO kinaara_participants (id, name, age, gender, event_name, status, photo_consent)
        VALUES ($1, $2, $3, $4, $5, 'payment_pending', $6)
      `, [participantId, name, age, gender, eventName, photoConsent])
    }

    await appendToGoogleSheet([new Date().toISOString(), name, age, gender, eventName, 'payment_pending', participantId])
    return response.json({ participant_id: participantId, reference: `KIN-${participantId.slice(0, 6).toUpperCase()}` })
  } catch (error) {
    return response.status(500).json({ error: 'Could not register participant.' })
  }
})

async function markPaid(participantId, participant) {
  participant.status = 'paid'
  if (pool) {
    await pool.query("UPDATE kinaara_participants SET status = 'paid', updated_at = NOW() WHERE id = $1", [participantId])
  }
  await appendToGoogleSheet([
    new Date().toISOString(), participant.name, participant.age, participant.gender,
    participant.eventName, 'paid', participant.paymentId,
  ])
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
      SET status = 'upi_provisional', payment_id = $2, payment_mode = 'upi_manual',
          payment_screenshot = $3, screenshot_type = $4, upi_utr = $5, validation_note = $6, updated_at = NOW()
      WHERE id = $1 AND status <> 'paid'
    `, [participantId, reference, request.body, type, analysis?.utr || null, notes])
  } catch (error) {
    if (error.code === '23505') {
      return response.status(409).json({ error: 'This transaction has already been used for another registration. Please contact us if you think this is a mistake.' })
    }
    console.error('Could not save UPI screenshot:', error.message)
    return response.status(500).json({ error: 'Could not save your screenshot. Please try again.' })
  }
  participant.status = 'upi_provisional'
  participant.paymentId = reference
  return response.json({ success: true, status: 'upi_provisional' })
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
    SELECT name, age, gender, payment_id AS reference, created_at, upi_utr, validation_note,
           (payment_screenshot IS NOT NULL) AS has_screenshot
    FROM kinaara_participants
    WHERE payment_mode = 'upi_manual' AND status = 'upi_provisional'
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
    "SELECT id FROM kinaara_participants WHERE payment_mode = 'upi_manual' AND payment_id = $1 AND status = 'upi_provisional'",
    [reference],
  )
  if (rows.length !== 1) return response.status(404).json({ error: 'No single pending UPI payment matches that reference.' })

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
    "UPDATE kinaara_participants SET status = 'upi_rejected', updated_at = NOW() WHERE payment_mode = 'upi_manual' AND payment_id = $1 AND status = 'upi_provisional' RETURNING id",
    [reference],
  )
  if (rows.length !== 1) return response.status(404).json({ error: 'No pending UPI payment matches that reference.' })
  participants.delete(rows[0].id)
  return response.json({ success: true })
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
    email: 'kinaarasafespace@gmail.com',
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
  return response.redirect(303, '/?payment=success')
})

app.use((error, _request, response, next) => {
  if (error?.type === 'entity.too.large') {
    return response.status(413).json({ error: 'That image is too large. Please upload a screenshot under 5 MB.' })
  }
  return next(error)
})

app.use(express.static(path.join(rootDir, 'dist')))
app.use((_request, response) => response.sendFile(path.join(rootDir, 'dist', 'index.html')))

app.listen(port, '0.0.0.0', () => {
  console.log(`Kinaara server listening on port ${port}`)
})
