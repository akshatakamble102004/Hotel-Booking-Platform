import { useState } from 'react';
import toast from 'react-hot-toast';
import useApi from '../../hooks/useApi';
import { errorMessage, hotelApi, travellerApi } from '../../services/api';
import { INTERESTS, date, isoDay, money } from '../../utils/format';
import MapView from '../../components/MapView';
import Spinner from '../../components/Spinner';
import { ChipSelect, Field } from '../../components/ui';
import Icon from '../../components/Icon';

const SLOT_ICON = { Breakfast: 'breakfast', 'Morning visit': 'museum', Lunch: 'restaurant', Afternoon: 'shopping', Dinner: 'restaurant', 'Evening activity': 'evening' };

export default function Planner() {
  const hotels = useApi(() => hotelApi.list({ pageSize: 50, sort: 'rating' }), []);
  const [form, setForm] = useState({ mode: 'hotel', hotelId: '', destination: 'Bangkok', startDate: isoDay(14), days: 3, budget: 30000, travellers: 2, interests: ['food', 'culture'] });
  const [plan, setPlan] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    if (form.mode === 'hotel' && !form.hotelId) { toast.error('Choose a hotel or switch to destination'); return; }
    setBusy(true);
    setError(null);
    try {
      const body = { startDate: form.startDate, days: Number(form.days), budget: Number(form.budget), travellers: Number(form.travellers), interests: form.interests };
      if (form.mode === 'hotel') body.hotelId = Number(form.hotelId); else body.destination = form.destination;
      setPlan(await travellerApi.planTrip(body));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const allPlaces = plan ? plan.plan.flatMap((d) => d.items.map((i) => ({ ...i.place, day: d.day, slot: i.slot }))) : [];
  return (
    <div className="stack">
      <div className="page-hero">
        <p className="section-label" style={{ color: 'var(--gold-300)' }}>Explore</p>
        <h1>Trip planner</h1>
        <p>Day-by-day itinerary from nearby places, your interests, budget, weather and public holidays.</p>
      </div>
      <form className="card form-grid" onSubmit={submit}>
        <Field label="Plan around" className="full">
          <div className="chips">
            <button type="button" className={`chip ${form.mode === 'hotel' ? 'on' : ''}`} onClick={() => setForm({ ...form, mode: 'hotel' })}>A selected hotel</button>
            <button type="button" className={`chip ${form.mode === 'destination' ? 'on' : ''}`} onClick={() => setForm({ ...form, mode: 'destination' })}>A destination / area</button>
          </div>
        </Field>
        {form.mode === 'hotel' ? (
          <Field label="Hotel">
            <select value={form.hotelId} onChange={set('hotelId')}>
              <option value="">Choose…</option>
              {(hotels.data ? hotels.data.items : []).map((h) => <option key={h.id} value={h.id}>{h.name} ({h.neighbourhood})</option>)}
            </select>
          </Field>
        ) : <Field label="Destination (city or area)"><input value={form.destination} onChange={set('destination')} required /></Field>}
        <Field label="Start date"><input type="date" min={isoDay(0)} value={form.startDate} onChange={set('startDate')} required /></Field>
        <Field label="Days"><input type="number" min="1" max="14" value={form.days} onChange={set('days')} required /></Field>
        <Field label="Total budget (₹)" help="Includes the hotel's cheapest room when a hotel is selected."><input type="number" min="0" value={form.budget} onChange={set('budget')} required /></Field>
        <Field label="Travellers"><input type="number" min="1" max="20" value={form.travellers} onChange={set('travellers')} /></Field>
        <Field label="Interests & preferred activities" className="full"><ChipSelect options={INTERESTS} value={form.interests} onChange={(interests) => setForm({ ...form, interests })} /></Field>
        <div className="full"><button type="submit" className="btn" disabled={busy}>{busy ? 'Planning…' : <><Icon name="map" /> Generate itinerary</>}</button></div>
      </form>

      {busy && <Spinner label="Building your itinerary…" />}
      {error && <div className="notice danger">{error}</div>}
      {plan && !busy && (
        <>
          <div className="grid grid-4">
            <div className="card stat"><span className="label">Destination</span><span className="value" style={{ fontSize: '1.1rem' }}>{plan.destination}</span></div>
            <div className="card stat"><span className="label">Accommodation</span><span className="value">{money(plan.estimatedAccommodationCost)}</span></div>
            <div className="card stat"><span className="label">Activities & food</span><span className="value">{money(plan.estimatedActivitiesCost)}</span></div>
            <div className={`card stat ${plan.withinBudget ? 'good' : 'danger'}`}><span className="label">Estimated total</span><span className="value">{money(plan.estimatedTotal)}</span><span className="hint">{plan.withinBudget ? 'Within budget' : 'Over budget'}</span></div>
          </div>
          {plan.notes.length > 0 && <div className="notice warn">{plan.notes.map((n) => <div key={n}><Icon name="warning" /> {n}</div>)}</div>}
          <div className="grid grid-2">
            <div className="stack">
              {plan.plan.map((d) => (
                <div key={d.day} className="card">
                  <div className="card-header">
                    <h3>Day {d.day} · {date(d.date)}</h3>
                    <span className={`badge ${d.weather.rainy ? 'blue' : 'amber'}`} title={d.weather.source}>{d.weather.rainy ? <Icon name="rain" /> : <Icon name="sun" />} {d.weather.summary} · {Math.round(d.weather.minTempC)}–{Math.round(d.weather.maxTempC)}°C · {d.weather.rainProbability}% rain</span>
                  </div>
                  {d.holiday && <div className="notice warn" style={{ marginBottom: '0.5rem' }}><Icon name="holiday" /> Public holiday: {d.holiday}</div>}
                  <div className="timeline">
                    {d.items.map((i) => (
                      <div key={i.slot} className="timeline-item">
                        <div className="row between"><b><Icon name={SLOT_ICON[i.slot]} /> {i.time} · {i.slot}</b><small className="mono">{i.estimatedCostPerPerson ? `~${money(i.estimatedCostPerPerson)} pp` : 'free'}</small></div>
                        <div>{i.place.name} <small>· {i.distanceFromPreviousKm} km · {i.reason}</small></div>
                      </div>
                    ))}
                  </div>
                  <small>Estimated day cost: {money(d.estimatedCost)}</small>
                </div>
              ))}
            </div>
            <div className="stack">
              <MapView
                height={480}
                center={allPlaces.length ? [allPlaces[0].latitude, allPlaces[0].longitude] : null}
                markers={allPlaces.map((p) => ({ key: `${p.day}-${p.id}`, lat: p.latitude, lng: p.longitude, title: p.name, subtitle: `Day ${p.day} · ${p.slot}`, category: p.category }))}
              />
              <div className="card"><small><b>Data sources:</b> places — {plan.sources.places}; weather — {plan.sources.weather}; holidays — {plan.sources.holidays}.</small></div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
