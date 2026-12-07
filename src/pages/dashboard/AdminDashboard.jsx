import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../../components/Navbar.jsx';
import ProfileModal from '../../components/ProfileModal.jsx';
import Icon from '../../components/Icon.jsx';
import { formatActivityTime, recordActivity } from '../auth/activityLog.js';
import { isAdminRole } from '../../config/rolesConfig.jsx';
import { supabase } from '../../config/supabaseClient.js';
import {
  fetchTasks,
  formatJakartaDate,
  TASK_STATUS,
} from '../../services/tindakLanjut.js';
import {
  getFormTypeLabel,
  isMissingOptionalColumn,
} from '../../components/reports/reportUtils.js';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTH_FULL_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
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
    month: Number(map.month) - 1, // 0-indexed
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

function getInitials(name) {
  const parts = String(name || 'RM').trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return String(name || 'RM').slice(0, 2).toUpperCase();
}

function getActivityDotColor(activity) {
  const text = `${activity.action || ''} ${activity.detail || ''}`;
  if (/\brm\s*(?:kredit|sme)\b|\brmkredit\b|\bkredit\b/i.test(text)) return 'bg-[#FF7401]';
  if (/\brmft\b|funding|transaksi/i.test(text)) return 'bg-emerald-500';
  return 'bg-[#0A5AA3]';
}

function DonutChart({ rmft, rmkredit }) {
  const total = rmft + rmkredit;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const rmftRatio = total > 0 ? rmft / total : 0;
  const rmkreditRatio = total > 0 ? rmkredit / total : 0;
  const rmftDash = circumference * rmftRatio;
  const rmkreditDash = circumference * rmkreditRatio;

  return (
    <div className="relative mx-auto flex h-40 w-40 items-center justify-center">
      <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle
          cx="70"
          cy="70"
          r={radius}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="16"
        />
        {total > 0 && (
          <>
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="#014181"
              strokeWidth="16"
              strokeDasharray={`${rmftDash} ${circumference}`}
              strokeLinecap="butt"
              className="transition-all duration-700"
            />
            <circle
              cx="70"
              cy="70"
              r={radius}
              fill="none"
              stroke="#FF7401"
              strokeWidth="16"
              strokeDasharray={`${rmkreditDash} ${circumference}`}
              strokeDashoffset={-rmftDash}
              strokeLinecap="butt"
              className="transition-all duration-700"
            />
          </>
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
          Total
        </span>
        <strong className="text-2xl font-extrabold text-[#014181] leading-tight">
          {total.toLocaleString('id-ID')}
        </strong>
        <span className="text-[10px] font-medium text-slate-400">laporan</span>
      </div>
    </div>
  );
}

export default function AdminDashboard({ user, onLogout, onUpdateUser }) {
  const userId = user?.id;
  const userRole = user?.role;
  const isAdmin = isAdminRole(userRole);

  const [showProfile, setShowProfile] = useState(false);
  const [notice, setNotice] = useState('');
  const [selectedYear, setSelectedYear] = useState(() => getJakartaDateParts().year);
  const [chartFilter, setChartFilter] = useState('all'); // 'all' | 'rmft' | 'rmkredit'
  const [yearDropdownOpen, setYearDropdownOpen] = useState(false);

  const [isLoading, setIsLoading] = useState(true);
  const [reports, setReports] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [pendingTasks, setPendingTasks] = useState([]);
  const [doneTaskCount, setDoneTaskCount] = useState(0);
  const [recentActivities, setRecentActivities] = useState([]);

  const loadDashboardData = useCallback(async () => {
    if (!isAdmin || !userId) return;
    setIsLoading(true);

    const scopedUser = { id: userId, role: userRole };

    const fetchAllReports = async () => {
      const fetchWithColumns = async (columns) => {
        const allRows = [];
        const pageSize = 1000;
        for (let offset = 0; ; offset += pageSize) {
          const { data, error } = await supabase
            .from('laporan_rm')
            .select(columns)
            .order('created_at', { ascending: false })
            .order('id', { ascending: true })
            .range(offset, offset + pageSize - 1);
          if (error) return { data: null, error };
          allRows.push(...(data || []));
          if (!data || data.length < pageSize) return { data: allRows, error: null };
        }
      };

      const fullCols = 'id, user_id, user_name, form_type, full_name, customer_type, transaction_type, follow_up_status, created_at';
      const firstTry = await fetchWithColumns(fullCols);
      if (firstTry.error && isMissingOptionalColumn(firstTry.error)) {
        const fallbackCols = 'id, user_id, user_name, form_type, full_name, customer_type, transaction_type, created_at';
        return fetchWithColumns(fallbackCols);
      }
      return firstTry;
    };

    const fetchAllProfiles = async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, name, email, role, job_title, photo_url')
        .order('name');
      return { data: data || [], error };
    };

    const fetchRecentActivityLogs = async () => {
      const { data, error } = await supabase
        .from('aktivitas_log')
        .select('id, user_id, user_name, action, detail, created_at')
        .order('created_at', { ascending: false })
        .limit(7);
      return { data: data || [], error };
    };

    try {
      const [reportsRes, profilesRes, pendingRes, doneRes, activitiesRes] = await Promise.all([
        fetchAllReports(),
        fetchAllProfiles(),
        fetchTasks(scopedUser, { status: TASK_STATUS.PENDING, limit: 200 }),
        fetchTasks(scopedUser, { status: TASK_STATUS.DONE, limit: 200 }),
        fetchRecentActivityLogs(),
      ]);

      if (reportsRes.error) {
        console.warn('Gagal memuat ringkasan laporan admin:', reportsRes.error.message);
      } else {
        setReports(reportsRes.data || []);
      }

      if (!profilesRes.error) setProfiles(profilesRes.data || []);
      if (!pendingRes.error) setPendingTasks(pendingRes.data || []);
      if (!doneRes.error) setDoneTaskCount((doneRes.data || []).length);
      if (!activitiesRes.error) setRecentActivities(activitiesRes.data || []);
    } catch (err) {
      console.warn('Gagal memuat data dashboard admin:', err);
    } finally {
      setIsLoading(false);
    }
  }, [isAdmin, userId, userRole]);

  useEffect(() => {
    let isMounted = true;
    const run = async () => {
      await Promise.resolve();
      if (isMounted) loadDashboardData();
    };
    run();
    return () => {
      isMounted = false;
    };
  }, [loadDashboardData]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(''), 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  const nowParts = useMemo(() => getJakartaDateParts(), []);

  const profileMap = useMemo(() => {
    const map = new Map();
    profiles.forEach((p) => map.set(p.id, p));
    return map;
  }, [profiles]);

  // Statistik utama & grafik bulanan
  const analytics = useMemo(() => {
    let rmft = 0;
    let rmkredit = 0;
    let todayCount = 0;
    let thisMonthCount = 0;
    let prevMonthCount = 0;

    const prevMonthYear = nowParts.month === 0 ? nowParts.year - 1 : nowParts.year;
    const prevMonthIndex = nowParts.month === 0 ? 11 : nowParts.month - 1;

    const yearly = {};
    const rmMap = new Map();

    reports.forEach((report) => {
      const isRmft = report.form_type !== 'rmkredit';
      if (isRmft) rmft += 1;
      else rmkredit += 1;

      const parsed = new Date(report.created_at);
      if (!Number.isNaN(parsed.getTime())) {
        const parts = getJakartaDateParts(parsed);
        if (parts.dateKey === nowParts.dateKey) todayCount += 1;
        if (parts.year === nowParts.year && parts.month === nowParts.month) thisMonthCount += 1;
        if (parts.year === prevMonthYear && parts.month === prevMonthIndex) prevMonthCount += 1;

        if (!yearly[parts.year]) {
          yearly[parts.year] = Array.from({ length: 12 }, () => ({ rmft: 0, rmkredit: 0, total: 0 }));
        }
        yearly[parts.year][parts.month].total += 1;
        if (isRmft) yearly[parts.year][parts.month].rmft += 1;
        else yearly[parts.year][parts.month].rmkredit += 1;
      }

      const key = report.user_id || report.user_name || 'unknown';
      const profile = report.user_id ? profileMap.get(report.user_id) : null;
      const existing = rmMap.get(key) || {
        key,
        name: profile?.name || report.user_name || 'Relationship Manager',
        jobTitle: profile?.job_title || 'Relationship Manager',
        photo: profile?.photo_url || '',
        rmft: 0,
        rmkredit: 0,
        total: 0,
      };
      existing.total += 1;
      if (isRmft) existing.rmft += 1;
      else existing.rmkredit += 1;
      rmMap.set(key, existing);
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

    const leaderboard = [...rmMap.values()]
      .sort((a, b) => b.total - a.total)
      .slice(0, 5);

    return {
      total,
      rmft,
      rmkredit,
      rmftPercent,
      rmkreditPercent,
      todayCount,
      thisMonthCount,
      prevMonthCount,
      monthGrowthPercent,
      yearly,
      leaderboard,
    };
  }, [reports, nowParts, profileMap]);

  const availableYears = useMemo(() => {
    const yearSet = new Set([nowParts.year, ...Object.keys(analytics.yearly).map(Number)]);
    return [...yearSet].sort((a, b) => b - a);
  }, [analytics.yearly, nowParts.year]);

  const currentYearMonthly = useMemo(() => (
    analytics.yearly[selectedYear]
    || Array.from({ length: 12 }, () => ({ rmft: 0, rmkredit: 0, total: 0 }))
  ), [analytics.yearly, selectedYear]);

  const chartSeriesSummary = useMemo(() => {
    const values = currentYearMonthly.map((item) => (
      chartFilter === 'rmft'
        ? item.rmft
        : chartFilter === 'rmkredit'
          ? item.rmkredit
          : item.total
    ));
    const total = values.reduce((sum, val) => sum + val, 0);
    const maxVal = Math.max(0, ...values);
    const peakIndex = maxVal > 0 ? values.indexOf(maxVal) : -1;
    const activeMonths = values.filter((val) => val > 0).length;
    const avg = activeMonths > 0 ? (total / activeMonths).toFixed(1) : '0';
    return {
      values,
      total,
      maxVal,
      scaleMax: Math.max(4, Math.ceil(maxVal / 2) * 2),
      peakLabel: peakIndex >= 0 ? `${MONTH_LABELS[peakIndex]} (${maxVal})` : '-',
      avg,
    };
  }, [currentYearMonthly, chartFilter]);

  const employeeCount = useMemo(
    () => profiles.filter((p) => !isAdminRole(p.role)).length,
    [profiles],
  );
  const adminCount = Math.max(0, profiles.length - employeeCount);

  const activeTaskCount = pendingTasks.length;
  const totalTaskCount = activeTaskCount + doneTaskCount;
  const completionRate = totalTaskCount > 0
    ? Math.round((doneTaskCount / totalTaskCount) * 100)
    : 100;

  const recentReports = useMemo(() => reports.slice(0, 5), [reports]);
  const topRmMax = analytics.leaderboard[0]?.total || 1;
  const firstName = String(user?.name || 'Admin').trim().split(/\s+/)[0];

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
          <section
            id="admin-overview"
            className="relative overflow-hidden rounded-2xl border border-blue-900/30 bg-gradient-to-br from-[#014181] via-[#002D5B] to-[#001A38] p-5 text-white shadow-xl shadow-blue-950/15 sm:rounded-3xl sm:p-7"
          >
            {/* Dekorasi cahaya halus */}
            <div className="pointer-events-none absolute -right-14 -top-20 h-64 w-64 rounded-full bg-[#FF7401]/25 blur-3xl" aria-hidden="true" />
            <div className="pointer-events-none absolute -bottom-24 left-1/3 h-56 w-56 rounded-full bg-sky-400/15 blur-3xl" aria-hidden="true" />
            <div
              className="pointer-events-none absolute inset-0 opacity-[0.07]"
              style={{
                backgroundImage:
                  'radial-gradient(circle at 1px 1px, #ffffff 1px, transparent 0)',
                backgroundSize: '22px 22px',
              }}
              aria-hidden="true"
            />

            <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-orange-300 backdrop-blur-sm">
                    <span className="h-2 w-2 rounded-full bg-[#FF7401] shadow-[0_0_8px_#FF7401]" />
                    Pusat Kendali Administrator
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
                  Pantau performa laporan harian RMFT &amp; RM SME, antrean tindak lanjut nasabah, serta aktivitas tim BRI KCP Iskandar secara terpusat.
                </p>

                {/* Tombol Aksi Cepat */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Link
                    to="/rmft?view=reports&scope=all"
                    onClick={() => recordActivity(user, 'Membuka menu', 'Membuka Semua Laporan dari Dashboard Admin')}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF7401] px-3.5 py-2 text-xs font-bold text-white shadow-md shadow-orange-950/30 transition hover:bg-[#E86600] active:scale-95"
                  >
                    <Icon name="clipboard" size={14} />
                    Semua Laporan
                  </Link>
                  <Link
                    to="/tindak-lanjut"
                    onClick={() => recordActivity(user, 'Membuka menu', 'Membuka Tindak Lanjut dari Dashboard Admin')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3.5 py-2 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/20 active:scale-95"
                  >
                    <Icon name="target" size={14} />
                    Tindak Lanjut
                    {activeTaskCount > 0 && (
                      <span className="rounded-full bg-[#FF7401] px-1.5 py-0.2 text-[10px] font-extrabold">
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
                    {isLoading ? '—' : analytics.todayCount}
                  </strong>
                  <span className="text-[10px] text-orange-300">laporan</span>
                </div>
                <div className="rounded-2xl border border-white/15 bg-white/10 p-3 text-center backdrop-blur-md">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-blue-200">
                    Bulan Ini
                  </span>
                  <strong className="mt-1 block text-xl font-extrabold text-white sm:text-2xl">
                    {isLoading ? '—' : analytics.thisMonthCount}
                  </strong>
                  <span className="text-[10px] text-sky-200">tercatat</span>
                </div>
                <div className="rounded-2xl border border-white/15 bg-white/10 p-3 text-center backdrop-blur-md">
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-blue-200">
                    Pegawai
                  </span>
                  <strong className="mt-1 block text-xl font-extrabold text-white sm:text-2xl">
                    {isLoading ? '—' : employeeCount}
                  </strong>
                  <span className="text-[10px] text-emerald-300">RM aktif</span>
                </div>
              </div>
            </div>
          </section>

          {/* ============ 4 KPI CARDS ============ */}
          <section aria-label="Ringkasan metrik utama" className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
            {/* Card 1: Total Laporan */}
            <Link
              to="/rmft?view=reports&scope=all"
              className="group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#014181]/30 hover:shadow-md"
            >
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#014181] to-[#0A5AA3]" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Total Laporan
                  </span>
                  <strong className="mt-1.5 block text-3xl font-extrabold tracking-tight text-[#014181]">
                    {isLoading ? '—' : analytics.total.toLocaleString('id-ID')}
                  </strong>
                </div>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#014181]/10 text-[#014181] transition group-hover:bg-[#014181] group-hover:text-white">
                  <Icon name="clipboard" size={20} />
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-2.5 text-[11px]">
                <span className="font-semibold text-slate-500">
                  Bulan ini: <strong className="text-[#014181]">{analytics.thisMonthCount}</strong>
                </span>
                {analytics.monthGrowthPercent !== null ? (
                  <span
                    className={`inline-flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                      analytics.monthGrowthPercent >= 0
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-600'
                    }`}
                  >
                    {analytics.monthGrowthPercent >= 0 ? '+' : ''}
                    {analytics.monthGrowthPercent}% bln lalu
                  </span>
                ) : (
                  <span className="text-[10px] font-semibold text-slate-400">Semua periode</span>
                )}
              </div>
            </Link>

            {/* Card 2: Laporan RMFT */}
            <Link
              to="/rmft?view=reports&scope=all"
              className="group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-sky-500/35 hover:shadow-md"
            >
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#0A5AA3] to-sky-400" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Laporan RMFT
                  </span>
                  <strong className="mt-1.5 block text-3xl font-extrabold tracking-tight text-[#014181]">
                    {isLoading ? '—' : analytics.rmft.toLocaleString('id-ID')}
                  </strong>
                </div>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sky-50 text-[#0A5AA3] transition group-hover:bg-[#0A5AA3] group-hover:text-white">
                  <Icon name="creditCard" size={20} />
                </span>
              </div>
              <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-500">Porsi layanan</span>
                  <span className="font-extrabold text-[#0A5AA3]">{analytics.rmftPercent}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#014181] to-sky-400 transition-all duration-700"
                    style={{ width: `${analytics.rmftPercent}%` }}
                  />
                </div>
              </div>
            </Link>

            {/* Card 3: Laporan RM SME */}
            <Link
              to="/rmkredit?view=reports&scope=all"
              className="group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-[#FF7401]/40 hover:shadow-md"
            >
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#FF7401] to-amber-400" />
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Laporan RM SME
                  </span>
                  <strong className="mt-1.5 block text-3xl font-extrabold tracking-tight text-[#014181]">
                    {isLoading ? '—' : analytics.rmkredit.toLocaleString('id-ID')}
                  </strong>
                </div>
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-orange-50 text-[#FF7401] transition group-hover:bg-[#FF7401] group-hover:text-white">
                  <Icon name="chart" size={20} />
                </span>
              </div>
              <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-slate-500">Porsi layanan</span>
                  <span className="font-extrabold text-[#D95D00]">{analytics.rmkreditPercent}%</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#FF7401] to-amber-400 transition-all duration-700"
                    style={{ width: `${analytics.rmkreditPercent}%` }}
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
                  {completionRate}% tuntas
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-[#B34A02] group-hover:underline">
                  Pantau
                  <Icon name="chevronRight" size={13} />
                </span>
              </div>
            </Link>
          </section>

          {/* ============ ROW 2: ANALYTICS BENTO GRID ============ */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Grafik Laporan Bulanan (8 cols) */}
            <section
              id="admin-chart"
              className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:rounded-3xl sm:p-6 lg:col-span-8"
            >
              <div className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-[#014181] via-[#0A5AA3] to-[#FF7401]" />

              <div>
                {/* Header Grafik */}
                <div className="flex flex-col gap-3 border-b border-slate-100 pb-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#014181] sm:text-base">
                      <span className="h-4 w-1.5 rounded-full bg-[#FF7401]" />
                      Tren Laporan Bulanan
                    </h2>
                    <p className="mt-0.5 pl-3.5 text-[11px] text-slate-500">
                      Perbandingan aktivitas pelaporan RMFT &amp; RM SME sepanjang tahun {selectedYear}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {/* Filter Layanan */}
                    <div
                      className="inline-flex rounded-xl border border-slate-200/90 bg-slate-50 p-0.5 text-[11px] font-bold"
                      role="group"
                      aria-label="Filter jenis laporan"
                    >
                      {[
                        { value: 'all', label: 'Semua' },
                        { value: 'rmft', label: 'RMFT' },
                        { value: 'rmkredit', label: 'RM SME' },
                      ].map((tab) => (
                        <button
                          key={tab.value}
                          type="button"
                          onClick={() => setChartFilter(tab.value)}
                          className={`cursor-pointer rounded-lg px-2.5 py-1 transition ${
                            chartFilter === tab.value
                              ? 'bg-[#014181] text-white shadow-xs'
                              : 'text-slate-600 hover:text-[#014181]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    {/* Pilih Tahun */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setYearDropdownOpen((open) => !open)}
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-bold text-[#014181] shadow-xs transition hover:bg-[#014181] hover:text-white active:scale-95"
                        aria-haspopup="true"
                        aria-expanded={yearDropdownOpen}
                      >
                        <span>{selectedYear}</span>
                        <svg
                          className={`h-3.5 w-3.5 transition-transform duration-200 ${yearDropdownOpen ? 'rotate-180' : ''}`}
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
                        </svg>
                      </button>

                      {yearDropdownOpen && (
                        <div className="absolute right-0 z-30 mt-1.5 w-28 rounded-xl border border-slate-100 bg-white/95 py-1 shadow-xl backdrop-blur-xl">
                          {availableYears.map((yr) => (
                            <button
                              key={yr}
                              type="button"
                              onClick={() => {
                                setSelectedYear(yr);
                                setYearDropdownOpen(false);
                                setNotice(`Menampilkan data tahun ${yr}`);
                              }}
                              className={`flex w-full cursor-pointer items-center justify-between px-3 py-1.5 text-left text-xs font-bold transition-colors ${
                                selectedYear === yr
                                  ? 'bg-[#014181]/10 text-[#014181]'
                                  : 'text-slate-600 hover:bg-slate-50 hover:text-[#014181]'
                              }`}
                            >
                              <span>{yr}</span>
                              {selectedYear === yr && (
                                <span className="h-1.5 w-1.5 rounded-full bg-[#FF7401]" />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Mini Summary Bar + Legend */}
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50/90 px-3.5 py-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Total {selectedYear}
                      </span>
                      <p className="font-extrabold text-[#014181]">
                        {chartSeriesSummary.total.toLocaleString('id-ID')} laporan
                      </p>
                    </div>
                    <div className="h-6 w-px bg-slate-200" aria-hidden="true" />
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Bulan Tertinggi
                      </span>
                      <p className="font-extrabold text-[#014181]">{chartSeriesSummary.peakLabel}</p>
                    </div>
                    <div className="h-6 w-px bg-slate-200" aria-hidden="true" />
                    <div>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Rata-rata / Bln
                      </span>
                      <p className="font-extrabold text-[#014181]">{chartSeriesSummary.avg}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] font-semibold text-slate-600">
                    {(chartFilter === 'all' || chartFilter === 'rmft') && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-xs bg-[#014181]" />
                        RMFT
                      </span>
                    )}
                    {(chartFilter === 'all' || chartFilter === 'rmkredit') && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-xs bg-[#FF7401]" />
                        RM SME
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Area Grafik Batang */}
              <div className="relative mt-6">
                {/* Gridlines Horizontal */}
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 bottom-7 flex flex-col justify-between"
                  aria-hidden="true"
                >
                  {[chartSeriesSummary.scaleMax, Math.round(chartSeriesSummary.scaleMax / 2), 0].map((tick, idx) => (
                    <div key={`${tick}-${idx}`} className="flex items-center gap-2">
                      <span className="w-6 text-right text-[10px] font-semibold text-slate-400">
                        {tick}
                      </span>
                      <span className="flex-1 border-t border-dashed border-slate-200/80" />
                    </div>
                  ))}
                </div>

                {/* Batang Bulanan */}
                <div className="relative ml-8 flex h-44 items-stretch justify-between gap-1.5 pt-2 sm:h-52 sm:gap-2.5">
                  {currentYearMonthly.map((monthData, index) => {
                    const value = chartSeriesSummary.values[index];
                    const isCurrentMonth = selectedYear === nowParts.year && index === nowParts.month;
                    const totalPct = value > 0
                      ? Math.max(8, (value / chartSeriesSummary.scaleMax) * 100)
                      : 0;
                    const barHeightPx = value > 0
                      ? Math.max(10, Math.round((totalPct / 100) * 148))
                      : 4;
                    const rmftShare = value > 0 && chartFilter === 'all'
                      ? (monthData.rmft / value) * 100
                      : chartFilter === 'rmft'
                        ? 100
                        : 0;
                    const rmkreditShare = value > 0 && chartFilter === 'all'
                      ? (monthData.rmkredit / value) * 100
                      : chartFilter === 'rmkredit'
                        ? 100
                        : 0;

                    return (
                      <div
                        key={`${selectedYear}-${index}`}
                        className="group relative flex h-full flex-1 flex-col items-center justify-end"
                      >
                        {/* Label angka kecil di atas batang */}
                        {value > 0 && (
                          <span className="mb-1 hidden text-[10px] font-bold text-slate-500 transition group-hover:text-[#014181] sm:block">
                            {value}
                          </span>
                        )}

                        {/* Batang Stacked */}
                        <div
                          className={`relative flex w-full max-w-9 shrink-0 cursor-pointer flex-col-reverse overflow-hidden rounded-t-lg transition-all duration-500 ${
                            value === 0 ? 'bg-slate-200/70' : 'shadow-xs group-hover:brightness-110'
                          }`}
                          style={{ height: `${barHeightPx}px` }}
                        >
                          {rmftShare > 0 && (
                            <div
                              className="w-full bg-gradient-to-t from-[#014181] to-[#1268B3] transition-all duration-500"
                              style={{ height: `${rmftShare}%` }}
                            />
                          )}
                          {rmkreditShare > 0 && (
                            <div
                              className="w-full bg-gradient-to-t from-[#FF7401] to-[#FFA048] transition-all duration-500"
                              style={{ height: `${rmkreditShare}%` }}
                            />
                          )}
                        </div>

                        {/* Tooltip Interaktif */}
                        <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 w-36 -translate-x-1/2 rounded-xl bg-[#001D3D] p-2.5 text-[10px] text-white opacity-0 shadow-xl transition-all duration-150 group-hover:-translate-y-0.5 group-hover:opacity-100">
                          <p className="font-extrabold text-orange-300">
                            {MONTH_FULL_NAMES[index]} {selectedYear}
                          </p>
                          <div className="mt-1 space-y-0.5 text-blue-100">
                            <p className="flex justify-between">
                              <span>RMFT</span>
                              <strong className="text-white">{monthData.rmft}</strong>
                            </p>
                            <p className="flex justify-between">
                              <span>RM SME</span>
                              <strong className="text-white">{monthData.rmkredit}</strong>
                            </p>
                            <p className="mt-1 flex justify-between border-t border-white/15 pt-1 font-bold text-white">
                              <span>Total</span>
                              <span>{monthData.total}</span>
                            </p>
                          </div>
                        </div>

                        {/* Label Bulan */}
                        <span
                          className={`mt-2 text-[10px] font-bold sm:text-[11px] ${
                            isCurrentMonth
                              ? 'rounded-md bg-[#014181]/10 px-1.5 py-0.5 text-[#014181]'
                              : 'text-slate-400'
                          }`}
                        >
                          {MONTH_LABELS[index]}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* Ringkasan Proporsi Layanan & Tim (4 cols) */}
            <section className="flex flex-col justify-between space-y-5 rounded-2xl border border-slate-200/90 bg-white/95 p-4 shadow-sm sm:rounded-3xl sm:p-6 lg:col-span-4">
              <div>
                <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#014181] sm:text-base">
                  <span className="h-4 w-1.5 rounded-full bg-[#014181]" />
                  Proporsi Layanan
                </h2>
                <p className="mt-0.5 pl-3.5 text-[11px] text-slate-500">
                  Distribusi laporan berdasarkan segmen RM
                </p>

                <div className="mt-4">
                  <DonutChart rmft={analytics.rmft} rmkredit={analytics.rmkredit} />
                </div>

                <div className="mt-4 grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-2.5">
                    <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-[#014181]">
                      <span className="h-2 w-2 rounded-full bg-[#014181]" />
                      RMFT
                    </span>
                    <div className="mt-1 flex items-baseline justify-between">
                      <strong className="text-lg font-extrabold text-[#014181]">
                        {analytics.rmft}
                      </strong>
                      <span className="text-[11px] font-bold text-[#0A5AA3]">
                        {analytics.rmftPercent}%
                      </span>
                    </div>
                  </div>

                  <div className="rounded-xl border border-orange-100 bg-orange-50/70 p-2.5">
                    <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-[#B34A02]">
                      <span className="h-2 w-2 rounded-full bg-[#FF7401]" />
                      RM SME
                    </span>
                    <div className="mt-1 flex items-baseline justify-between">
                      <strong className="text-lg font-extrabold text-[#B34A02]">
                        {analytics.rmkredit}
                      </strong>
                      <span className="text-[11px] font-bold text-[#FF7401]">
                        {analytics.rmkreditPercent}%
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Progres Tindak Lanjut & Ringkasan Akun */}
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <div>
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700">Penyelesaian Tindak Lanjut</span>
                    <span className="font-extrabold text-emerald-700">{completionRate}%</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-orange-100">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-teal-400 transition-all duration-700"
                      style={{ width: `${completionRate}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex justify-between text-[10px] font-semibold text-slate-500">
                    <span>{doneTaskCount} selesai</span>
                    <span>{activeTaskCount} perlu ditindaklanjuti</span>
                  </div>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#014181]/10 text-[#014181]">
                      <Icon name="users" size={16} />
                    </span>
                    <div>
                      <p className="text-xs font-extrabold text-[#014181]">
                        {profiles.length} Akun Terdaftar
                      </p>
                      <p className="text-[10px] font-medium text-slate-500">
                        {employeeCount} Pegawai · {adminCount} Admin
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/employees"
                    className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-[#014181] shadow-xs ring-1 ring-slate-200 transition hover:bg-[#014181] hover:text-white"
                  >
                    Kelola
                  </Link>
                </div>
              </div>
            </section>
          </div>

          {/* ============ ROW 3: LAPORAN TERBARU & TOP RM LEADERBOARD ============ */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Laporan Terbaru Masuk (7 cols) */}
            <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-sm sm:rounded-3xl lg:col-span-7">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#014181]">
                    <span className="h-4 w-1.5 rounded-full bg-[#FF7401]" />
                    Laporan Terbaru Masuk
                  </h2>
                  <p className="mt-0.5 pl-3.5 text-[11px] text-slate-500">
                    5 catatan kunjungan &amp; transaksi terakhir dari seluruh RM
                  </p>
                </div>
                <Link
                  to="/rmft?view=reports&scope=all"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#014181]/20 bg-blue-50/70 px-3 py-1.5 text-[11px] font-bold text-[#014181] transition hover:bg-[#014181] hover:text-white"
                >
                  Lihat Semua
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
                    const rmProfile = report.user_id ? profileMap.get(report.user_id) : null;
                    const rmName = rmProfile?.name || report.user_name || 'Relationship Manager';

                    return (
                      <article
                        key={report.id}
                        className="flex flex-col gap-2 px-4 py-3.5 transition hover:bg-slate-50/80 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                      >
                        <div className="flex min-w-0 items-start gap-3">
                          <span
                            className={`mt-0.5 grid h-9 w-9 shrink-0 place-items-center rounded-xl text-xs font-extrabold ${
                              isRmft
                                ? 'bg-blue-50 text-[#014181]'
                                : 'bg-orange-50 text-[#D95D00]'
                            }`}
                          >
                            <Icon name={isRmft ? 'creditCard' : 'chart'} size={17} />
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
                              <span className="font-semibold text-slate-700">{rmName}</span>
                              {report.transaction_type ? ` · ${report.transaction_type}` : ''}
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
                  <p className="mt-3 text-xs font-bold text-slate-600">Belum ada laporan tercatat</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Laporan harian yang dikirim oleh RM akan langsung tampil di sini.
                  </p>
                </div>
              )}
            </section>

            {/* Kontribusi RM Terbaik / Leaderboard (5 cols) */}
            <section className="flex flex-col justify-between overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-sm sm:rounded-3xl lg:col-span-5">
              <div>
                <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-5">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#014181]">
                      <span className="h-4 w-1.5 rounded-full bg-[#0A5AA3]" />
                      Kontribusi RM Teraktif
                    </h2>
                    <p className="mt-0.5 pl-3.5 text-[11px] text-slate-500">
                      Peringkat pegawai berdasarkan jumlah laporan
                    </p>
                  </div>
                  <span className="grid h-8 w-8 place-items-center rounded-xl bg-amber-50 text-amber-600">
                    <Icon name="award" size={17} />
                  </span>
                </div>

                {isLoading ? (
                  <div className="space-y-3 p-5">
                    {[1, 2, 3, 4].map((skeleton) => (
                      <div key={skeleton} className="h-12 animate-pulse rounded-xl bg-slate-100" />
                    ))}
                  </div>
                ) : analytics.leaderboard.length ? (
                  <div className="space-y-3.5 p-4 sm:p-5">
                    {analytics.leaderboard.map((rm, index) => {
                      const barPct = Math.max(10, Math.round((rm.total / topRmMax) * 100));
                      const rankStyles = index === 0
                        ? 'bg-amber-400 text-amber-950 shadow-xs'
                        : index === 1
                          ? 'bg-slate-200 text-slate-700'
                          : index === 2
                            ? 'bg-orange-200 text-orange-900'
                            : 'bg-blue-50 text-[#014181]';

                      return (
                        <div key={rm.key} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span
                                className={`grid h-6 w-6 shrink-0 place-items-center rounded-lg text-[10px] font-extrabold ${rankStyles}`}
                              >
                                {index + 1}
                              </span>
                              <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-[#014181]/10 text-[11px] font-extrabold text-[#014181]">
                                {rm.photo ? (
                                  <img src={rm.photo} alt={rm.name} className="h-full w-full object-cover" />
                                ) : (
                                  getInitials(rm.name)
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="truncate text-xs font-bold text-slate-800">{rm.name}</p>
                                <p className="truncate text-[10px] text-slate-400">
                                  {rm.rmft} RMFT · {rm.rmkredit} RM SME
                                </p>
                              </div>
                            </div>
                            <span className="shrink-0 rounded-lg bg-slate-100 px-2 py-0.5 text-xs font-extrabold text-[#014181]">
                              {rm.total}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full transition-all duration-700 ${
                                index === 0
                                  ? 'bg-gradient-to-r from-[#FF7401] to-amber-400'
                                  : 'bg-gradient-to-r from-[#014181] to-sky-400'
                              }`}
                              style={{ width: `${barPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                    <span className="grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
                      <Icon name="award" size={22} />
                    </span>
                    <p className="mt-3 text-xs font-bold text-slate-600">Belum ada data kontribusi</p>
                    <p className="mt-1 text-[11px] text-slate-400">
                      Peringkat RM akan muncul otomatis setelah laporan tercatat.
                    </p>
                  </div>
                )}
              </div>

              <div className="border-t border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5">
                <Link
                  to="/employees"
                  className="flex items-center justify-between text-xs font-bold text-[#014181] transition hover:text-[#FF7401]"
                >
                  <span>Lihat seluruh akun pegawai</span>
                  <Icon name="arrowRight" size={14} />
                </Link>
              </div>
            </section>
          </div>

          {/* ============ ROW 4: ANTREAN TINDAK LANJUT & AKTIVITAS PENGGUNA ============ */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Antrean Tindak Lanjut Aktif (6 cols) */}
            <section className="overflow-hidden rounded-2xl border border-orange-200/70 bg-white/95 shadow-sm sm:rounded-3xl lg:col-span-6">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#014181]">
                    <span className="h-4 w-1.5 rounded-full bg-[#FF7401]" />
                    Antrean Tindak Lanjut Aktif
                  </h2>
                  <p className="mt-0.5 pl-3.5 text-[11px] text-slate-500">
                    Pekerjaan nasabah yang masih memerlukan perhatian RM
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
                        className="flex items-start justify-between gap-3 px-4 py-3.5 transition hover:bg-orange-50/35 sm:px-6"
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
                          <p className="mt-1 truncate pl-3.5 text-[11px] font-medium text-slate-500">
                            RM: <span className="font-semibold text-slate-700">{task.userName}</span>
                            {task.activity ? ` · ${task.activity}` : ''}
                          </p>
                          {task.note && (
                            <p className="mt-1 line-clamp-1 pl-3.5 text-[11px] italic text-slate-400">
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

            {/* Aktivitas Pengguna Terbaru (6 cols) */}
            <section className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white/95 shadow-sm sm:rounded-3xl lg:col-span-6">
              <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:px-6">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-extrabold text-[#014181]">
                    <span className="h-4 w-1.5 rounded-full bg-[#014181]" />
                    Aktivitas Pengguna Terbaru
                  </h2>
                  <p className="mt-0.5 pl-3.5 text-[11px] text-slate-500">
                    Log aktivitas terkini dari Admin dan Pegawai
                  </p>
                </div>
                <Link
                  to="/activity"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#014181]/20 bg-blue-50/70 px-3 py-1.5 text-[11px] font-bold text-[#014181] transition hover:bg-[#014181] hover:text-white"
                >
                  Riwayat
                  <Icon name="arrowRight" size={12} />
                </Link>
              </div>

              {isLoading ? (
                <div className="space-y-3 p-5">
                  {[1, 2, 3, 4].map((skeleton) => (
                    <div key={skeleton} className="h-12 animate-pulse rounded-xl bg-slate-100" />
                  ))}
                </div>
              ) : recentActivities.length ? (
                <div className="divide-y divide-slate-100">
                  {recentActivities.slice(0, 6).map((activity) => (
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
                            {activity.action || 'Aktivitas'}
                            <span className="ml-1.5 font-semibold text-slate-500">
                              · {activity.user_name || 'Pengguna'}
                            </span>
                          </p>
                          {activity.detail && (
                            <p className="mt-0.5 truncate text-[11px] text-slate-500">
                              {activity.detail}
                            </p>
                          )}
                        </div>
                      </div>
                      <time className="shrink-0 text-[10px] font-medium text-slate-400">
                        {formatRelativeOrDate(activity.created_at)}
                      </time>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
                  <span className="grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
                    <Icon name="activity" size={22} />
                  </span>
                  <p className="mt-3 text-xs font-bold text-slate-600">Belum ada aktivitas tercatat</p>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Jejak aktivitas pengguna akan muncul secara otomatis di sini.
                  </p>
                </div>
              )}
            </section>
          </div>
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
