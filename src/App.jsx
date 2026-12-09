import { useEffect, useRef, useState } from 'react'
import Chatbot from './Chatbot.jsx'
import { ArrowLeft, ArrowRight, CalendarDays, Mail, MapPin, Menu, Phone, Play, X } from 'lucide-react'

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

const pastEvents = [
  {
    id: '2026-11-29',
    label: '29 November · Versova',
    title: '29 November / Versova',
    venue: 'Trinity Art Commune',
    narrators: 'Aditi Chandanani & Kshitiz Mehta',
    images: recentEventImages,
  },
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

const cleanWhatsapp = (value) => value.replace(/\D/g, '').slice(-10)
const WHATSAPP_PATTERN = /^[6-9]\d{9}$/
const cleanEmail = (value) => value.trim().toLowerCase()
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const EMAIL_TYPOS = {
  'gmial.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmail.con': 'gmail.com', 'gmail.co': 'gmail.com',
  'gmail.cmo': 'gmail.com', 'yaho.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'yahho.com': 'yahoo.com',
  'hotmial.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'outlook.con': 'outlook.com', 'outlok.com': 'outlook.com',
}
const suggestEmail = (value) => {
  const [local, domain] = cleanEmail(value).split('@')
  return local && domain && EMAIL_TYPOS[domain] ? `${local}@${EMAIL_TYPOS[domain]}` : null
}

const pages = ['home', 'gathering', 'stories', 'about', 'team', 'join', 'contact']
const getPage = () => {
  const name = window.location.hash.replace('#', '')
  return pages.includes(name) ? name : 'home'
}

export default function App() {
  const [page, setPage] = useState(getPage)
  const [selectedEventId, setSelectedEventId] = useState(pastEvents[0].id)
  const [lightboxIndex, setLightboxIndex] = useState(null)
  const lightboxTrigger = useRef(null)
  const lightboxClose = useRef(null)
  const selectedEvent = pastEvents.find((event) => event.id === selectedEventId) || pastEvents[0]
  const [menuOpen, setMenuOpen] = useState(false)
  const [agreedToGuideline, setAgreedToGuideline] = useState(false)
  const [photoConsent, setPhotoConsent] = useState(false)
  const [payMethod, setPayMethod] = useState('upi')
  const [upiSession, setUpiSession] = useState(null)
  const [upiStage, setUpiStage] = useState('idle')
  const [upiCopied, setUpiCopied] = useState(false)
  const [upiError, setUpiError] = useState('')
  const [upiFile, setUpiFile] = useState(null)
  const [paymentStatus, setPaymentStatus] = useState('')
  const [paymentLoading, setPaymentLoading] = useState(false)
  const [showParticipantForm, setShowParticipantForm] = useState(false)
  const [participant, setParticipant] = useState({ name: '', age: '', gender: '', whatsapp: '', email: '', emailConfirm: '' })

  useEffect(() => {
    const onHashChange = () => {
      setPage(getPage())
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', onHashChange)
    const result = new URLSearchParams(window.location.search).get('payment')
    if (result === 'success') setPaymentStatus('Payment successful. Your Kinaara seat is confirmed.')
    if (result === 'failed') setPaymentStatus('Payment was not completed. Please try again.')
    if (result) {
      window.history.replaceState(null, '', `/${window.location.hash || '#join'}`)
      setPage('join')
    }
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    const titles = {
      home: 'Kinaara — Safe Space Storytelling Circles in Mumbai',
      gathering: 'The Gathering — Kinaara Storytelling Circle',
      stories: 'Stories from Our Circles — Kinaara Mumbai',
      about: 'About Kinaara — A Space for Being Heard',
      team: 'Meet Our Founder — Ameya Kanawade | Kinaara',
      join: 'Join a Circle — Reserve Your Seat | Kinaara',
      contact: 'Contact Kinaara — Ameya & Aditi',
    }
    document.title = titles[page]
  }, [page])

  useEffect(() => {
    if (upiStage !== 'waiting' || !upiSession) return undefined
    const timer = setInterval(async () => {
      try {
        const response = await fetch(`/api/payment-status/${upiSession.id}`)
        const result = await response.json()
        if (result.status === 'paid') {
          setUpiStage('success')
          setPaymentStatus('Payment successful. Your Kinaara seat is confirmed.')
        } else if (result.status === 'upi_rejected') {
          setUpiStage('rejected')
          setPaymentStatus('We could not verify your UPI payment. Please contact Ameya on 9152414173 or Aditi on 7559490406.')
        }
      } catch {
        // keep polling
      }
    }, 5000)
    return () => clearInterval(timer)
  }, [upiStage, upiSession])

  useEffect(() => {
    if (lightboxIndex !== null && lightboxClose.current) lightboxClose.current.focus()
  }, [lightboxIndex])

  const closeLightbox = () => {
    setLightboxIndex(null)
    if (lightboxTrigger.current) lightboxTrigger.current.focus()
  }

  const stepLightbox = (step) => {
    setLightboxIndex((current) => (current + step + selectedEvent.images.length) % selectedEvent.images.length)
  }

  const isParticipantValid = participant.name.trim().length >= 2
    && Number(participant.age) >= 18
    && Number(participant.age) <= 100
    && participant.gender
    && WHATSAPP_PATTERN.test(cleanWhatsapp(participant.whatsapp))
    && EMAIL_PATTERN.test(cleanEmail(participant.email))
    && !suggestEmail(participant.email)
    && cleanEmail(participant.email) === cleanEmail(participant.emailConfirm)

  const reserveSpot = () => {
    setPaymentStatus('')
    setShowParticipantForm(true)
  }

  const UPI_ID = 'ameya.kanawade-1@okaxis'
  const registerParticipant = async () => {
    const registrationResponse = await fetch('/api/register-participant', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: participant.name.trim(),
        age: Number(participant.age),
        gender: participant.gender,
        email: cleanEmail(participant.email),
        whatsapp: cleanWhatsapp(participant.whatsapp),
        eventName: '31 January 2027 Kinaara Circle',
        status: 'payment_pending',
        photoConsent,
      }),
    })
    const registration = await registrationResponse.json()
    if (!registrationResponse.ok) throw new Error(registration.error || 'Could not register participant.')
    return registration
  }

  const copyUpiId = async () => {
    try {
      await navigator.clipboard.writeText(UPI_ID)
      setUpiCopied(true)
      setTimeout(() => setUpiCopied(false), 2000)
    } catch {
      setUpiCopied(false)
    }
  }

  const startUpi = async () => {
    if (!agreedToGuideline || !photoConsent || !isParticipantValid || paymentLoading) return
    setPaymentLoading(true)
    setUpiError('')
    try {
      const registration = await registerParticipant()
      setUpiSession({ id: registration.participant_id, reference: registration.reference })
      setUpiStage('pay')
    } catch (error) {
      setUpiError(error.message || 'Could not start UPI payment.')
    } finally {
      setPaymentLoading(false)
    }
  }

  const chooseUpiFile = (event) => {
    const file = event.target.files?.[0] || null
    setUpiError('')
    if (file && !['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setUpiFile(null)
      setUpiError('Please choose a JPG, PNG or WebP screenshot.')
      return
    }
    if (file && file.size > 5 * 1024 * 1024) {
      setUpiFile(null)
      setUpiError('That image is over 5 MB. Please choose a smaller screenshot.')
      return
    }
    setUpiFile(file)
  }

  const uploadScreenshot = async () => {
    if (!upiSession || !upiFile || paymentLoading) return
    setPaymentLoading(true)
    setUpiError('')
    try {
      const response = await fetch(`/api/upi-screenshot?participant_id=${encodeURIComponent(upiSession.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': upiFile.type },
        body: upiFile,
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || 'Could not submit your screenshot.')
      setShowParticipantForm(false)
      if (result.status === 'paid') {
        setUpiStage('success')
        setPaymentStatus('Payment successful. Your Kinaara seat is confirmed.')
      } else {
        setUpiStage('waiting')
        setPaymentStatus('Thank you! Your screenshot is received and your seat is reserved. We are verifying your payment and will confirm shortly.')
      }
    } catch (error) {
      setUpiError(error.message || 'Could not submit your screenshot.')
    } finally {
      setPaymentLoading(false)
    }
  }

  const startCheckout = async () => {
    if (!agreedToGuideline || !photoConsent || !isParticipantValid || paymentLoading) return

    setPaymentLoading(true)
    setPaymentStatus('')

    try {
      const registration = await registerParticipant()

      const orderResponse = await fetch('/api/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ participant_id: registration.participant_id }),
      })
      const order = await orderResponse.json()
      if (!orderResponse.ok) throw new Error(order.error || 'Could not start checkout.')

      const form = document.createElement('form')
      form.method = 'POST'
      form.action = order.action
      Object.entries(order.fields).forEach(([name, value]) => {
        const input = document.createElement('input')
        input.type = 'hidden'
        input.name = name
        input.value = value
        form.appendChild(input)
      })
      document.body.appendChild(form)
      form.submit()
    } catch (error) {
      setPaymentLoading(false)
      setPaymentStatus(error.message || 'Could not start checkout.')
    }
  }

  return (
    <main id="main-content" tabIndex={-1}>
      <a
        className="skip-link"
        href="#top"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('main-content')?.focus()
          document.querySelector('main > section')?.scrollIntoView()
        }}
      >
        Skip to content
      </a>
      <header className={`header ${page === 'home' ? '' : 'solid'}`}>
        <button className="icon-button menu-button" aria-label="Open menu" onClick={() => setMenuOpen(true)}>
          <Menu size={21} strokeWidth={1.5} />
        </button>
        <nav className="nav-left" aria-label="Primary navigation">
          <a href="#gathering">The gathering</a>
          <a href="#stories">Stories</a>
          <a href="#about">About</a>
          <a href="#team">Our team</a>
          <a href="#contact">Contact</a>
        </nav>
        <a className="brand" href="#top" aria-label="Kinaara home">
          <span>Kinaara</span>
          <small>Every human is a book</small>
        </a>
        <a className="nav-join" href="#join">Join a circle <ArrowRight size={15} /></a>
      </header>

      <div className={`menu-drawer ${menuOpen ? 'open' : ''}`} aria-hidden={!menuOpen} inert={!menuOpen}>
        <button className="icon-button close-button" aria-label="Close menu" onClick={() => setMenuOpen(false)}><X size={22} /></button>
        <nav>
          <a href="#gathering" onClick={() => setMenuOpen(false)}>The gathering</a>
          <a href="#stories" onClick={() => setMenuOpen(false)}>Stories</a>
          <a href="#about" onClick={() => setMenuOpen(false)}>About</a>
          <a href="#team" onClick={() => setMenuOpen(false)}>Our team</a>
          <a href="#contact" onClick={() => setMenuOpen(false)}>Contact us</a>
          <a href="#join" onClick={() => setMenuOpen(false)}>Join a circle</a>
        </nav>
      </div>
      {menuOpen && <button className="menu-scrim" aria-label="Close menu" onClick={() => setMenuOpen(false)} />}

      {page === 'home' && (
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
      )}

      {page === 'home' && (
      <section className="next-event" aria-labelledby="next-event-title">
        <p className="eyebrow">The next circle</p>
        <h2 id="next-event-title">31 January 2027</h2>
        <div className="event-details">
          <p><CalendarDays size={17} /> 4 PM–6 PM</p>
          <a href="https://www.google.com/maps/search/?api=1&query=Trinity+Art+Commune+Versova+Mumbai" target="_blank" rel="noreferrer"><MapPin size={17} /> Trinity Art Commune, Versova, Mumbai</a>
        </div>
        <p className="cafe-note">Café attached to the studio for food &amp; beverages.</p>
        <button className="join-button" type="button" onClick={reserveSpot}>Reserve for ₹399 <ArrowRight size={17} /></button>
      </section>
      )}

      {page === 'about' && (
      <section className="intro" id="about">
        <p className="eyebrow">A space for being heard</p>
        <h2>No stages. No scripts.<br />Just human stories.</h2>
        <p className="intro-copy">Kinaara brings people together for meaningful conversations, honest expression and the quiet discovery that strangers are never entirely strangers.</p>
      </section>

      )}

      {page === 'gathering' && (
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

      )}

      {page === 'stories' && (
      <section className="recent-event" id="stories">
        <div className="recent-heading">
          <div>
            <p className="eyebrow">A circle that happened</p>
            <h2>{selectedEvent.title}</h2>
          </div>
          <p>{selectedEvent.venue}<br />Narrators: {selectedEvent.narrators}</p>
        </div>
        <label className="event-select">
          <span>Choose a past circle</span>
          <select value={selectedEventId} onChange={(event) => setSelectedEventId(event.target.value)}>
            {pastEvents.map((event) => <option key={event.id} value={event.id}>{event.label}</option>)}
          </select>
        </label>
        <ul className="polaroid-grid" aria-label={`Photos from the ${selectedEvent.title} Kinaara gathering`}>
          {selectedEvent.images.map((image, index) => (
            <li className="polaroid" key={`${selectedEvent.id}-${image}`} style={{ '--tilt': `${[-2, 1.5, -1, 2, -1.5, 1][index % 6]}deg` }}>
              <button
                type="button"
                className="polaroid-button"
                aria-label={`View photograph ${index + 1} of ${selectedEvent.images.length} larger`}
                onClick={(event) => { lightboxTrigger.current = event.currentTarget; setLightboxIndex(index) }}
              >
                <span className="polaroid-image-container">
                  <img
                    src={`/recent-events/${encodeURIComponent(image)}`}
                    alt={`Kinaara gathering at ${selectedEvent.venue} — photograph ${index + 1}`}
                    loading="lazy"
                    decoding="async"
                  />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      )}

      {page === 'stories' && (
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

      )}

      {page === 'stories' && (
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
      )}

      {page === 'join' && (
      <section className="join" id="join">
        <p className="eyebrow">The next circle</p>
        <h2>Save your seat at the next circle</h2>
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
          Reserve for ₹399 <ArrowRight size={17} />
        </button>
        {paymentStatus && <p className="payment-status" role="status">{paymentStatus}</p>}
      </section>

      )}

      {page === 'team' && (
        <section className="team" aria-labelledby="team-title">
          <p className="eyebrow">Our team</p>
          <h2 id="team-title">Meet Our Founder</h2>
          <article className="founder">
            <figure className="founder-photo">
              <img
                src="/team/ameya-kanawade.jpg"
                width="732"
                height="733"
                alt="Ameya Kanawade, founder of Kinaara, smiling with his hand resting on his cheek"
                decoding="async"
              />
              <figcaption>
                <strong>Ameya Kanawade</strong>
                <span>Founder, Kinaara</span>
              </figcaption>
            </figure>
            <div className="founder-story">
              <p className="founder-lead">Kinaara began with a simple thought: What if we could see people beyond the identities they carry in public?</p>
              <p>The idea was never complicated. It was about creating a space where people could drop their social masks, speak freely, and share the stories that make them who they are.</p>
              <p>The turning points, the trivial moments, the unexpected Eureka moments, the failures, the uncertainties, and everything in between. The stories we don&rsquo;t always get to tell, but perhaps need to tell the most.</p>
              <p>At Kinaara, we want our narrators to speak their hearts out, without feeling the need to fit into an image or live up to an expectation.</p>
              <p>And just as importantly, we want our audience to feel like they belong in every story they hear. To sit back, listen, relate, and discover pieces of their own lives in someone else&rsquo;s experiences.</p>
              <p>Because sometimes, the most powerful thing a narrator can offer isn&rsquo;t advice or an extraordinary success story. It&rsquo;s the simple reassurance that someone else has been there too.</p>
              <p>That realisation that our struggles, doubts, little victories, and seemingly ordinary moments are more common than we think can be incredibly inspiring.</p>
              <p className="founder-lead">Kinaara is built on that feeling.</p>
              <p>A place where stories bring people closer, commonalities replace comparisons, and nobody in the audience has to feel left out.</p>
              <blockquote>Because perhaps what we need most today isn&rsquo;t another perfect story to admire, but an honest story we can see ourselves in.</blockquote>
            </div>
          </article>
        </section>
      )}

      {page === 'contact' && (
        <section className="contact">
          <p className="eyebrow">Get in touch</p>
          <h2>Contact us</h2>
          <div className="contact-grid">
            <article>
              <h3>Ameya</h3>
              <a href="tel:+919152414173"><Phone size={16} /> 9152414173</a>
            </article>
            <article>
              <h3>Aditi</h3>
              <a href="tel:+917559490406"><Phone size={16} /> 7559490406</a>
            </article>
            <article>
              <h3>Email</h3>
              <a href="mailto:kinaarasafespace@gmail.com"><Mail size={16} /> kinaarasafespace@gmail.com</a>
            </article>
          </div>
        </section>
      )}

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
            <p className="form-venue-note">Café attached to the studio for food &amp; beverages.</p>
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
                  min="18"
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
              <label className="email-field">
                <span>WhatsApp number</span>
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  maxLength={20}
                  value={participant.whatsapp}
                  onChange={(event) => setParticipant((current) => ({ ...current, whatsapp: event.target.value }))}
                  placeholder="10-digit WhatsApp number"
                />
                {participant.whatsapp !== '' && !WHATSAPP_PATTERN.test(cleanWhatsapp(participant.whatsapp)) && (
                  <small className="phone-error" role="alert">Enter a valid 10-digit Indian mobile number.</small>
                )}
                {WHATSAPP_PATTERN.test(cleanWhatsapp(participant.whatsapp)) && (
                  <small className="phone-ok" role="status">We may reach you on WhatsApp at +91 {cleanWhatsapp(participant.whatsapp).slice(0, 5)} {cleanWhatsapp(participant.whatsapp).slice(5)}.</small>
                )}
              </label>
              <label className="email-field">
                <span>Email address</span>
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  maxLength={254}
                  value={participant.email}
                  onChange={(event) => setParticipant((current) => ({ ...current, email: event.target.value }))}
                  placeholder="you@example.com"
                />
                <small>Your seat confirmation and entry QR code will be emailed here.</small>
              </label>
              <label className="email-field">
                <span>Re-enter email address</span>
                <input
                  type="email"
                  inputMode="email"
                  autoComplete="off"
                  maxLength={254}
                  value={participant.emailConfirm}
                  onChange={(event) => setParticipant((current) => ({ ...current, emailConfirm: event.target.value }))}
                  placeholder="Type the same email again"
                  aria-invalid={participant.emailConfirm !== '' && cleanEmail(participant.email) !== cleanEmail(participant.emailConfirm)}
                />
                {participant.email !== '' && !EMAIL_PATTERN.test(cleanEmail(participant.email)) && (
                  <small className="phone-error" role="alert">Enter a valid email address, like name@example.com.</small>
                )}
                {suggestEmail(participant.email) && (
                  <small className="phone-error" role="alert">
                    Did you mean {suggestEmail(participant.email)}?{' '}
                    <button
                      type="button"
                      className="email-fix"
                      onClick={() => setParticipant((current) => ({ ...current, email: suggestEmail(current.email) }))}
                    >
                      Use this
                    </button>
                  </small>
                )}
                {participant.emailConfirm !== '' && cleanEmail(participant.email) !== cleanEmail(participant.emailConfirm) && (
                  <small className="phone-error" role="alert">The two email addresses do not match.</small>
                )}
                {EMAIL_PATTERN.test(cleanEmail(participant.email)) && !suggestEmail(participant.email) && cleanEmail(participant.email) === cleanEmail(participant.emailConfirm) && (
                  <small className="phone-ok" role="status">We will email your confirmation to {cleanEmail(participant.email)}.</small>
                )}
              </label>
            </div>
            <div className="consent-section">
              <h3>Before you pay</h3>
              <label className="respect-checkbox">
                <input
                  type="checkbox"
                  checked={agreedToGuideline}
                  onChange={(event) => setAgreedToGuideline(event.target.checked)}
                />
                <span>
                  <strong>Community guidelines <em>Required</em></strong>
                  I'll be respectful of the narrator and fellow attendees and help keep this a safe, non-judgmental space.
                </span>
              </label>
              <label className="respect-checkbox">
                <input
                  type="checkbox"
                  checked={photoConsent}
                  onChange={(event) => setPhotoConsent(event.target.checked)}
                />
                <span>
                  <strong>Photo &amp; video <em>Required</em></strong>
                  Kinaara may photograph and film me at the event and use it for documentation and promotion.
                </span>
              </label>
            </div>
            {(!isParticipantValid || !agreedToGuideline || !photoConsent) && (
              <p className="form-hint" role="status">
                To continue: {[
                  !isParticipantValid && 'fill in your name, age (18+), gender, WhatsApp number and your email address (twice)',
                  (!agreedToGuideline || !photoConsent) && 'tick both boxes above',
                ].filter(Boolean).join(' and ')}.
              </p>
            )}
            <div className="pay-methods" role="tablist" aria-label="Payment method">
              <button type="button" role="tab" aria-selected={payMethod === 'upi'} className={payMethod === 'upi' ? 'active' : ''} onClick={() => { setPayMethod('upi'); setUpiError('') }}>Pay with UPI</button>
              <button type="button" role="tab" aria-selected={payMethod === 'payu'} className={payMethod === 'payu' ? 'active' : ''} onClick={() => setPayMethod('payu')}>Card / Net banking</button>
            </div>
            {payMethod === 'payu' ? (
              <button
                className="join-button checkout-button reservation-pay"
                type="button"
                disabled={!isParticipantValid || !agreedToGuideline || !photoConsent || paymentLoading}
                onClick={startCheckout}
              >
                {paymentLoading ? 'Opening checkout...' : 'Pay ₹399'} <ArrowRight size={17} />
              </button>
            ) : (
              <div className="upi-panel">
                <img src="/upi-qr.png" alt="UPI QR code to pay Ameya Kanawade ₹399" />
                <div className="upi-details">
                  <p>Scan with any UPI app and pay <strong>₹399</strong>.</p>
                  <p className="upi-id">UPI ID: <strong>{UPI_ID}</strong> <button type="button" onClick={copyUpiId}>{upiCopied ? 'Copied' : 'Copy'}</button></p>
                  <p>UPI number: <strong>9152414173</strong></p>
                  {upiStage === 'idle' ? (
                    <>
                      {upiError && <p className="payment-status" role="alert">{upiError}</p>}
                      <button
                        className="join-button checkout-button"
                        type="button"
                        disabled={!isParticipantValid || !agreedToGuideline || !photoConsent || paymentLoading}
                        onClick={startUpi}
                      >
                        {paymentLoading ? 'Please wait...' : 'Continue with UPI'} <ArrowRight size={17} />
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="upi-fallback">Scan the QR code or enter the UPI ID in any UPI app and pay ₹399. Then upload a screenshot of the completed payment.</p>
                      <p className="upi-note" role="note"><strong>Note:</strong> the screenshot must clearly show the <strong>transaction ID</strong> (the 12-digit UPI reference / UTR), the amount ₹399 and the payee name. Open the payment details in your UPI app before taking it.</p>
                      <label className="upi-utr">
                        <span>Payment screenshot</span>
                        <input type="file" accept="image/jpeg,image/png,image/webp" onChange={chooseUpiFile} />
                      </label>
                      {upiError && <p className="payment-status" role="alert">{upiError}</p>}
                      <button
                        className="join-button checkout-button"
                        type="button"
                        disabled={paymentLoading || !upiFile}
                        onClick={uploadScreenshot}
                      >
                        {paymentLoading ? 'Checking your screenshot...' : 'Submit screenshot'} <ArrowRight size={17} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {lightboxIndex !== null && (
        <div
          className="lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`Photograph ${lightboxIndex + 1} of ${selectedEvent.images.length}`}
          onMouseDown={(event) => { if (event.target === event.currentTarget) closeLightbox() }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') closeLightbox()
            if (event.key === 'ArrowLeft') stepLightbox(-1)
            if (event.key === 'ArrowRight') stepLightbox(1)
          }}
        >
          <button type="button" className="lightbox-close" ref={lightboxClose} aria-label="Close photograph" onClick={closeLightbox}><X size={24} /></button>
          <button type="button" className="lightbox-nav prev" aria-label="Previous photograph" onClick={() => stepLightbox(-1)}><ArrowLeft size={24} /></button>
          <figure className="lightbox-frame">
            <img
              src={`/recent-events/${encodeURIComponent(selectedEvent.images[lightboxIndex])}`}
              alt={`Kinaara gathering at ${selectedEvent.venue} — photograph ${lightboxIndex + 1}`}
            />
            <figcaption>{lightboxIndex + 1} / {selectedEvent.images.length}</figcaption>
          </figure>
          <button type="button" className="lightbox-nav next" aria-label="Next photograph" onClick={() => stepLightbox(1)}><ArrowRight size={24} /></button>
        </div>
      )}

      <Chatbot />

      <footer>
        <a className="brand footer-brand" href="#top">KINAARA</a>
        <p>Every story deserves to be heard.</p>
        <div className="footer-links">
          <a href="https://instagram.com/kinaara_safespace" target="_blank" rel="noreferrer">@kinaara_safespace</a>
          <a href="#team">Our team</a>
          <a href="#contact">Contact</a>
          <a href="mailto:kinaarasafespace@gmail.com">Email</a>
        </div>
      </footer>
    </main>
  )
}
