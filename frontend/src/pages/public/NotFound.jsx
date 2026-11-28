import { Link } from 'react-router-dom';
import { homePathFor, useAuth } from '../../context/AuthContext';

export default function NotFound() {
  const { user } = useAuth();
  return (
    <div className="full-center">
      <div className="state">
        <div className="icon">🧭</div>
        <h2>Page not found</h2>
        <Link className="btn" to={user ? homePathFor(user) : '/'}>Go home</Link>
      </div>
    </div>
  );
}
