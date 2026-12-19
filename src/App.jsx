import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ManufacturingAuthProvider } from './context/ManufacturingAuthContext';
import { DataStoreProvider } from './store/dataStore';
import { ToastProvider } from './context/ToastContext';
import { ThemeProvider } from './components/theme-provider';
import { TooltipProvider } from './components/ui/tooltip';
import { Toaster } from './components/ui/sonner';
import LoadingScreen from './components/LoadingScreen';
import HomePage from './pages/HomePage';
import TopicPage from './pages/TopicPage';
import TourContent from './components/tour/TourContent';
import { TOPICS, TOUR } from './content/site';

const loadApp = () => import('./AppRoutes');
const AppRoutes = lazy(() => loadApp().catch((err) => {
  // A tab left open across an update asks for a file that no longer exists: reload once.
  const last = Number(sessionStorage.getItem('app-reload') || 0);
  if (Date.now() - last < 30000) throw err;
  sessionStorage.setItem('app-reload', String(Date.now()));
  window.location.reload();
  return new Promise(() => {});
}));

// On the home page, fetch the app quietly once things settle so Sign in opens at once.
if (window.location.pathname === '/') {
  window.addEventListener('load', () => setTimeout(() => loadApp().catch(() => {}), 6000), { once: true });
}

// Remounts DataStoreProvider (wiping all in-memory data) whenever the logged-in
// instance changes — this is the only guard against cross-account data leakage.
function DataStoreWrapper({ children }) {
  const { user } = useAuth();
  return (
    <DataStoreProvider key={user?.instance_id ?? 'anon'}>
      {children}
    </DataStoreProvider>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <ManufacturingAuthProvider>
        <AuthProvider>
          <DataStoreWrapper>
          <ToastProvider>
            <TooltipProvider delayDuration={200}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path={TOUR.path} element={<TourContent />} />
                {TOPICS.map(t => <Route key={t.slug} path={`/${t.slug}`} element={<TopicPage topic={t} />} />)}
                <Route path="*" element={<Suspense fallback={<LoadingScreen />}><AppRoutes /></Suspense>} />
              </Routes>
            </TooltipProvider>
          </ToastProvider>
          </DataStoreWrapper>
        </AuthProvider>
        </ManufacturingAuthProvider>
      </BrowserRouter>
      <Toaster position="top-right" richColors />
    </ThemeProvider>
  );
}
