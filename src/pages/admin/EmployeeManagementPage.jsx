import { useEffect, useMemo, useState } from 'react';
import Navbar from '../../components/Navbar.jsx';
import ProfileModal from '../../components/ProfileModal.jsx';
import Icon from '../../components/Icon.jsx';
import { isAdminRole } from '../../config/rolesConfig.jsx';
import { recordActivity } from '../auth/activityLog.js';
import { supabase } from '../../config/supabaseClient.js';

function getInitials(name) {
  const parts = String(name || 'RM').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return String(name || 'RM').slice(0, 2).toUpperCase();
}

export default function EmployeeManagementPage({ user, onBack, onLogout, onUpdateUser }) {
  const [showProfile, setShowProfile] = useState(false);
  const [profiles, setProfiles] = useState([]);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all'); // 'all' | 'employee' | 'admin'
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [updatingProfileId, setUpdatingProfileId] = useState('');
  const [refreshCount, setRefreshCount] = useState(0);

  useEffect(() => {
    let isMounted = true;

    async function loadProfiles() {
      try {
        const pageSize = 1000;
        const allProfiles = [];
        for (let offset = 0; ; offset += pageSize) {
          const { data, error } = await supabase
            .from('profiles')
            .select('id, name, email, role, job_title, photo_url')
            .order('name')
            .order('id')
            .range(offset, offset + pageSize - 1);
          if (error) throw error;
          allProfiles.push(...(data || []));
          if (!data || data.length < pageSize) break;
        }
        if (isMounted) {
          setProfiles(allProfiles);
          setLoadError('');
        }
      } catch (error) {
        console.error('Gagal memuat daftar pegawai:', error);
        if (isMounted) {
          setLoadError('Daftar pegawai belum dapat dimuat. Periksa koneksi dan coba muat ulang.');
        }
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    loadProfiles();
    return () => {
      isMounted = false;
    };
  }, [refreshCount]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  const filteredProfiles = useMemo(() => {
    const query = search.trim().toLowerCase();
    return profiles.filter((profile) => {
      const matchesRole = roleFilter === 'all'
        || (roleFilter === 'admin' ? isAdminRole(profile.role) : !isAdminRole(profile.role));
      const matchesQuery = !query
        || `${profile.name || ''} ${profile.email || ''} ${profile.role || ''} ${profile.job_title || ''}`
          .toLowerCase()
          .includes(query);
      return matchesRole && matchesQuery;
    });
  }, [profiles, search, roleFilter]);

  const updateEmployeeRole = async (profile, role) => {
    if (!isAdminRole(user?.role) || profile.id === user.id || profile.role === role) return;

    setUpdatingProfileId(profile.id);
    setLoadError('');
    const { error } = await supabase
      .from('profiles')
      .update({ role, updated_at: new Date().toISOString() })
      .eq('id', profile.id);

    if (error) {
      console.error('Gagal mengubah role pegawai:', error);
      setLoadError(`Role ${profile.name || profile.email} gagal diperbarui. ${error.message}`);
    } else {
      setProfiles((current) => current.map((item) => (
        item.id === profile.id ? { ...item, role } : item
      )));
      setNotice(`Role ${profile.name || profile.email} berhasil diperbarui menjadi ${role}.`);
      recordActivity(user, 'Mengubah role pegawai', `${profile.name || profile.email}: ${role}`);
    }
    setUpdatingProfileId('');
  };

  if (!isAdminRole(user?.role)) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#DCEAF7] p-5">
        <section className="max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-bold text-[#014181]">Akses khusus Admin</h1>
          <p className="mt-2 text-sm text-slate-600">Halaman pengelolaan pegawai hanya dapat dibuka oleh Admin.</p>
          <button
            type="button"
            onClick={onBack}
            className="mt-4 rounded-xl bg-[#014181] px-4 py-2 text-sm font-bold text-white"
          >
            Kembali
          </button>
        </section>
      </main>
    );
  }

  const employeeCount = profiles.filter((profile) => !isAdminRole(profile.role)).length;
  const adminCount = profiles.length - employeeCount;
  const employeeRatio = profiles.length ? Math.round((employeeCount / profiles.length) * 100) : 0;

  return (
    <main className="relative min-h-screen overflow-x-hidden bg-[#DCEAF7] pb-12 font-sans text-slate-800">
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(ellipse at 12% 0%, rgba(255, 255, 255, 0.88), transparent 38%), radial-gradient(ellipse at 92% 10%, rgba(255, 116, 1, 0.11), transparent 28%), radial-gradient(ellipse at 78% 85%, rgba(1, 65, 129, 0.1), transparent 40%), linear-gradient(135deg, #edf5fc 0%, #dceaf7 48%, #e9f2fb 100%)',
        }}
        aria-hidden="true"
      />
      <div className="relative z-10">
        <Navbar
          user={user}
          onLogout={onLogout}
          onOpenProfile={() => setShowProfile(true)}
        />

        <div className="mx-auto max-w-6xl space-y-5 px-3.5 pt-3 sm:px-6 sm:pt-4">
          {/* Hero Header */}
          <section className="relative overflow-hidden rounded-2xl border border-blue-900/30 bg-gradient-to-br from-[#014181] via-[#002D5B] to-[#001A38] p-5 text-white shadow-xl shadow-blue-950/15 sm:rounded-3xl sm:p-7">
            <div className="pointer-events-none absolute -right-12 -top-16 h-56 w-56 rounded-full bg-[#FF7401]/25 blur-3xl" aria-hidden="true" />
            <div className="relative z-10 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-orange-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#FF7401]" />
                  Administrasi Akun
                </p>
                <h1 className="mt-2.5 text-xl font-extrabold sm:text-2xl">Pengelolaan Pegawai</h1>
                <p className="mt-1.5 max-w-2xl text-xs leading-relaxed text-blue-100/90 sm:text-sm">
                  Lihat seluruh akun Relationship Manager yang terdaftar dan kelola hak akses Admin atau Pegawai secara aman.
                </p>
              </div>
              <button
                type="button"
                onClick={onBack}
                className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <Icon name="arrowLeft" size={15} />
                Kembali ke Dashboard
              </button>
            </div>
          </section>

          {/* 3 Enhanced Stat Cards */}
          <section aria-label="Ringkasan akun" className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#014181] to-[#0A5AA3]" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Semua Akun</p>
                  <strong className="mt-1.5 block text-3xl font-extrabold text-[#014181]">
                    {isLoading ? '—' : profiles.length}
                  </strong>
                  <p className="mt-1 text-[11px] text-slate-500">Terdaftar di sistem</p>
                </div>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#014181]/10 text-[#014181]">
                  <Icon name="users" size={20} />
                </span>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0A5AA3] to-sky-400" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Pegawai (RM)</p>
                  <strong className="mt-1.5 block text-3xl font-extrabold text-[#014181]">
                    {isLoading ? '—' : employeeCount}
                  </strong>
                  <p className="mt-1 text-[11px] text-slate-500">{employeeRatio}% dari total akun</p>
                </div>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sky-50 text-[#0A5AA3]">
                  <Icon name="user" size={20} />
                </span>
              </div>
            </div>

            <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm">
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#FF7401] to-amber-400" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Administrator</p>
                  <strong className="mt-1.5 block text-3xl font-extrabold text-[#014181]">
                    {isLoading ? '—' : adminCount}
                  </strong>
                  <p className="mt-1 text-[11px] text-slate-500">Pemilik akses penuh</p>
                </div>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-orange-50 text-[#FF7401]">
                  <Icon name="shield" size={20} />
                </span>
              </div>
            </div>
          </section>

          {/* Account Directory Card */}
          <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-sm sm:rounded-3xl">
            <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#014181]">
                  <span className="h-4 w-1.5 rounded-full bg-[#FF7401]" />
                  Daftar Akun ({filteredProfiles.length})
                </h2>
                <p className="mt-1 pl-3.5 text-xs text-slate-500">
                  Akun Anda sendiri dikunci untuk mencegah perubahan hak akses secara tidak sengaja.
                </p>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div
                  className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold"
                  role="group"
                  aria-label="Filter peran akun"
                >
                  {[
                    { value: 'all', label: `Semua (${profiles.length})` },
                    { value: 'employee', label: `Pegawai (${employeeCount})` },
                    { value: 'admin', label: `Admin (${adminCount})` },
                  ].map((tab) => (
                    <button
                      key={tab.value}
                      type="button"
                      onClick={() => setRoleFilter(tab.value)}
                      className={`cursor-pointer rounded-lg px-2.5 py-1.5 transition ${
                        roleFilter === tab.value
                          ? 'bg-[#014181] text-white shadow-xs'
                          : 'text-slate-600 hover:text-[#014181]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <label className="sr-only" htmlFor="employee-search">Cari pegawai</label>
                  <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-slate-400">
                    <Icon name="search" size={14} />
                  </span>
                  <input
                    id="employee-search"
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder="Cari nama, jabatan, atau email..."
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs text-slate-700 outline-none transition focus:border-[#014181] focus:ring-2 focus:ring-[#014181]/15 sm:w-64"
                  />
                </div>
              </div>
            </div>

            {loadError && (
              <div className="m-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900" role="alert">
                <span>{loadError}</span>
                <button
                  type="button"
                  onClick={() => {
                    setIsLoading(true);
                    setRefreshCount((count) => count + 1);
                  }}
                  className="rounded-lg border border-amber-300 px-3 py-1.5 font-bold hover:bg-amber-100"
                >
                  Muat ulang
                </button>
              </div>
            )}

            {isLoading ? (
              <div className="space-y-3 p-5" role="status">
                {[1, 2, 3, 4].map((skeleton) => (
                  <div key={skeleton} className="h-14 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            ) : filteredProfiles.length ? (
              <div className="divide-y divide-slate-100">
                {filteredProfiles.map((profile) => {
                  const isProfileAdmin = isAdminRole(profile.role);
                  const isSelf = profile.id === user.id;

                  return (
                    <article
                      key={profile.id}
                      className="flex flex-col gap-3 px-4 py-4 transition hover:bg-slate-50/80 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                    >
                      <div className="flex min-w-0 items-center gap-3.5">
                        <span
                          className={`grid h-11 w-11 shrink-0 place-items-center overflow-hidden rounded-full text-xs font-extrabold ring-2 ${
                            isProfileAdmin
                              ? 'bg-orange-100 text-[#B34A02] ring-orange-200'
                              : 'bg-blue-50 text-[#014181] ring-blue-100'
                          }`}
                        >
                          {profile.photo_url ? (
                            <img
                              src={profile.photo_url}
                              alt={profile.name || 'Foto'}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            getInitials(profile.name)
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="truncate text-sm font-bold text-slate-800">
                              {profile.name || 'Tanpa nama'}
                            </p>
                            {isSelf && (
                              <span className="rounded-full bg-[#014181]/10 px-2 py-0.5 text-[10px] font-extrabold text-[#014181]">
                                Anda
                              </span>
                            )}
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                isProfileAdmin
                                  ? 'bg-orange-50 text-[#B34A02]'
                                  : 'bg-sky-50 text-[#0A5AA3]'
                              }`}
                            >
                              {isProfileAdmin ? 'Admin' : 'Pegawai'}
                            </span>
                          </div>
                          <p className="mt-0.5 truncate text-xs text-slate-500">
                            {profile.email || 'Email tidak tersedia'}
                            {profile.job_title ? ` · ${profile.job_title}` : ''}
                          </p>
                        </div>
                      </div>

                      <label className="flex items-center gap-2 text-xs font-semibold text-slate-500">
                        <span>Hak Akses</span>
                        <select
                          aria-label={`Role untuk ${profile.name || profile.email}`}
                          value={isProfileAdmin ? 'Admin' : 'Pegawai'}
                          disabled={isSelf || updatingProfileId === profile.id}
                          onChange={(event) => updateEmployeeRole(profile, event.target.value)}
                          className="min-w-32 cursor-pointer rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-[#014181] shadow-2xs outline-none transition focus:border-[#014181] disabled:cursor-not-allowed disabled:bg-slate-50 disabled:opacity-60"
                        >
                          <option value="Pegawai">Pegawai</option>
                          <option value="Admin">Admin</option>
                        </select>
                      </label>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                <span className="grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
                  <Icon name="users" size={22} />
                </span>
                <p className="mt-3 text-xs font-bold text-slate-600">
                  {profiles.length ? 'Tidak ada akun yang cocok dengan filter.' : 'Belum ada akun terdaftar.'}
                </p>
              </div>
            )}
          </section>
        </div>
      </div>

      {notice && (
        <div
          className="fixed right-4 bottom-4 z-50 flex items-center gap-2 rounded-xl border-l-4 border-[#FF7401] bg-gradient-to-r from-[#014181] to-[#0A5AA3] px-4 py-3 text-xs font-semibold text-white shadow-xl"
          role="status"
        >
          <span className="h-2 w-2 animate-ping rounded-full bg-[#FF7401]" />
          <span>{notice}</span>
        </div>
      )}

      {showProfile && (
        <ProfileModal
          user={user}
          onClose={() => setShowProfile(false)}
          onSave={async (changes) => {
            const updatedUser = await onUpdateUser(changes);
            setShowProfile(false);
            return updatedUser;
          }}
        />
      )}
    </main>
  );
}
