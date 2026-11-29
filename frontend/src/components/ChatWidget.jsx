import { useEffect, useRef, useState } from 'react';
import { errorMessage, travellerApi } from '../services/api';
import Icon from './Icon';

const SUGGESTIONS = [
  'What rooms are available?',
  'What is the price?',
  'What restaurants are nearby?',
  'What are the hotel facilities?',
  'What is the cancellation policy?',
];
const GREETING = { from: 'bot', text: 'Hi! I answer from live hotel data: availability, prices, nearby places, facilities and policies. Open a hotel page or mention a hotel by name.' };

/** Hospitality chatbot. `floating` renders the corner button + popup; otherwise a full panel. */
export default function ChatWidget({ hotelId, floating = true }) {
  const [open, setOpen] = useState(!floating);
  const [messages, setMessages] = useState([GREETING]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const body = useRef(null);

  useEffect(() => { if (body.current) body.current.scrollTop = body.current.scrollHeight; }, [messages, busy]);

  async function send(text) {
    const message = text.trim();
    if (!message || busy) return;
    setInput('');
    setMessages((m) => [...m, { from: 'user', text: message }]);
    setBusy(true);
    try {
      const res = await travellerApi.chat({ message, hotelId: hotelId || null });
      setMessages((m) => [...m, { from: 'bot', text: res.reply, meta: `${res.intent}${res.hotel ? ` · ${res.hotel.name}` : ''}` }]);
    } catch (err) {
      setMessages((m) => [...m, { from: 'bot', text: errorMessage(err), meta: 'error' }]);
    } finally {
      setBusy(false);
    }
  }

  const panel = (
    <div className={`chat-window ${floating ? '' : 'page'}`}>
      <div className="chat-head">
        <b><Icon name="assistant" /> StayWise assistant</b>
        <div className="row" style={{ gap: '0.25rem' }}>
          <button type="button" className="btn ghost sm" onClick={() => setMessages([GREETING])}>Clear</button>
          {floating && <button type="button" className="btn ghost sm" onClick={() => setOpen(false)} aria-label="Close chat"><Icon name="close" /></button>}
        </div>
      </div>
      <div className="chat-body" ref={body} aria-live="polite">
        {messages.map((m, i) => (
          // eslint-disable-next-line react/no-array-index-key
          <div key={i} className={`msg ${m.from}`}>{m.text}{m.meta && <span className="meta">{m.meta}</span>}</div>
        ))}
        {busy && <div className="msg bot"><span className="spinner sm" /> Thinking…</div>}
      </div>
      <div className="chat-suggest">
        {SUGGESTIONS.map((s) => <button type="button" key={s} className="chip" onClick={() => send(s)} disabled={busy}>{s}</button>)}
      </div>
      <form className="chat-input" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about rooms, prices, places…" maxLength={500} aria-label="Message" />
        <button type="submit" className="btn" disabled={busy || !input.trim()}>Send</button>
      </form>
    </div>
  );

  if (!floating) return panel;
  return (
    <>
      {open && panel}
      <button type="button" className="chat-fab" onClick={() => setOpen((o) => !o)} aria-label="Open chat assistant">{open ? <Icon name="close" /> : <Icon name="assistant" />}</button>
    </>
  );
}
