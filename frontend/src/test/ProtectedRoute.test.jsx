import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, test, vi } from 'vitest';
import ProtectedRoute from '../routes/ProtectedRoute';

let mockAuth = { user: null, loading: false };
vi.mock('../context/AuthContext', async (orig) => ({
  ...(await orig()),
  useAuth: () => mockAuth,
}));

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/login" element={<p>login page</p>} />
        <Route element={<ProtectedRoute roles={['TRAVELLER']} />}>
          <Route path="/traveller/dashboard" element={<p>traveller home</p>} />
        </Route>
        <Route element={<ProtectedRoute roles={['MANAGER']} />}>
          <Route path="/manager/kyc" element={<p>kyc page</p>} />
          <Route element={<ProtectedRoute roles={['MANAGER']} requireApproval />}>
            <Route path="/manager/dashboard" element={<p>manager home</p>} />
          </Route>
        </Route>
        <Route element={<ProtectedRoute roles={['ADMIN']} />}>
          <Route path="/admin/dashboard" element={<p>admin home</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('ProtectedRoute', () => {
  test('anonymous users are sent to login', () => {
    mockAuth = { user: null, loading: false };
    renderAt('/traveller/dashboard');
    expect(screen.getByText('login page')).toBeInTheDocument();
  });

  test('a traveller cannot open manager or admin pages', () => {
    mockAuth = { user: { role: 'TRAVELLER' }, loading: false };
    renderAt('/manager/dashboard');
    expect(screen.getByText('traveller home')).toBeInTheDocument();
  });

  test('a manager cannot open admin pages', () => {
    mockAuth = { user: { role: 'MANAGER', managerStatus: 'APPROVED' }, loading: false };
    renderAt('/admin/dashboard');
    expect(screen.getByText('manager home')).toBeInTheDocument();
  });

  test('a pending manager is redirected to KYC', () => {
    mockAuth = { user: { role: 'MANAGER', managerStatus: 'PENDING' }, loading: false };
    renderAt('/manager/dashboard');
    expect(screen.getByText('kyc page')).toBeInTheDocument();
  });

  test('an approved manager reaches the dashboard', () => {
    mockAuth = { user: { role: 'MANAGER', managerStatus: 'APPROVED' }, loading: false };
    renderAt('/manager/dashboard');
    expect(screen.getByText('manager home')).toBeInTheDocument();
  });
});
