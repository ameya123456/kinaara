import { useState } from 'react'
import { ArrowLeft, ArrowRight, CalendarDays, MapPin, Menu, X } from 'lucide-react'

const recentEventImages = [
  'WhatsApp Image 2026-12-04 at 1.19.41 PM (1).jpeg',
  'WhatsApp Image 2026-12-04 at 1.19.42 PM (1).jpeg',
  'WhatsApp Image 2026-12-04 at 1.19.42 PM (2).jpeg',
  'WhatsApp Image 2026-12-04 at 1.19.42 PM (3).jpeg',
  'WhatsApp Image 2026-12-04 at 1.19.42 PM.jpeg',
  'WhatsApp Image 2026-12-04 at 1.19.43 PM (1).jpeg',
  'WhatsApp Image 2026-12-04 at 1.19.43 PM (2).jpeg',
  'WhatsApp Image 2026-12-04 at 1.19.43 PM (3).jpeg',
  'WhatsApp Image 2026-12-04 at 1.19.43 PM (4).jpeg',
  'WhatsApp Image 2026-12-04 at 1.19.43 PM.jpeg',
  'WhatsApp Image 2026-12-04 at 1.19.44 PM (1).jpeg',
  'WhatsApp Image 2026-12-04 at 1.19.44 PM.jpeg',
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
          <p>Trinity Art Commune</p>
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
          <p className="eyebrow">The feeling we make</p>
          <h2>Come closer.<br />Stay awhile.</h2>
          <blockquote>“I came for the story. I stayed for the feeling that someone was really listening.”</blockquote>
          <p className="quote-name">Meera, Kinaara circle 04</p>
        </div>
      </section>

      <section className="join" id="join">
        <p className="eyebrow">The next circle</p>
        <h2>Your seat is already open.</h2>
        <div className="event-details">
          <p><CalendarDays size={17} /> Date announced soon</p>
          <p><MapPin size={17} /> Versova, Mumbai</p>
        </div>
        <a className="join-button" href="mailto:kinaarasafespace@gmail.com?subject=I%20would%20like%20to%20join%20a%20circle">Request an invitation <ArrowRight size={17} /></a>
      </section>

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
