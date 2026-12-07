import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../../components/Navbar.jsx';
import ProfileModal from '../../components/ProfileModal.jsx';
import Icon from '../../components/Icon.jsx';
import { supabase } from '../../config/supabaseClient.js';
import {
  fetchActivitiesFromSupabase,
  formatActivityTime,
  getUserActivities,
  recordActivity,
  subscribeToActivities,
} from '../auth/activityLog.js';
import {
  fetchTasks,
  formatJakartaDate,
  TASK_STATUS,
} from '../../services/tindakLanjut.js';
import {
  getFormTypeLabel,
  isMissingOptionalColumn,
} from '../../components/reports/reportUtils.js';

const JAKARTA_TZ = 'Asia/Jakarta';

function getJakartaDateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: JAKARTA_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(map.year),
    month: Number(map.month) - 1,
    day: Number(map.day),
    hour: Number(map.hour),
    dateKey: `${map.year}-${map.month}-${map.day}`,
  };
}

function getGreeting(hour) {
  if (hour >= 4 && hour < 11) return 'Selamat Pagi';
  if (hour >= 11 && hour < 15) return 'Selamat Siang';
  if (hour >= 15 && hour < 18) return 'Selamat Sore';
  return 'Selamat Malam';
}

function formatFullIndonesianDate(date = new Date()) {
  return new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: JAKARTA_TZ,
  }).format(date);
}

function formatRelativeOrDate(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60_000);
  if (diffMin < 1) return 'Baru saja';
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} jam lalu`;
  return formatActivityTime(value);
}

function getActivityDotColor(activity) {
  const text = `${activity.action || ''} ${activity.detail || ''}`;
  if (/\brm\s*(?:kredit|sme)\b|\brmkredit\b|\bkredit\b/i.test(text)) return 'bg-[#FF7401]';
  if (/\brmft\b|funding|transaksi/i.test(text)) return 'bg-emerald-500';
  return 'bg-[#0A5AA3]';
}

export default function EmployeeDashboard({ user, onLogout, onUpdateUser, onNavigate }) {
  const userId = user?.id;
  const userRole = user?.role;
  const userEmail = user?.email;

  const [showProfile, setShowProfile] = useState(false);
  const [notice, setNotice] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [reports, setReports] = useState([]);
  const [pendingTasks, setPendingTasks] = useState([]);
  const [doneTaskCount, setDoneTaskCount] = useState(0);
  const [activities, setActivities] = useState(() => getUserActivities(user));

  const loadEmployeeData = useCallback(async () => {
    if (!userId) return;
    setIsLoading(true);

    const scopedUser = { id: userId, role: userRole };

    const fetchOwnReports = async () => {
      const runQuery = async (columns) => {
        const allRows = [];
        const pageSize = 1000;
        for (let offset = 0; ; offset += pageSize) {
          const { data, error } = await supabase
            .from('laporan_rm')
            .select(columns)
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(offset, offset + pageSize - 1);
          if (error) return { data: null, error };
          allRows.push(...(data || []));
          if (!data || data.length < pageSize) return { data: allRows, error: null };
        }
      };

      const fullCols = 'id, form_type, full_name, customer_type, transaction_type, follow_up_status, created_at';
      const firstTry = await runQuery(fullCols);
      if (firstTry.error && isMissingOptionalColumn(firstTry.error)) {
        const fallbackCols = 'id, form_type, full_name, customer_type, transaction_type, created_at';
        return runQuery(fallbackCols);
      }
      return firstTry;
    };

    try {
      const [reportsRes, pendingRes, doneRes] = await Promise.all([
        fetchOwnReports(),
        fetchTasks(scopedUser, { status: TASK_STATUS.PENDING, limit: 200 }),
        fetchTasks(scopedUser, { status: TASK_STATUS.DONE, limit: 200 }),
      ]);

      if (!reportsRes.error) setReports(reportsRes.data || []);
      if (!pendingRes.error) setPendingTasks(pendingRes.data || []);
      if (!doneRes.error) setDoneTaskCount((doneRes.data || []).length);
    } catch (err) {
      console.warn('Gagal memuat ringkasan dashboard pegawai:', err);
    } finally {
      setIsLoading(false);
    }
  }, [userId, userRole]);

  useEffect(() => {
    let isMounted = true;
    const run = async () => {
      await Promise.resolve();
      if (isMounted) loadEmployeeData();
    };
    run();
    return () => {
      isMounted = false;
    };
  }, [loadEmployeeData]);

  useEffect(() => {
    let isMounted = true;
    const scopedUser = { id: userId, role: userRole, email: userEmail };
    fetchActivitiesFromSupabase(scopedUser).then((items) => {
      if (isMounted && items) setActivities(items);
    });
    const unsubscribe = subscribeToActivities(scopedUser, async () => {
      const items = await fetchActivitiesFromSupabase(scopedUser);
      if (isMounted) setActivities(items);
    });
    return () => {
      isMounted = false;
      unsubscribe();
    };
  }, [userId, userRole, userEmail]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  const nowParts = useMemo(() => getJakartaDateParts(), []);

  const stats = useMemo(() => {
    let rmft = 0;
    let rmkredit = 0;
    let todayCount = 0;
    let thisMonthCount = 0;
    let prevMonthCount = 0;

    const prevMonthYear = nowParts.month === 0 ? nowParts.year - 1 : nowParts.year;
    const prevMonthIndex = nowParts.month === 0 ? 11 : nowParts.month - 1;

    reports.forEach((report) => {
      if (report.form_type === 'rmkredit') rmkredit += 1;
      else rmft += 1;

      const parsed = new Date(report.created_at);
      if (!Number.isNaN(parsed.getTime())) {
        const parts = getJakartaDateParts(parsed);
        if (parts.dateKey === nowParts.dateKey) todayCount += 1;
        if (parts.year === nowParts.year && parts.month === nowParts.month) thisMonthCount += 1;
        if (parts.year === prevMonthYear && parts.month === prevMonthIndex) prevMonthCount += 1;
      }
    });

    const total = rmft + rmkredit;
    const rmftPercent = total > 0 ? Math.round((rmft / total) * 100) : 0;
    const rmkreditPercent = total > 0 ? 100 - rmftPercent : 0;

    let monthGrowthPercent = null;
    if (prevMonthCount > 0) {
      monthGrowthPercent = Math.round(((thisMonthCount - prevMonthCount) / prevMonthCount) * 100);
    } else if (thisMonthCount > 0) {
      monthGrowthPercent = 100;
    }

    return {
      total,
      rmft,
      rmkredit,
      rmftPercent,
      rmkreditPercent,
      todayCount,
      thisMonthCount,
      monthGrowthPercent,
    };
  }, [reports, nowParts]);

  const activeTaskCount = pendingTasks.length;
  const totalTaskCount = activeTaskCount + doneTaskCount;
  const completionRate = totalTaskCount > 0
    ? Math.round((doneTaskCount / totalTaskCount) * 100)
    : 100;

  const recentReports = useMemo(() => reports.slice(0, 5), [reports]);
  const firstName = String(user?.name || 'Pegawai').trim().split(/\s+/)[0];

  const navigateTo = (page, label, options) => {
    recordActivity(user, 'Membuka menu', `Membuka menu ${label}`);
    onNavigate(page, options);
  };

  return (
    <main className="relative min-h-screen overflow-x-hidden bg-[#DCEAF7] pb-12 font-sans text-slate-800">
      {/* Background atmosferik lembut bernuansa BRI */}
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
          onOpenProfile={() => {
            setShowProfile(true);
            recordActivity(user, 'Membuka profil', 'Melihat detail profil');
          }}
        />

        <div className="mx-auto max-w-6xl space-y-5 px-3.5 pt-3 sm:space-y-6 sm:px-6 sm:pt-4">
          {/* ============ EXECUTIVE HERO BANNER ============ */}
          <section className="relative overflow-hidden rounded-2xl border border-blue-900/30 bg-gradient-to-br from-[#014181] via-[#002D5B] to-[#001A38] p-5 text-white shadow-xl shadow-blue-950/15 sm:rounded-3xl sm:p-7">
            <div className="pointer-events-none absolute -right-14 -top-20 h-64 w-64 rounded-full bg-[#FF7401]/25 blur-3xl" aria-hidden="true" />
            <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-sky-400/15 blur-3xl" aria-hidden="true" />
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.07]"
              style={{
                backgroundImage: 'radial-gradient(circle at 1px 1px, #ffffff 1px, transparent 0)',
                backgroundSize: '22px 22px',
              }}
              aria-hidden="true"
            />

            <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-orange-300 backdrop-blur-sm">
                    <span className="h-2 w-2 rounded-full bg-[#FF7401] shadow-[0_0_8px_#FF7401]" />
                    Workspace Pegawai · RM
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/[0.07] px-2.5 py-1 text-[11px] font-medium text-blue-100">
                    <Icon name="calendar" size={12} />
                    {formatFullIndonesianDate()}
                  </span>
                </div>

                <h1 className="text-xl font-extrabold tracking-tight text-white sm:text-3xl">
                  {getGreeting(nowParts.hour)}, {firstName}
                </h1>

                <p className="max-w-xl text-xs leading-relaxed text-blue-100/90 sm:text-sm">
                  Buat laporan harian RMFT &amp; RM SME, pantau antrean tindak lanjut nasabah, dan tinjau catatan aktivitas Anda dari satu tempat.
                </p>

                {/* Tombol Aksi Cepat */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      navigateTo('rmft?view=reports', 'Laporan RMFT', {
                        state: { returnToDashboard: true },
                      })
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#FF7401] px-3.5 py-2 text-xs font-bold text-white shadow-md shadow-orange-950/30 transition hover:bg-[#E86600] active:scale-95"
                  >
                    <Icon name="clipboard" size={14} />
                    Laporan RMFT
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigateTo('rmkredit?view=reports', 'Laporan RM SME', {
                        state: { returnToDashboard: true },
                      })
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/20 active:scale-95"
                  >
                    <Icon name="clipboard" size={14} />
                    Laporan RM SME
                  </button>
                  <Link
                    to="/tindak-lanjut"
                    onClick={() => recordActivity(user, 'Membuka menu', 'Membuka Tindak Lanjut dari Dashboard Pegawai')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-blue-100 transition hover:bg-white/15 hover:text-white active:scale-95"
                  >
                    <Icon name="target" size={14} />
                    Tindak Lanjut
                    {activeTaskCount > 0 && (
                      <span className="rounded-full bg-[#FF7401] px-1.5 py-0.2 text-[10px] font-extrabold text-white">
                        {activeTaskCount}
                      </span>
                    )}
                  </Link>
                </div>
              </div>

              {/* Ringkasan Mini Kanan (Glass Tiles) */}
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3 lg:w-72 lg:shrink-0">
                <div className="rounded-2xl border border-white/15 bg-white/10 p-3 text-center backdrop-blur-md">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-blue-200">
                    Hari Ini
                  </span>
                  <strong className="mt-1 block text-xl font-extrabold text-white sm:text-2xl">
                    {isLoading ? '—' : stats.todayCount}
                  </strong>
                  <span className="text-[10px] text-orange-300">laporan</span>
                </div>
                <div className="rounded-2xl border border-white/15 bg-white/10 p-3 text-center backdrop-blur-md">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-blue-200">
                    Bulan Ini
                  </span>
                  <strong className="mt-1 block text-xl font-extrabold text-white sm:text-2xl">
                    {isLoading ? '—' : stats.thisMonthCount}
                  </strong>
                  <span className="text-[10px] text-sky-200">tercatat</span>
                </div>
                <div className="rounded-2xl border border-white/15 bg-white/10 p-3 text-center backdrop-blur-md">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-blue-200">
                    Tuntas
                  </span>
                  <strong className="mt-1 block text-xl font-extrabold text-white sm:text-2xl">
                    {isLoading ? '—' : `${completionRate}%`}
                  </strong>
                  <span className="text-[10px] text-emerald-300">tindak lanjut</span>
                </div>
              </div>
            </div>
          </section>

          {/* ============ 4 KPI CARDS ============ */}
          <section aria-label="Ringkasan laporan saya" className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            {/* Card 1: Total Laporan Saya */}
            <Link
              to="/rmft?view=reports"
              className="group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#014181]/30 hover:shadow-md"
            >
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#014181] to-[#0A5AA3]" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Total Laporan Saya
                  </span>
                  <strong className="mt-1.5 block text-3xl font-extrabold tracking-tight text-[#014181]">
                    {isLoading ? '—' : stats.total.toLocaleString('id-ID')}
                  </strong>
                </div>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#014181]/10 text-[#014181] transition group-hover:bg-[#014181] group-hover:text-white">
                  <Icon name="clipboard" size={20} />
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px]">
                <span className="font-semibold text-slate-500">
                  Bulan ini: <strong className="text-[#014181]">{stats.thisMonthCount}</strong>
                </span>
                {stats.monthGrowthPercent !== null ? (
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      stats.monthGrowthPercent >= 0
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-600'
                    }`}
                  >
                    {stats.monthGrowthPercent >= 0 ? '+' : ''}
                    {stats.monthGrowthPercent}% bln lalu
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold text-slate-400">Semua periode</span>
                )}
              </div>
            </Link>

            {/* Card 2: Laporan RMFT */}
            <Link
              to="/rmft?view=reports"
              className="group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-sky-500/35 hover:shadow-md"
            >
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0A5AA3] to-sky-400" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Laporan RMFT
                  </span>
                  <strong className="mt-1.5 block text-3xl font-extrabold tracking-tight text-[#014181]">
                    {isLoading ? '—' : stats.rmft.toLocaleString('id-ID')}
                  </strong>
                </div>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sky-50 text-[#0A5AA3] transition group-hover:bg-[#0A5AA3] group-hover:text-white">
                  <Icon name="creditCard" size={20} />
                </span>
              </div>
              <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-500">Porsi laporan</span>
                  <span className="font-extrabold text-[#0A5AA3]">{stats.rmftPercent}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#014181] to-sky-400 transition-all duration-700"
                    style={{ width: `${stats.rmftPercent}%` }}
                  />
                </div>
              </div>
            </Link>

            {/* Card 3: Laporan RM SME */}
            <Link
              to="/rmkredit?view=reports"
              className="group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#FF7401]/40 hover:shadow-md"
            >
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#FF7401] to-amber-400" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Laporan RM SME
                  </span>
                  <strong className="mt-1.5 block text-3xl font-extrabold tracking-tight text-[#014181]">
                    {isLoading ? '—' : stats.rmkredit.toLocaleString('id-ID')}
                  </strong>
                </div>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-orange-50 text-[#FF7401] transition group-hover:bg-[#FF7401] group-hover:text-white">
                  <Icon name="trendUp" size={20} />
                </span>
              </div>
              <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-500">Porsi laporan</span>
                  <span className="font-extrabold text-[#D95D00]">{stats.rmkreditPercent}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#FF7401] to-amber-400 transition-all duration-700"
                    style={{ width: `${stats.rmkreditPercent}%` }}
                  />
                </div>
              </div>
            </Link>

            {/* Card 4: Tindak Lanjut Aktif */}
            <Link
              to="/tindak-lanjut"
              className="group relative overflow-hidden rounded-2xl border border-orange-200/80 bg-gradient-to-br from-white via-orange-50/35 to-white p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#FF7401]/50 hover:shadow-md"
            >
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#FF7401] to-emerald-500" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Tindak Lanjut Aktif
                  </span>
                  <strong className="mt-1.5 block text-3xl font-extrabold tracking-tight text-[#B34A02]">
                    {isLoading ? '—' : activeTaskCount.toLocaleString('id-ID')}
                  </strong>
                </div>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-orange-100/90 text-[#FF7401] transition group-hover:bg-[#FF7401] group-hover:text-white">
                  <Icon name="target" size={20} />
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-orange-100 pt-2.5 text-[11px]">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
                  {doneTaskCount} selesai
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-[#B34A02] group-hover:underline">
                  Kelola
                  <Icon name="chevronRight" size={13} />
                </span>
              </div>
            </Link>
          </section>

          {/* ============ ROW 2: LAPORAN TERBARU & ANTREAN TINDAK LANJUT ============ */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Laporan Terbaru Saya (7 cols) */}
            <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-sm sm:rounded-3xl lg:col-span-7">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#014181]">
                    <span className="h-4 w-1.5 rounded-full bg-[#FF7401]" />
                    Laporan Terbaru Saya
                  </h2>
                  <p className="mt-0.5 pl-3.5 text-[11px] text-slate-500">
                    5 catatan laporan terakhir yang Anda simpan
                  </p>
                </div>
                <Link
                  to="/rmft?view=reports"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#014181]/20 bg-blue-50/70 px-3 py-1.5 text-[11px] font-bold text-[#014181] transition hover:bg-[#014181] hover:text-white"
                >
                  Daftar RMFT
                  <Icon name="arrowRight" size={12} />
                </Link>
              </div>

              {isLoading ? (
                <div className="space-y-3 p-5">
                  {[1, 2, 3, 4].map((skeleton) => (
                    <div key={skeleton} className="h-14 animate-pulse rounded-xl bg-slate-100" />
                  ))}
                </div>
              ) : recentReports.length ? (
                <div className="divide-y divide-slate-100">
                  {recentReports.map((report) => {
                    const isRmft = report.form_type !== 'rmkredit';
                    const isDone = report.follow_up_status === 'done';

                    return (
                      <article
                        key={report.id}
                        className="flex flex-col gap-2 px-4 py-3.5 transition hover:bg-slate-50/80 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <span
                            className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
                              isRmft
                                ? 'bg-blue-50 text-[#014181]'
                                : 'bg-orange-50 text-[#D95D00]'
                            }`}
                          >
                            <Icon name={isRmft ? 'creditCard' : 'trendUp'} size={17} />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="truncate text-xs font-extrabold text-slate-800 sm:text-sm">
                                {report.full_name || 'Nasabah'}
                              </p>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase tracking-wide ${
                                  isRmft
                                    ? 'bg-[#014181]/10 text-[#014181]'
                                    : 'bg-orange-100 text-[#B34A02]'
                                }`}
                              >
                                {getFormTypeLabel(report.form_type)}
                              </span>
                              {report.follow_up_status && (
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[9px] font-bold ${
                                    isDone
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : 'bg-amber-50 text-amber-700'
                                  }`}
                                >
                                  {isDone ? 'Selesai' : 'Tindak Lanjut'}
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-[11px] text-slate-500">
                              {report.transaction_type || 'Kunjungan / Transaksi Nasabah'}
                              {report.customer_type ? ` · ${report.customer_type}` : ''}
                            </p>
                          </div>
                        </div>
                        <time className="shrink-0 pl-12 text-[10px] font-semibold text-slate-400 sm:pl-0">
                          {formatRelativeOrDate(report.created_at)}
                        </time>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
                    <Icon name="clipboard" size={22} />
                  </span>
                  <p className="mt-3 text-xs font-bold text-slate-600">Belum ada laporan tersimpan</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Mulai buat laporan harian RMFT atau RM SME melalui menu di atas atau sidebar.
                  </p>
                </div>
              )}
            </section>

            {/* Antrean Tindak Lanjut Saya (5 cols) */}
            <section className="overflow-hidden rounded-2xl border border-orange-200/70 bg-white/95 shadow-sm sm:rounded-3xl lg:col-span-5">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#014181]">
                    <span className="h-4 w-1.5 rounded-full bg-[#FF7401]" />
                    Antrean Tindak Lanjut
                  </h2>
                  <p className="mt-0.5 pl-3.5 text-[11px] text-slate-500">
                    Daftar follow-up aktif milik Anda
                  </p>
                </div>
                <Link
                  to="/tindak-lanjut"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-3 py-1.5 text-[11px] font-bold text-[#B34A02] transition hover:bg-[#FF7401] hover:text-white"
                >
                  Kelola
                  <Icon name="arrowRight" size={12} />
                </Link>
              </div>

              {isLoading ? (
                <div className="space-y-3 p-5">
                  {[1, 2, 3].map((skeleton) => (
                    <div key={skeleton} className="h-14 animate-pulse rounded-xl bg-slate-100" />
                  ))}
                </div>
              ) : pendingTasks.length ? (
                <div className="divide-y divide-slate-100">
                  {pendingTasks.slice(0, 5).map((task) => {
                    const isRmft = task.formType !== 'rmkredit';
                    return (
                      <div
                        key={task.id}
                        className="flex items-start justify-between gap-3 px-4 py-3.5 transition hover:bg-orange-50/35 sm:px-5"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="h-2 w-2 shrink-0 rounded-full bg-[#FF7401]" />
                            <p className="truncate text-xs font-extrabold text-slate-800">
                              {task.customerName}
                            </p>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[9px] font-extrabold uppercase ${
                                isRmft
                                  ? 'bg-[#014181]/10 text-[#014181]'
                                  : 'bg-orange-100 text-[#B34A02]'
                              }`}
                            >
                              {getFormTypeLabel(task.formType)}
                            </span>
                          </div>
                          {task.activity && (
                            <p className="mt-1 truncate pl-3.5 text-[11px] font-medium text-slate-500">
                              {task.activity}
                            </p>
                          )}
                          {task.note && (
                            <p className="mt-0.5 line-clamp-1 pl-3.5 text-[11px] italic text-slate-400">
                              &ldquo;{task.note}&rdquo;
                            </p>
                          )}
                        </div>
                        <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-semibold text-slate-500">
                          {formatJakartaDate(task.lastReportAt)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
                    <Icon name="check" size={24} />
                  </span>
                  <p className="mt-3 text-xs font-extrabold text-emerald-800">
                    Semua tindak lanjut tuntas!
                  </p>
                  <p className="mt-1 max-w-xs text-[11px] text-slate-500">
                    Tidak ada antrean tindak lanjut nasabah yang tertunda saat ini.
                  </p>
                </div>
              )}
            </section>
          </div>

          {/* ============ ROW 4: RIWAYAT AKTIVITAS SAYA ============ */}
          <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-sm sm:rounded-3xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#014181]">
                  <span className="h-4 w-1.5 rounded-full bg-[#014181]" />
                  Riwayat Aktivitas Saya
                </h2>
                <p className="mt-0.5 pl-3.5 text-[11px] text-slate-500">
                  {activities.length} aktivitas tercatat untuk akun Anda
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigateTo('activity', 'Riwayat Aktivitas Saya')}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[#014181]/20 bg-blue-50/70 px-3 py-1.5 text-[11px] font-bold text-[#014181] transition hover:bg-[#014181] hover:text-white"
              >
                Lihat Semua
                <Icon name="arrowRight" size={12} />
              </button>
            </div>

            {activities.length ? (
              <div className="divide-y divide-slate-100">
                {activities.slice(0, 5).map((activity) => (
                  <div
                    key={activity.id}
                    className="flex items-start justify-between gap-3 px-4 py-3 transition hover:bg-slate-50/80 sm:px-6"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <span
                        className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${getActivityDotColor(activity)}`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-[#014181]">
                          {activity.action}
                        </p>
                        {activity.detail && (
                          <p className="mt-0.5 truncate text-[11px] text-slate-500">
                            {activity.detail}
                          </p>
                        )}
                      </div>
                    </div>
                    <time className="shrink-0 text-[10px] font-medium text-slate-400">
                      {formatRelativeOrDate(activity.timestamp)}
                    </time>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-slate-100 text-slate-400">
                  <Icon name="activity" size={20} />
                </span>
                <p className="mt-2.5 text-xs font-bold text-slate-600">Belum ada aktivitas</p>
              </div>
            )}
          </section>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="fixed right-4 bottom-4 left-4 z-50 flex items-center gap-2.5 rounded-xl border-l-4 border-[#FF7401] bg-gradient-to-r from-[#014181] to-[#0A5AA3] px-4 py-3 text-xs font-semibold text-white shadow-2xl shadow-[#014181]/30 sm:left-auto sm:max-w-sm"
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
            setNotice('Profil berhasil diperbarui.');
            return updatedUser;
          }}
        />
      )}
    </main>
  );
}
