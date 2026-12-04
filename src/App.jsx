import { useState } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, MapPin, Menu, Play, X } from 'lucide-react'

const recentEventImages = [
  '0.0.jpeg',
  '0.1.jpeg',
  '0.2.jpeg',
  '0.3.jpeg',
  '1.0.jpeg',
  '1.1.jpeg',
  '1.2.jpeg',
  '1.3.jpeg',
  '2.1.jpeg',
  '2.2.jpeg',
  '2.3.jpeg',
  '2.4.jpeg',
  '2.5.jpeg',
  '2.6.jpeg',
  '2.7.jpeg',
  '2.8.jpeg',
  '2.9.jpeg',
  '2.10.jpeg',
]

const gatherings = [
  {
    number: '01',
    title: 'The Room Opens',
    text: 'Arrive slowly. Settle in. Meet a familiar stranger over something warm.',
  },
  {
    number: '02',
    title: 'Stories Find Their Voice',
    text: 'Gentle prompts and lived experiences invite honest, unhurried conversation.',
  },
  {
    number: '03',
    title: 'We Carry It Forward',
    text: 'Leave with a new memory, a new perspective, or simply a little more to listen with.',
  },
]

export default function App() {
  const [menuOpen, setMenuOpen] = useState(false)
  const [eventIndex, setEventIndex] = useState(0)
  const [agreedToGuideline, setAgreedToGuideline] = useState(false)
  const [paymentStatus, setPaymentStatus] = useState('')
  const [paymentLoading, setPaymentLoading] = useState(false)
  const [showParticipantForm, setShowParticipantForm] = useState(false)
  const [participant, setParticipant] = useState({ name: '', age: '', gender: '' })

  const isParticipantValid = participant.name.trim().length >= 2
    && Number(participant.age) >= 8
    && Number(participant.age) <= 100
    && participant.gender

  const reserveSpot = () => {
    setPaymentStatus('')
    setShowParticipantForm(true)
  }

  const startCheckout = async () => {
    if (!agreedToGuideline || !isParticipantValid || paymentLoading) return

    setPaymentLoading(true)
    setPaymentStatus('')

    try {
      const registrationResponse = await fetch('/api/register-participant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: participant.name.trim(),
          age: Number(participant.age),
          gender: participant.gender,
          eventName: '31 January 2027 Kinaara Circle',
          status: 'payment_pending',
        }),
      })
      const registration = await registrationResponse.json()
      if (!registrationResponse.ok) throw new Error(registration.error || 'Could not register participant.')

      const orderResponse = await fetch('/api/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ amount: 33000, currency: 'INR', receipt: `kinaara_31jan2027_${registration.participant_id}` }),
      })

      const order = await orderResponse.json()
      if (!orderResponse.ok) throw new Error(order.error || 'Could not start checkout.')

      const checkout = new window.Razorpay({
        key: import.meta.env.VITE_RAZORPAY_KEY_ID,
        amount: order.amount,
        currency: order.currency,
        name: 'Kinaara',
        description: '31 January 2027 — Kinaara Circle',
        order_id: order.order_id,
        prefill: {
          name: participant.name.trim(),
        },
        theme: { color: '#40242a' },
        handler: async (payment) => {
          try {
            const verificationResponse = await fetch('/api/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                ...payment,
                participant_id: registration.participant_id,
              }),
            })
            const verification = await verificationResponse.json()
            if (!verificationResponse.ok || !verification.success) {
              throw new Error(verification.error || 'Payment verification failed.')
            }
            setPaymentStatus('Payment successful. Your Kinaara seat is confirmed.')
          } catch (error) {
            setPaymentStatus(error.message || 'Payment verification failed.')
          } finally {
            setPaymentLoading(false)
          }
        },
        modal: {
          ondismiss: () => {
            setPaymentLoading(false)
            setPaymentStatus('Checkout cancelled. No payment was completed.')
          },
        },
      })

      checkout.on('payment.failed', (response) => {
        setPaymentLoading(false)
        setPaymentStatus(response.error?.description || 'Payment failed. Please try again.')
      })

      checkout.open()
    } catch (error) {
      setPaymentLoading(false)
      setPaymentStatus(error.message || 'Could not start checkout.')
    }
  }

  const showPreviousEvent = () => {
    setEventIndex((current) => (current - 1 + recentEventImages.length) % recentEventImages.length)
  }

  const showNextEvent = () => {
    setEventIndex((current) => (current + 1) % recentEventImages.length)
  }

  return (
    <main>
      <header className="header">
        <button className="icon-button menu-button" aria-label="Open menu" onClick={() => setMenuOpen(true)}>
          <Menu size={21} strokeWidth={1.5} />
        </button>
        <nav className="nav-left" aria-label="Primary navigation">
          <a href="#gathering">The gathering</a>
          <a href="#stories">Stories</a>
          <a href="#about">About</a>
        </nav>
        <a className="brand" href="#top" aria-label="Kinaara home">
          <span>Kinaara</span>
          <small>Every human is a book</small>
        </a>
        <a className="nav-join" href="#join">Join a circle <ArrowRight size={15} /></a>
      </header>

      <div className={`menu-drawer ${menuOpen ? 'open' : ''}`} aria-hidden={!menuOpen}>
        <button className="icon-button close-button" aria-label="Close menu" onClick={() => setMenuOpen(false)}><X size={22} /></button>
        <nav>
          <a href="#gathering" onClick={() => setMenuOpen(false)}>The gathering</a>
          <a href="#stories" onClick={() => setMenuOpen(false)}>Stories</a>
          <a href="#about" onClick={() => setMenuOpen(false)}>About</a>
          <a href="#join" onClick={() => setMenuOpen(false)}>Join a circle</a>
        </nav>
      </div>
      {menuOpen && <button className="menu-scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}

      <section className="hero" id="top">
        <img
          src="https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=2200&q=90"
          alt="Friends sharing an intimate moment outdoors"
        />
        <div className="hero-shade" />
        <div className="hero-copy">
          <p>An intimate community gathering</p>
          <h1>Every person<br />has a story.</h1>
          <a className="text-link light" href="#join">Come as you are <ArrowRight size={16} /></a>
        </div>
        <p className="hero-note">Listen. Share. Remember.</p>
      </section>

      <section className="intro" id="about">
        <p className="eyebrow">A space for being heard</p>
        <h2>No stages. No scripts.<br />Just human stories.</h2>
        <p className="intro-copy">Kinaara brings people together for meaningful conversations, honest expression and the quiet discovery that strangers are never entirely strangers.</p>
      </section>

      <section className="gathering" id="gathering">
        <div className="section-heading">
          <div>
            <p className="eyebrow">How it unfolds</p>
            <h2>An evening together</h2>
          </div>
          <p className="section-number">3 moments / 1 circle</p>
        </div>

        <div className="moment-grid">
          {gatherings.map((moment) => (
            <article className="moment-card" key={moment.number}>
              <span>{moment.number}</span>
              <h3>{moment.title}</h3>
              <p>{moment.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="recent-event" id="stories">
        <div className="recent-heading">
          <div>
            <p className="eyebrow">A circle that happened</p>
            <h2>29 November / Versova</h2>
          </div>
          <p>Trinity Art Commune<br />Narrators: Aditi Chandanani &amp; Kshitiz Mehta</p>
        </div>
        <div className="event-carousel" aria-roledescription="carousel" aria-label="Photos from the 29 November Kinaara gathering">
          <div className="event-slide">
            <img
              src={`/recent-events/${encodeURIComponent(recentEventImages[eventIndex])}`}
              alt={`Kinaara gathering at Trinity Art Commune, Versova — photograph ${eventIndex + 1}`}
              loading="eager"
              decoding="async"
            />
            <span className="slide-count">{String(eventIndex + 1).padStart(2, '0')} / {String(recentEventImages.length).padStart(2, '0')}</span>
          </div>
          <div className="carousel-controls">
            <button type="button" onClick={showPreviousEvent} aria-label="Previous photograph"><ArrowLeft size={18} /></button>
            <div className="carousel-dots" aria-label="Choose a photograph">
              {recentEventImages.map((image, index) => (
                <button
                  type="button"
                  className={index === eventIndex ? 'active' : ''}
                  key={image}
                  onClick={() => setEventIndex(index)}
                  aria-label={`Show photograph ${index + 1}`}
                  aria-current={index === eventIndex ? 'true' : undefined}
                />
              ))}
            </div>
            <button type="button" onClick={showNextEvent} aria-label="Next photograph"><ArrowRight size={18} /></button>
          </div>
        </div>
      </section>

      <section className="story">
        <div className="story-image">
          <img src="https://images.unsplash.com/photo-1527529482837-4698179dc6ce?auto=format&fit=crop&w=1400&q=88" alt="People gathered in warm conversation" />
        </div>
        <div className="story-copy">
          <p className="eyebrow">The first circle · 29 November</p>
          <h2>Come closer.<br />Stay awhile.</h2>
          <div className="attendee-reviews">
            <blockquote>“Looking forward to more meet-ups.”<cite>Komal</cite></blockquote>
            <blockquote>“Amazing session. Had a great time.”<cite>Shruti</cite></blockquote>
          </div>
        </div>
      </section>

      <section className="narrator-reviews">
        <div className="narrator-heading">
          <p className="eyebrow">In their own words</p>
          <h2>From the narrators</h2>
        </div>
        <div className="narrator-grid">
          {[
            {
              name: 'Aditi Chandanani',
              poster: '/recent-events/1.0.jpeg',
              videoUrl: 'https://www.instagram.com/s/aGlnaGxpZ2h0OjE3OTYwNzQ0MTE1MjU3MTU4?story_media_id=4041113725514227958_17465877688',
            },
            {
              name: 'Kshitiz Mehta',
              poster: '/recent-events/2.4.jpeg',
              videoUrl: 'https://www.instagram.com/reel/DgXb5TeNheu/',
            },
          ].map((narrator) => (
            <article className="narrator-card" key={narrator.name}>
              <div className="narrator-video">
                <img src={narrator.poster} alt={`${narrator.name} at the first Kinaara circle`} />
                {narrator.videoUrl ? (
                  <a
                    className="narrator-play"
                    href={narrator.videoUrl}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Watch video review from ${narrator.name} on Instagram`}
                  >
                    <Play size={18} fill="currentColor" />
                  </a>
                ) : (
                  <button type="button" aria-label={`Video review from ${narrator.name}`} disabled>
                    <Play size={18} fill="currentColor" />
                  </button>
                )}
              </div>
              <div className="narrator-meta">
                <p>Narrator</p>
                <h3>{narrator.name}</h3>
                <span>{narrator.videoUrl ? 'Watch video review' : 'Video review coming soon'}</span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="join" id="join">
        <p className="eyebrow">The next circle</p>
        <h2>Your seat is already open.</h2>
        <div className="event-details">
          <p><CalendarDays size={17} /> 31 January 2027 · 4 PM–6 PM</p>
          <a href="https://www.google.com/maps/search/?api=1&query=Trinity+Art+Commune+Versova+Mumbai" target="_blank" rel="noreferrer"><MapPin size={17} /> Trinity Art Commune, Versova, Mumbai</a>
        </div>
        <button
          className="join-button checkout-button"
          type="button"
          disabled={paymentLoading}
          onClick={reserveSpot}
        >
          Reserve for ₹330 <ArrowRight size={17} />
        </button>
        {paymentStatus && <p className="payment-status" role="status">{paymentStatus}</p>}
      </section>

      {showParticipantForm && (
        <div className="reservation-overlay" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowParticipantForm(false)
        }}>
          <div className="reservation-modal" role="dialog" aria-modal="true" aria-labelledby="reservation-title">
            <button className="reservation-close" type="button" aria-label="Close reservation form" onClick={() => setShowParticipantForm(false)}>
              <X size={20} />
            </button>
            <p className="eyebrow">31 January 2027 · 4 PM–6 PM</p>
            <h2 id="reservation-title">Reserve your seat</h2>
            <div className="participant-form">
              <label>
                <span>Name</span>
                <input
                  type="text"
                  value={participant.name}
                  onChange={(event) => setParticipant((current) => ({ ...current, name: event.target.value }))}
                  placeholder="Full name"
                  autoComplete="name"
                />
              </label>
              <label>
                <span>Age</span>
                <input
                  type="number"
                  min="8"
                  max="100"
                  value={participant.age}
                  onChange={(event) => setParticipant((current) => ({ ...current, age: event.target.value }))}
                  placeholder="Age"
                />
              </label>
              <label>
                <span>Gender</span>
                <select
                  value={participant.gender}
                  onChange={(event) => setParticipant((current) => ({ ...current, gender: event.target.value }))}
                >
                  <option value="">Select</option>
                  <option value="Female">Female</option>
                  <option value="Male">Male</option>
                  <option value="Non-binary">Non-binary</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </label>
            </div>
            <label className="respect-checkbox">
              <input
                type="checkbox"
                checked={agreedToGuideline}
                onChange={(event) => setAgreedToGuideline(event.target.checked)}
              />
              <span>I agree to be respectful of the narrator and fellow attendees.</span>
            </label>
            <button
              className="join-button checkout-button reservation-pay"
              type="button"
              disabled={!isParticipantValid || !agreedToGuideline || paymentLoading}
              onClick={startCheckout}
            >
              {paymentLoading ? 'Opening checkout...' : 'Pay ₹330'} <ArrowRight size={17} />
            </button>
          </div>
        </div>
      )}

      <footer>
        <a className="brand footer-brand" href="#top">KINAARA</a>
        <p>Every story deserves to be heard.</p>
        <div className="footer-links">
          <a href="https://instagram.com/kinaara_safespace" target="_blank" rel="noreferrer">@kinaara_safespace</a>
          <a href="mailto:kinaarasafespace@gmail.com">Email</a>
        </div>
      </footer>
    </main>
  )
}
