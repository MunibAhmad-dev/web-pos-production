import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import HomeContent from '../components/home/HomeContent';

/** Public home page. A shop that is already signed in goes straight to its dashboard. */
export default function HomePage() {
  const { user } = useAuth();
  if (user?.approval_status === 'approved' && !user?.cloud_blocked) {
    return <Navigate to="/dashboard" replace />;
  }
  return <HomeContent />;
}
