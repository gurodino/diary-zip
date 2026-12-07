import React, { useState, useEffect, useCallback, useMemo } from 'react';

interface SummaryData {
  title: string;
  one_line_summary: string;
  three_line_summary: string[];
  ai_emoji: string;
  ai_score: number;
  ai_comment: string;
  gratitude: string | null;
  reflection: string | null;
  reminders: string[];
  tags?: string[];
  source?: 'ai' | 'fallback' | 'quota_limit';
}

interface CalendarEntry {
  id: number;
  date_key: string;
  is_locked: boolean;
  ai_emoji: string;
  ai_score: number | null;
}

interface SearchEntry {
  id: number;
  date_key: string;
  time_label: string;
  is_locked: boolean;
  ai_emoji: string;
  ai_score: number | null;
  user_emoji: string;
  title: string;
  tags: string[];
}

interface DiaryDetail {
  id: number;
  date_key: string;
  time_label: string;
  content: string;
  user_emoji: string;
  user_score: number;
  is_locked: boolean;
  ai_emoji: string;
  ai_score: number;
  ai_result: SummaryData | null;
}

interface DailyTrendPoint {
  date_key: string;
  day: number;
  user_score: number;
  ai_score: number;
  emoji: string;
}

interface InsightData {
  averageScore: number;
  averageUserScore: number;
  topEmoji: string;
  totalDiaries: number;
  lockedDiaries?: number;
  emojiCounts: { emoji: string; count: number }[];
  dailyTrend?: DailyTrendPoint[];
}

interface WeeklyDaySummary {
  id: number;
  date_key: string;
  time_label: string;
  is_locked: boolean;
  is_masked: boolean;
  ai_emoji: string;
  ai_score: number | null;
  user_score: number | null;
  title: string;
  one_line_summary: string;
  three_line_summary: string[];
  tags: string[];
}

interface WeeklyData {
  offset: number;
  startDate: string;
  endDate: string;
  totalDiaries: number;
  lockedCount: number;
  activeDays: number;
  averageAiScore: number;
  averageUserScore: number;
  topEmoji: string;
  headline: string;
  topTags: { tag: string; count: number }[];
  gratitudes: { id: number; date_key: string; text: string }[];
  reflections: { id: number; date_key: string; text: string }[];
  days: WeeklyDaySummary[];
}

interface UserSettings {
  has_secondary_password?: boolean;
  require_on_login?: boolean;
  require_on_diary?: boolean;
}

interface StreakData {
  streak: number;
  wrote_today: boolean;
  longest_streak: number;
  streak_freezes: number;
  freeze_used_yesterday?: boolean;
}

interface TodoItem {
  id: number;
  diary_id: number | null;
  task_text: string;
  is_completed: boolean;
  date_key: string;
  is_locked_source?: boolean;
  is_masked?: boolean;
}

type Tab = 'write' | 'calendar' | 'checklist' | 'insight' | 'settings';
type ThemeMode = 'system' | 'light' | 'dark';
type TargetDateMode = 'today' | 'yesterday';
type InsightMode = 'weekly' | 'monthly';

class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const API_BASE = 'https://diary-zip-api.onrender.com';
const EMOJI_LIST = ['😆', '😃', '😐', '😢', '😡', '😱'];
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const DRAFT_KEY = 'diary_draft';
const CHECKLIST_KEY = 'diary_checklist_status';
const MAX_LENGTH = 5000;

const NAV_TABS: { id: Tab; icon: string; label: string; pcLabel: string; desc: string }[] = [
  { id: 'write', icon: '✍️', label: '작성', pcLabel: '일기 작성', desc: '하루의 감정과 생각을 자유롭게 적고 AI로 압축해보세요.' },
  { id: 'calendar', icon: '📅', label: '달력', pcLabel: '달력 · 검색', desc: '날짜별 감정 흐름을 달력으로 보고 키워드·태그로 검색하세요.' },
  { id: 'checklist', icon: '✅', label: '할 일', pcLabel: '통합 할 일', desc: '일기에서 추출된 할 일과 직접 등록한 할 일을 한곳에서 관리합니다.' },
  { id: 'insight', icon: '📊', label: '통계', pcLabel: '주간 · 월간 통계', desc: '7일 압축 리포트(Weekly.zip)와 월간 점수 추이를 확인하세요.' },
  { id: 'settings', icon: '⚙️', label: '설정', pcLabel: '화면 · 보안 설정', desc: '라이트·다크 테마와 2차 비밀번호 잠금을 설정합니다.' }
];

const pad = (n: number) => String(n).padStart(2, '0');
const formatDateKey = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return `${y}년 ${m}월 ${d}일 (${WEEKDAYS[new Date(y, m - 1, d).getDay()]})`;
};
const formatShortMd = (key: string) => {
  const [, m, d] = key.split('-').map(Number);
  return `${m}/${d}`;
};
const getKstClock = () => {
  const kst = new Date(Date.now() + 9 * 3600 * 1000);
  const today = `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(kst.getUTCDate())}`;
  const yest = new Date(kst.getTime() - 86400 * 1000);
  const yesterday = `${yest.getUTCFullYear()}-${pad(yest.getUTCMonth() + 1)}-${pad(yest.getUTCDate())}`;
  return { today, yesterday, hour: kst.getUTCHours() };
};

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : '알 수 없는 오류가 발생했습니다.');
const sanitizeSettings = (raw: unknown): UserSettings => {
  const s = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  return {
    has_secondary_password: Boolean(s.has_secondary_password),
    require_on_login: Boolean(s.require_on_login),
    require_on_diary: Boolean(s.require_on_diary)
  };
};
const readToken = (): string | null => {
  const token = localStorage.getItem('token');
  if (token && token.split('.').length === 3) return token;
  localStorage.removeItem('token');
  localStorage.removeItem('settings');
  return null;
};
const readSettings = (): UserSettings => {
  try {
    return sanitizeSettings(JSON.parse(localStorage.getItem('settings') || '{}'));
  } catch {
    return {};
  }
};
const unlockHeaders = (token: string | null): Record<string, string> => (token ? { 'X-Unlock-Token': token } : {});

async function requestApi(
  token: string | null,
  path: string,
  init: RequestInit = {},
  extraHeaders: Record<string, string> = {}
) {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...extraHeaders };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_BASE}${path}`, { ...init, credentials: 'include', headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || data.message || '요청 처리 중 오류가 발생했습니다.', res.status, data.code);
  }
  return data;
}

const colors = {
  bg: 'var(--bg)',
  card: 'var(--card)',
  primary: 'var(--primary)',
  primarySoft: 'var(--primary-soft)',
  primaryDisabled: 'var(--primary-disabled)',
  textMain: 'var(--text)',
  textBody: 'var(--text-body)',
  textSub: 'var(--text-sub)',
  inputBg: 'var(--input-bg)',
  border: 'var(--border)',
  danger: 'var(--danger)'
};

const cardStyle: React.CSSProperties = {
  backgroundColor: colors.card,
  borderRadius: '24px',
  padding: '24px',
  marginBottom: '16px',
  boxShadow: 'var(--shadow)'
};
const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: '16px',
  borderRadius: '12px',
  border: `1px solid ${colors.border}`,
  backgroundColor: colors.inputBg,
  fontSize: '16px',
  color: colors.textMain
};
const primaryBtn: React.CSSProperties = {
  width: '100%',
  padding: '16px',
  background: colors.primary,
  color: '#fff',
  border: 'none',
  borderRadius: '12px',
  fontSize: '16px',
  fontWeight: 700,
  cursor: 'pointer'
};
const ghostBtn: React.CSSProperties = {
  background: 'none',
  border: 'none',
  color: colors.textSub,
  cursor: 'pointer',
  fontWeight: 600,
  fontSize: '14px'
};
const checkboxStyle: React.CSSProperties = {
  width: '20px',
  height: '20px',
  marginRight: '12px',
  accentColor: 'var(--primary)'
};
const labelStyle: React.CSSProperties = { display: 'block', marginBottom: '8px', fontWeight: 600 };

const readChecklistStatus = (): Record<string, boolean> => {
  try {
    const value = JSON.parse(localStorage.getItem(CHECKLIST_KEY) || '{}');
    return value && typeof value === 'object' ? value : {};
  } catch {
    return {};
  }
};
const writeChecklistStatus = (status: Record<string, boolean>) => localStorage.setItem(CHECKLIST_KEY, JSON.stringify(status));

function AnalysisCard({
  data,
  checklistStatus,
  onToggleReminder
}: {
  data: SummaryData;
  checklistStatus: Record<string, boolean>;
  onToggleReminder: (key: string) => void;
}) {
  const lines = Array.isArray(data.three_line_summary) ? data.three_line_summary : [];
  const reminders = Array.isArray(data.reminders) ? data.reminders : [];
  const tags = Array.isArray(data.tags) ? data.tags : [];

  return (
    <div>
      <h3 style={{ margin: '0 0 8px', color: colors.primary }}>{data.title}</h3>
      <p style={{ margin: '0 0 12px', fontSize: '17px', fontWeight: 600 }}>{data.one_line_summary}</p>
      {tags.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '16px' }}>
          {tags.map((tag, i) => (
            <span
              key={i}
              style={{
                fontSize: '12px',
                fontWeight: 700,
                padding: '4px 10px',
                borderRadius: '999px',
                backgroundColor: colors.inputBg,
                color: colors.primary
              }}
            >
              #{tag}
            </span>
          ))}
        </div>
      )}
      <div style={{ backgroundColor: colors.primarySoft, padding: '16px', borderRadius: '16px', marginBottom: '20px' }}>
        <p style={{ margin: '0 0 8px', fontWeight: 700 }}>
          🤖 AI 코멘트 {data.ai_emoji} (AI 평가: {data.ai_score}점)
        </p>
        <p style={{ margin: 0, lineHeight: 1.6, color: colors.textBody }}>{data.ai_comment}</p>
      </div>
      {lines.length > 0 && (
        <>
          <h4 style={{ margin: '0 0 12px' }}>📝 핵심 3줄 요약</h4>
          <ol style={{ margin: 0, paddingLeft: '20px', color: colors.textBody, lineHeight: 1.7 }}>
            {lines.map((line, index) => (
              <li key={index}>{line}</li>
            ))}
          </ol>
        </>
      )}
      {(data.gratitude || data.reflection || reminders.length > 0) && (
        <div style={{ marginTop: '20px', display: 'grid', gap: '10px' }}>
          {data.gratitude && (
            <div style={{ backgroundColor: colors.inputBg, borderRadius: '12px', padding: '12px 16px' }}>
              <strong>🙏 감사한 일</strong>
              <p style={{ margin: '4px 0 0', color: colors.textBody }}>{data.gratitude}</p>
            </div>
          )}
          {data.reflection && (
            <div style={{ backgroundColor: colors.inputBg, borderRadius: '12px', padding: '12px 16px' }}>
              <strong>🪞 돌아볼 점</strong>
              <p style={{ margin: '4px 0 0', color: colors.textBody }}>{data.reflection}</p>
            </div>
          )}
          {reminders.length > 0 && (
            <div style={{ backgroundColor: colors.inputBg, borderRadius: '12px', padding: '12px 16px' }}>
              <strong>✅ 추출된 할 일 (할 일 탭에도 자동 연동됨)</strong>
              <div style={{ marginTop: '8px', display: 'grid', gap: '8px' }}>
                {reminders.map((reminder, index) => {
                  const key = `${data.title}:${reminder}:${index}`;
                  const checked = Boolean(checklistStatus[key]);
                  return (
                    <label
                      key={key}
                      style={{
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: '10px',
                        cursor: 'pointer',
                        color: checked ? colors.textSub : colors.textBody,
                        textDecoration: checked ? 'line-through' : 'none',
                        lineHeight: 1.5
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleReminder(key)}
                        style={{ ...checkboxStyle, flex: '0 0 auto', marginTop: '2px' }}
                      />
                      <span>{reminder}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
      {data.source === 'fallback' && (
        <p style={{ margin: '16px 0 0', fontSize: '12px', color: colors.textSub }}>
          ※ AI 서버와 연결되지 않아 일기 본문은 안전하게 저장하고 로컬 요약으로 대체했어요.
        </p>
      )}
      {data.source === 'quota_limit' && (
        <p style={{ margin: '16px 0 0', fontSize: '12px', color: '#d97706', fontWeight: 600 }}>
          ※ 오늘의 일일 AI 분석 한도를 모두 사용해 로컬 요약으로 안전 저장되었어요. (내일 자정 초기화)
        </p>
      )}
    </div>
  );
}

function ScoreTrendChart({ trend }: { trend: DailyTrendPoint[] }) {
  if (!trend || trend.length === 0) return null;

  const width = 420;
  const height = 200;
  const padLeft = 32;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 30;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const xAt = (idx: number) => (trend.length === 1 ? padLeft + plotW / 2 : padLeft + (idx / (trend.length - 1)) * plotW);
  const yAt = (score: number) => {
    const clamped = Math.min(100, Math.max(0, score));
    return padTop + ((100 - clamped) / 100) * plotH;
  };

  const aiPoints = trend.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.ai_score).toFixed(1)}`).join(' ');
  const userPoints = trend.map((p, i) => `${xAt(i).toFixed(1)},${yAt(p.user_score).toFixed(1)}`).join(' ');

  let biggestGapPoint = trend[0];
  let biggestGap = Math.abs(trend[0].ai_score - trend[0].user_score);
  for (const p of trend) {
    const gap = Math.abs(p.ai_score - p.user_score);
    if (gap > biggestGap) {
      biggestGap = gap;
      biggestGapPoint = p;
    }
  }

  const labelStep = Math.max(1, Math.ceil(trend.length / 6));

  let gapInsight: string;
  if (biggestGap >= 12) {
    if (biggestGapPoint.ai_score > biggestGapPoint.user_score) {
      gapInsight = `💡 ${biggestGapPoint.day}일(${biggestGapPoint.emoji})에는 내 점수(${biggestGapPoint.user_score}점)보다 AI 점수(${biggestGapPoint.ai_score}점)가 ${biggestGap}점 더 높았어요. 스스로에게 조금 엄격했던 날이지만 충분히 잘 해냈어요!`;
    } else {
      gapInsight = `💡 ${biggestGapPoint.day}일(${biggestGapPoint.emoji})에는 AI 점수(${biggestGapPoint.ai_score}점)보다 내 점수(${biggestGapPoint.user_score}점)가 ${biggestGap}점 높았어요. 힘든 상황 속에서도 긍정적인 시선을 지켰네요!`;
    }
  } else {
    gapInsight = `💡 이번 달은 내가 느낀 감정과 AI의 객관적 시선이 고르게 일치하고 있어요 (최대 격차 ${biggestGap}점).`;
  }

  return (
    <div style={cardStyle}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
        <h4 style={{ margin: 0, fontSize: '16px' }}>📈 내 점수 vs AI 점수 추이</h4>
        <div style={{ display: 'flex', gap: '12px', fontSize: '12px', fontWeight: 700 }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: colors.primary }}>
            <span style={{ width: '10px', height: '3px', backgroundColor: colors.primary, borderRadius: '2px', display: 'inline-block' }} />
            AI 점수
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px', color: '#f59e0b' }}>
            <span style={{ width: '10px', height: '3px', backgroundColor: '#f59e0b', borderRadius: '2px', display: 'inline-block' }} />
            내 점수
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{ width: '100%', height: 'auto', display: 'block', overflow: 'visible' }}
        role="img"
        aria-label="월간 내 점수와 AI 점수 비교 꺾은선 그래프"
      >
        {[100, 50, 0].map((tick) => {
          const y = yAt(tick);
          return (
            <g key={tick}>
              <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="var(--border)" strokeDasharray={tick === 50 ? '4 4' : undefined} strokeWidth="1" />
              <text x={padLeft - 6} y={y + 4} textAnchor="end" fontSize="10" fill="var(--text-sub)">
                {tick}
              </text>
            </g>
          );
        })}

        {trend.length > 1 && (
          <>
            <polyline fill="none" stroke="#f59e0b" strokeWidth="2.2" strokeDasharray="4 3" strokeLinecap="round" strokeLinejoin="round" points={userPoints} />
            <polyline fill="none" stroke="var(--primary)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" points={aiPoints} />
          </>
        )}

        {trend.map((p, idx) => {
          const cx = xAt(idx);
          const showDayLabel = idx === 0 || idx === trend.length - 1 || idx % labelStep === 0;
          return (
            <g key={p.date_key}>
              <circle cx={cx} cy={yAt(p.user_score)} r="3.5" fill="#f59e0b">
                <title>{`${p.day}일 (${p.emoji}) · 내 점수 ${p.user_score}점`}</title>
              </circle>
              <circle cx={cx} cy={yAt(p.ai_score)} r="4" fill="var(--primary)">
                <title>{`${p.day}일 (${p.emoji}) · AI 점수 ${p.ai_score}점`}</title>
              </circle>
              {showDayLabel && (
                <text x={cx} y={height - 8} textAnchor="middle" fontSize="10" fill="var(--text-sub)">
                  {p.day}일
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div
        style={{
          marginTop: '12px',
          padding: '12px 14px',
          borderRadius: '12px',
          backgroundColor: colors.inputBg,
          fontSize: '13px',
          lineHeight: 1.55,
          color: colors.textBody
        }}
      >
        {gapInsight}
      </div>
    </div>
  );
}

function App() {
  const [token, setToken] = useState<string | null>(readToken);
  const [settings, setSettings] = useState<UserSettings>(readSettings);
  const [streakData, setStreakData] = useState<StreakData | null>(null);
  const [aiConnected, setAiConnected] = useState<boolean | null>(null);
  const [serverWaking, setServerWaking] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<Tab>('write');
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('theme');
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  });

  // 인증 폼 상태
  const [isLoginMode, setIsLoginMode] = useState(true);
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [authMessageType, setAuthMessageType] = useState<'success' | 'error' | ''>('');
  const [authLoading, setAuthLoading] = useState(false);

  // 2차 잠금 상태
  const [isAppUnlocked, setIsAppUnlocked] = useState(() => {
    const saved = readSettings();
    return !(saved.require_on_login && saved.has_secondary_password);
  });
  const [unlockToken, setUnlockToken] = useState<string | null>(null);
  const [pendingDiaryId, setPendingDiaryId] = useState<number | null>(null);
  const [requestingUnlock, setRequestingUnlock] = useState(false);
  const [lockInput, setLockInput] = useState('');
  const [lockError, setLockError] = useState('');
  const [lockLoading, setLockLoading] = useState(false);

  // 보안 설정 탭 입력값
  const [secCurrent, setSecCurrent] = useState('');
  const [secNew, setSecNew] = useState('');
  const [secRemove, setSecRemove] = useState(false);
  const [secSaving, setSecSaving] = useState(false);

  // 작성 탭 상태
  const [content, setContent] = useState(() => localStorage.getItem(DRAFT_KEY) || '');
  const [userEmoji, setUserEmoji] = useState('😐');
  const [userScore, setUserScore] = useState(50);
  const [isLocked, setIsLocked] = useState(false);
  const [targetDate, setTargetDate] = useState<TargetDateMode>('today');
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<SummaryData | null>(null);

  // 달력·통계·할 일 캐시 동기화 키
  const [dataVersion, setDataVersion] = useState(0);
  const [viewYear, setViewYear] = useState(() => new Date().getFullYear());
  const [viewMonth, setViewMonth] = useState(() => new Date().getMonth() + 1);
  const [insightMode, setInsightMode] = useState<InsightMode>('weekly');
  const [weekOffset, setWeekOffset] = useState(0);

  const [calendarState, setCalendarState] = useState<{ key: string; items: CalendarEntry[] }>({ key: '', items: [] });
  const [todosState, setTodosState] = useState<{ key: string; items: TodoItem[] }>({ key: '', items: [] });
  const [weeklyState, setWeeklyState] = useState<{ key: string; data: WeeklyData | null }>({ key: '', data: null });
  const [insightState, setInsightState] = useState<{ key: string; data: InsightData | null }>({ key: '', data: null });

  // 상세 조회 및 수정 모달 상태
  const [detail, setDetail] = useState<DiaryDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [editEmoji, setEditEmoji] = useState('😐');
  const [editScore, setEditScore] = useState(50);
  const [editLocked, setEditLocked] = useState(false);
  const [editReanalyze, setEditReanalyze] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [dayEntries, setDayEntries] = useState<CalendarEntry[] | null>(null);

  // 체크리스트 및 검색 상태
  const [checklistStatus, setChecklistStatus] = useState<Record<string, boolean>>(readChecklistStatus);
  const [newTodoText, setNewTodoText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchEmoji, setSearchEmoji] = useState('');
  const [searchResults, setSearchResults] = useState<SearchEntry[] | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);

  const kstClock = getKstClock();
  const todayKey = kstClock.today;
  const isLateNightKst = kstClock.hour >= 0 && kstClock.hour < 5;

  const bumpDataVersion = useCallback(() => setDataVersion((v) => v + 1), []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', theme);
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    const timer = setTimeout(() => {
      if (content) localStorage.setItem(DRAFT_KEY, content);
      else localStorage.removeItem(DRAFT_KEY);
    }, 400);
    return () => clearTimeout(timer);
  }, [content]);

  useEffect(() => {
    writeChecklistStatus(checklistStatus);
  }, [checklistStatus]);

  // PC 키보드 Esc로 열린 모달 닫기 지원
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (requestingUnlock && isAppUnlocked) {
        setRequestingUnlock(false);
        setPendingDiaryId(null);
        setLockInput('');
        setLockError('');
      } else if (detail && !detailLoading && !editSaving) {
        if (isEditing) setIsEditing(false);
        else setDetail(null);
      } else if (dayEntries) {
        setDayEntries(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [requestingUnlock, isAppUnlocked, detail, detailLoading, editSaving, isEditing, dayEntries]);

  const toggleChecklist = useCallback(
    (key: string) => setChecklistStatus((previous) => ({ ...previous, [key]: !previous[key] })),
    []
  );

  const clearSession = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('settings');
    setToken(null);
    setSettings({});
    setStreakData(null);
    setCalendarState({ key: '', items: [] });
    setTodosState({ key: '', items: [] });
    setWeeklyState({ key: '', data: null });
    setInsightState({ key: '', data: null });
    setSearchResults(null);
    setActiveTab('write');
    setResult(null);
    setDetail(null);
    setIsEditing(false);
    setDayEntries(null);
    setPendingDiaryId(null);
    setRequestingUnlock(false);
    setUnlockToken(null);
    setIsAppUnlocked(true);
    setLockInput('');
    setLockError('');
    setSecCurrent('');
    setSecNew('');
    setSecRemove(false);
  }, []);

  const applySettings = useCallback((raw: unknown) => {
    const next = sanitizeSettings(raw);
    setSettings(next);
    localStorage.setItem('settings', JSON.stringify(next));
    return next;
  }, []);

  const handleAuthExpired = useCallback(
    (err: unknown) => {
      if (err instanceof ApiError && err.status === 401 && err.code === 'AUTH_REQUIRED') {
        clearSession();
      }
    },
    [clearSession]
  );

  const authFetch = useCallback(
    async (path: string, init: RequestInit = {}, extraHeaders: Record<string, string> = {}) => {
      try {
        return await requestApi(token, path, init, extraHeaders);
      } catch (err) {
        handleAuthExpired(err);
        throw err;
      }
    },
    [token, handleAuthExpired]
  );

  const refreshStreak = useCallback(() => {
    if (!token) return;
    requestApi(token, '/api/diaries/streak')
      .then((data) => {
        if (typeof data.streak === 'number') {
          setStreakData({
            streak: data.streak,
            wrote_today: Boolean(data.wrote_today),
            longest_streak: Number(data.longest_streak) || data.streak,
            streak_freezes: Number(data.streak_freezes) || 0,
            freeze_used_yesterday: Boolean(data.freeze_used_yesterday)
          });
        }
      })
      .catch(handleAuthExpired);
  }, [token, handleAuthExpired]);

  // 초기 서버 워밍업 & AI 연결 확인
  useEffect(() => {
    let cancelled = false;
    fetch(`${API_BASE}/health`, { credentials: 'include' })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return;
        setAiConnected(Boolean(data && data.ai_configured));
        setServerWaking(false);
      })
      .catch(() => {
        if (cancelled) return;
        setAiConnected(false);
        setServerWaking(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    requestApi(token, '/api/settings')
      .then((data) => {
        if (!cancelled && data.settings) applySettings(data.settings);
      })
      .catch(handleAuthExpired);
    requestApi(token, '/api/diaries/streak')
      .then((data) => {
        if (!cancelled && typeof data.streak === 'number') {
          setStreakData({
            streak: data.streak,
            wrote_today: Boolean(data.wrote_today),
            longest_streak: Number(data.longest_streak) || data.streak,
            streak_freezes: Number(data.streak_freezes) || 0,
            freeze_used_yesterday: Boolean(data.freeze_used_yesterday)
          });
        }
      })
      .catch(handleAuthExpired);
    return () => {
      cancelled = true;
    };
  }, [token, applySettings, handleAuthExpired]);

  // 탭별 데이터 로딩 키 (동기 setState 없이 즉시 로딩 상태 파생)
  const calendarKey = `${token || ''}:${viewYear}-${viewMonth}:${dataVersion}:${unlockToken || ''}`;
  const todosKey = `${token || ''}:${dataVersion}:${unlockToken || ''}`;
  const weeklyKey = `${token || ''}:${weekOffset}:${dataVersion}:${unlockToken || ''}`;
  const monthlyKey = `${token || ''}:${viewYear}-${viewMonth}:${dataVersion}:${unlockToken || ''}`;

  const calendarLoading = Boolean(token) && activeTab === 'calendar' && calendarState.key !== calendarKey;
  const todosLoading = Boolean(token) && activeTab === 'checklist' && todosState.key !== todosKey;
  const weeklyLoading = Boolean(token) && activeTab === 'insight' && insightMode === 'weekly' && weeklyState.key !== weeklyKey;
  const insightLoading = Boolean(token) && activeTab === 'insight' && insightMode === 'monthly' && insightState.key !== monthlyKey;

  const monthData = calendarState.items;
  const todos = todosState.items;
  const weeklyData = weeklyState.data;
  const insightData = insightState.data;

  useEffect(() => {
    if (!token || activeTab !== 'calendar' || calendarState.key === calendarKey) return;
    let cancelled = false;
    requestApi(token, `/api/calendar/month?year=${viewYear}&month=${viewMonth}`, {}, unlockHeaders(unlockToken))
      .then((res) => {
        if (cancelled) return;
        if (unlockToken && res.unlocked === false) setUnlockToken(null);
        setCalendarState({ key: calendarKey, items: Array.isArray(res.data) ? res.data : [] });
      })
      .catch((err) => {
        handleAuthExpired(err);
        if (!cancelled) setCalendarState({ key: calendarKey, items: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [token, activeTab, viewYear, viewMonth, unlockToken, calendarKey, calendarState.key, handleAuthExpired]);

  useEffect(() => {
    if (!token || activeTab !== 'checklist' || todosState.key === todosKey) return;
    let cancelled = false;
    requestApi(token, '/api/todos', {}, unlockHeaders(unlockToken))
      .then((res) => {
        if (cancelled) return;
        if (unlockToken && res.unlocked === false) setUnlockToken(null);
        setTodosState({ key: todosKey, items: Array.isArray(res.data) ? res.data : [] });
      })
      .catch((err) => {
        handleAuthExpired(err);
        if (!cancelled) setTodosState({ key: todosKey, items: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [token, activeTab, unlockToken, todosKey, todosState.key, handleAuthExpired]);

  useEffect(() => {
    if (!token || activeTab !== 'insight' || insightMode !== 'weekly' || weeklyState.key === weeklyKey) return;
    let cancelled = false;
    requestApi(token, `/api/diaries/weekly?offset=${weekOffset}`, {}, unlockHeaders(unlockToken))
      .then((res) => {
        if (cancelled) return;
        if (unlockToken && res.unlocked === false) setUnlockToken(null);
        setWeeklyState({ key: weeklyKey, data: res.data || null });
      })
      .catch((err) => {
        handleAuthExpired(err);
        if (!cancelled) setWeeklyState({ key: weeklyKey, data: null });
      });
    return () => {
      cancelled = true;
    };
  }, [token, activeTab, insightMode, weekOffset, unlockToken, weeklyKey, weeklyState.key, handleAuthExpired]);

  useEffect(() => {
    if (!token || activeTab !== 'insight' || insightMode !== 'monthly' || insightState.key === monthlyKey) return;
    let cancelled = false;
    requestApi(token, `/api/calendar/insight?year=${viewYear}&month=${viewMonth}`, {}, unlockHeaders(unlockToken))
      .then((res) => {
        if (cancelled) return;
        if (unlockToken && res.unlocked === false) setUnlockToken(null);
        setInsightState({ key: monthlyKey, data: res.data || null });
      })
      .catch((err) => {
        handleAuthExpired(err);
        if (!cancelled) setInsightState({ key: monthlyKey, data: null });
      });
    return () => {
      cancelled = true;
    };
  }, [token, activeTab, insightMode, viewYear, viewMonth, unlockToken, monthlyKey, insightState.key, handleAuthExpired]);

  const handleAuthSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const endpoint = isLoginMode ? '/api/auth/login' : '/api/auth/register';
    setAuthLoading(true);
    try {
      const response = await fetch(`${API_BASE}${endpoint}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login_id: loginId, password })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || '요청에 실패했습니다.');
      if (isLoginMode) {
        localStorage.setItem('token', data.token);
        const next = applySettings(data.settings);
        setToken(data.token);
        setAuthMessage('');
        setAuthMessageType('');
        setPassword('');
        setIsAppUnlocked(!(next.require_on_login && next.has_secondary_password));
      } else {
        setAuthMessage('회원가입 완료! 로그인해주세요.');
        setAuthMessageType('success');
        setIsLoginMode(true);
        setLoginId('');
        setPassword('');
      }
    } catch (error) {
      setAuthMessage(errorMessage(error));
      setAuthMessageType('error');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    fetch(`${API_BASE}/api/auth/logout`, { method: 'POST', credentials: 'include' }).catch(() => {});
    clearSession();
    setContent('');
    localStorage.removeItem(DRAFT_KEY);
  };

  const handleSaveSettings = async () => {
    if (secSaving) return;
    if (secNew && secNew.length < 4) {
      alert('2차 비밀번호는 4자 이상으로 설정해주세요.');
      return;
    }
    const willHave = secRemove ? false : Boolean(settings.has_secondary_password || secNew);
    if (!willHave && (settings.require_on_login || settings.require_on_diary)) {
      alert('잠금 옵션을 사용하려면 2차 비밀번호를 먼저 설정해주세요.');
      return;
    }
    if (settings.has_secondary_password && !secCurrent) {
      alert('설정을 바꾸려면 현재 2차 비밀번호를 입력해주세요.');
      return;
    }
    setSecSaving(true);
    try {
      const data = await authFetch('/api/settings', {
        method: 'POST',
        body: JSON.stringify({
          require_on_login: Boolean(settings.require_on_login),
          require_on_diary: Boolean(settings.require_on_diary),
          current_secondary_password: secCurrent || undefined,
          new_secondary_password: secRemove ? undefined : secNew || undefined,
          remove_secondary_password: secRemove
        })
      });
      applySettings(data.settings);
      setSecCurrent('');
      setSecNew('');
      setSecRemove(false);
      setUnlockToken(null);
      alert('보안 설정이 성공적으로 저장되었습니다!');
    } catch (error) {
      alert(`설정 저장 중 오류가 발생했습니다.\n${errorMessage(error)}`);
    } finally {
      setSecSaving(false);
    }
  };

  const promptUnlockSession = async () => {
    if (!settings.has_secondary_password) {
      try {
        const data = await authFetch('/api/auth/verify-lock', { method: 'POST', body: JSON.stringify({}) });
        if (data.unlock_token) setUnlockToken(data.unlock_token);
      } catch (error) {
        alert(errorMessage(error));
      }
      return;
    }
    setLockInput('');
    setLockError('');
    setRequestingUnlock(true);
  };

  const openDiary = async (id: number, tokenForUnlock: string | null = unlockToken) => {
    setDayEntries(null);
    setDetail(null);
    setIsEditing(false);
    setDetailLoading(true);
    try {
      const data = await authFetch(`/api/diaries/${id}`, {}, unlockHeaders(tokenForUnlock));
      setDetail(data.data);
    } catch (error) {
      if (error instanceof ApiError && error.code === 'UNLOCK_REQUIRED') {
        setUnlockToken(null);
        setLockInput('');
        setLockError('');
        setPendingDiaryId(id);
      } else {
        alert(errorMessage(error));
      }
    } finally {
      setDetailLoading(false);
    }
  };

  const requestOpenDiary = (entry: { id: number; is_locked?: boolean }) => {
    if (entry.is_locked && settings.require_on_diary && settings.has_secondary_password && !unlockToken) {
      setDayEntries(null);
      setLockInput('');
      setLockError('');
      setPendingDiaryId(entry.id);
    } else {
      void openDiary(entry.id);
    }
  };

  const handleDayClick = (entries: CalendarEntry[]) => {
    if (!entries.length) return;
    if (entries.length === 1) requestOpenDiary(entries[0]);
    else setDayEntries(entries);
  };

  const handleUnlock = async () => {
    if (!lockInput || lockLoading) return;
    setLockLoading(true);
    try {
      const data = await authFetch('/api/auth/verify-lock', {
        method: 'POST',
        body: JSON.stringify({ secondary_password: lockInput })
      });
      const newUnlock: string | null = data.unlock_token || null;
      setUnlockToken(newUnlock);
      setLockInput('');
      setLockError('');
      setRequestingUnlock(false);
      if (!isAppUnlocked) setIsAppUnlocked(true);
      if (pendingDiaryId !== null) {
        const id = pendingDiaryId;
        setPendingDiaryId(null);
        await openDiary(id, newUnlock);
      }
      if (searchResults !== null && (searchQuery.trim() || searchEmoji)) {
        const params = new URLSearchParams();
        if (searchQuery.trim()) params.set('q', searchQuery.trim());
        if (searchEmoji) params.set('emoji', searchEmoji);
        authFetch(`/api/diaries/search?${params.toString()}`, {}, unlockHeaders(newUnlock))
          .then((res) => setSearchResults(Array.isArray(res.data) ? res.data : []))
          .catch(() => {});
      }
    } catch (error) {
      setLockError(errorMessage(error));
    } finally {
      setLockLoading(false);
    }
  };

  const startEditDiary = () => {
    if (!detail) return;
    setEditContent(detail.content);
    setEditEmoji(detail.user_emoji);
    setEditScore(detail.user_score);
    setEditLocked(detail.is_locked);
    setEditReanalyze(false);
    setIsEditing(true);
  };

  const handleUpdateDiary = async () => {
    if (!detail || !editContent.trim() || editSaving) return;
    setEditSaving(true);
    try {
      const res = await authFetch(
        `/api/diaries/${detail.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({
            content: editContent,
            user_emoji: editEmoji,
            user_score: editScore,
            is_locked: editLocked,
            reanalyze: editReanalyze
          })
        },
        unlockHeaders(unlockToken)
      );
      setDetail(res.data);
      setIsEditing(false);
      bumpDataVersion();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'UNLOCK_REQUIRED') {
        setUnlockToken(null);
        setRequestingUnlock(true);
      } else {
        alert(errorMessage(error));
      }
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteDiary = async (id: number) => {
    if (!window.confirm('이 일기를 삭제할까요? 삭제하면 되돌릴 수 없어요.')) return;
    try {
      await authFetch(`/api/diaries/${id}`, { method: 'DELETE' }, unlockHeaders(unlockToken));
      setDetail(null);
      setIsEditing(false);
      if (searchResults) setSearchResults((prev) => (prev ? prev.filter((item) => item.id !== id) : null));
      bumpDataVersion();
      refreshStreak();
    } catch (error) {
      if (error instanceof ApiError && error.code === 'UNLOCK_REQUIRED') {
        setUnlockToken(null);
        setDetail(null);
        alert('잠금 해제 시간이 지났어요. 일기를 다시 열어 주세요.');
      } else {
        alert(errorMessage(error));
      }
    }
  };

  const handleDiarySubmit = async () => {
    if (!content.trim() || isLoading) return;
    setIsLoading(true);
    try {
      const data = await authFetch('/api/diaries', {
        method: 'POST',
        body: JSON.stringify({
          content,
          user_emoji: userEmoji,
          user_score: userScore,
          is_locked: isLocked,
          target_date: targetDate
        })
      });
      setResult(data.ai_result);
      if (data.ai_connection_failed) setAiConnected(false);
      else if (data.ai_result?.source === 'ai') setAiConnected(true);
      if (data.streak) setStreakData(data.streak);
      else refreshStreak();
      setContent('');
      setTargetDate('today');
      localStorage.removeItem(DRAFT_KEY);
      bumpDataVersion();
    } catch (error) {
      alert(errorMessage(error));
    } finally {
      setIsLoading(false);
    }
  };

  const runSearch = async (queryText: string, emojiFilter: string) => {
    if (!queryText.trim() && !emojiFilter) {
      setSearchResults(null);
      return;
    }
    setSearchLoading(true);
    try {
      const params = new URLSearchParams();
      if (queryText.trim()) params.set('q', queryText.trim());
      if (emojiFilter) params.set('emoji', emojiFilter);
      const res = await authFetch(`/api/diaries/search?${params.toString()}`, {}, unlockHeaders(unlockToken));
      setSearchResults(Array.isArray(res.data) ? res.data : []);
    } catch (error) {
      alert(errorMessage(error));
    } finally {
      setSearchLoading(false);
    }
  };

  const handleSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    void runSearch(searchQuery, searchEmoji);
  };

  const handleAddTodo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTodoText.trim()) return;
    try {
      const res = await authFetch('/api/todos', {
        method: 'POST',
        body: JSON.stringify({ task_text: newTodoText })
      });
      if (res.data) {
        setTodosState((prev) => ({ key: todosKey, items: [res.data, ...prev.items] }));
      }
      setNewTodoText('');
    } catch (error) {
      alert(errorMessage(error));
    }
  };

  const handleToggleTodo = async (todo: TodoItem) => {
    if (todo.is_masked) {
      await promptUnlockSession();
      return;
    }
    try {
      const res = await authFetch(`/api/todos/${todo.id}`, { method: 'PATCH' }, unlockHeaders(unlockToken));
      if (res.data) {
        setTodosState((prev) => ({
          ...prev,
          items: prev.items.map((t) => (t.id === todo.id ? { ...t, is_completed: res.data.is_completed } : t))
        }));
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === 'UNLOCK_REQUIRED') {
        setUnlockToken(null);
        await promptUnlockSession();
      } else {
        alert(errorMessage(error));
      }
    }
  };

  const handleDeleteTodo = async (todo: TodoItem) => {
    if (todo.is_masked) {
      await promptUnlockSession();
      return;
    }
    try {
      await authFetch(`/api/todos/${todo.id}`, { method: 'DELETE' }, unlockHeaders(unlockToken));
      setTodosState((prev) => ({ ...prev, items: prev.items.filter((t) => t.id !== todo.id) }));
    } catch (error) {
      if (error instanceof ApiError && error.code === 'UNLOCK_REQUIRED') {
        setUnlockToken(null);
        await promptUnlockSession();
      } else {
        alert(errorMessage(error));
      }
    }
  };

  const changeMonth = (delta: number) => {
    const date = new Date(viewYear, viewMonth - 1 + delta, 1);
    setViewYear(date.getFullYear());
    setViewMonth(date.getMonth() + 1);
  };
  const goToday = () => {
    const date = new Date();
    setViewYear(date.getFullYear());
    setViewMonth(date.getMonth() + 1);
  };

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth - 1, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
    const byDate: Record<string, CalendarEntry[]> = {};
    monthData.forEach((entry) => {
      if (!byDate[entry.date_key]) byDate[entry.date_key] = [];
      byDate[entry.date_key].push(entry);
    });
    const cells: ({ day: number; key: string; entries: CalendarEntry[] } | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let day = 1; day <= daysInMonth; day += 1) {
      const key = `${viewYear}-${pad(viewMonth)}-${pad(day)}`;
      const entries = byDate[key] || [];
      cells.push({ day, key, entries });
    }
    return cells;
  }, [viewYear, viewMonth, monthData]);

  const renderMonthNav = (marginBottom = '20px') => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom }}>
      <button
        type="button"
        onClick={() => changeMonth(-1)}
        style={{ ...ghostBtn, display: 'inline-flex', alignItems: 'center', lineHeight: 1, fontSize: '20px', padding: '4px 12px' }}
        aria-label="이전 달"
      >
        ‹
      </button>
      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
        <strong style={{ fontSize: '18px', lineHeight: 1.2 }}>
          {viewYear}년 {viewMonth}월
        </strong>
        <button
          type="button"
          onClick={goToday}
          style={{
            ...ghostBtn,
            display: 'inline-flex',
            alignItems: 'center',
            lineHeight: 1,
            fontSize: '12px',
            border: `1px solid ${colors.border}`,
            borderRadius: '999px',
            padding: '4px 10px'
          }}
        >
          오늘
        </button>
      </div>
      <button
        type="button"
        onClick={() => changeMonth(1)}
        style={{ ...ghostBtn, display: 'inline-flex', alignItems: 'center', lineHeight: 1, fontSize: '20px', padding: '4px 12px' }}
        aria-label="다음 달"
      >
        ›
      </button>
    </div>
  );

  const renderMonthlyCalendarCard = () => (
    <div style={cardStyle}>
      {renderMonthNav()}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px', marginBottom: '6px' }}>
        {WEEKDAYS.map((weekday, index) => (
          <div
            key={weekday}
            style={{ textAlign: 'center', fontSize: '12px', fontWeight: 700, color: index === 0 ? colors.danger : colors.textSub }}
          >
            {weekday}
          </div>
        ))}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px', opacity: calendarLoading ? 0.4 : 1 }}>
        {calendarCells.map((cell, index) => {
          if (!cell) return <div key={`empty-${index}`} />;
          const first = cell.entries[0];
          const hasEntry = cell.entries.length > 0;
          const masked = hasEntry && first.is_locked && first.ai_score === null;
          return (
            <button
              key={cell.key}
              type="button"
              className="cal-day-btn"
              onClick={() => handleDayClick(cell.entries)}
              disabled={!hasEntry}
              style={{
                border: cell.key === todayKey ? `2px solid ${colors.primary}` : `1px solid ${hasEntry ? colors.border : 'transparent'}`,
                background: hasEntry ? colors.inputBg : 'transparent',
                cursor: hasEntry ? 'pointer' : 'default'
              }}
            >
              <span style={{ fontSize: '11px', fontWeight: 600, color: index % 7 === 0 ? colors.danger : colors.textSub }}>{cell.day}</span>
              {hasEntry && (
                <>
                  <span style={{ fontSize: '20px', lineHeight: 1.1 }}>{masked ? '🔒' : first.ai_emoji}</span>
                  <span style={{ fontSize: '10px', fontWeight: 700, color: colors.primary }}>
                    {first.ai_score === null ? '' : `${first.ai_score}점`}
                    {cell.entries.length > 1 ? ` +${cell.entries.length - 1}` : ''}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </div>
      {!calendarLoading && monthData.length === 0 && (
        <p style={{ color: colors.textSub, textAlign: 'center', padding: '24px 0 0', margin: 0 }}>이 달에 작성된 일기가 없어요.</p>
      )}
    </div>
  );

  const showLockModal = !isAppUnlocked || pendingDiaryId !== null || requestingUnlock;
  const maxEmojiCount = insightData?.emojiCounts?.length ? insightData.emojiCounts[0].count : 1;

  const isStreakActive = Boolean(streakData && streakData.wrote_today && streakData.streak > 0);
  const isStreakAtRisk = Boolean(streakData && !streakData.wrote_today && streakData.streak > 0);

  const completedTodosCount = todos.filter((t) => t.is_completed).length;
  const pendingTodosCount = todos.length - completedTodosCount;
  const todoCompletionRate = todos.length > 0 ? Math.round((completedTodosCount / todos.length) * 100) : 0;
  const maskedTodosCount = todos.filter((t) => t.is_masked).length;

  const currentTabMeta = NAV_TABS.find((t) => t.id === activeTab) || NAV_TABS[0];

  return (
    <div style={{ backgroundColor: colors.bg, minHeight: '100svh', color: colors.textMain }}>
      {!token ? (
        <div className="auth-wrapper">
          {/* PC 전용 좌측 브랜드 소개 패널 */}
          <div className="auth-showcase">
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <img src="/favicon.svg" alt="" width="44" height="44" style={{ borderRadius: '12px', display: 'block' }} />
              <span style={{ fontSize: '28px', fontWeight: 900 }}>Diary.zip</span>
            </div>
            <h1 style={{ fontSize: '34px', fontWeight: 800, lineHeight: 1.35, margin: 0 }}>
              두서없이 적은 하루도
              <br />
              깔끔하게 압축되는 AI 일기장
            </h1>
            <p style={{ margin: 0, fontSize: '16px', color: colors.textBody, lineHeight: 1.6 }}>
              모바일과 PC 어디서나 편하게 기록하세요. 긴 하루의 핵심 요약부터 할 일 추출, 주간 회고 리포트까지 자동으로 정리됩니다.
            </p>
            <div style={{ display: 'grid', gap: '12px', marginTop: '8px' }}>
              {[
                ['🧠 스마트 일기 압축', '제목·1줄 요약·3줄 요약과 감사한 일·돌아볼 점을 한눈에 정리'],
                ['✅ 통합 할 일 연동', '일기 속 내일 할 일을 자동으로 추출해 체크리스트에 동기화'],
                ['🗂️ Weekly.zip & 추이 그래프', '최근 7일 압축 리포트와 내 점수 vs AI 점수 비교 차트'],
                ['🔐 이중 보안 & 개인정보 보호', 'AES-256-GCM 암호화 저장, 2차 잠금, AI 전송 전 개인정보 마스킹']
              ].map(([title, desc]) => (
                <div
                  key={title}
                  style={{
                    padding: '14px 18px',
                    borderRadius: '16px',
                    backgroundColor: colors.card,
                    border: `1px solid ${colors.border}`,
                    boxShadow: 'var(--shadow)'
                  }}
                >
                  <div style={{ fontWeight: 800, fontSize: '14.5px', marginBottom: '4px' }}>{title}</div>
                  <div style={{ fontSize: '13px', color: colors.textSub }}>{desc}</div>
                </div>
              ))}
            </div>
          </div>

          {/* 우측 로그인/회원가입 카드 (모바일에서는 단독 중앙 표시) */}
          <div className="auth-card">
            <div className="mobile-only">
              <h1 style={{ fontSize: '28px', fontWeight: 800, margin: '0 0 8px', color: colors.textMain }}>
                반가워요! <br /> Diary.zip 입니다.
              </h1>
              <p style={{ color: colors.textSub, margin: '0 0 24px' }}>나만의 AI 다이어리를 시작해보세요.</p>
            </div>
            <div className="pc-only" style={{ marginBottom: '24px' }}>
              <h2 style={{ fontSize: '24px', fontWeight: 800, margin: '0 0 6px' }}>{isLoginMode ? '로그인' : '간편 회원가입'}</h2>
              <p style={{ margin: 0, fontSize: '14px', color: colors.textSub }}>
                {isLoginMode ? '아이디와 비밀번호로 내 일기장을 열어보세요.' : '새 계정을 만들고 기록을 시작해보세요.'}
              </p>
            </div>

            {serverWaking && (
              <div
                style={{
                  padding: '12px 16px',
                  borderRadius: '14px',
                  backgroundColor: colors.primarySoft,
                  color: colors.primary,
                  fontSize: '13px',
                  fontWeight: 600,
                  marginBottom: '20px'
                }}
              >
                ⏳ 서버를 깨우는 중이에요... (무료 서버 첫 접속 시 최대 50초 소요)
              </div>
            )}

            <form onSubmit={handleAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <input
                type="text"
                autoComplete="username"
                placeholder="아이디를 입력해주세요"
                value={loginId}
                onChange={(event) => setLoginId(event.target.value)}
                required
                style={{ ...inputStyle, padding: '18px 20px', borderRadius: '16px' }}
              />
              <input
                type="password"
                autoComplete={isLoginMode ? 'current-password' : 'new-password'}
                placeholder={isLoginMode ? '비밀번호를 입력해주세요' : '비밀번호 (4자 이상)'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
                minLength={isLoginMode ? undefined : 4}
                style={{ ...inputStyle, padding: '18px 20px', borderRadius: '16px' }}
              />
              <button
                type="submit"
                disabled={authLoading}
                style={{
                  ...primaryBtn,
                  padding: '18px',
                  borderRadius: '16px',
                  marginTop: '8px',
                  background: authLoading ? colors.primaryDisabled : colors.primary
                }}
              >
                {authLoading ? '잠시만요... (서버가 깨어나는 중일 수 있어요)' : isLoginMode ? '시작하기' : '가입하기'}
              </button>
            </form>

            {authMessage && (
              <p
                style={{
                  color: authMessageType === 'success' ? '#10b981' : colors.danger,
                  textAlign: 'center',
                  marginTop: '16px',
                  fontWeight: 500
                }}
              >
                {authMessage}
              </p>
            )}

            <button
              type="button"
              onClick={() => {
                setIsLoginMode(!isLoginMode);
                setAuthMessage('');
                setAuthMessageType('');
                setLoginId('');
                setPassword('');
              }}
              style={{ ...ghostBtn, width: '100%', marginTop: '20px', fontSize: '15px', fontWeight: 500, textAlign: 'center' }}
            >
              {isLoginMode ? '계정이 없으신가요? 간편 가입하기' : '이미 계정이 있으신가요? 로그인'}
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* 2차 비밀번호 잠금 모달 */}
          {showLockModal && (
            <div
              style={{
                position: 'fixed',
                inset: 0,
                backgroundColor: 'rgba(16, 19, 24, .92)',
                zIndex: 999,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'center',
                alignItems: 'center',
                padding: '24px'
              }}
            >
              <div
                style={{
                  width: '100%',
                  maxWidth: '400px',
                  backgroundColor: colors.card,
                  color: colors.textMain,
                  borderRadius: '24px',
                  padding: '32px 24px',
                  textAlign: 'center',
                  boxShadow: '0 24px 60px rgba(0, 0, 0, .35)'
                }}
              >
                <h2 style={{ margin: '0 0 8px', fontSize: '22px' }}>🔒 잠금 해제</h2>
                <p style={{ color: colors.textSub, margin: '0 0 24px' }}>
                  {!isAppUnlocked ? '앱을 사용하려면 2차 비밀번호를 입력하세요.' : '비밀 일기와 할 일을 보려면 2차 비밀번호를 입력하세요.'}
                </p>
                <input
                  type="password"
                  autoFocus
                  value={lockInput}
                  onChange={(event) => setLockInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void handleUnlock();
                  }}
                  placeholder="2차 비밀번호 입력"
                  style={{ ...inputStyle, fontSize: '18px', textAlign: 'center', marginBottom: '16px' }}
                />
                {lockError && <p style={{ color: colors.danger, margin: '0 0 16px', fontSize: '14px', fontWeight: 600 }}>{lockError}</p>}
                <div style={{ display: 'flex', gap: '12px' }}>
                  {isAppUnlocked ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPendingDiaryId(null);
                        setRequestingUnlock(false);
                        setLockInput('');
                        setLockError('');
                      }}
                      style={{ ...primaryBtn, flex: 1, background: colors.inputBg, color: colors.textSub }}
                    >
                      취소
                    </button>
                  ) : (
                    <button type="button" onClick={handleLogout} style={{ ...primaryBtn, flex: 1, background: colors.inputBg, color: colors.textSub }}>
                      로그아웃
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleUnlock()}
                    disabled={lockLoading}
                    style={{ ...primaryBtn, flex: 1, background: lockLoading ? colors.primaryDisabled : colors.primary }}
                  >
                    {lockLoading ? '확인 중...' : '확인'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 같은 날짜 다중 일기 선택 모달 (모바일 바텀시트 / PC 중앙 모달) */}
          {dayEntries && (
            <div className="modal-overlay" onClick={() => setDayEntries(null)}>
              <div className="modal-sheet" onClick={(event) => event.stopPropagation()}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                  <strong style={{ fontSize: '18px' }}>{formatDateKey(dayEntries[0].date_key)}</strong>
                  <button type="button" onClick={() => setDayEntries(null)} style={ghostBtn}>
                    닫기
                  </button>
                </div>
                <div style={{ display: 'grid', gap: '10px' }}>
                  {dayEntries.map((entry, index) => {
                    const masked = entry.is_locked && entry.ai_score === null;
                    return (
                      <button
                        key={entry.id}
                        type="button"
                        className="interactive-row"
                        onClick={() => requestOpenDiary(entry)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '12px',
                          padding: '14px 16px',
                          borderRadius: '14px',
                          border: `1px solid ${colors.border}`,
                          background: colors.inputBg,
                          color: colors.textMain,
                          cursor: 'pointer',
                          fontSize: '15px',
                          textAlign: 'left'
                        }}
                      >
                        <span style={{ fontSize: '24px' }}>{masked ? '🔒' : entry.ai_emoji}</span>
                        <span style={{ flex: 1, fontWeight: 600 }}>{dayEntries.length - index}번째 기록</span>
                        {entry.ai_score !== null && <span style={{ color: colors.primary, fontWeight: 700 }}>{entry.ai_score}점</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* 일기 상세 조회·수정 모달 (모바일 바텀시트 / PC 중앙 모달) */}
          {(detail || detailLoading) && (
            <div
              className="modal-overlay"
              onClick={() => {
                if (!detailLoading && !editSaving) {
                  setDetail(null);
                  setIsEditing(false);
                }
              }}
            >
              <div className="modal-sheet" onClick={(event) => event.stopPropagation()}>
                {detailLoading || !detail ? (
                  <p style={{ textAlign: 'center', color: colors.textSub, padding: '40px 0' }}>일기를 불러오는 중이에요...</p>
                ) : isEditing ? (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                      <strong style={{ fontSize: '18px' }}>✏️ 일기 수정하기</strong>
                      <button type="button" onClick={() => setIsEditing(false)} style={ghostBtn}>
                        취소
                      </button>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '1.8rem', marginBottom: '16px' }}>
                      {EMOJI_LIST.map((emoji) => (
                        <button
                          key={emoji}
                          type="button"
                          onClick={() => setEditEmoji(emoji)}
                          style={{ cursor: 'pointer', opacity: editEmoji === emoji ? 1 : 0.25, border: 0, background: 'none', fontSize: 'inherit' }}
                        >
                          {emoji}
                        </button>
                      ))}
                    </div>
                    <div style={{ marginBottom: '16px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 600, marginBottom: '8px' }}>
                        <span>내 기분 점수</span>
                        <span style={{ color: colors.primary }}>{editScore}점</span>
                      </div>
                      <input type="range" min="1" max="100" value={editScore} onChange={(e) => setEditScore(Number(e.target.value))} />
                    </div>
                    <textarea
                      value={editContent}
                      maxLength={MAX_LENGTH}
                      onChange={(e) => setEditContent(e.target.value)}
                      style={{ ...inputStyle, height: '200px', resize: 'none', marginBottom: '12px', lineHeight: 1.6 }}
                    />
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px', fontSize: '14px', cursor: 'pointer' }}>
                      <input type="checkbox" checked={editLocked} onChange={(e) => setEditLocked(e.target.checked)} style={checkboxStyle} />
                      <span>🔒 비밀 일기로 잠그기</span>
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '20px', fontSize: '14px', cursor: 'pointer' }}>
                      <input type="checkbox" checked={editReanalyze} onChange={(e) => setEditReanalyze(e.target.checked)} style={checkboxStyle} />
                      <span>🤖 수정된 내용으로 AI 분석 다시 받기</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleUpdateDiary()}
                      disabled={editSaving || !editContent.trim()}
                      style={{ ...primaryBtn, background: editSaving ? colors.primaryDisabled : colors.primary }}
                    >
                      {editSaving ? '저장 중...' : '수정 완료'}
                    </button>
                  </div>
                ) : (
                  <>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
                      <div>
                        <div style={{ fontSize: '18px', fontWeight: 800 }}>{formatDateKey(detail.date_key)}</div>
                        <div style={{ fontSize: '13px', color: colors.textSub, marginTop: '4px' }}>
                          {detail.time_label} 작성 · 내 기분 {detail.user_emoji} {detail.user_score}점
                          {detail.is_locked ? ' · 🔒 비밀 일기' : ''}
                        </div>
                      </div>
                      <button type="button" onClick={() => setDetail(null)} style={ghostBtn}>
                        닫기
                      </button>
                    </div>
                    <div
                      style={{
                        backgroundColor: colors.inputBg,
                        borderRadius: '16px',
                        padding: '18px',
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word',
                        lineHeight: 1.7,
                        marginBottom: '20px',
                        color: colors.textBody
                      }}
                    >
                      {detail.content}
                    </div>
                    {detail.ai_result ? (
                      <AnalysisCard data={detail.ai_result} checklistStatus={checklistStatus} onToggleReminder={toggleChecklist} />
                    ) : (
                      <p style={{ color: colors.textSub, fontSize: '14px' }}>
                        이 일기는 AI 요약 저장 기능 이전에 작성되어 요약이 없어요. (AI 평가 {detail.ai_emoji} {detail.ai_score}점)
                      </p>
                    )}
                    <div style={{ display: 'flex', gap: '10px', marginTop: '24px' }}>
                      <button
                        type="button"
                        onClick={startEditDiary}
                        style={{ ...primaryBtn, flex: 1, background: colors.inputBg, color: colors.textMain, border: `1px solid ${colors.border}` }}
                      >
                        수정하기
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDiary(detail.id)}
                        style={{ ...primaryBtn, flex: 1, background: 'transparent', color: colors.danger, border: `1px solid ${colors.border}` }}
                      >
                        삭제하기
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          <div className="app-shell">
            {/* ================= PC 전용 좌측 고정 사이드바 ================= */}
            <aside className="pc-sidebar" aria-label="메인 메뉴">
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '4px 8px 8px' }}>
                <img src="/favicon.svg" alt="" width="32" height="32" style={{ borderRadius: '8px', display: 'block' }} />
                <div>
                  <div style={{ fontSize: '20px', fontWeight: 900, lineHeight: 1.1 }}>Diary.zip</div>
                  <div style={{ fontSize: '11.5px', color: colors.textSub, marginTop: '2px' }}>AI 스마트 다이어리</div>
                </div>
              </div>

              {streakData && (
                <button
                  type="button"
                  onClick={() => setActiveTab('write')}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: '16px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    border: isStreakActive
                      ? '1px solid rgba(255, 138, 0, 0.35)'
                      : isStreakAtRisk
                        ? '1px dashed #ff9600'
                        : `1px solid ${colors.border}`,
                    backgroundColor: isStreakActive
                      ? 'rgba(255, 138, 0, 0.12)'
                      : isStreakAtRisk
                        ? 'rgba(255, 150, 0, 0.08)'
                        : colors.inputBg,
                    color: colors.textMain
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 800, fontSize: '14px' }}>
                    <span style={{ color: isStreakActive ? '#ff7a00' : isStreakAtRisk ? '#e68600' : colors.textMain }}>
                      {isStreakAtRisk ? '⏳' : '🔥'} {streakData.streak}일 연속
                    </span>
                    <span style={{ fontSize: '12px', color: '#38bdf8' }}>❄️ {streakData.streak_freezes}</span>
                  </div>
                  <div style={{ fontSize: '11.5px', color: colors.textSub, marginTop: '4px' }}>
                    {isStreakActive ? '오늘 작성 완료!' : isStreakAtRisk ? '오늘 일기로 기록 유지하기' : '첫 기록을 시작해보세요'}
                  </div>
                </button>
              )}

              <nav style={{ display: 'grid', gap: '4px' }}>
                {NAV_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`pc-nav-btn${activeTab === tab.id ? ' active' : ''}`}
                  >
                    <span style={{ fontSize: '18px' }}>{tab.icon}</span>
                    <span style={{ flex: 1 }}>{tab.pcLabel}</span>
                    {tab.id === 'checklist' && todosState.key && pendingTodosCount > 0 && (
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 800,
                          padding: '2px 7px',
                          borderRadius: '999px',
                          backgroundColor: activeTab === 'checklist' ? colors.primary : colors.inputBg,
                          color: activeTab === 'checklist' ? '#fff' : colors.primary
                        }}
                      >
                        {pendingTodosCount}
                      </span>
                    )}
                  </button>
                ))}
              </nav>

              <div style={{ borderTop: `1px solid ${colors.border}`, paddingTop: '14px', marginTop: '4px', display: 'grid', gap: '10px' }}>
                <div style={{ display: 'flex', gap: '4px', padding: '4px', borderRadius: '12px', backgroundColor: colors.inputBg }}>
                  {(
                    [
                      ['system', '자동'],
                      ['light', '라이트'],
                      ['dark', '다크']
                    ] as [ThemeMode, string][]
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setTheme(mode)}
                      style={{
                        flex: 1,
                        padding: '6px 0',
                        borderRadius: '8px',
                        border: 'none',
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        backgroundColor: theme === mode ? colors.card : 'transparent',
                        color: theme === mode ? colors.primary : colors.textSub,
                        boxShadow: theme === mode ? 'var(--shadow)' : 'none'
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  style={{
                    ...ghostBtn,
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '12px',
                    textAlign: 'left',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    backgroundColor: colors.inputBg
                  }}
                >
                  <span>로그아웃</span>
                  <span>↪</span>
                </button>
              </div>
            </aside>

            {/* ================= 모바일 전용 상단 헤더 ================= */}
            <div className="mobile-topbar">
              <h2 style={{ margin: 0, fontSize: '22px', fontWeight: 800, color: colors.textMain, display: 'flex', alignItems: 'center', gap: '8px' }}>
                <img src="/favicon.svg" alt="" width="28" height="28" style={{ borderRadius: '7px', display: 'block' }} />
                Diary.zip
              </h2>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {streakData && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('write')}
                    title={`연속 ${streakData.streak}일 · 보호권 ${streakData.streak_freezes}개`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '5px 10px',
                      borderRadius: '999px',
                      fontSize: '13px',
                      fontWeight: 800,
                      cursor: 'pointer',
                      border: isStreakActive
                        ? '1px solid rgba(255, 138, 0, 0.35)'
                        : isStreakAtRisk
                          ? '1px dashed #ff9600'
                          : `1px solid ${colors.border}`,
                      backgroundColor: isStreakActive
                        ? 'rgba(255, 138, 0, 0.14)'
                        : isStreakAtRisk
                          ? 'rgba(255, 150, 0, 0.08)'
                          : colors.inputBg,
                      color: isStreakActive ? '#ff7a00' : isStreakAtRisk ? '#e68600' : colors.textSub
                    }}
                  >
                    <span style={{ filter: streakData.streak === 0 ? 'grayscale(100%)' : 'none' }}>{isStreakAtRisk ? '⏳' : '🔥'}</span>
                    <span>{streakData.streak}일</span>
                    {streakData.streak_freezes > 0 && (
                      <span style={{ fontSize: '11px', color: '#38bdf8', marginLeft: '2px' }}>❄️{streakData.streak_freezes}</span>
                    )}
                  </button>
                )}
                <button type="button" onClick={handleLogout} style={ghostBtn}>
                  로그아웃
                </button>
              </div>
            </div>

            {/* ================= 메인 콘텐츠 영역 ================= */}
            <main className="main-workspace">
              {/* PC 전용 페이지 타이틀 헤더 */}
              <div className="pc-page-header">
                <div>
                  <h1 style={{ margin: '0 0 4px', fontSize: '24px', fontWeight: 800 }}>
                    {currentTabMeta.icon} {currentTabMeta.pcLabel}
                  </h1>
                  <p style={{ margin: 0, fontSize: '14px', color: colors.textSub }}>{currentTabMeta.desc}</p>
                </div>
                <span style={{ fontSize: '13px', fontWeight: 600, color: colors.textSub }}>{formatDateKey(kstClock.today)}</span>
              </div>

              {/* ================= 작성 탭 ================= */}
              {activeTab === 'write' && (
                <div>
                  {serverWaking && (
                    <div
                      role="status"
                      style={{
                        ...cardStyle,
                        padding: '12px 16px',
                        backgroundColor: colors.primarySoft,
                        color: colors.primary,
                        fontSize: '13px',
                        fontWeight: 600
                      }}
                    >
                      ⏳ 서버가 절전 모드에서 깨어나는 중이에요... 잠시만 기다려주세요!
                    </div>
                  )}

                  {aiConnected === false && !serverWaking && (
                    <div
                      role="status"
                      aria-live="polite"
                      style={{
                        ...cardStyle,
                        padding: '12px 16px',
                        backgroundColor: 'rgba(255, 150, 0, 0.12)',
                        border: '1px solid rgba(255, 150, 0, 0.35)',
                        color: '#b45309',
                        fontSize: '13px',
                        fontWeight: 600
                      }}
                    >
                      ⚠️ AI가 연결되어 있지 않아 AI 분석 없이 일기만 저장됩니다.
                    </div>
                  )}

                  <div className="write-grid">
                    {/* 좌측 입력 옵션 컬럼 */}
                    <div>
                      {streakData && (
                        <div
                          style={{
                            ...cardStyle,
                            padding: '14px 18px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '12px',
                            border: isStreakActive
                              ? '1.5px solid rgba(255, 138, 0, 0.4)'
                              : isStreakAtRisk
                                ? '1.5px dashed rgba(255, 150, 0, 0.5)'
                                : `1px solid ${colors.border}`
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <span style={{ fontSize: '26px', filter: streakData.streak === 0 ? 'grayscale(100%)' : 'none' }}>
                              {isStreakAtRisk ? '⏳' : '🔥'}
                            </span>
                            <div>
                              <div style={{ fontWeight: 800, fontSize: '15px', color: isStreakActive ? '#ff7a00' : colors.textMain }}>
                                {streakData.streak > 0 ? `${streakData.streak}일 연속 작성 중!` : '연속 작성 0일째'}
                              </div>
                              <div style={{ fontSize: '12px', color: colors.textSub, marginTop: '2px' }}>
                                {streakData.freeze_used_yesterday
                                  ? '❄️ 보호권이 어제 기록을 방어했어요! 오늘 써서 이어가세요.'
                                  : isStreakActive
                                    ? '오늘의 불꽃을 지켰어요! 7일마다 ❄️ 보호권 지급'
                                    : isStreakAtRisk
                                      ? `오늘 일기를 쓰면 ${streakData.streak + 1}일 연속 달성이에요!`
                                      : '오늘 첫 일기를 쓰고 연속 불꽃을 켜보세요!'}
                              </div>
                            </div>
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <div style={{ fontSize: '11px', fontWeight: 700, color: '#38bdf8' }}>❄️ 보호권 {streakData.streak_freezes}개</div>
                            {streakData.longest_streak > 0 && (
                              <div style={{ fontSize: '11px', color: colors.textSub, marginTop: '2px' }}>최장 {streakData.longest_streak}일</div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* 기록할 날짜 토글 (오늘 / 🌙 어제) */}
                      <div style={{ ...cardStyle, padding: '16px 20px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                          <span style={{ fontWeight: 700, fontSize: '15px' }}>📅 기록할 날짜</span>
                          <div
                            style={{
                              display: 'inline-flex',
                              padding: '4px',
                              borderRadius: '12px',
                              backgroundColor: colors.inputBg,
                              border: `1px solid ${colors.border}`,
                              gap: '4px'
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => setTargetDate('today')}
                              style={{
                                border: 'none',
                                borderRadius: '9px',
                                padding: '7px 12px',
                                fontSize: '13px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                backgroundColor: targetDate === 'today' ? colors.primary : 'transparent',
                                color: targetDate === 'today' ? '#fff' : colors.textSub
                              }}
                            >
                              오늘 ({formatShortMd(kstClock.today)})
                            </button>
                            <button
                              type="button"
                              onClick={() => setTargetDate('yesterday')}
                              style={{
                                border: 'none',
                                borderRadius: '9px',
                                padding: '7px 12px',
                                fontSize: '13px',
                                fontWeight: 700,
                                cursor: 'pointer',
                                backgroundColor: targetDate === 'yesterday' ? colors.primary : 'transparent',
                                color: targetDate === 'yesterday' ? '#fff' : colors.textSub
                              }}
                            >
                              🌙 어제 ({formatShortMd(kstClock.yesterday)})
                            </button>
                          </div>
                        </div>
                        {isLateNightKst && targetDate === 'today' && (
                          <p style={{ margin: '10px 0 0', fontSize: '12px', color: colors.primary, fontWeight: 600 }}>
                            🌙 자정이 지났어요! 아직 잠들기 전이라면 ‘🌙 어제’를 눌러 어제 하루로 기록할 수 있어요.
                          </p>
                        )}
                        {targetDate === 'yesterday' && (
                          <p style={{ margin: '10px 0 0', fontSize: '12px', color: colors.primary, fontWeight: 600 }}>
                            ✨ {formatDateKey(kstClock.yesterday)} 기록으로 저장됩니다.
                          </p>
                        )}
                      </div>

                      <div style={cardStyle}>
                        <p style={{ margin: '0 0 16px', fontWeight: 700, fontSize: '18px' }}>
                          {targetDate === 'yesterday' ? '어제의 기분은 어땠나요?' : '오늘의 기분은 어땠나요?'}
                        </p>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '2rem' }}>
                          {EMOJI_LIST.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              aria-label={`기분 ${emoji}`}
                              className="emoji-btn"
                              onClick={() => setUserEmoji(emoji)}
                              style={{
                                cursor: 'pointer',
                                opacity: userEmoji === emoji ? 1 : 0.25,
                                filter: userEmoji === emoji ? 'none' : 'grayscale(100%)',
                                border: 0,
                                background: 'none',
                                fontSize: 'inherit',
                                padding: 0
                              }}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div style={cardStyle}>
                        <p style={{ margin: '0 0 20px', fontWeight: 700, fontSize: '18px', display: 'flex', justifyContent: 'space-between' }}>
                          <span>{targetDate === 'yesterday' ? '어제 하루 점수' : '오늘 하루 점수'}</span>
                          <span style={{ color: colors.primary }}>{userScore}점</span>
                        </p>
                        <input type="range" min="1" max="100" value={userScore} onChange={(event) => setUserScore(Number(event.target.value))} />
                      </div>

                      <div style={{ ...cardStyle, padding: '16px 24px' }}>
                        <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', fontWeight: 600 }}>
                          <input type="checkbox" checked={isLocked} onChange={(event) => setIsLocked(event.target.checked)} style={checkboxStyle} />
                          {isLocked ? '🔒 나만 보는 비밀 일기로 저장할게요' : '🔓 달력에 기분이 공개돼요'}
                        </label>
                      </div>
                    </div>

                    {/* 우측 본문 에디터 & AI 분석 결과 컬럼 */}
                    <div>
                      <div style={{ ...cardStyle, padding: 0, overflow: 'hidden' }}>
                        <textarea
                          className="diary-textarea"
                          value={content}
                          maxLength={MAX_LENGTH}
                          onChange={(event) => setContent(event.target.value)}
                          onKeyDown={(event) => {
                            if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
                              event.preventDefault();
                              void handleDiarySubmit();
                            }
                          }}
                          placeholder={
                            aiConnected === false
                              ? 'AI가 연결되어 있지 않아 일기 본문만 저장됩니다. 하루를 자유롭게 적어주세요.'
                              : targetDate === 'yesterday'
                                ? '어제 하루 있었던 일을 편하게 적어주세요.'
                                : '오늘 하루 있었던 일을 편하게 적어주세요.'
                          }
                          disabled={isLoading}
                        />
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '0 24px 10px',
                            fontSize: '12px',
                            color: colors.textSub
                          }}
                        >
                          <span>
                            {content ? '💾 자동 임시저장 중' : ''}
                            <span className="pc-only" style={{ marginLeft: content ? '8px' : 0 }}>
                              · Ctrl + Enter 빠른 저장
                            </span>
                          </span>
                          <span>
                            {content.length} / {MAX_LENGTH}자
                          </span>
                        </div>
                        <div
                          style={{
                            padding: '10px 20px',
                            borderTop: `1px solid ${colors.border}`,
                            backgroundColor: colors.inputBg,
                            fontSize: '11.5px',
                            color: colors.textSub,
                            lineHeight: 1.45
                          }}
                        >
                          🛡️ 전화번호·이메일·주민번호·카드번호는 AI 전송 전 자동 마스킹되며, 원본 일기는 암호화 저장됩니다.
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleDiarySubmit()}
                        disabled={isLoading || !content.trim()}
                        style={{
                          ...primaryBtn,
                          padding: '18px',
                          borderRadius: '16px',
                          background: isLoading || !content.trim() ? colors.primaryDisabled : colors.primary,
                          boxShadow: '0 4px 14px rgba(49, 130, 246, .3)'
                        }}
                      >
                        {isLoading
                          ? aiConnected === false
                            ? '일기를 저장하고 있어요...'
                            : 'AI가 다이어리를 분석하고 있어요...'
                          : aiConnected === false
                            ? '일기 저장하기 (AI 미연결 · 일기만 작성)'
                            : targetDate === 'yesterday'
                              ? '🌙 어제 일기 저장하고 AI 분석 받기'
                              : '일기 저장하고 AI 분석 받기'}
                      </button>

                      {result && (
                        <div style={{ ...cardStyle, marginTop: '20px', border: `2px solid ${colors.primary}` }}>
                          <AnalysisCard data={result} checklistStatus={checklistStatus} onToggleReminder={toggleChecklist} />
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ================= 달력 & 검색 탭 ================= */}
              {activeTab === 'calendar' && (
                <div className="calendar-layout">
                  {/* 좌측(PC) / 하단(모바일): 월간 달력 */}
                  <div className="calendar-main-col">
                    {/* 모바일에서는 검색 결과가 없을 때만 달력 표시, PC에서는 항상 좌측에 달력 표시 */}
                    <div className={searchResults !== null ? 'pc-only' : undefined}>{renderMonthlyCalendarCard()}</div>
                  </div>

                  {/* 우측(PC) / 상단(모바일): 검색·필터 + 결과 또는 이달의 기록 목록 */}
                  <div className="calendar-search-col">
                    <div style={{ ...cardStyle, padding: '16px 20px' }}>
                      <form onSubmit={handleSearch} style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                        <input
                          type="text"
                          placeholder="일기 내용·제목·태그 검색"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          style={{ ...inputStyle, padding: '10px 14px', fontSize: '14px' }}
                        />
                        <button type="submit" style={{ ...primaryBtn, width: 'auto', padding: '10px 16px', fontSize: '14px', flexShrink: 0 }}>
                          검색
                        </button>
                      </form>
                      <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '12px', color: colors.textSub }}>감정 필터:</span>
                        {EMOJI_LIST.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              const next = searchEmoji === em ? '' : em;
                              setSearchEmoji(next);
                              void runSearch(searchQuery, next);
                            }}
                            style={{
                              border: searchEmoji === em ? `1.5px solid ${colors.primary}` : `1px solid ${colors.border}`,
                              background: searchEmoji === em ? colors.primarySoft : colors.inputBg,
                              borderRadius: '999px',
                              padding: '4px 9px',
                              cursor: 'pointer',
                              fontSize: '14px'
                            }}
                          >
                            {em}
                          </button>
                        ))}
                        {searchResults !== null && (
                          <button
                            type="button"
                            onClick={() => {
                              setSearchQuery('');
                              setSearchEmoji('');
                              setSearchResults(null);
                            }}
                            style={{ ...ghostBtn, fontSize: '12px', marginLeft: 'auto' }}
                          >
                            초기화
                          </button>
                        )}
                      </div>
                    </div>

                    {searchResults !== null ? (
                      <div style={cardStyle}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                          <h3 style={{ margin: 0, fontSize: '16px' }}>🔍 검색 결과 ({searchResults.length}건)</h3>
                          {!unlockToken && (
                            <button type="button" onClick={() => void promptUnlockSession()} style={{ ...ghostBtn, color: colors.primary, fontSize: '12px' }}>
                              🔓 비밀 일기 포함 검색
                            </button>
                          )}
                        </div>
                        {searchLoading ? (
                          <p style={{ color: colors.textSub, textAlign: 'center' }}>검색 중...</p>
                        ) : searchResults.length === 0 ? (
                          <p style={{ color: colors.textSub, textAlign: 'center' }}>일치하는 일기가 없어요.</p>
                        ) : (
                          <div style={{ display: 'grid', gap: '10px' }}>
                            {searchResults.map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                className="interactive-row"
                                onClick={() => requestOpenDiary(item)}
                                style={{
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '12px',
                                  padding: '12px 14px',
                                  borderRadius: '14px',
                                  border: `1px solid ${colors.border}`,
                                  background: colors.inputBg,
                                  color: colors.textMain,
                                  cursor: 'pointer',
                                  textAlign: 'left'
                                }}
                              >
                                <span style={{ fontSize: '22px' }}>{item.ai_score === null && item.is_locked ? '🔒' : item.ai_emoji}</span>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                  <div style={{ fontWeight: 700, fontSize: '14px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    {item.title}
                                  </div>
                                  <div style={{ fontSize: '12px', color: colors.textSub, marginTop: '2px' }}>
                                    {item.date_key}
                                    {item.tags.length > 0 ? ` · ${item.tags.map((t) => `#${t}`).join(' ')}` : ''}
                                  </div>
                                </div>
                                {item.ai_score !== null && (
                                  <span style={{ color: colors.primary, fontWeight: 700, fontSize: '13px' }}>{item.ai_score}점</span>
                                )}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      /* PC 전용 우측 보조 패널: 현재 보고 있는 달의 기록 리스트 */
                      <div className="pc-only">
                        <div style={cardStyle}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
                            <h3 style={{ margin: 0, fontSize: '16px' }}>
                              📋 {viewMonth}월 기록 ({monthData.length}건)
                            </h3>
                            {!unlockToken && monthData.some((m) => m.is_locked) && (
                              <button
                                type="button"
                                onClick={() => void promptUnlockSession()}
                                style={{ ...ghostBtn, color: colors.primary, fontSize: '12px' }}
                              >
                                🔓 잠금 해제
                              </button>
                            )}
                          </div>
                          {monthData.length === 0 ? (
                            <p style={{ margin: 0, color: colors.textSub, fontSize: '13.5px', textAlign: 'center', padding: '20px 0' }}>
                              달력 날짜를 선택하거나 검색어를 입력해 기록을 찾아보세요.
                            </p>
                          ) : (
                            <div style={{ display: 'grid', gap: '8px', maxHeight: '420px', overflowY: 'auto' }}>
                              {monthData.map((entry) => {
                                const masked = entry.is_locked && entry.ai_score === null;
                                return (
                                  <button
                                    key={entry.id}
                                    type="button"
                                    className="interactive-row"
                                    onClick={() => requestOpenDiary(entry)}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '10px',
                                      padding: '11px 14px',
                                      borderRadius: '12px',
                                      border: `1px solid ${colors.border}`,
                                      backgroundColor: colors.inputBg,
                                      color: colors.textMain,
                                      cursor: 'pointer',
                                      textAlign: 'left'
                                    }}
                                  >
                                    <span style={{ fontSize: '20px' }}>{masked ? '🔒' : entry.ai_emoji}</span>
                                    <span style={{ flex: 1, fontSize: '13.5px', fontWeight: 600 }}>{formatDateKey(entry.date_key)}</span>
                                    {entry.ai_score !== null && (
                                      <span style={{ fontSize: '12.5px', fontWeight: 700, color: colors.primary }}>{entry.ai_score}점</span>
                                    )}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ================= 통합 할 일 탭 ================= */}
              {activeTab === 'checklist' && (
                <div className="todo-grid">
                  {/* 좌측(PC): 완료율 요약·직접 추가·잠금 해제 카드 */}
                  <div>
                    <div style={cardStyle}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                        <h3 style={{ margin: 0, fontSize: '18px' }}>✅ 할 일 현황</h3>
                        <span style={{ fontSize: '13px', fontWeight: 700, color: colors.primary }}>
                          {todos.length > 0 ? `${completedTodosCount}/${todos.length} 완료 (${todoCompletionRate}%)` : '0/0'}
                        </span>
                      </div>
                      <p style={{ margin: '0 0 14px', color: colors.textSub, fontSize: '13.5px', lineHeight: 1.5 }}>
                        일기에서 AI가 추출한 할 일과 직접 추가한 할 일이 한곳에 동기화됩니다.
                      </p>

                      {/* 완료율 프로그레스 바 */}
                      <div style={{ height: '10px', borderRadius: '999px', backgroundColor: colors.inputBg, overflow: 'hidden', marginBottom: '18px' }}>
                        <div
                          style={{
                            width: `${todoCompletionRate}%`,
                            height: '100%',
                            backgroundColor: colors.primary,
                            borderRadius: '999px',
                            transition: 'width .25s ease'
                          }}
                        />
                      </div>

                      <form onSubmit={handleAddTodo} style={{ display: 'flex', gap: '8px' }}>
                        <input
                          type="text"
                          placeholder="새 할 일 직접 추가하기..."
                          value={newTodoText}
                          onChange={(e) => setNewTodoText(e.target.value)}
                          style={{ ...inputStyle, padding: '12px 14px', fontSize: '14px' }}
                        />
                        <button type="submit" style={{ ...primaryBtn, width: 'auto', padding: '12px 18px', fontSize: '14px', flexShrink: 0 }}>
                          추가
                        </button>
                      </form>

                      {maskedTodosCount > 0 && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '10px',
                            padding: '12px 14px',
                            borderRadius: '14px',
                            backgroundColor: colors.primarySoft,
                            marginTop: '16px'
                          }}
                        >
                          <span style={{ fontSize: '13px', fontWeight: 600, color: colors.textMain }}>
                            🔒 비밀 할 일 {maskedTodosCount}개 잠김
                          </span>
                          <button
                            type="button"
                            onClick={() => void promptUnlockSession()}
                            style={{
                              ...primaryBtn,
                              width: 'auto',
                              padding: '7px 12px',
                              fontSize: '12px',
                              borderRadius: '10px',
                              flexShrink: 0
                            }}
                          >
                            잠금 해제
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 우측(PC): 할 일 체크리스트 목록 카드 */}
                  <div>
                    <div style={cardStyle}>
                      <h4 style={{ margin: '0 0 14px', fontSize: '16px' }}>체크리스트 ({todos.length})</h4>
                      {todosLoading ? (
                        <p style={{ textAlign: 'center', color: colors.textSub }}>할 일을 불러오는 중...</p>
                      ) : todos.length === 0 ? (
                        <p
                          style={{
                            margin: 0,
                            padding: '24px 20px',
                            borderRadius: '14px',
                            background: colors.inputBg,
                            color: colors.textSub,
                            textAlign: 'center'
                          }}
                        >
                          등록된 할 일이 없어요. 새 할 일을 추가하거나 일기를 작성해보세요!
                        </p>
                      ) : (
                        <div style={{ display: 'grid', gap: '10px' }}>
                          {todos.map((todo) => (
                            <div
                              key={todo.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '10px',
                                padding: '12px 14px',
                                borderRadius: '14px',
                                backgroundColor: colors.inputBg,
                                border: todo.is_masked ? `1px dashed ${colors.border}` : '1px solid transparent'
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={todo.is_completed}
                                onChange={() => void handleToggleTodo(todo)}
                                style={{ ...checkboxStyle, marginRight: 0, flexShrink: 0 }}
                              />
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div
                                  style={{
                                    fontSize: '14px',
                                    fontWeight: 600,
                                    color: todo.is_masked ? colors.textSub : todo.is_completed ? colors.textSub : colors.textMain,
                                    textDecoration: todo.is_completed && !todo.is_masked ? 'line-through' : 'none',
                                    wordBreak: 'break-word'
                                  }}
                                >
                                  {todo.task_text}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
                                  {todo.date_key && (
                                    <span style={{ fontSize: '11px', color: colors.textSub }}>
                                      {todo.date_key}
                                      {todo.diary_id ? ' · AI 추출' : ' · 직접 추가'}
                                    </span>
                                  )}
                                  {todo.diary_id !== null && (
                                    <button
                                      type="button"
                                      onClick={() => requestOpenDiary({ id: todo.diary_id!, is_locked: todo.is_locked_source })}
                                      style={{
                                        border: 'none',
                                        background: colors.primarySoft,
                                        color: colors.primary,
                                        borderRadius: '999px',
                                        padding: '2px 8px',
                                        fontSize: '11px',
                                        fontWeight: 700,
                                        cursor: 'pointer'
                                      }}
                                    >
                                      📖 원본 일기
                                    </button>
                                  )}
                                </div>
                              </div>
                              {todo.is_masked ? (
                                <button
                                  type="button"
                                  onClick={() => void promptUnlockSession()}
                                  style={{ ...ghostBtn, color: colors.primary, fontSize: '12px', padding: '4px 8px', flexShrink: 0 }}
                                >
                                  해제
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handleDeleteTodo(todo)}
                                  style={{ ...ghostBtn, color: colors.danger, fontSize: '12px', padding: '4px 8px', flexShrink: 0 }}
                                >
                                  삭제
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ================= 통계 탭 (Weekly.zip + 월간 통계) ================= */}
              {activeTab === 'insight' && (
                <div>
                  {/* 상단 세그먼트 전환 + 스트릭 요약 바 (PC에서는 가로 2열 배치) */}
                  <div className="insight-top-bar">
                    <div
                      style={{
                        display: 'flex',
                        gap: '6px',
                        padding: '6px',
                        borderRadius: '16px',
                        backgroundColor: colors.card,
                        boxShadow: 'var(--shadow)',
                        marginBottom: '16px'
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setInsightMode('weekly')}
                        style={{
                          flex: 1,
                          padding: '12px 10px',
                          borderRadius: '12px',
                          border: 'none',
                          fontWeight: 700,
                          fontSize: '13.5px',
                          cursor: 'pointer',
                          backgroundColor: insightMode === 'weekly' ? colors.primary : 'transparent',
                          color: insightMode === 'weekly' ? '#fff' : colors.textSub
                        }}
                      >
                        🗂️ 주간 압축 (Weekly.zip)
                      </button>
                      <button
                        type="button"
                        onClick={() => setInsightMode('monthly')}
                        style={{
                          flex: 1,
                          padding: '12px 10px',
                          borderRadius: '12px',
                          border: 'none',
                          fontWeight: 700,
                          fontSize: '13.5px',
                          cursor: 'pointer',
                          backgroundColor: insightMode === 'monthly' ? colors.primary : 'transparent',
                          color: insightMode === 'monthly' ? '#fff' : colors.textSub
                        }}
                      >
                        📊 월간 통계
                      </button>
                    </div>

                    {streakData && (
                      <div
                        style={{
                          ...cardStyle,
                          display: 'flex',
                          justifyContent: 'space-around',
                          alignItems: 'center',
                          padding: '14px 16px',
                          textAlign: 'center'
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '19px', fontWeight: 800, color: '#ff7a00' }}>🔥 {streakData.streak}일</div>
                          <div style={{ fontSize: '11.5px', color: colors.textSub, marginTop: '2px' }}>현재 연속</div>
                        </div>
                        <div style={{ width: '1px', height: '30px', backgroundColor: colors.border }} />
                        <div>
                          <div style={{ fontSize: '19px', fontWeight: 800, color: colors.primary }}>🏆 {streakData.longest_streak}일</div>
                          <div style={{ fontSize: '11.5px', color: colors.textSub, marginTop: '2px' }}>역대 최장</div>
                        </div>
                        <div style={{ width: '1px', height: '30px', backgroundColor: colors.border }} />
                        <div>
                          <div style={{ fontSize: '19px', fontWeight: 800, color: '#38bdf8' }}>❄️ {streakData.streak_freezes}개</div>
                          <div style={{ fontSize: '11.5px', color: colors.textSub, marginTop: '2px' }}>보호권</div>
                        </div>
                      </div>
                    )}
                  </div>

                  {insightMode === 'weekly' ? (
                    <>
                      {/* 주간 이동 네비게이션 */}
                      <div style={cardStyle}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <button
                            type="button"
                            onClick={() => setWeekOffset((o) => o - 1)}
                            style={{ ...ghostBtn, display: 'inline-flex', alignItems: 'center', lineHeight: 1, fontSize: '20px', padding: '4px 12px' }}
                            aria-label="이전 7일"
                          >
                            ‹
                          </button>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <strong style={{ fontSize: '16px', lineHeight: 1.2 }}>
                              {weeklyData ? `${weeklyData.startDate.slice(5).replace('-', '.')} ~ ${weeklyData.endDate.slice(5).replace('-', '.')}` : '최근 7일'}
                            </strong>
                            {weekOffset < 0 && (
                              <button
                                type="button"
                                onClick={() => setWeekOffset(0)}
                                style={{
                                  ...ghostBtn,
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  lineHeight: 1,
                                  fontSize: '12px',
                                  border: `1px solid ${colors.border}`,
                                  borderRadius: '999px',
                                  padding: '4px 10px'
                                }}
                              >
                                최근 7일
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setWeekOffset((o) => Math.min(0, o + 1))}
                            disabled={weekOffset === 0}
                            style={{
                              ...ghostBtn,
                              display: 'inline-flex',
                              alignItems: 'center',
                              lineHeight: 1,
                              fontSize: '20px',
                              padding: '4px 12px',
                              opacity: weekOffset === 0 ? 0.3 : 1,
                              cursor: weekOffset === 0 ? 'default' : 'pointer'
                            }}
                            aria-label="다음 7일"
                          >
                            ›
                          </button>
                        </div>
                      </div>

                      {weeklyLoading ? (
                        <div style={{ ...cardStyle, textAlign: 'center', padding: '60px 24px', color: colors.textSub }}>
                          Weekly.zip 압축 리포트를 생성하는 중...
                        </div>
                      ) : weeklyData ? (
                        <div className="insight-weekly-grid">
                          {/* 좌측: 7일 헤드라인 + 핵심 태그 + 감사/돌아봄 모음 */}
                          <div>
                            <div style={{ ...cardStyle, border: `1.5px solid ${colors.primarySoft}` }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                                <span
                                  style={{
                                    fontSize: '12px',
                                    fontWeight: 800,
                                    padding: '4px 10px',
                                    borderRadius: '999px',
                                    backgroundColor: colors.primarySoft,
                                    color: colors.primary
                                  }}
                                >
                                  🗂️ Weekly.zip 요약
                                </span>
                                <span style={{ fontSize: '24px' }}>{weeklyData.topEmoji}</span>
                              </div>
                              <p style={{ margin: '0 0 16px', fontSize: '16px', fontWeight: 700, lineHeight: 1.5 }}>{weeklyData.headline}</p>
                              {weeklyData.totalDiaries > 0 && (
                                <div
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: 'repeat(3, 1fr)',
                                    gap: '8px',
                                    padding: '12px',
                                    borderRadius: '14px',
                                    backgroundColor: colors.inputBg,
                                    textAlign: 'center'
                                  }}
                                >
                                  <div>
                                    <div style={{ fontSize: '16px', fontWeight: 800 }}>{weeklyData.activeDays}/7일</div>
                                    <div style={{ fontSize: '11px', color: colors.textSub, marginTop: '2px' }}>기록 일수</div>
                                  </div>
                                  <div>
                                    <div style={{ fontSize: '16px', fontWeight: 800, color: colors.primary }}>{weeklyData.averageAiScore}점</div>
                                    <div style={{ fontSize: '11px', color: colors.textSub, marginTop: '2px' }}>평균 AI 점수</div>
                                  </div>
                                  <div>
                                    <div style={{ fontSize: '16px', fontWeight: 800 }}>{weeklyData.averageUserScore}점</div>
                                    <div style={{ fontSize: '11px', color: colors.textSub, marginTop: '2px' }}>내 평균 점수</div>
                                  </div>
                                </div>
                              )}
                              {weeklyData.lockedCount > 0 && (
                                <div
                                  style={{
                                    display: 'flex',
                                    justifyContent: 'space-between',
                                    alignItems: 'center',
                                    marginTop: '12px',
                                    padding: '10px 12px',
                                    borderRadius: '12px',
                                    backgroundColor: colors.inputBg,
                                    fontSize: '12.5px'
                                  }}
                                >
                                  <span>🔒 비밀 일기 {weeklyData.lockedCount}건이 잠겨 있어요.</span>
                                  <button
                                    type="button"
                                    onClick={() => void promptUnlockSession()}
                                    style={{ ...ghostBtn, color: colors.primary, fontSize: '12px', fontWeight: 700 }}
                                  >
                                    잠금 해제
                                  </button>
                                </div>
                              )}
                            </div>

                            {weeklyData.topTags.length > 0 && (
                              <div style={cardStyle}>
                                <h4 style={{ margin: '0 0 12px', fontSize: '15px' }}>🏷️ 주간 핵심 태그</h4>
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                                  {weeklyData.topTags.map((item) => (
                                    <span
                                      key={item.tag}
                                      style={{
                                        padding: '6px 12px',
                                        borderRadius: '999px',
                                        backgroundColor: colors.primarySoft,
                                        color: colors.primary,
                                        fontSize: '13px',
                                        fontWeight: 700
                                      }}
                                    >
                                      #{item.tag} · {item.count}
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}

                            {(weeklyData.gratitudes.length > 0 || weeklyData.reflections.length > 0) && (
                              <div style={cardStyle}>
                                <h4 style={{ margin: '0 0 14px', fontSize: '15px' }}>💛 감사 & 🪞 돌아봄 모음</h4>
                                <div style={{ display: 'grid', gap: '10px' }}>
                                  {weeklyData.gratitudes.map((g) => (
                                    <div key={`g-${g.id}`} style={{ padding: '12px 14px', borderRadius: '12px', backgroundColor: colors.inputBg }}>
                                      <div style={{ fontSize: '11px', fontWeight: 700, color: colors.primary, marginBottom: '4px' }}>
                                        🙏 감사한 일 · {formatShortMd(g.date_key)}
                                      </div>
                                      <div style={{ fontSize: '13.5px', color: colors.textBody, lineHeight: 1.5 }}>{g.text}</div>
                                    </div>
                                  ))}
                                  {weeklyData.reflections.map((r) => (
                                    <div key={`r-${r.id}`} style={{ padding: '12px 14px', borderRadius: '12px', backgroundColor: colors.inputBg }}>
                                      <div style={{ fontSize: '11px', fontWeight: 700, color: '#d97706', marginBottom: '4px' }}>
                                        🪞 돌아볼 점 · {formatShortMd(r.date_key)}
                                      </div>
                                      <div style={{ fontSize: '13.5px', color: colors.textBody, lineHeight: 1.5 }}>{r.text}</div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>

                          {/* 우측: 일자별 3줄 요약 카드 피드 */}
                          <div>
                            {weeklyData.days.length > 0 ? (
                              <div style={cardStyle}>
                                <h4 style={{ margin: '0 0 14px', fontSize: '15px' }}>📑 일자별 3줄 압축 카드</h4>
                                <div style={{ display: 'grid', gap: '12px' }}>
                                  {weeklyData.days.map((day) => (
                                    <button
                                      key={day.id}
                                      type="button"
                                      className="interactive-row"
                                      onClick={() => requestOpenDiary({ id: day.id, is_locked: day.is_locked })}
                                      style={{
                                        width: '100%',
                                        textAlign: 'left',
                                        padding: '16px',
                                        borderRadius: '16px',
                                        border: `1px solid ${colors.border}`,
                                        backgroundColor: colors.inputBg,
                                        color: colors.textMain,
                                        cursor: 'pointer'
                                      }}
                                    >
                                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                                        <span style={{ fontSize: '12px', color: colors.textSub, fontWeight: 600 }}>{formatDateKey(day.date_key)}</span>
                                        <span style={{ fontSize: '13px', fontWeight: 700, color: colors.primary }}>
                                          {day.ai_emoji} {day.ai_score !== null ? `${day.ai_score}점` : ''}
                                        </span>
                                      </div>
                                      <div style={{ fontSize: '15px', fontWeight: 800, marginBottom: '6px' }}>{day.title}</div>
                                      {day.one_line_summary && (
                                        <div style={{ fontSize: '13px', color: colors.textBody, marginBottom: day.three_line_summary.length ? '8px' : 0 }}>
                                          {day.one_line_summary}
                                        </div>
                                      )}
                                      {day.three_line_summary.length > 0 && (
                                        <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12.5px', color: colors.textSub, lineHeight: 1.6 }}>
                                          {day.three_line_summary.map((line, i) => (
                                            <li key={i}>{line}</li>
                                          ))}
                                        </ul>
                                      )}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <div style={{ ...cardStyle, textAlign: 'center', padding: '48px 24px', color: colors.textSub }}>
                                이 주간에 작성된 기록이 없어요.
                              </div>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div style={{ ...cardStyle, textAlign: 'center', padding: '60px 24px', color: colors.textSub }}>
                          주간 데이터를 불러오지 못했어요.
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      {/* 월간 통계 뷰 */}
                      <div style={cardStyle}>{renderMonthNav('0')}</div>
                      {insightLoading ? (
                        <div style={{ ...cardStyle, textAlign: 'center', padding: '60px 24px', color: colors.textSub }}>통계를 불러오는 중이에요...</div>
                      ) : insightData && insightData.totalDiaries > 0 ? (
                        <>
                          {Boolean(insightData.lockedDiaries && insightData.lockedDiaries > 0) && (
                            <div
                              style={{
                                ...cardStyle,
                                padding: '12px 16px',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                                fontSize: '13px'
                              }}
                            >
                              <span>🔒 비밀 일기 {insightData.lockedDiaries}건은 통계에서 보호되고 있어요.</span>
                              <button
                                type="button"
                                onClick={() => void promptUnlockSession()}
                                style={{ ...ghostBtn, color: colors.primary, fontSize: '12px', fontWeight: 700 }}
                              >
                                잠금 해제
                              </button>
                            </div>
                          )}

                          <div className="insight-monthly-grid">
                            {/* 좌측: 월간 요약 + 감정 분포 */}
                            <div>
                              <div style={{ ...cardStyle, textAlign: 'center', padding: '32px 24px' }}>
                                <p style={{ fontSize: '16px', margin: '0 0 32px', color: colors.textSub }}>
                                  이 달에는 총 <strong style={{ color: colors.textMain }}>{insightData.totalDiaries}개</strong>의 기록이 모였어요.
                                </p>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <div style={{ flex: 1 }}>
                                    <div style={{ fontSize: '48px', marginBottom: '12px' }}>{insightData.topEmoji}</div>
                                    <div style={{ fontWeight: 700 }}>주로 느낀 감정</div>
                                  </div>
                                  <div style={{ width: '1px', height: '60px', backgroundColor: colors.border }} />
                                  <div style={{ flex: 1 }}>
                                    <div style={{ fontSize: '36px', fontWeight: 800, color: colors.primary, marginBottom: '12px' }}>
                                      {insightData.averageScore}
                                      <span style={{ fontSize: '20px' }}>점</span>
                                    </div>
                                    <div style={{ fontWeight: 700 }}>평균 AI 점수</div>
                                  </div>
                                </div>
                                <p style={{ margin: '24px 0 0', fontSize: '14px', color: colors.textSub }}>
                                  내가 매긴 평균 점수는 <strong style={{ color: colors.textMain }}>{insightData.averageUserScore}점</strong>
                                  {insightData.averageUserScore < insightData.averageScore
                                    ? '이에요. 생각보다 괜찮은 한 달을 보내고 있어요!'
                                    : insightData.averageUserScore > insightData.averageScore
                                      ? '이에요. 스스로에게 후한 편이네요 😊'
                                      : '으로 AI와 같아요.'}
                                </p>
                              </div>

                              {insightData.emojiCounts?.length > 0 && (
                                <div style={cardStyle}>
                                  <h4 style={{ margin: '0 0 16px' }}>감정 분포</h4>
                                  <div style={{ display: 'grid', gap: '10px' }}>
                                    {insightData.emojiCounts.map((item) => (
                                      <div key={item.emoji} style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                                        <span style={{ fontSize: '22px', width: '28px', textAlign: 'center' }}>{item.emoji}</span>
                                        <div style={{ flex: 1, height: '10px', backgroundColor: colors.inputBg, borderRadius: '5px', overflow: 'hidden' }}>
                                          <div
                                            style={{
                                              width: `${Math.round((item.count / maxEmojiCount) * 100)}%`,
                                              height: '100%',
                                              backgroundColor: colors.primary,
                                              borderRadius: '5px'
                                            }}
                                          />
                                        </div>
                                        <span style={{ fontSize: '13px', fontWeight: 700, color: colors.textSub, width: '32px', textAlign: 'right' }}>
                                          {item.count}회
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>

                            {/* 우측: 순수 SVG 점수 추이 그래프 */}
                            <div>
                              {insightData.dailyTrend && insightData.dailyTrend.length > 0 && <ScoreTrendChart trend={insightData.dailyTrend} />}
                            </div>
                          </div>
                        </>
                      ) : insightData && insightData.lockedDiaries && insightData.lockedDiaries > 0 ? (
                        <div style={{ ...cardStyle, textAlign: 'center', padding: '48px 24px' }}>
                          <p style={{ margin: '0 0 16px', color: colors.textSub }}>
                            🔒 이 달의 비밀 일기 {insightData.lockedDiaries}건이 잠겨 있어요.
                          </p>
                          <button
                            type="button"
                            onClick={() => void promptUnlockSession()}
                            style={{ ...primaryBtn, width: 'auto', padding: '12px 24px', fontSize: '14px' }}
                          >
                            잠금 해제하고 통계 보기
                          </button>
                        </div>
                      ) : (
                        <div style={{ ...cardStyle, textAlign: 'center', padding: '60px 24px', color: colors.textSub }}>
                          이 달에 작성된 일기가 없어요.
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* ================= 설정 탭 ================= */}
              {activeTab === 'settings' && (
                <div className="settings-grid">
                  <div>
                    <h3 style={{ margin: '0 0 16px 4px', fontSize: '20px' }}>화면 설정 🎨</h3>
                    <div style={cardStyle}>
                      <label style={{ display: 'block', marginBottom: '12px', fontWeight: 600 }}>테마</label>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        {(
                          [
                            ['system', '시스템'],
                            ['light', '라이트'],
                            ['dark', '다크']
                          ] as [ThemeMode, string][]
                        ).map(([mode, label]) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setTheme(mode)}
                            style={{
                              flex: 1,
                              padding: '12px',
                              borderRadius: '12px',
                              border: `1px solid ${theme === mode ? colors.primary : colors.border}`,
                              background: theme === mode ? colors.primarySoft : colors.inputBg,
                              color: theme === mode ? colors.primary : colors.textMain,
                              fontWeight: 700,
                              cursor: 'pointer',
                              fontSize: '14px'
                            }}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div>
                    <h3 style={{ margin: '0 0 16px 4px', fontSize: '20px' }}>보안 설정 ⚙️</h3>
                    <div style={cardStyle}>
                      <p style={{ margin: '0 0 20px', fontSize: '14px', color: colors.textSub, lineHeight: 1.5 }}>
                        {settings.has_secondary_password
                          ? '🔐 2차 비밀번호가 설정되어 있어요. 비밀번호는 서버에 암호화(해시)된 형태로만 저장돼요.'
                          : '아직 2차 비밀번호가 없어요. 설정하면 앱 잠금과 비밀 일기 잠금을 사용할 수 있어요.'}
                      </p>
                      {settings.has_secondary_password && (
                        <div style={{ marginBottom: '20px' }}>
                          <label style={labelStyle}>현재 2차 비밀번호</label>
                          <input
                            type="password"
                            autoComplete="current-password"
                            placeholder="설정을 바꾸려면 입력하세요"
                            value={secCurrent}
                            onChange={(event) => setSecCurrent(event.target.value)}
                            style={inputStyle}
                          />
                        </div>
                      )}
                      {!secRemove && (
                        <div style={{ marginBottom: '20px' }}>
                          <label style={labelStyle}>{settings.has_secondary_password ? '새 2차 비밀번호 (바꿀 때만 입력)' : '2차 비밀번호 설정'}</label>
                          <input
                            type="password"
                            autoComplete="new-password"
                            placeholder="4자 이상"
                            value={secNew}
                            onChange={(event) => setSecNew(event.target.value)}
                            style={inputStyle}
                          />
                        </div>
                      )}
                      <div style={{ marginBottom: '16px' }}>
                        <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', fontWeight: 600 }}>
                          <input
                            type="checkbox"
                            checked={settings.require_on_login || false}
                            disabled={secRemove}
                            onChange={(event) => setSettings({ ...settings, require_on_login: event.target.checked })}
                            style={checkboxStyle}
                          />
                          앱 켤 때마다 2차 비밀번호 요구
                        </label>
                      </div>
                      <div style={{ marginBottom: '16px' }}>
                        <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', fontWeight: 600 }}>
                          <input
                            type="checkbox"
                            checked={settings.require_on_diary || false}
                            disabled={secRemove}
                            onChange={(event) => setSettings({ ...settings, require_on_diary: event.target.checked })}
                            style={checkboxStyle}
                          />
                          비밀 일기(🔒) 열 때 2차 비밀번호 요구
                        </label>
                      </div>
                      {settings.has_secondary_password && (
                        <div style={{ marginBottom: '16px' }}>
                          <label style={{ display: 'flex', alignItems: 'center', cursor: 'pointer', fontWeight: 600, color: colors.danger }}>
                            <input
                              type="checkbox"
                              checked={secRemove}
                              onChange={(event) => {
                                setSecRemove(event.target.checked);
                                if (event.target.checked) {
                                  setSecNew('');
                                  setSettings({ ...settings, require_on_login: false, require_on_diary: false });
                                }
                              }}
                              style={checkboxStyle}
                            />
                            2차 비밀번호 삭제 (잠금 옵션도 함께 꺼져요)
                          </label>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleSaveSettings()}
                        disabled={secSaving}
                        style={{ ...primaryBtn, marginTop: '8px', background: secSaving ? colors.primaryDisabled : colors.primary }}
                      >
                        {secSaving ? '저장 중...' : '설정 저장하기'}
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </main>
          </div>

          {/* 모바일 전용 하단 고정 탭바 */}
          <div className="mobile-bottomnav">
            {NAV_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '4px',
                  width: '60px'
                }}
              >
                <span style={{ fontSize: '20px', filter: activeTab === tab.id ? 'none' : 'grayscale(100%) opacity(.5)' }}>{tab.icon}</span>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: activeTab === tab.id ? 700 : 500,
                    color: activeTab === tab.id ? colors.textMain : colors.textSub
                  }}
                >
                  {tab.label}
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

export default App;