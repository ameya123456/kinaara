import { useEffect, useRef, useState } from 'react'
import { MessageCircle, Send, X } from 'lucide-react'

const CONTACT = 'You can reach Ameya on 9152414173, Aditi on 7559490406, or email kinaarasafespace@gmail.com.'

const topics = [
  {
    label: 'Next event',
    keywords: ['next', 'event', 'when', 'date', 'time', 'circle', 'january', 'upcoming'],
    answer: 'Our next circle is on 31 January 2027, 4 PM–6 PM, at Trinity Art Commune, Versova, Mumbai.',
  },
  {
    label: 'Where is it?',
    keywords: ['where', 'venue', 'location', 'address', 'map', 'versova', 'trinity', 'reach', 'directions'],
    answer: 'It is at Trinity Art Commune, Versova, Mumbai. Open the venue link on the Join page for directions.',
  },
  {
    label: 'Age limit',
    keywords: ['age', 'old', 'years', 'minor', 'kid', 'kids', 'child', 'children', 'teen', 'adult', 'eligible', '18'],
    answer: 'Kinaara circles are for ages 18 and above.',
  },
  {
    label: 'Food & drinks',
    keywords: ['food', 'eat', 'drink', 'drinks', 'cafe', 'café', 'coffee', 'tea', 'beverage', 'beverages', 'snack', 'snacks', 'hungry', 'menu'],
    answer: 'There is a café attached to the studio, so you can get food and beverages there.',
  },
  {
    label: 'Price',
    keywords: ['price', 'cost', 'fee', 'fees', 'charge', 'ticket', 'much', 'rupee', '399', 'amount'],
    answer: 'A seat is ₹399 per person.',
  },
  {
    label: 'How to pay',
    keywords: ['pay', 'payment', 'upi', 'gpay', 'google pay', 'phonepe', 'paytm', 'card', 'netbanking', 'reserve', 'book', 'register', 'seat', 'join'],
    answer: 'Open the Join page and press Reserve. Fill in your name, age and gender, tick the two boxes, then pay by card or net banking, or with UPI. For UPI, scan the QR or enter the UPI ID in any UPI app, pay ₹399, then upload a screenshot showing the transaction ID. If the screenshot checks pass, your seat is confirmed within seconds. Otherwise it is reserved and we verify it shortly. A confirmation is emailed to you once your seat is confirmed. Your seat is confirmed once we see the payment, and we email you a confirmation with a QR entry pass to show at the door.',
  },
  {
    label: 'What is Kinaara?',
    keywords: ['what', 'kinaara', 'about', 'who', 'safe space', 'story', 'stories', 'expect', 'happen', 'format'],
    answer: 'Kinaara is a safe-space community for listening, sharing and human connection. At a circle, narrators share their stories and everyone listens, with no stages and no scripts.',
  },
  {
    label: 'Photos & video',
    keywords: ['photo', 'photos', 'video', 'film', 'camera', 'consent', 'record', 'picture'],
    answer: 'We photograph and film at events and use it for documentation and promotion, so consent is part of registration.',
  },
  {
    label: 'Contact',
    keywords: ['contact', 'call', 'phone', 'number', 'email', 'mail', 'whatsapp', 'ameya', 'aditi', 'help', 'support', 'refund', 'cancel'],
    answer: CONTACT,
  },
]

const greeting = 'Hi! I can help with the next event, price, payment and more. What would you like to know?'

function findAnswer(text) {
  const message = text.toLowerCase()
  let best = null
  let bestScore = 0
  topics.forEach((topic) => {
    const score = topic.keywords.reduce((total, word) => total + (message.includes(word) ? 1 : 0), 0)
    if (score > bestScore) {
      best = topic
      bestScore = score
    }
  })
  if (best) return best.answer
  return `I'm not sure about that one. ${CONTACT}`
}

export default function Chatbot() {
  const [open, setOpen] = useState(false)
  const [input, setInput] = useState('')
  const [messages, setMessages] = useState([{ from: 'bot', text: greeting }])
  const logRef = useRef(null)
  const inputRef = useRef(null)
  const toggleRef = useRef(null)

  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
  }, [messages, open])

  useEffect(() => {
    if (open && inputRef.current) inputRef.current.focus()
  }, [open])

  const closeChat = () => {
    setOpen(false)
    if (toggleRef.current) toggleRef.current.focus()
  }

  const send = (text) => {
    const clean = text.trim()
    if (!clean) return
    setMessages((current) => [...current, { from: 'user', text: clean }, { from: 'bot', text: findAnswer(clean) }])
    setInput('')
  }

  return (
    <div className="chatbot">
      {open && (
        <section
          className="chat-panel"
          id="chat-panel"
          role="dialog"
          aria-label="Kinaara assistant"
          onKeyDown={(event) => { if (event.key === 'Escape') closeChat() }}
        >
          <header>
            <strong>Kinaara assistant</strong>
            <button type="button" aria-label="Close chat" onClick={closeChat}><X size={18} /></button>
          </header>
          <div className="chat-log" ref={logRef} role="log" aria-live="polite" aria-label="Conversation" tabIndex={0}>
            {messages.map((message, index) => (
              <p key={index} className={`chat-message ${message.from}`}>{message.text}</p>
            ))}
          </div>
          <div className="chat-chips" role="group" aria-label="Suggested questions">
            {topics.map((topic) => (
              <button type="button" key={topic.label} onClick={() => send(topic.label)}>{topic.label}</button>
            ))}
          </div>
          <form className="chat-form" onSubmit={(event) => { event.preventDefault(); send(input) }}>
            <input
              type="text"
              ref={inputRef}
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask a question..."
              aria-label="Your question"
            />
            <button type="submit" aria-label="Send question"><Send size={18} /></button>
          </form>
        </section>
      )}
      <button
        type="button"
        className="chat-toggle"
        aria-label={open ? 'Close chat' : 'Open chat assistant'}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls="chat-panel"
        ref={toggleRef}
        onClick={() => (open ? closeChat() : setOpen(true))}
      >
        {open ? <X size={24} /> : <MessageCircle size={24} />}
        {!open && <span className="chat-tooltip" aria-hidden="true">Ask me</span>}
      </button>
    </div>
  )
}
