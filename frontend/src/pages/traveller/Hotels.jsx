import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import useApi, { useDebounce } from '../../hooks/useApi';
import { errorMessage, hotelApi, travellerApi } from '../../services/api';
import HotelCard from '../../components/HotelCard';
import RevealSection from '../../components/RevealSection';
import Spinner from '../../components/Spinner';
import { EmptyState, ErrorState } from '../../components/States';
import Icon from '../../components/Icon';

export default function Hotels() {
  const [params, setParams] = useSearchParams();
  const [filters, setFilters] = useState({ search: params.get('search') || '', maxPrice: '', minGreen: '', sort: 'rating' });
  const [page, setPage] = useState(1);
  const search = useDebounce(filters.search);
  const query = { search: search || undefined, maxPrice: filters.maxPrice || undefined, minGreen: filters.minGreen || undefined, sort: filters.sort, page, pageSize: 9 };
  const state = useApi(() => hotelApi.list(query), [search, filters.maxPrice, filters.minGreen, filters.sort, page]);
  const favs = useApi(() => travellerApi.favourites(), []);
  const favIds = new Set((favs.data || []).map((h) => h.id));

  const update = (k) => (e) => {
    setPage(1);
    setFilters({ ...filters, [k]: e.target.value });
    if (k === 'search') setParams(e.target.value ? { search: e.target.value } : {});
  };

  async function toggleFav(id) {
    try {
      if (favIds.has(id)) await travellerApi.removeFavourite(id); else await travellerApi.addFavourite(id);
      favs.reload();
    } catch (err) { toast.error(errorMessage(err)); }
  }

  const totalPages = state.data ? Math.max(1, Math.ceil(state.data.total / state.data.pageSize)) : 1;
  return (
    <div className="stack" style={{ gap: '1.5rem' }}>
      <div className="page-hero">
        <p className="section-label" style={{ color: 'var(--gold-300)' }}>Browse</p>
        <h1>Find a hotel</h1>
        <p>Search by name, neighbourhood or city. Filter by base price and green score.</p>
      </div>

      <div className="search-filters">
        <div style={{ flex: 2, minWidth: 220, position: 'relative' }}>
          <input style={{ paddingLeft: '0.75rem', flex: 1, borderRadius: 10 }} placeholder="Search hotels…" value={filters.search} onChange={update('search')} aria-label="Search" />
        </div>
        <select style={{ flex: 1, minWidth: 150, borderRadius: 10 }} value={filters.maxPrice} onChange={update('maxPrice')} aria-label="Maximum price">
          <option value="">Any price</option>{[2500, 4000, 6000, 10000].map((p) => <option key={p} value={p}>Up to ₹{p.toLocaleString('en-IN')}</option>)}
        </select>
        <select style={{ flex: 1, minWidth: 150, borderRadius: 10 }} value={filters.minGreen} onChange={update('minGreen')} aria-label="Minimum green score">
          <option value="">Any green score</option>{[50, 70, 85].map((g) => <option key={g} value={g}>Green score {g}+</option>)}
        </select>
        <select style={{ flex: 1, minWidth: 150, borderRadius: 10 }} value={filters.sort} onChange={update('sort')} aria-label="Sort">
          <option value="rating">Top rated</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option><option value="green">Greenest</option>
        </select>
      </div>

      {state.loading && !state.data && <Spinner label="Searching hotels…" />}
      {state.error && <ErrorState message={state.error} onRetry={state.reload} />}
      {state.data && (state.data.items.length === 0 ? <EmptyState icon={<Icon name="hotel" />} title="No hotels match">Try removing some filters.</EmptyState> : (
        <RevealSection as="div">
          <small className="muted">{state.data.total} hotel{state.data.total === 1 ? '' : 's'}</small>
          <div className="grid grid-3" style={{ opacity: state.loading ? 0.6 : 1, transition: 'opacity 0.2s', marginTop: '0.75rem' }}>
            {state.data.items.map((h) => (
              <HotelCard key={h.id} hotel={h} footer={(
                <div className="row" style={{ gap: '0.35rem' }}>
                  <button type="button" className="btn ghost icon" onClick={() => toggleFav(h.id)} aria-label={favIds.has(h.id) ? 'Remove favourite' : 'Add favourite'}><Icon name="heart" filled={favIds.has(h.id)} /></button>
                  <Link className="btn sm" to={`/traveller/hotels/${h.id}`}>View</Link>
                </div>
              )} />
            ))}
          </div>
          {totalPages > 1 && (
            <div className="row" style={{ justifyContent: 'center', gap: '0.75rem', marginTop: '1rem' }}>
              <button type="button" className="btn secondary sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>← Previous</button>
              <span className="muted">Page {page} of {totalPages}</span>
              <button type="button" className="btn secondary sm" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next →</button>
            </div>
          )}
        </RevealSection>
      ))}
    </div>
  );
}
