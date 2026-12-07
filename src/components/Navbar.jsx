import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Icon from './Icon.jsx';
import { countActiveTasks } from '../services/tindakLanjut.js';
import { isAdminRole } from '../config/rolesConfig.jsx';

function getPageMeta(pathname, search, isAdmin) {
  const params = new URLSearchParams(search);
  const isReportsView = params.get('view') === 'reports';
  const isAllScope = params.get('scope') === 'all';

  if (pathname === '/') {
    return isAdmin
      ? {
          title: 'Dashboard Eksekutif',
          subtitle: 'Ringkasan performa & analitik cabang',
          icon: 'chart',
        }
      : {
          title: 'Dashboard Pegawai',
          subtitle: 'Ringkasan laporan harian & layanan RM',
          icon: 'chart',
        };
  }
  if (pathname === '/employees') {
    return {
      title: 'Pengelolaan Pegawai',
      subtitle: 'Direktori akun & pengaturan hak akses',
      icon: 'users',
    };
  }
  if (pathname === '/tindak-lanjut') {
    return {
      title: 'Tindak Lanjut',
      subtitle: isAdmin
        ? 'Pemantauan antrean pekerjaan nasabah'
        : 'Pekerjaan nasabah yang perlu ditindaklanjuti',
      icon: 'target',
    };
  }
  if (pathname === '/activity') {
    return {
      title: isAdmin ? 'Aktivitas Pengguna' : 'Riwayat Aktivitas',
      subtitle: isAdmin
        ? 'Jejak audit & log aktivitas sistem'
        : 'Catatan aktivitas akun Anda',
      icon: 'activity',
    };
  }
  if (pathname === '/rmft') {
    if (isAdmin && (isReportsView || isAllScope)) {
      return {
        title: 'Semua Laporan',
        subtitle: 'Arsip laporan harian RMFT & RM SME',
        icon: 'clipboard',
      };
    }
    return isReportsView
      ? {
          title: 'Laporan RMFT',
          subtitle: 'Daftar laporan Funding & Transaksi',
          icon: 'clipboard',
        }
      : {
          title: 'Input RMFT',
          subtitle: 'Formulir laporan Funding & Transaksi',
          icon: 'creditCard',
        };
  }
  if (pathname === '/rmkredit') {
    if (isAdmin && isAllScope) {
      return {
        title: 'Semua Laporan',
        subtitle: 'Arsip laporan harian RMFT & RM SME',
        icon: 'clipboard',
      };
    }
    return isReportsView
      ? {
          title: 'Laporan RM SME',
          subtitle: 'Daftar laporan layanan SME',
          icon: 'clipboard',
        }
      : {
          title: 'Input RM SME',
          subtitle: 'Formulir laporan layanan SME',
          icon: 'trendUp',
        };
  }
  return {
    title: isAdmin ? 'Admin Console' : 'Workspace Pegawai',
    subtitle: 'BRI KCP Iskandar',
    icon: isAdmin ? 'shield' : 'user',
  };
}

function getInitials(name) {
  const parts = String(name || 'RM').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return String(name || 'RM').slice(0, 2).toUpperCase();
}

function formatWibClock(date = new Date()) {
  const datePart = new Intl.DateTimeFormat('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(date);
  const timePart = new Intl.DateTimeFormat('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  }).format(date);
  return { datePart, timePart };
}

export default function Navbar({ user, onLogout, onOpenProfile }) {
  const location = useLocation();
  const userId = user?.id;
  const userRole = user?.role;
  const isAdmin = isAdminRole(userRole);

  const [profileOpen, setProfileOpen] = useState(false);
  const [activeTaskCount, setActiveTaskCount] = useState(0);
  const [clock, setClock] = useState(() => formatWibClock());
  const dropdownRef = useRef(null);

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

  // Perbarui jam WIB setiap 30 detik
  useEffect(() => {
    const timer = window.setInterval(() => {
      setClock(formatWibClock());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  // Tutup dropdown saat klik di luar atau menekan tombol Escape
  useEffect(() => {
    if (!profileOpen) return undefined;
    const handlePointerDown = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setProfileOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setProfileOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [profileOpen]);

  const pageMeta = getPageMeta(location.pathname, location.search, isAdmin);
  const isOnTindakLanjut = location.pathname === '/tindak-lanjut';

  return (
    <header className="relative z-30 w-full border-b border-slate-200/80 bg-white/82 shadow-[0_4px_20px_-8px_rgba(1,65,129,0.14)] backdrop-blur-xl transition-all duration-300 lg:sticky lg:top-0 print:hidden">
      {/* Garis Aksen Gradien BRI menyambung dengan Sidebar di Desktop */}
      <div className="hidden h-1 w-full bg-gradient-to-r from-[#0A5AA3] via-[#014181] to-[#FF7401] lg:block" />

      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-3.5 py-2.5 sm:px-6 sm:py-3">
        {/* ============ LEFT SECTION: Context Header & Breadcrumb ============ */}
        <div className="flex min-w-0 items-center gap-3">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-[#014181] to-[#0A5AA3] text-white shadow-sm shadow-blue-950/20">
            <Icon name={pageMeta.icon} size={17} />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
              <Link to="/" className="transition hover:text-[#014181]">
                {isAdmin ? 'Admin' : 'Pegawai'}
              </Link>
              <Icon name="chevronRight" size={11} className="text-slate-300" />
              <span className="truncate text-[#FF7401]">{pageMeta.title}</span>
            </div>
            <p className="truncate text-xs font-extrabold text-[#014181] sm:text-sm">
              {pageMeta.title}
              <span className="ml-2 hidden text-[11px] font-medium text-slate-400 md:inline">
                · {pageMeta.subtitle}
              </span>
            </p>
          </div>
        </div>

        {/* ============ RIGHT SECTION ============ */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          {/* Jam & Tanggal Live (Desktop) */}
          <div
            className="hidden items-center gap-2 rounded-xl border border-slate-200/80 bg-slate-50/90 px-3 py-1.5 text-[11px] text-slate-600 xl:flex"
            title="Waktu Indonesia Barat (WIB)"
          >
            <Icon name="clock" size={14} className="text-[#0A5AA3]" />
            <span className="font-semibold text-slate-500">{clock.datePart}</span>
            <span className="h-3 w-px bg-slate-200" aria-hidden="true" />
            <span className="font-extrabold tabular-nums text-[#014181]">
              {clock.timePart} WIB
            </span>
          </div>

          {/* Tombol Akses Cepat Tindak Lanjut */}
          <Link
            to="/tindak-lanjut"
            className={`group flex h-10 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all active:scale-95 ${
              isOnTindakLanjut
                ? 'border-[#FF7401] bg-[#FF7401] text-white shadow-sm shadow-orange-500/25'
                : 'border-orange-200/90 bg-orange-50/75 text-[#B34A02] hover:border-[#FF7401] hover:bg-orange-50'
            }`}
            title="Buka menu Tindak Lanjut"
          >
            <Icon name="target" size={15} />
            <span className="hidden sm:inline">Tindak Lanjut</span>
            {activeTaskCount > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold leading-none ${
                  isOnTindakLanjut
                    ? 'bg-white text-[#B34A02]'
                    : 'bg-[#FF7401] text-white shadow-2xs'
                }`}
              >
                {activeTaskCount}
              </span>
            )}
          </Link>

          {/* Pemisah Halus */}
          <span className="hidden h-6 w-px bg-slate-200/90 sm:block" aria-hidden="true" />

          {/* Profil Dropdown Trigger */}
          <div className="relative" ref={dropdownRef}>
            <button
              type="button"
              className={`flex h-10 cursor-pointer items-center gap-2 rounded-xl border p-1 pr-2.5 transition-all active:scale-95 sm:gap-2.5 sm:pr-3 ${
                profileOpen
                  ? 'border-[#014181]/40 bg-blue-50/70 shadow-sm'
                  : 'border-slate-200/90 bg-white/95 hover:border-[#014181]/30 hover:bg-white hover:shadow-xs'
              }`}
              onClick={() => setProfileOpen((open) => !open)}
              aria-expanded={profileOpen}
              aria-haspopup="menu"
            >
              <span className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-[#014181] to-[#0A5AA3] text-[11px] font-extrabold text-white shadow-xs">
                {user?.photo ? (
                  <img
                    src={user.photo}
                    alt={user?.name || 'Foto Profil'}
                    className="h-full w-full rounded-lg object-cover"
                  />
                ) : (
                  getInitials(user?.name)
                )}
                <span
                  className="absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500"
                  aria-hidden="true"
                />
              </span>

              <div className="hidden flex-col items-start text-left sm:flex">
                <span className="max-w-[125px] truncate text-xs font-extrabold leading-tight text-[#014181]">
                  {user?.name || 'Insan BRILiaN'}
                </span>
                <span className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-[#D95D00]">
                  {user?.role || 'Pegawai'}
                </span>
              </div>

              <svg
                className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${
                  profileOpen ? 'rotate-180 text-[#014181]' : ''
                }`}
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M19 9l-7 7-7-7" />
              </svg>
            </button>

            {/* Menu Dropdown Profil */}
            {profileOpen && (
              <div
                role="menu"
                className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-blue-950/15"
              >
                {/* Header Kartu Profil di Dropdown */}
                <div className="bg-gradient-to-br from-[#014181] via-[#002D5B] to-[#001D3D] px-4 py-3.5 text-white">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/15 text-xs font-extrabold text-white ring-2 ring-white/25">
                      {user?.photo ? (
                        <img
                          src={user.photo}
                          alt={user?.name || 'Foto'}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        getInitials(user?.name)
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-extrabold text-white">
                        {user?.name || 'Insan BRILiaN'}
                      </p>
                      <p className="truncate text-[10px] text-blue-200">
                        {user?.jobTitle || (isAdmin ? 'Administrator Sistem' : 'Relationship Manager')}
                      </p>
                      <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-[#FF7401]/90 px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white">
                        {user?.role || 'Pegawai'}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Daftar Menu Dropdown */}
                <div className="p-1.5">
                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-blue-50 hover:text-[#014181]"
                    onClick={() => {
                      setProfileOpen(false);
                      onOpenProfile();
                    }}
                  >
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-blue-50 text-[#014181]">
                      <Icon name="user" size={14} />
                    </span>
                    <span>Pengaturan Profil</span>
                  </button>

                  <div className="my-1.5 border-t border-slate-100" />

                  <button
                    type="button"
                    role="menuitem"
                    className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-bold text-rose-600 transition hover:bg-rose-50"
                    onClick={() => {
                      setProfileOpen(false);
                      onLogout();
                    }}
                  >
                    <span className="grid h-7 w-7 place-items-center rounded-lg bg-rose-50 text-rose-600">
                      <Icon name="logout" size={14} />
                    </span>
                    <span>Logout Aplikasi</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </header>
  );
}
