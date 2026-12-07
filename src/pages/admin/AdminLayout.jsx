import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Icon from '../../components/Icon.jsx';
import { countActiveTasks } from '../../services/tindakLanjut.js';
import { recordActivity } from '../auth/activityLog.js';

const navigationSections = [
  {
    title: 'Utama',
    items: [
      { label: 'Dashboard', href: '/', icon: 'chart', subtitle: 'Ringkasan & analitik' },
      { label: 'Semua Laporan', href: '/rmft?view=reports&scope=all', icon: 'clipboard', subtitle: 'RMFT & RM SME' },
      { label: 'Tindak Lanjut', href: '/tindak-lanjut', icon: 'target', subtitle: 'Antrean nasabah' },
    ],
  },
  {
    title: 'Administrasi',
    items: [
      { label: 'Pengelolaan Pegawai', href: '/employees', icon: 'users', subtitle: 'Akun & hak akses' },
      { label: 'Aktivitas Pengguna', href: '/activity', icon: 'activity', subtitle: 'Jejak audit sistem' },
    ],
  },
];

const allNavigationItems = navigationSections.flatMap((section) => section.items);

function isNavigationItemActive(item, pathname, search) {
  if (item.href === '/') return pathname === '/';
  if (item.href.startsWith('/rmft')) {
    return (pathname === '/rmft' || pathname === '/rmkredit')
      && new URLSearchParams(search).get('view') === 'reports';
  }
  return pathname === item.href;
}

function getInitials(name) {
  const parts = String(name || 'Admin').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return String(name || 'AD').slice(0, 2).toUpperCase();
}

export default function AdminLayout({ user, onRequestLogout, children }) {
  const location = useLocation();
  const userId = user?.id;
  const userRole = user?.role;
  const [activeTaskCount, setActiveTaskCount] = useState(0);

  // Badge jumlah tugas tindak lanjut yang masih aktif.
  useEffect(() => {
    if (!userId) return undefined;
    let isMounted = true;

    countActiveTasks({ id: userId, role: userRole }).then((count) => {
      if (isMounted) setActiveTaskCount(count);
    });

    return () => {
      isMounted = false;
    };
  }, [userId, userRole, location.pathname]);

  const navigateTo = (item) => {
    recordActivity(user, 'Membuka menu', `Membuka menu ${item.label}`);
  };

  return (
    <div className="min-h-screen bg-[#DCEAF7] lg:flex">
      <aside className="sticky top-0 z-40 overflow-hidden bg-gradient-to-b from-[#014181] via-[#002B58] to-[#001936] text-white shadow-xl lg:flex lg:h-screen lg:w-68 lg:shrink-0 lg:flex-col print:hidden">
        {/* Garis aksen oranye tipis di sisi atas sidebar */}
        <div className="h-1 w-full bg-gradient-to-r from-[#FF7401] via-[#FF9B3D] to-[#0A5AA3]" />

        {/* Brand Header */}
        <Link
          to="/"
          onClick={() => navigateTo(allNavigationItems[0])}
          className="group relative flex items-center gap-3 border-b border-white/10 px-4 py-3.5 transition hover:bg-white/[0.04] lg:px-5 lg:py-5"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-md shadow-black/20 ring-2 ring-white/15">
            <img
              src="/Img/bri-logo.png"
              alt="BRI"
              className="h-full w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <span className="block truncate text-sm font-extrabold tracking-wide text-white">
              BRI RELATIONSHIP
            </span>
            <span className="mt-0.5 flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-blue-200/90">
              <span className="h-1.5 w-1.5 rounded-full bg-[#FF7401]" />
              KCP Iskandar · Admin
            </span>
          </div>
        </Link>

        {/* Navigasi Mobile (Horizontal Scroll) */}
        <nav
          aria-label="Navigasi admin mobile"
          className="flex gap-1.5 overflow-x-auto px-3 py-2.5 lg:hidden"
        >
          {allNavigationItems.map((item) => {
            const isActive = isNavigationItemActive(item, location.pathname, location.search);
            return (
              <Link
                key={item.href}
                to={item.href}
                onClick={() => navigateTo(item)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                  isActive
                    ? 'bg-white text-[#014181] shadow-sm'
                    : 'bg-white/5 text-blue-100 hover:bg-white/12 hover:text-white'
                }`}
              >
                <Icon name={item.icon} size={15} />
                <span>{item.label}</span>
                {item.href === '/tindak-lanjut' && activeTaskCount > 0 && (
                  <span className="rounded-full bg-[#FF7401] px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                    {activeTaskCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {/* Navigasi Desktop (Grouped Sidebar) */}
        <nav
          aria-label="Navigasi admin"
          className="custom-scrollbar hidden flex-1 flex-col gap-5 overflow-y-auto px-3.5 py-5 lg:flex"
        >
          {navigationSections.map((section) => (
            <div key={section.title} className="space-y-1">
              <p className="px-3 pb-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-blue-300/75">
                {section.title}
              </p>
              {section.items.map((item) => {
                const isActive = isNavigationItemActive(item, location.pathname, location.search);
                return (
                  <Link
                    key={item.href}
                    to={item.href}
                    onClick={() => navigateTo(item)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-all ${
                      isActive
                        ? 'bg-white/15 text-white shadow-sm ring-1 ring-white/20'
                        : 'text-blue-100/85 hover:bg-white/[0.08] hover:text-white'
                    }`}
                  >
                    {isActive && (
                      <span
                        className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-[#FF7401]"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg transition ${
                        isActive
                          ? 'bg-[#FF7401] text-white shadow-sm shadow-orange-950/30'
                          : 'bg-white/10 text-blue-100 group-hover:bg-white/15 group-hover:text-white'
                      }`}
                    >
                      <Icon name={item.icon} size={16} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold leading-tight">
                        {item.label}
                      </span>
                      <span className={`mt-0.5 block truncate text-[10px] ${isActive ? 'text-blue-100/90' : 'text-blue-300/70'}`}>
                        {item.subtitle}
                      </span>
                    </span>
                    {item.href === '/tindak-lanjut' && activeTaskCount > 0 && (
                      <span className="rounded-full bg-[#FF7401] px-2 py-0.5 text-[10px] font-extrabold text-white shadow-xs">
                        {activeTaskCount}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Footer Profil & Logout */}
        <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-[#001630]/60 px-3 py-2.5 lg:block lg:p-4">
          <div className="hidden items-center gap-3 rounded-xl border border-white/10 bg-white/[0.06] p-2.5 lg:mb-3 lg:flex">
            <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-gradient-to-br from-[#FF7401] to-[#E55E00] text-xs font-extrabold text-white ring-2 ring-white/20">
              {user?.photo ? (
                <img
                  src={user.photo}
                  alt={user?.name || 'Admin'}
                  className="h-full w-full object-cover"
                />
              ) : (
                getInitials(user?.name)
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-bold text-white">
                {user?.name || 'Administrator'}
              </p>
              <p className="truncate text-[10px] text-blue-200/80">
                {user?.email || 'Administrator sistem'}
              </p>
            </div>
          </div>

          <div className="flex min-w-0 items-center gap-2 lg:hidden">
            <span className="grid h-7 w-7 shrink-0 place-items-center overflow-hidden rounded-full bg-[#FF7401] text-[10px] font-extrabold text-white">
              {user?.photo ? (
                <img src={user.photo} alt={user?.name || 'Admin'} className="h-full w-full object-cover" />
              ) : (
                getInitials(user?.name)
              )}
            </span>
            <span className="truncate text-[11px] font-semibold text-blue-100">
              {user?.name || 'Administrator'}
            </span>
          </div>

          <button
            type="button"
            onClick={onRequestLogout}
            className="flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/10 px-3 py-2 text-xs font-bold text-white transition hover:border-rose-400/50 hover:bg-rose-600 lg:w-full lg:py-2.5"
          >
            <Icon name="logout" size={15} />
            Logout
          </button>
        </div>
      </aside>

      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
