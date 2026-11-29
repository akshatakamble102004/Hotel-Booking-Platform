import { Link } from 'react-router-dom';
import { assetUrl, money } from '../utils/format';
import { DemoBadge } from './States';
import { Stars } from './ui';
import Icon from './Icon';

export default function HotelCard({ hotel, footer, reasons, score }) {
  return (
    <article className="card hotel-card">
      <div className="cover" style={{ backgroundImage: hotel.imageUrl ? `url(${assetUrl(hotel.imageUrl)})` : undefined }}>
        <div className="badges">
          {hotel.greenScore != null && <span className="badge green"><Icon name="leaf" /> {Math.round(hotel.greenScore)}</span>}
          {hotel.isDemo && <DemoBadge />}
        </div>
      </div>
      <div className="body">
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <h3 style={{ margin: 0 }}><Link to={`/traveller/hotels/${hotel.id}`}>{hotel.name}</Link></h3>
          {score != null && <span className="badge teal" title="Hybrid recommendation score">{Math.round(score * 100)}% match</span>}
        </div>
        <small><Icon name="location" /> {hotel.neighbourhood}{hotel.city ? `, ${hotel.city}` : ''}</small>
        <Stars value={hotel.avgRating} />
        {reasons && reasons.length > 0 && (
          <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.85rem' }}>
            {reasons.slice(0, 3).map((r) => <li key={r}>{r}</li>)}
          </ul>
        )}
        <div className="footer">
          <div>
            <small>from</small> <span className="price">{money(hotel.minPrice)}</span><small>/night base</small>
          </div>
          {footer || <Link className="btn sm" to={`/traveller/hotels/${hotel.id}`}>View</Link>}
        </div>
      </div>
    </article>
  );
}
