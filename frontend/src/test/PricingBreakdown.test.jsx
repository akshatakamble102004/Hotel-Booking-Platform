import { render, screen } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import PricingBreakdown from '../components/PricingBreakdown';

const quote = {
  basePrice: 4000,
  averageMultiplier: 1.2,
  averageNightlyPrice: 4800,
  totalPrice: 4800,
  pricingModel: { version: 'pricing-test' },
  nights: [{ date: '2026-12-01', basePrice: 4000, multiplier: 1.2, price: 4800, demand: 'High', roomsRemaining: 2 }],
};

describe('PricingBreakdown', () => {
  test('explains base price, demand, rooms remaining, multiplier and final price', () => {
    render(<PricingBreakdown quote={quote} />);
    expect(screen.getByText('Base price')).toBeInTheDocument();
    expect(screen.getByText(/4,000/)).toBeInTheDocument();
    expect(screen.getByText('High')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument();
    expect(screen.getByText(/1\.2x/)).toBeInTheDocument();
    expect(screen.getAllByText(/4,800/).length).toBeGreaterThan(0);
  });
});
