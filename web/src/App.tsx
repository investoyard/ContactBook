import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { useAuth } from './lib/auth';
import Layout from './components/Layout';
import Login from './pages/Login';
import Home from './pages/Home';
import Contacts from './pages/Contacts';
import ContactDetail from './pages/ContactDetail';
import ContactEdit from './pages/ContactEdit';
import Events from './pages/Events';
import EventEdit from './pages/EventEdit';
import Scan from './pages/Scan';
import More from './pages/More';
import ScanInvite from './pages/ScanInvite';
import Messages from './pages/Messages';
import Reminders from './pages/Reminders';
import Export from './pages/Export';
import Security from './pages/Security';
import Team from './pages/Team';
import Reports from './pages/Reports';
import Import from './pages/Import';
import LockScreen from './components/LockScreen';
import { useLock } from './lib/lock';
import { ForceChangePassword, RecoveryKeyScreen } from './components/Recovery';

// Admin screen (/admin) has its own login and is loaded only when opened.
const Admin = lazy(() => import('./pages/Admin'));
const spinner = (
  <div className="flex min-h-dvh items-center justify-center">
    <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-brand-200 border-t-brand-600" />
  </div>
);

export default function App() {
  const { user, ready, pendingKey } = useAuth();
  const { locked } = useLock();
  const { pathname } = useLocation();

  if (pathname === '/admin' || pathname.startsWith('/admin/')) return <Suspense fallback={spinner}><Admin /></Suspense>;

  if (!ready && !user) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <div className="h-9 w-9 animate-spin rounded-full border-[3px] border-brand-200 border-t-brand-600" />
      </div>
    );
  }
  if (!user) return <Login />;
  if (user.mustChangePassword) return <ForceChangePassword />; // after an admin reset

  return (
    <>
    {locked && <LockScreen />}
    {pendingKey && <RecoveryKeyScreen />}
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="contacts" element={<Contacts />} />
        <Route path="events" element={<Events />} />
        <Route path="more" element={<More />} />
      </Route>
      <Route path="contacts/new" element={<ContactEdit />} />
      <Route path="contacts/import" element={<Import />} />
      <Route path="contacts/:id" element={<ContactDetail />} />
      <Route path="contacts/:id/edit" element={<ContactEdit />} />
      <Route path="events/new" element={<EventEdit />} />
      <Route path="events/:id/edit" element={<EventEdit />} />
      <Route path="scan" element={<Scan />} />
      <Route path="scan/invite" element={<ScanInvite />} />
      <Route path="settings/messages" element={<Messages />} />
      <Route path="settings/reminders" element={<Reminders />} />
      <Route path="settings/export" element={<Export />} />
      <Route path="settings/lock" element={<Security />} />
      <Route path="settings/team" element={<Team />} />
      <Route path="reports" element={<Reports />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
    </>
  );
}
