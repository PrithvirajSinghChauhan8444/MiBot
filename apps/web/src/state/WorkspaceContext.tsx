import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ApiError, USE_MOCKS } from '../api/client';
import { toUserErrorMessage } from '../api/errors';
import {
  listArtifacts as apiListArtifacts,
  shareArtifactToTelegram as apiShareArtifactToTelegram,
} from '../api/artifacts';
import {
  getRedactedAccounts as apiGetRedactedAccounts,
  getSafetyConfig as apiGetSafetyConfig,
  getSystemConfig as apiGetSystemConfig,
  mapBackendSafetyRules,
  mapHelperModelsFromBackend,
  normalizeSafetyMode,
  patchSafetyConfig as apiPatchSafetyConfig,
  patchSystemConfig as apiPatchSystemConfig,
} from '../api/config';
import {
  getEvalRunStatus as apiGetEvalRunStatus,
  listEvalDashboard as apiListEvalDashboard,
  mapEvalSuite,
  startEvalSuiteRun as apiStartEvalSuiteRun,
} from '../api/evals';
import { fetchHelpersCatalog } from '../api/helpers';
import {
  listMcpServers as apiListMcpServers,
  toggleMcpServer as apiToggleMcpServer,
} from '../api/integrations';
import {
  answerCuriosityQuestion as apiAnswerCuriosityQuestion,
  createMemoryEntry as apiCreateMemoryEntry,
  deleteMemoryEntry as apiDeleteMemoryEntry,
  listCuriosityQuestions as apiListCuriosityQuestions,
  listMemoryEntries as apiListMemoryEntries,
  listVaultDocs as apiListVaultDocs,
  updateVaultDoc as apiUpdateVaultDoc,
} from '../api/memory';
import { submitHitlDecision } from '../api/hitl';
import {
  buildHistoryState,
  historyStateForLocation,
  resolveAppLocation,
  workspacePath,
} from '../lib/appRoutes';
import { isDaemonOwnedSession } from '../lib/daemonSessions';
import {
  mapSessionInfoToChatSession,
  mergeCatalogWithFallbackHelpers,
} from '../api/mappers';
import {
  cancelTurn as apiCancelTurn,
  createSession as apiCreateSession,
  deleteSession as apiDeleteSession,
  getSession as apiGetSession,
  listSessions as apiListSessions,
  patchSession as apiPatchSession,
  retryTurn as apiRetryTurn,
  submitTurn as apiSubmitTurn,
  uploadAttachments as apiUploadAttachments,
} from '../api/sessions';
import {
  createSessionStream,
  type OutboundEventDto,
  type StreamConnectionStatus,
} from '../api/stream';
import {
  listNotifications as apiListNotifications,
  markNotificationsRead as apiMarkNotificationsRead,
} from '../api/notifications';
import {
  listPersonas as apiListPersonas,
  setActivePersona as apiSetActivePersona,
  type PersonaInfoDto,
} from '../api/personas';
import {
  createScheduleItem as apiCreateScheduleItem,
  deleteScheduleItem as apiDeleteScheduleItem,
  listSchedules as apiListSchedules,
  mapScheduledItemToEvent,
  resolveEventRunAt,
} from '../api/schedule';
import {
  createSignalTask as apiCreateSignalTask,
  deleteSignalTask as apiDeleteSignalTask,
  listSignalTasks as apiListSignalTasks,
  MANUAL_TASK_SIGNAL,
  mapSignalTaskToTodo,
  updateSignalTask as apiUpdateSignalTask,
} from '../api/signals';
import {
  getSpeechConfig as apiGetSpeechConfig,
  mapBackendSpeechToSettings,
  updateSpeechConfig as apiUpdateSpeechConfig,
} from '../api/speech';
import { fetchMascotsConfig as apiFetchMascotsConfig } from '../api/mascots';
import { parseProfileMarkdown } from '../features/config/profileMarkdown';
import {
  DEFAULT_USER_NAME,
  isPlaceholderUserName,
  resolveUserDisplayName,
} from '../lib/userName';
import {
  formatSyncedAtLabel,
  getWorkspaceSync as apiGetWorkspaceSync,
  mapSyncedAssignment,
  mapSyncedEventToScheduleEvent,
  mapSyncedTaskToTodo,
  readCachedWorkspaceSync,
  triggerWorkspaceSync as apiTriggerWorkspaceSync,
  updateSyncedTaskStatus as apiUpdateSyncedTaskStatus,
  type AccountSyncResult,
  type SyncedEmailSummary,
  type WorkspaceSyncSnapshot,
} from '../api/workspaceSync';
import {
  buildSpeechUpdatePayload,
  playSynthesizedSpeech,
} from './speech/speechActions';
import { SpeechPlaybackController } from './speech/speechPlayer';
import {
  useVoiceController,
  type VoiceController,
} from './voice/useVoiceController';
import {
  clearStoredAgentAppearance,
  loadStoredAgentAppearance,
  saveStoredAgentAppearance,
} from './appearance/appearanceStorage';
import { SPECIALIST_HELPERS } from '../data/helpers';
import { INITIAL_ARTIFACTS } from '../data/mockArtifacts';
import { INITIAL_APP_CONFIG } from '../data/mockConfig';
import {
  EVAL_TREND_HISTORY,
  INITIAL_EVAL_SUITES,
  MODEL_EVAL_COMPARISON,
} from '../data/mockEvals';
import {
  INITIAL_MCP_PLUGINS,
  INITIAL_SPEECH_SETTINGS,
} from '../data/mockIntegrations';
import {
  INITIAL_CURIOSITY_QUESTIONS,
  INITIAL_MEMORIES,
  INITIAL_VAULT_DOCS,
} from '../data/mockMemories';
import { INITIAL_NOTIFICATIONS } from '../data/mockNotifications';
import { buildSimulatedAssistantTurn } from '../data/mockResponder';
import {
  INITIAL_ASSIGNMENTS,
  INITIAL_SCHEDULE_EVENTS,
  INITIAL_TASKS,
} from '../data/mockSchedule';
import { INITIAL_SESSIONS } from '../data/mockSessions';
import type {
  AgentAppearanceSettings,
  HelperId,
  HelperVisualConfig,
  SpecialistHelper,
} from '../types/agent';
import { applyStreamEventToSessions } from './streamReducer';
import { hasPendingTurnMessages } from './turnMessages';
import { generateTraceId, turnCollectorKey } from '../lib/turnTrace';
import {
  getMessageApprovals,
  hasPendingApproval,
  type ChatMessage,
  type ChatSession,
  type ComposerAttachment,
  type PlanStepStatus,
  type SessionFilterTab,
} from '../types/chat';
import type { AppConfig, SafetyMode } from '../types/config';
import type {
  EvalSuite,
  EvalTelemetry,
  EvalTrendPoint,
  ModelEvalScore,
} from '../types/evals';
import type {
  ArtifactItem,
  CalendarColorName,
  CourseAssignment,
  CuriosityQuestion,
  McpPlugin,
  MemoryEntry,
  MemoryTier,
  NotificationItem,
  ScheduleEvent,
  SpeechSettings,
  TodoTask,
  VaultDocument,
} from '../types/memory';
import type {
  ConfigTab,
  HistoryPanelMode,
  MemoryTab,
  NavRoute,
} from '../types/navigation';
import { useNow } from '../hooks/useNow';
import {
  compareDue,
  formatRelativeDayLabel,
  formatTimeOfDay,
  parseDue,
  parseTimeRange,
  startOfDay,
} from '../lib/datetime';

interface WorkspaceContextValue {
  activeRoute: NavRoute;
  setActiveRoute: (route: NavRoute) => void;
  configTab: ConfigTab;
  setConfigTab: (tab: ConfigTab) => void;
  memoryTab: MemoryTab;
  setMemoryTab: (tab: MemoryTab) => void;
  historyMode: HistoryPanelMode;
  setHistoryMode: (mode: HistoryPanelMode) => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (open: boolean) => void;
  mobileHistoryOpen: boolean;
  setMobileHistoryOpen: (open: boolean) => void;
  floatingChatOpen: boolean;
  setFloatingChatOpen: (open: boolean) => void;

  sessions: ChatSession[];
  activeSessionId: string | null;
  activeSession: ChatSession | null;
  helpers: SpecialistHelper[];
  streamStatus: StreamConnectionStatus;
  backendError: string | null;
  clearBackendError: () => void;
  selectSession: (sessionId: string) => void;
  createNewChat: () => void;
  clearActiveSession: () => void;
  submitPrompt: (
    prompt: string,
    helper?: HelperId,
    attachments?: ComposerAttachment[]
  ) => void;
  cancelTurn: (sessionId: string) => void;
  retryTurn: (sessionId: string) => void;

  selectedHelper: HelperId;
  setSelectedHelper: (helper: HelperId) => void;
  helperFilter: HelperId | 'all';
  setHelperFilter: (helper: HelperId | 'all') => void;

  historySearch: string;
  setHistorySearch: (q: string) => void;
  historyFilterTab: SessionFilterTab;
  setHistoryFilterTab: (tab: SessionFilterTab) => void;
  checkedSessionIds: string[];
  toggleSessionChecked: (id: string) => void;
  clearCheckedSessions: () => void;
  archiveSessions: (ids: string[]) => void;
  deleteSessions: (ids: string[]) => void;
  togglePinSession: (id: string) => void;

  resolveApproval: (
    sessionId: string,
    approvalId: string,
    decision: 'approved' | 'declined',
    secret?: string
  ) => void;
  pendingApprovalCount: number;

  memories: MemoryEntry[];
  addMemory: (tier: MemoryTier, title: string, detail: string) => void;
  deleteMemory: (id: string) => void;

  vaultDocs: VaultDocument[];
  updateVaultDoc: (id: string, content: string) => void;
  curiosityQuestions: CuriosityQuestion[];
  answerCuriosityQuestion: (id: string, answer: string) => void;

  scheduleEvents: ScheduleEvent[];
  addScheduleEvent: (input: {
    title: string;
    timeRange: string;
    dayLabel: string;
    calendarName: string;
    color?: CalendarColorName;
    location?: string;
    startIso?: string;
    recurrence?: string;
  }) => void;
  deleteScheduleEvent: (id: string) => void;
  tasks: TodoTask[];
  addTask: (title: string, dueLabel: string, listName: string) => void;
  toggleTask: (id: string) => void;
  deleteTask: (id: string) => void;
  assignments: CourseAssignment[];
  syncedEmails: SyncedEmailSummary[];
  workspaceSyncAccounts: AccountSyncResult[];
  lastGoogleSyncLabel: string;
  isGoogleSyncing: boolean;
  syncGoogleWorkspace: () => void;

  evalSuites: EvalSuite[];
  evalTrend: EvalTrendPoint[];
  modelEvalScores: ModelEvalScore[];
  evalTelemetry: EvalTelemetry | null;
  refreshEvals: () => Promise<void>;
  runEvalSuite: (suiteId: string) => Promise<void>;

  artifacts: ArtifactItem[];
  refreshArtifacts: () => Promise<void>;
  shareArtifactToTelegram: (id: string) => void;

  mcpPlugins: McpPlugin[];
  toggleMcpPlugin: (id: string) => void;
  speechSettings: SpeechSettings;
  updateSpeechSettings: (patch: Partial<SpeechSettings>) => void;
  synthesizeAndPlaySpeech: (text: string) => Promise<void>;
  isSpeaking: boolean;
  stopSpeaking: () => void;
  turnCompletionSeq: number;
  turnSettledSeq: number;
  voice: VoiceController;

  personas: PersonaInfoDto[];
  activePersona: string;
  setActivePersona: (personaId: string) => void;

  notifications: NotificationItem[];
  unreadNotificationCount: number;
  markAllNotificationsRead: () => void;
  markNotificationRead: (id: string) => void;

  config: AppConfig;
  availableModels: string[];
  refreshConfig: () => Promise<void>;
  updateConfig: (patch: Partial<AppConfig>) => void;
  setSafetyMode: (mode: SafetyMode) => void;
  toggleSafetyRule: (ruleId: string) => void;
  setHelperModel: (helperId: HelperId, model: string) => void;
  updateAgentAppearance: (patch: Partial<AgentAppearanceSettings>) => void;
  updateHelperVisual: (helperId: HelperId, patch: Partial<HelperVisualConfig>) => void;
  resetAgentAppearance: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export const WorkspaceProvider: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const initialResolvedLocationRef = useRef<ReturnType<
    typeof resolveAppLocation
  > | null>(null);
  if (initialResolvedLocationRef.current === null) {
    initialResolvedLocationRef.current = resolveAppLocation(
      window.location.pathname,
      window.location.hash
    );
  }
  const initialLocation = initialResolvedLocationRef.current.location;
  const initialSessionId =
    initialLocation.kind === 'workspace' ? initialLocation.sessionId : null;
  const hydrateSessionDetailRef = useRef<(sessionId: string) => void>(() => {});
  const replaceNextPathRef = useRef(false);
  const [activeRoute, setActiveRoute] = useState<NavRoute>(
    initialLocation.kind === 'workspace' ? initialLocation.route : 'home'
  );
  const [configTab, setConfigTab] = useState<ConfigTab>('general');
  const [memoryTab, setMemoryTab] = useState<MemoryTab>('entries');
  const [historyMode, setHistoryMode] = useState<HistoryPanelMode>(
    initialLocation.kind === 'workspace' && initialLocation.historyExpanded
      ? 'expanded'
      : 'compact'
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);
  const [floatingChatOpen, setFloatingChatOpen] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    initialSessionId
  );

  useEffect(() => {
    const resolved = resolveAppLocation(
      window.location.pathname,
      window.location.hash
    );
    if (!resolved.redirectTo) return;
    const historyState = historyStateForLocation(resolved.location);
    window.history.replaceState(historyState, '', resolved.redirectTo);
  }, []);

  useEffect(() => {
    if (initialSessionId) {
      hydrateSessionDetailRef.current(initialSessionId);
    }
  }, [initialSessionId]);

  useEffect(() => {
    const applyLocation = () => {
      const resolved = resolveAppLocation(
        window.location.pathname,
        window.location.hash
      );
      if (resolved.redirectTo) {
        const historyState = historyStateForLocation(resolved.location);
        window.history.replaceState(historyState, '', resolved.redirectTo);
      }
      if (resolved.location.kind !== 'workspace') return;
      setActiveRoute(resolved.location.route);
      setHistoryMode(resolved.location.historyExpanded ? 'expanded' : 'compact');
      setActiveSessionId(resolved.location.sessionId);
      if (resolved.location.sessionId) {
        hydrateSessionDetailRef.current(resolved.location.sessionId);
      }
    };
    const handlePopState = () => applyLocation();
    const handleHashChange = () => {
      if (window.location.hash.startsWith('#/')) {
        applyLocation();
      }
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handleHashChange);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handleHashChange);
    };
  }, []);

  useEffect(() => {
    const sessionId =
      activeRoute === 'home' && historyMode !== 'expanded'
        ? activeSessionId
        : null;
    const nextPath = workspacePath(
      activeRoute,
      historyMode === 'expanded',
      sessionId
    );
    if (window.location.pathname === nextPath) {
      replaceNextPathRef.current = false;
      return;
    }
    const historyState = buildHistoryState(activeRoute, historyMode);
    if (replaceNextPathRef.current) {
      replaceNextPathRef.current = false;
      window.history.replaceState(historyState, '', nextPath);
      return;
    }
    window.history.pushState(historyState, '', nextPath);
  }, [activeRoute, historyMode, activeSessionId]);

  const [sessions, setSessions] = useState<ChatSession[]>(
    USE_MOCKS ? INITIAL_SESSIONS : []
  );
  const [helpers, setHelpers] = useState<SpecialistHelper[]>(SPECIALIST_HELPERS);
  const [streamStatus, setStreamStatus] = useState<StreamConnectionStatus>(
    USE_MOCKS ? 'connected' : 'offline'
  );
  const streamConnectedRef = useRef(USE_MOCKS);
  const streamReadyWaitersRef = useRef<Array<() => void>>([]);
  const [backendError, setBackendError] = useState<string | null>(null);
  const clearBackendError = useCallback(() => setBackendError(null), []);
  const lastPromptSubmitAtRef = useRef(0);
  const reportBackendError = useCallback((fallback: string, err: unknown) => {
    setBackendError(toUserErrorMessage(err, fallback));
  }, []);
  const [selectedHelper, setSelectedHelperState] = useState<HelperId>('auto');
  const [helperFilter, setHelperFilter] = useState<HelperId | 'all'>('all');

  const [historySearch, setHistorySearch] = useState('');
  const [historyFilterTab, setHistoryFilterTab] = useState<SessionFilterTab>('all');
  const [checkedSessionIds, setCheckedSessionIds] = useState<string[]>([]);

  const [memories, setMemories] = useState<MemoryEntry[]>(
    USE_MOCKS ? INITIAL_MEMORIES : []
  );
  const [vaultDocs, setVaultDocs] = useState<VaultDocument[]>(
    USE_MOCKS ? INITIAL_VAULT_DOCS : []
  );
  const [curiosityQuestions, setCuriosityQuestions] = useState<CuriosityQuestion[]>(
    USE_MOCKS ? INITIAL_CURIOSITY_QUESTIONS : []
  );

  const [initialWorkspaceSync] = useState<WorkspaceSyncSnapshot | undefined>(
    () => (USE_MOCKS ? undefined : readCachedWorkspaceSync())
  );
  const [scheduleEvents, setScheduleEvents] = useState<ScheduleEvent[]>(
    USE_MOCKS
      ? INITIAL_SCHEDULE_EVENTS
      : initialWorkspaceSync?.events.map(mapSyncedEventToScheduleEvent) ?? []
  );
  const [tasks, setTasks] = useState<TodoTask[]>(
    USE_MOCKS
      ? INITIAL_TASKS
      : initialWorkspaceSync?.tasks.map(mapSyncedTaskToTodo) ?? []
  );
  const [assignments, setAssignments] = useState<CourseAssignment[]>(
    USE_MOCKS
      ? INITIAL_ASSIGNMENTS
      : initialWorkspaceSync?.assignments.map(mapSyncedAssignment) ?? []
  );
  const [syncedEmails, setSyncedEmails] = useState<SyncedEmailSummary[]>(
    initialWorkspaceSync?.emails ?? []
  );
  const [workspaceSyncAccounts, setWorkspaceSyncAccounts] = useState<
    AccountSyncResult[]
  >(initialWorkspaceSync?.accounts ?? []);
  const [isGoogleSyncing, setIsGoogleSyncing] = useState(!USE_MOCKS);
  const [googleSyncFailed, setGoogleSyncFailed] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(
    initialWorkspaceSync?.synced_at ?? null
  );
  const now = useNow(30_000);
  const [evalSuites, setEvalSuites] = useState<EvalSuite[]>(
    USE_MOCKS ? INITIAL_EVAL_SUITES : []
  );
  const [evalTrend, setEvalTrend] = useState<EvalTrendPoint[]>(
    USE_MOCKS ? EVAL_TREND_HISTORY : []
  );
  const [modelEvalScores, setModelEvalScores] = useState<ModelEvalScore[]>(
    USE_MOCKS ? MODEL_EVAL_COMPARISON : []
  );
  const [evalTelemetry, setEvalTelemetry] = useState<EvalTelemetry | null>(
    null
  );

  const refreshEvals = useCallback(async (): Promise<void> => {
    if (USE_MOCKS) return;
    const dash = await apiListEvalDashboard();
    setEvalSuites(dash.suites);
    setEvalTrend(dash.trend);
    setModelEvalScores(dash.modelScores);
    setEvalTelemetry(dash.telemetry);
    setBackendError(null);
  }, []);

  const [artifacts, setArtifacts] = useState<ArtifactItem[]>(
    USE_MOCKS ? INITIAL_ARTIFACTS : []
  );
  const [mcpPlugins, setMcpPlugins] = useState<McpPlugin[]>(
    USE_MOCKS ? INITIAL_MCP_PLUGINS : []
  );
  const [speechSettings, setSpeechSettings] = useState<SpeechSettings>(
    INITIAL_SPEECH_SETTINGS
  );
  const speechSettingsRef = useRef(speechSettings);
  speechSettingsRef.current = speechSettings;
  const speechPlayerRef = useRef<SpeechPlaybackController | null>(null);
  if (!speechPlayerRef.current) {
    speechPlayerRef.current = new SpeechPlaybackController();
  }
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [turnCompletionSeq, setTurnCompletionSeq] = useState(0);
  const [turnSettledSeq, setTurnSettledSeq] = useState(0);
  const activeSessionIdRef = useRef(activeSessionId);
  activeSessionIdRef.current = activeSessionId;
  const suppressLocalTTSRef = useRef(false);
  const setSuppressLocalTTS = useCallback((suppressed: boolean) => {
    suppressLocalTTSRef.current = suppressed;
  }, []);
  const answerCollectorsRef = useRef<Map<string, { text: string; agent: string }>>(
    new Map()
  );
  const lastUserPromptRef = useRef<Record<string, string>>({});

  useEffect(() => {
    const player = speechPlayerRef.current;
    if (!player) return;
    return player.subscribe(setIsSpeaking);
  }, []);

  const stopSpeaking = useCallback(() => {
    speechPlayerRef.current?.stop();
  }, []);

  const speakAssistantText = useCallback(
    async (text: string, userPrompt?: string) => {
      const settings = speechSettingsRef.current;
      if (!settings.enabled || !text.trim()) return;
      try {
        await playSynthesizedSpeech(
          text,
          settings,
          speechPlayerRef.current ?? undefined,
          { userPrompt, channel: 'web' }
        );
      } catch (err) {
        reportBackendError('Speech playback failed', err);
      }
    },
    [reportBackendError]
  );
  const [personas, setPersonas] = useState<PersonaInfoDto[]>([]);
  const [activePersona, setActivePersonaState] = useState<string>('buddy');

  const [notifications, setNotifications] = useState<NotificationItem[]>(
    USE_MOCKS ? INITIAL_NOTIFICATIONS : []
  );
  const [config, setConfig] = useState<AppConfig>(() => ({
    ...INITIAL_APP_CONFIG,
    userName: USE_MOCKS ? INITIAL_APP_CONFIG.userName : DEFAULT_USER_NAME,
    agentAppearance: loadStoredAgentAppearance(INITIAL_APP_CONFIG.agentAppearance),
  }));
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const attemptedApprovalHydrationRef = useRef<Set<string>>(new Set());

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) ?? null,
    [sessions, activeSessionId]
  );

  const pendingApprovalCount = useMemo(() => {
    let count = 0;
    for (const session of sessions) {
      if (session.messages.length === 0) {
        count += session.pendingApprovals ?? 0;
        continue;
      }
      for (const msg of session.messages) {
        for (const approval of getMessageApprovals(msg)) {
          if (approval.status === 'pending') {
            count += 1;
          }
        }
      }
    }
    return count;
  }, [sessions]);

  const unreadNotificationCount = useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications]
  );

  const lastGoogleSyncLabel = useMemo(() => {
    if (isGoogleSyncing) return 'Syncing…';
    if (googleSyncFailed) return 'Sync failed';
    return formatSyncedAtLabel(lastSyncedAt, now);
  }, [isGoogleSyncing, googleSyncFailed, lastSyncedAt, now]);

  const refreshSessionsList = useCallback(async () => {
    if (USE_MOCKS) return;
    try {
      const [activeList, archivedList] = await Promise.all([
        apiListSessions({ tab: 'all' }),
        apiListSessions({ tab: 'archived' }),
      ]);
      const combined = [...activeList, ...archivedList].filter(
        (info) => !isDaemonOwnedSession(info.session_id, info.channel)
      );
      setSessions((prev) => {
        const existingById = new Map(prev.map((s) => [s.id, s]));
        return combined.map((info) => {
          const existing = existingById.get(info.session_id);
          const mapped = mapSessionInfoToChatSession(info);
          if (!existing || existing.messages.length === 0) return mapped;
          const pendingLocal = hasPendingTurnMessages(existing.messages);
          return {
            ...mapped,
            pinned: existing.pinned,
            messages: existing.messages,
            helpers:
              existing.helpers.length > 0 ? existing.helpers : mapped.helpers,
            retryable: pendingLocal ? false : existing.retryable,
            failedCalls: pendingLocal ? undefined : existing.failedCalls,
            inFlight: pendingLocal ? true : mapped.inFlight,
            inFlightSince: pendingLocal ? existing.inFlightSince : mapped.inFlightSince,
            status: pendingLocal
              ? mapped.status === 'needs_approval'
                ? 'needs_approval'
                : 'active'
              : mapped.status,
          };
        });
      });
      setBackendError(null);
    } catch (err) {
      setBackendError(toUserErrorMessage(err, 'Unable to reach backend'));
    }
  }, []);

  const hydrateSessionDetail = useCallback(async (sessionId: string) => {
    if (USE_MOCKS) return;
    try {
      const detail = await apiGetSession(sessionId);
      const hydrated = mapSessionInfoToChatSession(detail.session, detail);
      setSessions((prev) => {
        const existing = prev.find((s) => s.id === sessionId);
        const pendingLocal = existing
          ? hasPendingTurnMessages(existing.messages)
          : false;
        const withPreservedFlags =
          existing && !detail.snapshot
            ? {
                ...hydrated,
                retryable: existing.retryable,
                failedCalls: existing.failedCalls,
              }
            : hydrated;
        const merged = pendingLocal && existing
          ? {
              ...withPreservedFlags,
              messages: existing.messages,
              inFlight: true,
              inFlightSince: existing.inFlightSince,
              status:
                withPreservedFlags.status === 'needs_approval'
                  ? ('needs_approval' as const)
                  : ('active' as const),
            }
          : withPreservedFlags;
        const exists = Boolean(existing);
        const next = exists
          ? prev.map((s) => (s.id === sessionId ? merged : s))
          : [merged, ...prev];
        return detail.snapshot
          ? applyStreamEventToSessions(next, 'snapshot', detail.snapshot)
          : next;
      });
      setBackendError(null);
    } catch (err) {
      setBackendError(toUserErrorMessage(err, 'Failed to load session'));
    }
  }, []);
  hydrateSessionDetailRef.current = hydrateSessionDetail;

  const refreshOperationalData = useCallback(async (forceGoogleSync = false) => {
    if (USE_MOCKS) return;
    setIsGoogleSyncing(true);
    setGoogleSyncFailed(false);
    try {
      const scheduleRefresh = apiListSchedules()
        .then((items) => {
          const localEvents = items.map((item, idx) =>
            mapScheduledItemToEvent(item, idx)
          );
          setScheduleEvents((previous) =>
            mergeScheduleEvents(
              localEvents,
              previous.filter((event) => event.source === 'google_calendar')
            )
          );
        })
        .catch((err) => {
          reportBackendError('Failed to load schedules', err);
        });
      const taskRefresh = apiListSignalTasks()
        .then((list) => {
          const localTasks = list.map(mapSignalTaskToTodo);
          setTasks((previous) =>
            mergeTasks(
              localTasks,
              previous.filter((task) => task.source === 'google_tasks')
            )
          );
        })
        .catch((err) => {
          reportBackendError('Failed to load signal tasks', err);
        });
      const syncRefresh = (forceGoogleSync
        ? apiTriggerWorkspaceSync()
        : apiGetWorkspaceSync()
      )
        .then((sync) => {
          const syncedEvents = sync.events.map(mapSyncedEventToScheduleEvent);
          const syncedTasks = sync.tasks.map(mapSyncedTaskToTodo);
          setScheduleEvents((previous) =>
            mergeScheduleEvents(
              previous.filter((event) => event.source !== 'google_calendar'),
              syncedEvents
            )
          );
          setTasks((previous) =>
            mergeTasks(
              previous.filter((task) => task.source !== 'google_tasks'),
              syncedTasks
            )
          );
          setAssignments(
            sortAssignments(sync.assignments.map(mapSyncedAssignment))
          );
          setSyncedEmails(sync.emails);
          setWorkspaceSyncAccounts(sync.accounts);
          setLastSyncedAt(sync.synced_at);
          return sync;
        })
        .catch((err) => {
          reportBackendError('Failed to sync Google Workspace', err);
          setGoogleSyncFailed(true);
          return null;
        });
      const notificationsRefresh = apiListNotifications()
        .then(setNotifications)
        .catch((err) => reportBackendError('Failed to load notifications', err));

      await Promise.all([
        scheduleRefresh,
        taskRefresh,
        syncRefresh,
        notificationsRefresh,
      ]);
    } finally {
      setIsGoogleSyncing(false);
    }
  }, [reportBackendError]);

  const refreshConfigAndIntegrations = useCallback(async () => {
    if (USE_MOCKS) return;
    await Promise.all([
      apiGetSystemConfig()
        .then((sys) => {
          if (Array.isArray(sys.available_models)) {
            setAvailableModels(sys.available_models);
          }
          setConfig((prev) => ({
            ...prev,
            userName: !isPlaceholderUserName(sys.user_name)
              ? sys.user_name.trim()
              : !isPlaceholderUserName(prev.userName)
              ? prev.userName
              : DEFAULT_USER_NAME,
            userHandle: sys.user_handle || prev.userHandle,
            timezone: sys.timezone || prev.timezone,
            defaultModel: sys.active_model || sys.default_model || prev.defaultModel,
            fallbackModels: Array.isArray(sys.fallback_models)
              ? sys.fallback_models
              : prev.fallbackModels,
            thinkingBudget:
              typeof sys.thinking_budget === 'number' && sys.thinking_budget > 0
                ? sys.thinking_budget
                : prev.thinkingBudget,
            useLocalOllama: sys.use_local_ollama,
            proactiveMailWatcher: sys.enable_mail_watcher,
            enableScheduler:
              typeof sys.enable_scheduler === 'boolean'
                ? sys.enable_scheduler
                : prev.enableScheduler,
            safetyMode: normalizeSafetyMode(sys.safety_mode),
            helperModels: {
              ...prev.helperModels,
              ...mapHelperModelsFromBackend(sys.helper_models),
            },
          }));
        })
        .catch((err) => reportBackendError('Failed to load system config', err)),
      apiGetSafetyConfig()
        .then((sf) => {
          setConfig((prev) => ({
            ...prev,
            safetyMode: normalizeSafetyMode(sf.safety_mode),
            safetyRules:
              sf.rules && sf.rules.length > 0
                ? mapBackendSafetyRules(sf.rules)
                : prev.safetyRules,
          }));
        })
        .catch((err) => reportBackendError('Failed to load safety config', err)),
      apiGetRedactedAccounts()
        .then((accounts) => {
          setConfig((prev) => ({ ...prev, connectedAccounts: accounts }));
        })
        .catch((err) => reportBackendError('Failed to load connected accounts', err)),
      apiListMcpServers()
        .then((servers) => setMcpPlugins(servers))
        .catch((err) => reportBackendError('Failed to load MCP servers', err)),
      apiFetchMascotsConfig()
        .then((mascots) => {
          setConfig((prev) => {
            const nextAppearance: AgentAppearanceSettings = {
              ...prev.agentAppearance,
              mascotDesigns: mascots.designs,
              agentAssignments: mascots.assignments,
            };
            saveStoredAgentAppearance(nextAppearance);
            return { ...prev, agentAppearance: nextAppearance };
          });
        })
        .catch(() => {
          // Keep locally cached mascot designs/assignments if backend mascots endpoint is unavailable.
        }),
    ]);
  }, [reportBackendError]);

  const refreshArtifacts = useCallback(async () => {
    if (USE_MOCKS) return;
    await apiListArtifacts()
      .then(setArtifacts)
      .catch((err) => reportBackendError('Failed to load artifacts', err));
  }, [reportBackendError]);

  useEffect(() => {
    if (USE_MOCKS) return;
    void refreshSessionsList();
    void refreshOperationalData(true);
    void refreshConfigAndIntegrations();
    void refreshArtifacts();
    void apiListVaultDocs()
      .then(setVaultDocs)
      .catch((err) => reportBackendError('Failed to load profile vault document', err));
    void fetchHelpersCatalog()
      .then((catalog) => {
        setHelpers(
          mergeCatalogWithFallbackHelpers(catalog.helpers, SPECIALIST_HELPERS)
        );
      })
      .catch((err) => reportBackendError('Failed to load helpers catalog', err));
  }, [
    refreshSessionsList,
    refreshOperationalData,
    refreshConfigAndIntegrations,
    refreshArtifacts,
    reportBackendError,
  ]);

  useEffect(() => {
    if (USE_MOCKS) return;
    const profileDoc = vaultDocs.find((doc) => doc.filename === 'profile.md');
    if (!profileDoc) return;
    const parsedName = parseProfileMarkdown(profileDoc.content).name;
    if (isPlaceholderUserName(parsedName)) return;
    setConfig((prev) =>
      isPlaceholderUserName(prev.userName)
        ? { ...prev, userName: resolveUserDisplayName(parsedName) }
        : prev
    );
  }, [vaultDocs]);

  useEffect(() => {
    if (USE_MOCKS) return;
    if (activeRoute === 'daily' || activeRoute === 'schedule') {
      void refreshOperationalData();
    } else if (activeRoute === 'config' || activeRoute === 'integrations') {
      void refreshConfigAndIntegrations();
      if (activeRoute === 'config') {
        void apiListVaultDocs()
          .then(setVaultDocs)
          .catch((err) => reportBackendError('Failed to load profile vault document', err));
      }
      void apiListPersonas()
        .then((res) => {
          setPersonas(res.personas ?? []);
          if (res.active_persona) setActivePersonaState(res.active_persona);
        })
        .catch((err) => reportBackendError('Failed to load personas', err));
      void apiGetSpeechConfig()
        .then((cfg) => setSpeechSettings(mapBackendSpeechToSettings(cfg)))
        .catch((err) => reportBackendError('Failed to load speech config', err));
    } else if (activeRoute === 'memory') {
      void Promise.all([
        apiListMemoryEntries()
          .then(setMemories)
          .catch((err) => reportBackendError('Failed to load memories', err)),
        apiListVaultDocs()
          .then(setVaultDocs)
          .catch((err) => reportBackendError('Failed to load vault documents', err)),
        apiListCuriosityQuestions()
          .then(setCuriosityQuestions)
          .catch((err) => reportBackendError('Failed to load curiosity questions', err)),
      ]);
    } else if (activeRoute === 'artifacts') {
      void refreshArtifacts();
    } else if (activeRoute === 'evals') {
      void refreshEvals().catch((err) =>
        reportBackendError('Failed to load eval suites', err)
      );
    } else if (activeRoute === 'approvals') {
      const pendingUnhydrated = sessions.filter(
        (s) =>
          s.messages.length === 0 &&
          (s.status === 'needs_approval' || (s.pendingApprovals ?? 0) > 0) &&
          !attemptedApprovalHydrationRef.current.has(s.id)
      );
      if (pendingUnhydrated.length > 0) {
        for (const s of pendingUnhydrated) {
          attemptedApprovalHydrationRef.current.add(s.id);
        }
        void Promise.all(
          pendingUnhydrated.map((s) => hydrateSessionDetail(s.id))
        );
      }
    } else {
      attemptedApprovalHydrationRef.current.clear();
    }
  }, [
    activeRoute,
    refreshOperationalData,
    refreshConfigAndIntegrations,
    refreshArtifacts,
    refreshEvals,
    reportBackendError,
    hydrateSessionDetail,
    sessions,
  ]);

  const waitForStreamReady = useCallback((timeoutMs = 1500) => {
    if (USE_MOCKS || streamConnectedRef.current) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      streamReadyWaitersRef.current.push(done);
      window.setTimeout(done, timeoutMs);
    });
  }, []);

  useEffect(() => {
    if (USE_MOCKS) return;
    const stop = createSessionStream({
      onStatusChange: (status) => {
        setStreamStatus(status);
        streamConnectedRef.current = status === 'connected';
        if (status === 'connected' && streamReadyWaitersRef.current.length > 0) {
          const waiters = streamReadyWaitersRef.current.splice(0);
          waiters.forEach((resolve) => resolve());
        }
      },
      onEvent: (eventName, payload) => {
        const ev =
          payload && typeof payload === 'object'
            ? (payload as OutboundEventDto)
            : null;
        if (ev?.session_id) {
          const traceId = (ev.trace_id || '').trim() || undefined;
          const collectorKey = turnCollectorKey(ev.session_id, traceId);
          if (eventName === 'PHASE_CHANGE' && ev.phase === 'PLANNING') {
            answerCollectorsRef.current.delete(collectorKey);
          }
          if (eventName === 'TOKEN_CHUNK' && ev.text_delta) {
            const existing = answerCollectorsRef.current.get(collectorKey) ?? {
              text: '',
              agent: '',
            };
            const incomingAgent = (ev.agent_name ?? '').trim().toLowerCase();
            let nextText = existing.text;
            if (
              incomingAgent === 'summarizer' &&
              existing.agent &&
              existing.agent !== 'summarizer'
            ) {
              nextText = '';
            }
            nextText += ev.text_delta;
            answerCollectorsRef.current.set(collectorKey, {
              text: nextText,
              agent: incomingAgent || existing.agent,
            });
          }
          if (eventName === 'TURN_COMPLETE') {
            const collected =
              answerCollectorsRef.current.get(collectorKey) ??
              answerCollectorsRef.current.get(ev.session_id);
            answerCollectorsRef.current.delete(collectorKey);
            const finalText = (collected?.text || ev.text_delta || '').trim();
            const shouldSpeak =
              !suppressLocalTTSRef.current &&
              ev.session_id === activeSessionIdRef.current &&
              Boolean(finalText) &&
              speechSettingsRef.current.enabled;
            if (shouldSpeak) {
              const userPrompt =
                lastUserPromptRef.current[collectorKey] ??
                lastUserPromptRef.current[ev.session_id];
              void speakAssistantText(finalText, userPrompt).finally(() =>
                setTurnSettledSeq((seq) => seq + 1)
              );
            } else {
              setTurnSettledSeq((seq) => seq + 1);
            }
            setTurnCompletionSeq((seq) => seq + 1);
          }
          if (eventName === 'TURN_ERROR' || eventName === 'TURN_CANCELLED') {
            answerCollectorsRef.current.delete(collectorKey);
            setTurnCompletionSeq((seq) => seq + 1);
            setTurnSettledSeq((seq) => seq + 1);
          }
        }
        setSessions((prev) =>
          applyStreamEventToSessions(prev, eventName, payload)
        );
        if (
          eventName === 'TURN_COMPLETE' ||
          eventName === 'TURN_ERROR' ||
          eventName === 'TURN_CANCELLED'
        ) {
          void refreshSessionsList();
        }
        if (eventName === 'HITL_REQUEST' || eventName === 'SYSTEM_LOG') {
          void apiListNotifications()
            .then((items) => setNotifications(items))
            .catch((err) => reportBackendError('Failed to refresh notifications', err));
        }
        if (eventName === 'AUTH_SUCCESS') {
          void apiGetRedactedAccounts()
            .then((accounts) =>
              setConfig((prev) => ({ ...prev, connectedAccounts: accounts }))
            )
            .catch((err) =>
              reportBackendError('Failed to refresh connected accounts', err)
            );
        }
        if (eventName === 'AGENT_STATUS_CHANGED') {
          void fetchHelpersCatalog()
            .then((catalog) => {
              setHelpers(
                mergeCatalogWithFallbackHelpers(catalog.helpers, SPECIALIST_HELPERS)
              );
            })
            .catch((err) => reportBackendError('Failed to refresh helpers catalog', err));
        }
      },
    });
    return () => {
      streamConnectedRef.current = false;
      stop();
    };
  }, [refreshSessionsList, reportBackendError, speakAssistantText]);

  const selectSession = (sessionId: string) => {
    setActiveSessionId(sessionId);
    setActiveRoute('home');
    setMobileHistoryOpen(false);
    if (historyMode === 'expanded') {
      setHistoryMode('compact');
    }
    if (!USE_MOCKS) {
      void hydrateSessionDetail(sessionId);
    }
  };

  const createNewChat = () => {
    setActiveSessionId(null);
    setActiveRoute('home');
    setMobileHistoryOpen(false);
    if (historyMode === 'expanded') {
      setHistoryMode('compact');
    }
  };

  const clearActiveSession = () => {
    setActiveSessionId(null);
  };

  const setSelectedHelper = useCallback(
    (helper: HelperId) => {
      setSelectedHelperState(helper);
      if (!USE_MOCKS && activeSessionId) {
        void apiPatchSession(activeSessionId, { active_agent: helper }).catch(
          (err) => {
            setBackendError(
              toUserErrorMessage(err, 'Failed to update session helper')
            );
          }
        );
      }
    },
    [activeSessionId]
  );

  const submitPrompt = (
    prompt: string,
    helperOverride?: HelperId,
    attachments?: ComposerAttachment[]
  ) => {
    const trimmed = prompt.trim();
    const hasAttachments = (attachments?.length ?? 0) > 0;
    if (!trimmed && !hasAttachments) return;

    stopSpeaking();
    const now = Date.now();
    if (now - lastPromptSubmitAtRef.current < 800) return;
    lastPromptSubmitAtRef.current = now;

    const chosenHelper = helperOverride ?? selectedHelper;
    if (activeRoute !== 'home' || historyMode === 'expanded') {
      setFloatingChatOpen(true);
    }
    if (USE_MOCKS) {
      submitSimulatedPrompt(trimmed || 'Analyze the attached media.', chosenHelper, attachments);
      return;
    }
    void submitLivePrompt(trimmed, chosenHelper, attachments);
  };

  const submitSimulatedPrompt = (
    trimmed: string,
    chosenHelper: HelperId,
    attachments?: ComposerAttachment[]
  ) => {
    const targetSessionId = activeSessionId ?? `session-${Date.now()}`;
    const userMessage = buildUserMessage(trimmed, attachments);
    const assistantMessage = buildSimulatedAssistantTurn(
      trimmed,
      chosenHelper,
      targetSessionId
    );
    const needsApproval = assistantMessage.approval?.status === 'pending';

    if (activeSessionId) {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === activeSessionId
            ? {
                ...s,
                preview: assistantMessage.content,
                updatedAtLabel: 'Just now',
                updatedAtIso: new Date().toISOString(),
                status: needsApproval ? 'needs_approval' : 'active',
                helpers: Array.from(
                  new Set([
                    ...s.helpers,
                    chosenHelper === 'auto' ? 'productivity' : chosenHelper,
                  ])
                ),
                messages: [...s.messages, userMessage, assistantMessage],
              }
            : s
        )
      );
    } else {
      const newSession: ChatSession = {
        id: targetSessionId,
        title: deriveLocalTitle(trimmed),
        preview: assistantMessage.content,
        updatedAtLabel: 'Just now',
        updatedAtIso: new Date().toISOString(),
        status: needsApproval ? 'needs_approval' : 'active',
        helpers: [chosenHelper === 'auto' ? 'productivity' : chosenHelper],
        messages: [userMessage, assistantMessage],
      };
      setSessions((prev) => [newSession, ...prev]);
      setActiveSessionId(targetSessionId);
    }
  };

  const submitLivePrompt = async (
    trimmed: string,
    chosenHelper: HelperId,
    attachments?: ComposerAttachment[]
  ) => {
    const displayPrompt = trimmed || 'Analyze the attached media.';
    const traceId = generateTraceId();
    let targetSessionId = activeSessionId;
    try {
      const title = deriveLocalTitle(displayPrompt);
      if (!targetSessionId) {
        const created = await apiCreateSession({
          title,
          activeAgent: chosenHelper,
        });
        targetSessionId = created.session_id;
        const shell = mapSessionInfoToChatSession(created);
        setSessions((prev) => [shell, ...prev]);
        setActiveSessionId(targetSessionId);
      }

      const turnKey = turnCollectorKey(targetSessionId, traceId);
      lastUserPromptRef.current[turnKey] = displayPrompt;
      answerCollectorsRef.current.delete(turnKey);

      const userMessage = buildUserMessage(displayPrompt, attachments);

      setSessions((prev) =>
        prev.map((s) => {
          if (s.id !== targetSessionId) return s;
          const hasPending = s.inFlight || hasPendingTurnMessages(s.messages);
          const streamingPlaceholder: ChatMessage = {
            id: `stream-${traceId}`,
            role: 'assistant',
            content: '',
            timestamp: 'Just now',
            helper: chosenHelper,
            turnTraceId: traceId,
            turnTraceConfirmed: false,
            turnStatus: hasPending ? 'queued' : 'running',
          };
          return {
            ...s,
            preview: displayPrompt,
            updatedAtLabel: 'Just now',
            updatedAtIso: new Date().toISOString(),
            status: 'active',
            inFlight: true,
            inFlightSince: hasPending ? s.inFlightSince ?? Date.now() : Date.now(),
            retryable: false,
            failedCalls: undefined,
            helpers: Array.from(new Set([...s.helpers, chosenHelper])),
            messages: [...s.messages, userMessage, streamingPlaceholder],
          };
        })
      );

      const filesToUpload = (attachments ?? [])
        .map((att) => att.file)
        .filter((file): file is File => Boolean(file));
      const uploadedAttachments =
        filesToUpload.length > 0 ? await apiUploadAttachments(filesToUpload) : undefined;

      await waitForStreamReady();

      const accepted = await apiSubmitTurn({
        sessionId: targetSessionId,
        prompt: trimmed,
        targetAgent: chosenHelper,
        attachments: uploadedAttachments,
        traceId,
      });
      if (accepted?.trace_id && accepted.trace_id !== traceId) {
        setSessions((prev) =>
          prev.map((s) => {
            if (s.id !== targetSessionId) return s;
            const messages = s.messages.map((message) =>
              message.role === 'assistant' && message.turnTraceId === traceId
                ? {
                    ...message,
                    turnTraceId: accepted.trace_id,
                    turnTraceConfirmed: true,
                  }
                : message
            );
            return { ...s, messages };
          })
        );
      }
      setBackendError(null);
    } catch (err) {
      const msg = toUserErrorMessage(err, 'Failed to submit turn to backend');
      setBackendError(msg);
      if (targetSessionId) {
        setSessions((prev) =>
          prev.map((s) => {
            if (s.id !== targetSessionId) return s;
            const msgs = s.messages.map((message) =>
              message.role === 'assistant' && message.turnTraceId === traceId
                ? {
                    ...message,
                    turnStatus: 'error' as const,
                    statusNote: undefined,
                    content: message.content.trim()
                      ? `${message.content}\n\nError: ${msg}`
                      : `Error: ${msg}`,
                  }
                : message
            );
            const pending = hasPendingTurnMessages(msgs);
            return {
              ...s,
              messages: msgs,
              inFlight: pending,
              inFlightSince: pending ? s.inFlightSince : undefined,
              retryable: false,
              failedCalls: undefined,
              status:
                s.status === 'needs_approval'
                  ? 'needs_approval'
                  : 'active',
            };
          })
        );
      }
    }
  };

  const cancelTurn = (sessionId: string) => {
    if (!sessionId) return;
    if (USE_MOCKS) {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? { ...s, inFlight: false, inFlightSince: undefined, retryable: true }
            : s
        )
      );
      return;
    }
    void apiCancelTurn(sessionId)
      .then(() => {
        const cancelledEvent: OutboundEventDto = {
          session_id: sessionId,
          trace_id: '',
          type: 'TURN_CANCELLED',
          phase: 'CANCELLED',
          timestamp: new Date().toISOString(),
          agent_name: 'Orchestrator',
          status_msg: 'Turn cancelled by user.',
        };
        setSessions((prev) =>
          applyStreamEventToSessions(prev, 'TURN_CANCELLED', cancelledEvent)
        );
        setBackendError(null);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.code === 'no_active_turn') {
          const cancelledEvent: OutboundEventDto = {
            session_id: sessionId,
            trace_id: '',
            type: 'TURN_CANCELLED',
            phase: 'CANCELLED',
            timestamp: new Date().toISOString(),
            agent_name: 'Orchestrator',
            status_msg: 'Turn cancelled by user.',
          };
          setSessions((prev) =>
            applyStreamEventToSessions(prev, 'TURN_CANCELLED', cancelledEvent)
          );
        }
        reportBackendError('Failed to cancel turn', err);
      });
  };

  const retryTurn = (sessionId: string) => {
    if (!sessionId) return;
    if (USE_MOCKS) {
      setSessions((prev) =>
        prev.map((s) =>
          s.id === sessionId
            ? { ...s, inFlight: false, retryable: false, failedCalls: undefined }
            : s
        )
      );
      return;
    }
    setSessions((prev) =>
      prev.map((s) => {
        if (s.id !== sessionId) return s;
        const messages = [...s.messages];
        for (let i = messages.length - 1; i >= 0; i -= 1) {
          if (messages[i].role === 'assistant') {
            messages[i] = {
              ...messages[i],
              statusNote: 'Retrying failed calls…',
              turnTraceId: undefined,
              turnTraceConfirmed: false,
              turnStatus: 'running',
            };
            break;
          }
        }
        return {
          ...s,
          status: 'active',
          inFlight: true,
          inFlightSince: Date.now(),
          retryable: false,
          failedCalls: undefined,
          messages,
        };
      })
    );
    void apiRetryTurn(sessionId)
      .then(() => {
        setBackendError(null);
      })
      .catch((err) => {
        setSessions((prev) =>
          prev.map((s) => {
            if (s.id !== sessionId) return s;
            const messages = s.messages.map((msg, idx) =>
              idx === s.messages.length - 1 &&
              msg.role === 'assistant' &&
              msg.statusNote === 'Retrying failed calls…'
                ? { ...msg, statusNote: undefined, turnStatus: undefined }
                : msg
            );
            return {
              ...s,
              inFlight: false,
              inFlightSince: undefined,
              retryable: true,
              messages,
            };
          })
        );
        reportBackendError('Failed to retry turn', err);
      });
  };

  const toggleSessionChecked = (id: string) => {
    setCheckedSessionIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const clearCheckedSessions = () => setCheckedSessionIds([]);

  const archiveSessions = (ids: string[]) => {
    const idSet = new Set(ids);
    setSessions((prev) =>
      prev.map((s) => (idSet.has(s.id) ? { ...s, status: 'archived' } : s))
    );
    setCheckedSessionIds((prev) => prev.filter((id) => !idSet.has(id)));
    if (!USE_MOCKS) {
      for (const id of ids) {
        void apiPatchSession(id, { status: 'archived' }).catch((err) =>
          reportBackendError('Failed to archive session', err)
        );
      }
    }
  };

  const deleteSessions = (ids: string[]) => {
    const idSet = new Set(ids);
    setSessions((prev) => prev.filter((s) => !idSet.has(s.id)));
    if (activeSessionId && idSet.has(activeSessionId)) {
      replaceNextPathRef.current = true;
      setActiveSessionId(null);
    }
    setCheckedSessionIds((prev) => prev.filter((id) => !idSet.has(id)));
    if (!USE_MOCKS) {
      for (const id of ids) {
        void apiDeleteSession(id).catch((err) =>
          reportBackendError('Failed to delete session', err)
        );
      }
    }
  };

  const togglePinSession = (id: string) => {
    const current = sessions.find((s) => s.id === id);
    const nextPinned = !(current?.pinned ?? false);
    setSessions((prev) =>
      prev.map((s) => (s.id === id ? { ...s, pinned: nextPinned } : s))
    );
    if (!USE_MOCKS) {
      void apiPatchSession(id, { pinned: nextPinned }).catch((err) =>
        reportBackendError('Failed to update pin state', err)
      );
    }
  };

  const resolveApproval = (
    sessionId: string,
    approvalId: string,
    decision: 'approved' | 'declined',
    secret?: string
  ) => {
    setSessions((prev) =>
      prev.map((session) => {
        if (session.id !== sessionId) return session;
        const updatedMessages = session.messages.map((msg) => {
          const currentApprovals = getMessageApprovals(msg);
          if (!currentApprovals.some((a) => a.id === approvalId)) return msg;
          const nextApprovals = currentApprovals.map((a) =>
            a.id === approvalId ? { ...a, status: decision } : a
          );
          const nextPrimary =
            msg.approval?.id === approvalId
              ? { ...msg.approval, status: decision }
              : msg.approval;
          return {
            ...msg,
            approval: nextPrimary,
            approvals: nextApprovals,
            statusNote: undefined,
            planSteps: msg.planSteps?.map((step) => {
              if (step.status !== 'waiting_approval') return step;
              const nextStatus: PlanStepStatus =
                decision === 'approved' ? 'done' : 'declined';
              return { ...step, status: nextStatus };
            }),
          };
        });

        const stillPending = updatedMessages.some(hasPendingApproval);

        if (!USE_MOCKS) {
          return {
            ...session,
            status: stillPending ? 'needs_approval' : 'active',
            updatedAtLabel: 'Just now',
            messages: updatedMessages,
          };
        }

        const followUpMsg = {
          id: `msg-${Date.now()}-res`,
          role: 'assistant' as const,
          helper: 'summarizer' as HelperId,
          timestamp: 'Just now',
          content:
            decision === 'approved'
              ? 'Confirmed — action completed safely. Everything is updated and recorded in your session log.'
              : 'No problem — I cancelled that step without making any changes. Let me know if you want a different approach.',
        };

        return {
          ...session,
          status: stillPending ? 'needs_approval' : 'completed',
          updatedAtLabel: 'Just now',
          messages: [...updatedMessages, followUpMsg],
        };
      })
    );

    if (!USE_MOCKS) {
      void submitHitlDecision({
        requestId: approvalId,
        sessionId,
        approved: decision === 'approved',
        secret,
      }).catch((err) => {
        setBackendError(toUserErrorMessage(err, 'Failed to submit approval'));
      });
    }
  };

  const addMemory = (tier: MemoryTier, title: string, detail: string) => {
    const optimistic: MemoryEntry = {
      id: `mem-${Date.now()}`,
      tier,
      title: title.trim(),
      detail: detail.trim(),
      source: 'Added manually',
      updatedAt: 'Just now',
    };
    setMemories((prev) => [optimistic, ...prev]);

    if (!USE_MOCKS) {
      void apiCreateMemoryEntry({
        tier,
        title: title.trim(),
        detail: detail.trim(),
      })
        .then((created) => {
          setMemories((prev) =>
            prev.map((m) => (m.id === optimistic.id ? created : m))
          );
        })
        .catch((err) => reportBackendError('Failed to save memory', err));
    }
  };

  const deleteMemory = (id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
    if (!USE_MOCKS) {
      void apiDeleteMemoryEntry(id).catch((err) =>
        reportBackendError('Failed to delete memory', err)
      );
    }
  };

  const updateVaultDoc = (id: string, content: string) => {
    setVaultDocs((prev) => {
      const exists = prev.some((doc) => doc.id === id);
      if (exists) {
        return prev.map((doc) =>
          doc.id === id ? { ...doc, content, updatedAt: 'Saved just now' } : doc
        );
      }
      return [
        ...prev,
        {
          id,
          filename: id,
          title: id.replace(/\.md$/i, ''),
          description: 'User profile document',
          updatedAt: 'Saved just now',
          content,
        },
      ];
    });
    if (!USE_MOCKS) {
      void apiUpdateVaultDoc(id, content)
        .then((updated) => {
          setVaultDocs((prev) => {
            const exists = prev.some((doc) => doc.id === id || doc.id === updated.id);
            if (exists) {
              return prev.map((doc) =>
                doc.id === id || doc.id === updated.id ? updated : doc
              );
            }
            return [...prev, updated];
          });
        })
        .catch((err) => reportBackendError('Failed to update vault document', err));
    }
  };

  const answerCuriosityQuestion = (id: string, answer: string) => {
    const target = curiosityQuestions.find((q) => q.id === id);
    setCuriosityQuestions((prev) =>
      prev.map((q) => (q.id === id ? { ...q, answeredValue: answer } : q))
    );
    if (USE_MOCKS) {
      if (target) {
        addMemory('preference', target.question, `Saved preference: ${answer}`);
      }
      return;
    }
    void apiAnswerCuriosityQuestion(id, answer)
      .then(() => apiListMemoryEntries().then(setMemories))
      .catch((err) => reportBackendError('Failed to save curiosity answer', err));
  };

  const addScheduleEvent = (input: {
    title: string;
    timeRange: string;
    dayLabel: string;
    calendarName: string;
    color?: CalendarColorName;
    location?: string;
    startIso?: string;
    recurrence?: string;
  }) => {
    const runAt =
      input.startIso ?? resolveEventRunAt(input.dayLabel, input.timeRange);
    const recurrence = input.recurrence?.trim() || undefined;
    if (!USE_MOCKS && !runAt && !recurrence) {
      reportBackendError(
 'That time has already passed',
        new Error('Choose a future day or time for the event.')
      );
      return;
    }

    const optimistic: ScheduleEvent = {
      id: `ev-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: input.title.trim(),
      timeRange:
        input.timeRange.trim() ||
        (runAt ? formatTimeOfDay(new Date(runAt)) : 'Anytime'),
      dayLabel:
        input.dayLabel.trim() ||
        (runAt
          ? formatRelativeDayLabel(new Date(), new Date(runAt))
          : 'Recurring'),
      calendarName: input.calendarName,
      color: input.color ?? 'blue',
      location: input.location?.trim() || undefined,
      startIso: runAt,
      recurrence,
      source: 'local',
      kind: recurrence ? 'schedule' : 'event',
    };
    setScheduleEvents((prev) => mergeScheduleEvents(prev, [optimistic]));

    if (!USE_MOCKS) {
      void apiCreateScheduleItem({
        name: optimistic.title,
        description: optimistic.location || optimistic.timeRange,
        kind: 'schedule',
        ...(recurrence
          ? { scheduleExpr: recurrence }
          : runAt
            ? { runAt, oneShot: true }
            : { scheduleExpr: '@daily' }),
        prompt: `Reminder: ${optimistic.title}`,
        metadata: {
          time_range: optimistic.timeRange,
          day_label: optimistic.dayLabel,
          calendar_name: optimistic.calendarName,
          color: optimistic.color ?? 'blue',
          ...(optimistic.location ? { location: optimistic.location } : {}),
        },
      })
        .then((created) => {
          const mapped = mapScheduledItemToEvent(created);
          setScheduleEvents((prev) =>
            mergeScheduleEvents(
              prev.filter((ev) => ev.id !== optimistic.id),
              [mapped]
            )
          );
        })
        .catch((err) => {
          setScheduleEvents((prev) =>
            prev.filter((ev) => ev.id !== optimistic.id)
          );
          reportBackendError('Failed to create schedule item', err);
        });
    }
  };

  const deleteScheduleEvent = (id: string) => {
    const target = scheduleEvents.find((ev) => ev.id === id);
    if (!target) return;
    if (target.source === 'google_calendar') {
      reportBackendError(
 'Google Calendar events are managed in Google Calendar',
        new Error('Open Google Calendar to remove this event.')
      );
      return;
    }
    setScheduleEvents((prev) => prev.filter((ev) => ev.id !== id));
    if (!USE_MOCKS) {
      void apiDeleteScheduleItem(id).catch((err) => {
        setScheduleEvents((prev) => mergeScheduleEvents(prev, [target]));
        reportBackendError('Failed to delete schedule item', err);
      });
    }
  };

  const addTask = (title: string, dueLabel: string, listName: string) => {
    const due = dueLabel.trim() || undefined;
    const optimistic: TodoTask = {
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      title: title.trim(),
      due,
      dueLabel: due,
      listName: listName.trim() || 'Personal',
      completed: false,
      source: 'local',
    };
    setTasks((prev) => mergeTasks(prev, [optimistic]));

    if (!USE_MOCKS) {
      void apiCreateSignalTask({
        name: title.trim(),
        description: due,
        signal: MANUAL_TASK_SIGNAL,
      })
        .then((created) => {
          const mapped = mapSignalTaskToTodo(created);
          setTasks((prev) =>
            mergeTasks(
              prev.filter((task) => task.id !== optimistic.id),
              [mapped]
            )
          );
        })
        .catch((err) => {
          setTasks((prev) => prev.filter((task) => task.id !== optimistic.id));
          reportBackendError('Failed to create task', err);
        });
    }
  };

  const toggleTask = (id: string) => {
    const target = tasks.find((task) => task.id === id);
    if (!target) return;
    if (target.readOnly) {
      reportBackendError(
 'This task is read-only',
        new Error('It can only be changed in its source app.')
      );
      return;
    }
    const nextCompleted = !target.completed;
    setTasks((prev) =>
      prev.map((task) =>
        task.id === id ? { ...task, completed: nextCompleted } : task
      )
    );
    if (USE_MOCKS) return;

    const rollback = () =>
      setTasks((prev) => prev.map((task) => (task.id === id ? target : task)));

    if (target.source === 'google_tasks') {
      void apiUpdateSyncedTaskStatus(id, nextCompleted).catch((err) => {
        rollback();
        reportBackendError('Failed to update Google Task', err);
      });
      return;
    }

    void apiUpdateSignalTask(id, { enabled: !nextCompleted })
      .then((updated) =>
        setTasks((prev) =>
          prev.map((task) =>
            task.id === id ? mapSignalTaskToTodo(updated) : task
          )
        )
      )
      .catch((err) => {
        rollback();
        reportBackendError('Failed to update task', err);
      });
  };

  const deleteTask = (id: string) => {
    const target = tasks.find((task) => task.id === id);
    if (!target) return;
    if (target.readOnly) {
      reportBackendError(
 'This task is read-only',
        new Error('It can only be removed from its source app.')
      );
      return;
    }
    setTasks((prev) => prev.filter((task) => task.id !== id));
    if (!USE_MOCKS) {
      void apiDeleteSignalTask(id).catch((err) => {
        setTasks((prev) => mergeTasks(prev, [target]));
        reportBackendError('Failed to delete task', err);
      });
    }
  };

  const syncGoogleWorkspace = () => {
    if (isGoogleSyncing) return;
    setIsGoogleSyncing(true);
    setGoogleSyncFailed(false);
    if (USE_MOCKS) {
      setIsGoogleSyncing(false);
      setLastSyncedAt(new Date().toISOString());
      return;
    }
    void apiTriggerWorkspaceSync()
      .then((syncRes) => {
        setAssignments(
          sortAssignments(syncRes.assignments.map(mapSyncedAssignment))
        );
        setSyncedEmails(syncRes.emails);
        setWorkspaceSyncAccounts(syncRes.accounts);
        setLastSyncedAt(syncRes.synced_at);
        return Promise.all([
          apiListSchedules()
            .then((items) =>
              items.map((item, idx) => mapScheduledItemToEvent(item, idx))
            )
            .catch(() => null),
          apiListSignalTasks()
            .then((list) => list.map(mapSignalTaskToTodo))
            .catch(() => null),
          apiListNotifications()
            .then((items) => setNotifications(items))
            .catch(() => undefined),
        ]).then(([localEvents, localTasks]) => {
          const syncedEvents = syncRes.events.map((ev, idx) =>
            mapSyncedEventToScheduleEvent(ev, idx)
          );
          const syncedTasks = syncRes.tasks.map(mapSyncedTaskToTodo);
          setScheduleEvents((prev) =>
            mergeScheduleEvents(
              localEvents ??
                prev.filter((ev) => ev.source !== 'google_calendar'),
              syncedEvents
            )
          );
          setTasks((prev) =>
            mergeTasks(
              localTasks ?? prev.filter((task) => task.source !== 'google_tasks'),
              syncedTasks
            )
          );
        });
      })
      .catch((err) => {
        reportBackendError('Failed to sync Google Workspace', err);
        setGoogleSyncFailed(true);
      })
      .finally(() => setIsGoogleSyncing(false));
  };

  const runEvalSuite = async (suiteId: string): Promise<void> => {
    if (USE_MOCKS) {
      setEvalSuites((prev) =>
        prev.map((s) =>
          s.id === suiteId
            ? {
                ...s,
                lastRunLabel: 'Ran just now',
                passedCases: s.totalCases,
                warningCases: 0,
                cases: s.cases.map((c) => ({ ...c, status: 'passed' })),
              }
            : s
        )
      );
      return;
    }

    setEvalSuites((prev) =>
      prev.map((s) => (s.id === suiteId ? { ...s, running: true } : s))
    );

    try {
      const run = await apiStartEvalSuiteRun(suiteId);
      for (let attempt = 0; attempt < 480; attempt += 1) {
        await new Promise((r) => window.setTimeout(r, 1500));
        const status = await apiGetEvalRunStatus(run.run_id);
        if (status.status !== 'running') {
          if (status.suite) {
            const mapped = mapEvalSuite(status.suite);
            setEvalSuites((prev) =>
              prev.map((s) => (s.id === suiteId ? mapped : s))
            );
          }
          await refreshEvals();
          return;
        }
      }
      setBackendError(`Evaluation suite ${suiteId} timed out while polling status.`);
    } catch (err) {
      setBackendError(toUserErrorMessage(err, `Failed to run suite ${suiteId}`));
    } finally {
      setEvalSuites((prev) =>
        prev.map((s) => (s.id === suiteId ? { ...s, running: false } : s))
      );
    }
  };

  const shareArtifactToTelegram = (id: string) => {
    if (USE_MOCKS) {
      setArtifacts((prev) =>
        prev.map((art) =>
          art.id === id ? { ...art, sharedToTelegram: true } : art
        )
      );
      return;
    }
    void apiShareArtifactToTelegram(id)
      .then((updated) => {
        setArtifacts((prev) =>
          prev.map((art) => (art.id === id ? updated : art))
        );
      })
      .catch((err) => reportBackendError('Failed to share artifact to Telegram', err));
  };

  const toggleMcpPlugin = (id: string) => {
    const target = mcpPlugins.find((p) => p.id === id);
    const nextEnabled = !(target?.enabled ?? false);
    setMcpPlugins((prev) =>
      prev.map((plugin) =>
        plugin.id === id ? { ...plugin, enabled: nextEnabled } : plugin
      )
    );
    if (!USE_MOCKS) {
      void apiToggleMcpServer(id, nextEnabled)
        .then((updated) => {
          setMcpPlugins((prev) =>
            prev.map((plugin) =>
              plugin.id === id
                ? {
                    ...plugin,
                    enabled: updated.enabled,
                    runtimeLabel: updated.restart_required
                      ? 'Restart required'
                      : plugin.runtimeLabel,
                  }
                : plugin
            )
          );
        })
        .catch((err) => reportBackendError('Failed to toggle MCP server', err));
    }
  };

  const updateSpeechSettings = (patch: Partial<SpeechSettings>) => {
    speechSettingsRef.current = { ...speechSettingsRef.current, ...patch };
    setSpeechSettings((prev) => {
      const next = { ...prev, ...patch };
      if (!USE_MOCKS) {
        void apiUpdateSpeechConfig(buildSpeechUpdatePayload(next)).catch((err) =>
          reportBackendError('Failed to update speech config', err)
        );
      }
      return next;
    });
  };

  const synthesizeAndPlaySpeech = async (text: string) => {
    if (USE_MOCKS || !text.trim()) return;
    try {
      await playSynthesizedSpeech(
        text,
        speechSettingsRef.current,
        speechPlayerRef.current ?? undefined,
        { channel: 'web' }
      );
    } catch (err) {
      reportBackendError('Speech synthesis failed', err);
    }
  };

  const setActivePersona = (personaId: string) => {
    setActivePersonaState(personaId);
    setPersonas((prev) =>
      prev.map((p) => ({ ...p, active: p.id === personaId }))
    );
    if (!USE_MOCKS) {
      void apiSetActivePersona(personaId).catch((err) =>
        reportBackendError('Failed to update active persona', err)
      );
    }
  };

  const markAllNotificationsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
    if (!USE_MOCKS) {
      void apiMarkNotificationsRead({ all: true }).catch((err) =>
        reportBackendError('Failed to mark notifications read', err)
      );
    }
  };

  const markNotificationRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, unread: false } : n))
    );
    if (!USE_MOCKS) {
      void apiMarkNotificationsRead({ id }).catch((err) =>
        reportBackendError('Failed to mark notification read', err)
      );
    }
  };

  const updateConfig = (patch: Partial<AppConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      if (patch.defaultModel !== undefined && patch.helperModels === undefined) {
        const syncedModels: Partial<Record<HelperId, string>> = {};
        for (const helper of SPECIALIST_HELPERS) {
          syncedModels[helper.id] = patch.defaultModel;
        }
        next.helperModels = syncedModels;
      }
      return next;
    });
    if (USE_MOCKS) return;
    const backendPatch: Record<string, unknown> = {};
    if (patch.userName !== undefined) backendPatch.user_name = patch.userName;
    if (patch.userHandle !== undefined) backendPatch.user_handle = patch.userHandle;
    if (patch.timezone !== undefined) backendPatch.timezone = patch.timezone;
    if (patch.defaultModel !== undefined) {
      backendPatch.default_model = patch.defaultModel;
      backendPatch.active_model = patch.defaultModel;
      const providerPrefix = patch.defaultModel.split(':')[0]?.trim().toLowerCase();
      if (providerPrefix === 'opencode-go' || providerPrefix === 'opencode_go') {
        backendPatch.provider = 'opencode';
      } else if (
        providerPrefix === 'google' ||
        providerPrefix === 'openai' ||
        providerPrefix === 'anthropic' ||
        providerPrefix === 'opencode' ||
        providerPrefix === 'ollama'
      ) {
        backendPatch.provider = providerPrefix;
      }
    }
    if (patch.thinkingBudget !== undefined) {
      backendPatch.thinking_budget = patch.thinkingBudget;
    }
    if (patch.useLocalOllama !== undefined) {
      backendPatch.use_local_ollama = patch.useLocalOllama;
    }
    if (patch.proactiveMailWatcher !== undefined) {
      backendPatch.enable_mail_watcher = patch.proactiveMailWatcher;
    }
    if (Object.keys(backendPatch).length > 0) {
      void apiPatchSystemConfig(backendPatch).catch((err) =>
        reportBackendError('Failed to update system config', err)
      );
    }
  };

  const setSafetyMode = (mode: SafetyMode) => {
    setConfig((prev) => ({ ...prev, safetyMode: mode }));
    if (!USE_MOCKS) {
      void apiPatchSafetyConfig({ safety_mode: mode }).catch((err) =>
        reportBackendError('Failed to update safety mode', err)
      );
    }
  };

  const toggleSafetyRule = (ruleId: string) => {
    const current = config.safetyRules.find((r) => r.id === ruleId);
    const nextRequire = !(current?.requireApproval ?? true);
    setConfig((prev) => ({
      ...prev,
      safetyRules: prev.safetyRules.map((rule) =>
        rule.id === ruleId
          ? { ...rule, requireApproval: nextRequire }
          : rule
      ),
    }));
    if (!USE_MOCKS && current) {
      void apiPatchSafetyConfig({
        tool_name: current.toolKey,
        require_approval: nextRequire,
      }).catch((err) => reportBackendError('Failed to update safety rule', err));
    }
  };

  const setHelperModel = (helperId: HelperId, model: string) => {
    setConfig((prev) => ({
      ...prev,
      helperModels: { ...prev.helperModels, [helperId]: model },
    }));
    if (!USE_MOCKS) {
      const targetAgent = helperId === 'auto' ? 'manager' : helperId;
      void apiPatchSystemConfig({
        helper_models: { [targetAgent]: model },
      }).catch((err) => reportBackendError('Failed to update helper model', err));
    }
  };

  const updateAgentAppearance = (patch: Partial<AgentAppearanceSettings>) => {
    setConfig((prev) => {
      const nextAppearance = { ...prev.agentAppearance, ...patch };
      saveStoredAgentAppearance(nextAppearance);
      return { ...prev, agentAppearance: nextAppearance };
    });
  };

  const updateHelperVisual = (
    helperId: HelperId,
    patch: Partial<HelperVisualConfig>
  ) => {
    setConfig((prev) => {
      const nextAppearance: AgentAppearanceSettings = {
        ...prev.agentAppearance,
        perHelper: {
          ...prev.agentAppearance.perHelper,
          [helperId]: {
            ...prev.agentAppearance.perHelper[helperId],
            ...patch,
          },
        },
      };
      saveStoredAgentAppearance(nextAppearance);
      return { ...prev, agentAppearance: nextAppearance };
    });
  };

  const resetAgentAppearance = () => {
    clearStoredAgentAppearance();
    setConfig((prev) => ({
      ...prev,
      agentAppearance: INITIAL_APP_CONFIG.agentAppearance,
    }));
  };

  const voice = useVoiceController({
    enabled: !USE_MOCKS,
    activeSession,
    speechSettings,
    updateSpeechSettings,
    submitPrompt,
    cancelTurn,
    isSpeaking,
    stopSpeaking,
    turnCompletionSeq,
    turnSettledSeq,
    setSuppressLocalTTS,
  });

  return (
    <WorkspaceContext.Provider
      value={{
        activeRoute,
        setActiveRoute,
        configTab,
        setConfigTab,
        memoryTab,
        setMemoryTab,
        historyMode,
        setHistoryMode,
        mobileNavOpen,
        setMobileNavOpen,
        mobileHistoryOpen,
        setMobileHistoryOpen,
        floatingChatOpen,
        setFloatingChatOpen,
        sessions,
        activeSessionId,
        activeSession,
        helpers,
        streamStatus,
        backendError,
        clearBackendError,
        selectSession,
        createNewChat,
        clearActiveSession,
        submitPrompt,
        cancelTurn,
        retryTurn,
        selectedHelper,
        setSelectedHelper,
        helperFilter,
        setHelperFilter,
        historySearch,
        setHistorySearch,
        historyFilterTab,
        setHistoryFilterTab,
        checkedSessionIds,
        toggleSessionChecked,
        clearCheckedSessions,
        archiveSessions,
        deleteSessions,
        togglePinSession,
        resolveApproval,
        pendingApprovalCount,
        memories,
        addMemory,
        deleteMemory,
        vaultDocs,
        updateVaultDoc,
        curiosityQuestions,
        answerCuriosityQuestion,
        scheduleEvents,
        addScheduleEvent,
        deleteScheduleEvent,
        tasks,
        addTask,
        toggleTask,
        deleteTask,
        assignments,
        syncedEmails,
        workspaceSyncAccounts,
        lastGoogleSyncLabel,
        isGoogleSyncing,
        syncGoogleWorkspace,
        evalSuites,
        evalTrend,
        modelEvalScores,
        evalTelemetry,
        refreshEvals,
        runEvalSuite,
        artifacts,
        refreshArtifacts,
        shareArtifactToTelegram,
        mcpPlugins,
        toggleMcpPlugin,
        speechSettings,
        updateSpeechSettings,
        synthesizeAndPlaySpeech,
        isSpeaking,
        stopSpeaking,
        turnCompletionSeq,
        turnSettledSeq,
        voice,
        personas,
        activePersona,
        setActivePersona,
        notifications,
        unreadNotificationCount,
        markAllNotificationsRead,
        markNotificationRead,
        config,
        availableModels,
        refreshConfig: refreshConfigAndIntegrations,
        updateConfig,
        setSafetyMode,
        toggleSafetyRule,
        setHelperModel,
        updateAgentAppearance,
        updateHelperVisual,
        resetAgentAppearance,
      }}
    >
 {children}
    </WorkspaceContext.Provider>
  );
};

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside WorkspaceProvider');
  }
  return ctx;
}

function buildUserMessage(trimmed: string, attachments?: ComposerAttachment[]) {
  return {
    id: `msg-${Date.now()}-u`,
    role: 'user' as const,
    content: trimmed,
    timestamp: 'Just now',
    attachments: attachments?.map((att, idx) => ({
      id: `u-att-${Date.now()}-${idx}`,
      name: att.filename,
      kind: 'document' as const,
      meta: att.file?.type || 'Attached file',
    })),
  };
}

function deriveLocalTitle(prompt: string): string {
  const titleWords = prompt.split(/\s+/).slice(0, 5).join(' ');
  return titleWords.length < prompt.length ? `${titleWords}…` : titleWords;
}

function eventStartMs(event: ScheduleEvent): number {
  if (event.startIso) {
    const time = new Date(event.startIso).getTime();
    if (!Number.isNaN(time)) return time;
  }
  const parsedDay = parseDue(event.dayLabel);
  if (!parsedDay) return Number.MAX_SAFE_INTEGER;
  const base = startOfDay(parsedDay.date);
  const range = parseTimeRange(event.timeRange);
  if (range) {
    const hour = Math.floor(range.startHour);
    base.setHours(hour, Math.round((range.startHour - hour) * 60), 0, 0);
  }
  return base.getTime();
}

/** De-duplicates by id/occurrence and keeps everything in chronological order. */
function mergeScheduleEvents(
  ...groups: Array<ScheduleEvent[] | undefined>
): ScheduleEvent[] {
  const byKey = new Map<string, ScheduleEvent>();
  for (const group of groups) {
    for (const event of group ?? []) {
      const start = event.startIso
        ? new Date(event.startIso).getTime()
        : Number.NaN;
      const key = Number.isNaN(start)
        ? `id:${event.id}`
        : `${event.title.trim().toLowerCase()}|${Math.round(start / 60000)}`;
      const existing = byKey.get(key);
      if (
        !existing ||
        (existing.source === 'local' && event.source === 'google_calendar')
      ) {
        byKey.set(key, event);
      }
    }
  }
  return [...byKey.values()].sort(
    (a, b) => eventStartMs(a) - eventStartMs(b)
  );
}

function mergeTasks(...groups: Array<TodoTask[] | undefined>): TodoTask[] {
  const byId = new Map<string, TodoTask>();
  for (const group of groups) {
    for (const task of group ?? []) byId.set(task.id, task);
  }
  return [...byId.values()].sort((a, b) => {
    if (a.completed !== b.completed) return a.completed ? 1 : -1;
    const byDue = compareDue(a.due ?? a.dueLabel, b.due ?? b.dueLabel);
    return byDue !== 0 ? byDue : a.title.localeCompare(b.title);
  });
}

function sortAssignments(list: CourseAssignment[]): CourseAssignment[] {
  return [...list].sort((a, b) => {
    if (a.submitted !== b.submitted) return a.submitted ? 1 : -1;
    return compareDue(a.due ?? a.dueLabel, b.due ?? b.dueLabel);
  });
}
