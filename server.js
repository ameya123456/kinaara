import crypto from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import express from 'express'
import Razorpay from 'razorpay'
import dotenv from 'dotenv'
import pg from 'pg'
import { google } from 'googleapis'

dotenv.config()

const app = express()
const port = process.env.PORT || 4173
const rootDir = path.dirname(fileURLToPath(import.meta.url))
const keyId = process.env.RAZORPAY_KEY_ID
const keySecret = process.env.RAZORPAY_KEY_SECRET
const participants = new Map()

app.use(express.json())

if (!keyId || !keySecret) {
  console.error('Missing RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET')
}

const razorpay = keyId && keySecret
  ? new Razorpay({ key_id: keyId, key_secret: keySecret })
  : null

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
      payment_id TEXT,
      order_id TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `)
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

app.post('/api/register-participant', async (request, response) => {
  const name = String(request.body?.name || '').trim()
  const age = Number(request.body?.age)
  const gender = String(request.body?.gender || '').trim()
  const eventName = String(request.body?.eventName || '31 January 2027 Kinaara Circle')

  if (name.length < 2 || !Number.isInteger(age) || age < 8 || age > 100 || !gender) {
    return response.status(400).json({ error: 'Please provide a valid name, age, and gender.' })
  }

  const participantId = crypto.randomUUID()
  participants.set(participantId, { name, age, gender, eventName, status: 'payment_pending' })

  try {
    if (pool) {
      await pool.query(`
        INSERT INTO kinaara_participants (id, name, age, gender, event_name, status)
        VALUES ($1, $2, $3, $4, $5, 'payment_pending')
      `, [participantId, name, age, gender, eventName])
    }

    await appendToGoogleSheet([new Date().toISOString(), name, age, gender, eventName, 'payment_pending', participantId])
    return response.json({ participant_id: participantId })
  } catch (error) {
    return response.status(500).json({ error: 'Could not register participant.' })
  }
})

app.post('/api/create-order', async (request, response) => {
  if (!razorpay) return response.status(500).json({ error: 'Razorpay is not configured.' })

  const amount = Number(request.body?.amount)
  if (!Number.isInteger(amount) || amount < 100) {
    return response.status(400).json({ error: 'Amount must be at least 100 paise.' })
  }

  try {
    const order = await razorpay.orders.create({
      amount,
      currency: request.body?.currency || 'INR',
      receipt: request.body?.receipt || `kinaara_${Date.now()}`,
    })
    return response.json({ order_id: order.id, amount: order.amount, currency: order.currency })
  } catch (error) {
    const status = error?.statusCode === 401 ? 401 : 500
    return response.status(status).json({
      error: status === 401 ? 'Razorpay authentication failed.' : 'Could not create Razorpay order.',
    })
  }
})

app.post('/api/verify-payment', async (request, response) => {
  const { razorpay_payment_id, razorpay_order_id, razorpay_signature } = request.body || {}
  if (!razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
    return response.status(400).json({ error: 'Missing payment verification fields.' })
  }
  if (!keySecret) return response.status(500).json({ error: 'Razorpay is not configured.' })

  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${razorpay_order_id}|${razorpay_payment_id}`)
    .digest('hex')

  const actualBuffer = Buffer.from(razorpay_signature)
  const expectedBuffer = Buffer.from(expected)

  if (actualBuffer.length !== expectedBuffer.length || !crypto.timingSafeEqual(actualBuffer, expectedBuffer)) {
    return response.status(400).json({ success: false, error: 'Signature mismatch.' })
  }

  const participantId = request.body?.participant_id
  const participant = participantId ? participants.get(participantId) : null

  if (participant) {
    participant.status = 'paid'
    participant.paymentId = razorpay_payment_id
    participant.orderId = razorpay_order_id
  }

  try {
    if (pool && participantId) {
      await pool.query(`
        UPDATE kinaara_participants
        SET status = 'paid', payment_id = $2, order_id = $3, updated_at = NOW()
        WHERE id = $1
      `, [participantId, razorpay_payment_id, razorpay_order_id])
    }

    if (participant) {
      await appendToGoogleSheet([
        new Date().toISOString(),
        participant.name,
        participant.age,
        participant.gender,
        participant.eventName,
        'paid',
        participant.paymentId,
      ])
    }
  } catch (error) {
    console.error('Could not persist payment participant:', error.message)
  }

  return response.json({ success: true })
})

app.use(express.static(path.join(rootDir, 'dist')))
app.use((_request, response) => response.sendFile(path.join(rootDir, 'dist', 'index.html')))

app.listen(port, '0.0.0.0', () => {
  console.log(`Kinaara server listening on port ${port}`)
})
