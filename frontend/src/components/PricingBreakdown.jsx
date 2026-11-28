import { date, money } from '../utils/format';

const DEMAND_TONE = { High: 'red', Medium: 'amber', Low: 'green' };

/** User-friendly explanation of a dynamic price quote (Base price × Q-learning multiplier). */
export default function PricingBreakdown({ quote }) {
  const first = quote.nights[0];
  return (
    <div className="stack" style={{ gap: '0.75rem' }}>
      <dl className="kv">
        <dt>Base price</dt><dd>{money(quote.basePrice)}/night</dd>
        <dt>Demand</dt><dd><span className={`badge ${DEMAND_TONE[first.demand]}`}>{first.demand}</span>{quote.nights.length > 1 && <small> (first night)</small>}</dd>
        <dt>Rooms remaining</dt><dd>{first.roomsRemaining}</dd>
        <dt>Dynamic multiplier</dt><dd>{quote.averageMultiplier}x {quote.nights.length > 1 && <small>(average)</small>}</dd>
        <dt>Final price</dt><dd style={{ color: 'var(--primary)' }}>{money(quote.averageNightlyPrice)}/night · {money(quote.totalPrice)} total</dd>
      </dl>
      {quote.nights.length > 1 && (
        <div className="table-wrap">
          <table>
            <thead><tr><th>Night</th><th>Demand</th><th>Rooms left</th><th>Multiplier</th><th style={{ textAlign: 'right' }}>Price</th></tr></thead>
            <tbody>
              {quote.nights.map((n) => (
                <tr key={n.date}>
                  <td>{date(n.date)}{n.holiday && <span className="badge amber" style={{ marginLeft: 6 }}>{n.holiday}</span>}</td>
                  <td><span className={`badge ${DEMAND_TONE[n.demand]}`}>{n.demand}</span></td>
                  <td className="mono">{n.roomsRemaining}</td>
                  <td className="mono">{n.multiplier}x</td>
                  <td className="mono" style={{ textAlign: 'right' }}>{money(n.price)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <small>Priced by a Q-learning agent (policy {quote.pricingModel.version}) from days before arrival, rooms remaining and demand. The price is held for {quote.quoteExpiresInMinutes || 15} minutes.</small>
    </div>
  );
}
