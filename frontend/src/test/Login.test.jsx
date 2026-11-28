import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, test, vi } from 'vitest';
import Login from '../pages/public/Login';

const login = vi.fn();
vi.mock('../context/AuthContext', async (orig) => ({
  ...(await orig()),
  useAuth: () => ({ user: null, login }),
}));

describe('Login portal selector', () => {
  test('offers Traveller, Manager and Admin and sends the chosen role', async () => {
    login.mockRejectedValueOnce({ response: { data: { message: 'This is a traveller account. Please choose the traveller login.' } } });
    render(<MemoryRouter><Login /></MemoryRouter>);
    ['Traveller', 'Manager', 'Admin'].forEach((r) => expect(screen.getByRole('radio', { name: new RegExp(r) })).toBeInTheDocument());
    fireEvent.click(screen.getByRole('radio', { name: /Admin/ }));
    expect(screen.getByText(/cannot be self-registered/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.co' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /Log in as Admin/ }));
    await waitFor(() => expect(login).toHaveBeenCalledWith({ email: 'a@b.co', password: 'secret123', role: 'ADMIN' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/traveller account/);
  });
});
