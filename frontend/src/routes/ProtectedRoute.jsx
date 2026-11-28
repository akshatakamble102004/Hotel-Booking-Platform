import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { homePathFor, useAuth } from '../context/AuthContext';
import Spinner from '../components/Spinner';

/**
 * Client-side route guard (the backend enforces the same rules on every API call).
 * - not logged in        -> /login
 * - wrong role           -> the user's own home
 * - unapproved manager   -> /manager/kyc (when requireApproval)
 */
export default function ProtectedRoute({ roles, requireApproval = false }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner full label="Loading your session…" />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homePathFor(user)} replace />;
  if (requireApproval && user.role === 'MANAGER' && user.managerStatus !== 'APPROVED') {
    return <Navigate to="/manager/kyc" replace />;
  }
  return <Outlet />;
}
