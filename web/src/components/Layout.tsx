import { NavLink, Outlet, useNavigate } from 'react-router';
import { CalendarDays, Home, MoreHorizontal, ScanLine, Users } from 'lucide-react';

const tab = ({ isActive }: { isActive: boolean }) =>
  `flex flex-1 flex-col items-center gap-0.5 pt-2 pb-1.5 text-[11px] font-medium transition ${isActive ? 'text-brand-700' : 'text-slate-500'}`;

export default function Layout() {
  const nav = useNavigate();
  return (
    <div className="min-h-dvh pb-24">
      <Outlet />
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="relative mx-auto flex max-w-2xl items-stretch px-2">
          <NavLink to="/" end className={tab}>
            <Home size={22} />
            Home
          </NavLink>
          <NavLink to="/contacts" className={tab}>
            <Users size={22} />
            Contacts
          </NavLink>
          <div className="flex flex-1 justify-center">
            <button
              onClick={() => nav('/scan')}
              aria-label="Scan visiting card"
              className="-mt-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-brand-600/30 ring-4 ring-white transition active:scale-95"
            >
              <ScanLine size={26} />
            </button>
          </div>
          <NavLink to="/events" className={tab}>
            <CalendarDays size={22} />
            Events
          </NavLink>
          <NavLink to="/more" className={tab}>
            <MoreHorizontal size={22} />
            More
          </NavLink>
        </div>
      </nav>
    </div>
  );
}
