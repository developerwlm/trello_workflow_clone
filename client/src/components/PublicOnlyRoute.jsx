import { Navigate } from 'react-router-dom';
import useAuth from '../hooks/useAuth';

export default function PublicOnlyRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'grid',
          placeItems: 'center',
          backgroundColor: 'var(--tb-bg-app)',
          color: 'var(--tb-text-subtle)',
          fontWeight: 500,
        }}
      >
        Loading TaskBoard...
      </div>
    );
  }

  if (user) {
    return <Navigate to="/boards" replace />;
  }

  return children;
}
