import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { USE_MOCKS } from '../api/client';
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
  mapSessionInfoToChatSession,
  mergeCatalogWithFallbackHelpers,
} from '../api/mappers';
import {
  createSession as apiCreateSession,
  deleteSession as apiDeleteSession,
  getSession as apiGetSession,
  listSessions as apiListSessions,
  patchSession as apiPatchSession,
  submitTurn as apiSubmitTurn,
  uploadAttachments as apiUploadAttachments,
} from '../api/sessions';
import {
  createSessionStream,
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
  listSignalTasks as apiListSignalTasks,
  mapSignalTaskToTodo,
  updateSignalTask as apiUpdateSignalTask,
} from '../api/signals';
import {
  getSpeechConfig as apiGetSpeechConfig,
  mapBackendSpeechToSettings,
  updateSpeechConfig as apiUpdateSpeechConfig,
} from '../api/speech';
import {
  formatSyncedAtLabel,
  getWorkspaceSync as apiGetWorkspaceSync,
  mapSyncedAssignment,
  mapSyncedEventToScheduleEvent,
  mapSyncedTaskToTodo,
  triggerWorkspaceSync as apiTriggerWorkspaceSync,
  type AccountSyncResult,
  type SyncedEmailSummary,
} from '../api/workspaceSync';
import {
  buildSpeechUpdatePayload,
  playSynthesizedSpeech,
} from './speech/speechActions';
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
import {
  getMessageApprovals,
  hasPendingApproval,
  type ChatSession,
  type ComposerAttachment,
  type PlanStepStatus,
  type SessionFilterTab,
} from '../types/chat';
import type { AppConfig, SafetyMode } from '../types/config';
import type { EvalSuite, EvalTrendPoint, ModelEvalScore } from '../types/evals';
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
  }) => void;
  deleteScheduleEvent: (id: string) => void;
  tasks: TodoTask[];
  addTask: (title: string, dueLabel: string, listName: string) => void;
  toggleTask: (id: string) => void;
  assignments: CourseAssignment[];
  syncedEmails: SyncedEmailSummary[];
  workspaceSyncAccounts: AccountSyncResult[];
  lastGoogleSyncLabel: string;
  syncGoogleWorkspace: () => void;

  evalSuites: EvalSuite[];
  evalTrend: EvalTrendPoint[];
  modelEvalScores: ModelEvalScore[];
  runEvalSuite: (suiteId: string) => Promise<void>;

  artifacts: ArtifactItem[];
  shareArtifactToTelegram: (id: string) => void;

  mcpPlugins: McpPlugin[];
  toggleMcpPlugin: (id: string) => void;
  speechSettings: SpeechSettings;
  updateSpeechSettings: (patch: Partial<SpeechSettings>) => void;
  synthesizeAndPlaySpeech: (text: string) => Promise<void>;

  personas: PersonaInfoDto[];
  activePersona: string;
  setActivePersona: (personaId: string) => void;

  notifications: NotificationItem[];
  unreadNotificationCount: number;
  markAllNotificationsRead: () => void;
  markNotificationRead: (id: string) => void;

  config: AppConfig;
  availableModels: string[];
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
  const [activeRoute, setActiveRoute] = useState<NavRoute>('home');
  const [configTab, setConfigTab] = useState<ConfigTab>('general');
  const [memoryTab, setMemoryTab] = useState<MemoryTab>('entries');
  const [historyMode, setHistoryMode] = useState<HistoryPanelMode>('compact');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [mobileHistoryOpen, setMobileHistoryOpen] = useState(false);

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
  const reportBackendError = useCallback((fallback: string, err: unknown) => {
    setBackendError(err instanceof Error && err.message ? err.message : fallback);
  }, []);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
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

  const [scheduleEvents, setScheduleEvents] = useState<ScheduleEvent[]>(
    USE_MOCKS ? INITIAL_SCHEDULE_EVENTS : []
  );
  const [tasks, setTasks] = useState<TodoTask[]>(USE_MOCKS ? INITIAL_TASKS : []);
  const [assignments, setAssignments] = useState<CourseAssignment[]>(
    USE_MOCKS ? INITIAL_ASSIGNMENTS : []
  );
  const [syncedEmails, setSyncedEmails] = useState<SyncedEmailSummary[]>([]);
  const [workspaceSyncAccounts, setWorkspaceSyncAccounts] = useState<
    AccountSyncResult[]
  >([]);
  const [lastGoogleSyncLabel, setLastGoogleSyncLabel] = useState(
    USE_MOCKS ? 'Synced 4m ago' : 'Sync now'
  );
  const [evalSuites, setEvalSuites] = useState<EvalSuite[]>(
    USE_MOCKS ? INITIAL_EVAL_SUITES : []
  );
  const [evalTrend, setEvalTrend] = useState<EvalTrendPoint[]>(
    USE_MOCKS ? EVAL_TREND_HISTORY : []
  );
  const [modelEvalScores, setModelEvalScores] = useState<ModelEvalScore[]>(
    USE_MOCKS ? MODEL_EVAL_COMPARISON : []
  );

  const [artifacts, setArtifacts] = useState<ArtifactItem[]>(
    USE_MOCKS ? INITIAL_ARTIFACTS : []
  );
  const [mcpPlugins, setMcpPlugins] = useState<McpPlugin[]>(
    USE_MOCKS ? INITIAL_MCP_PLUGINS : []
  );
  const [speechSettings, setSpeechSettings] = useState<SpeechSettings>(
    INITIAL_SPEECH_SETTINGS
  );
  const [personas, setPersonas] = useState<PersonaInfoDto[]>([]);
  const [activePersona, setActivePersonaState] = useState<string>('buddy');

  const [notifications, setNotifications] = useState<NotificationItem[]>(
    USE_MOCKS ? INITIAL_NOTIFICATIONS : []
  );
  const [config, setConfig] = useState<AppConfig>(() => ({
    ...INITIAL_APP_CONFIG,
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

  const refreshSessionsList = useCallback(async () => {
    if (USE_MOCKS) return;
    try {
      const [activeList, archivedList] = await Promise.all([
        apiListSessions({ tab: 'all' }),
        apiListSessions({ tab: 'archived' }),
      ]);
      const combined = [...activeList, ...archivedList];
      setSessions((prev) => {
        const existingById = new Map(prev.map((s) => [s.id, s]));
        return combined.map((info) => {
          const existing = existingById.get(info.session_id);
          const mapped = mapSessionInfoToChatSession(info);
          if (!existing || existing.messages.length === 0) return mapped;
          return {
            ...mapped,
            pinned: existing.pinned,
            messages: existing.messages,
            helpers:
              existing.helpers.length > 0 ? existing.helpers : mapped.helpers,
          };
        });
      });
      setBackendError(null);
    } catch (err) {
      setBackendError(
        err instanceof Error ? err.message : 'Unable to reach backend'
      );
    }
  }, []);

  const hydrateSessionDetail = useCallback(async (sessionId: string) => {
    if (USE_MOCKS) return;
    try {
      const detail = await apiGetSession(sessionId);
      const hydrated = mapSessionInfoToChatSession(detail.session, detail);
      setSessions((prev) => {
        const exists = prev.some((s) => s.id === sessionId);
        const next = exists
          ? prev.map((s) => (s.id === sessionId ? hydrated : s))
          : [hydrated, ...prev];
        return detail.snapshot
          ? applyStreamEventToSessions(next, 'snapshot', detail.snapshot)
          : next;
      });
      setBackendError(null);
    } catch (err) {
      setBackendError(
        err instanceof Error ? err.message : 'Failed to load session'
      );
    }
  }, []);

  const refreshOperationalData = useCallback(async () => {
    if (USE_MOCKS) return;
    const [schedulesRes, tasksRes, syncRes] = await Promise.all([
      apiListSchedules()
        .then((items) =>
          items.map((item, idx) => mapScheduledItemToEvent(item, idx))
        )
        .catch((err) => {
          reportBackendError('Failed to load schedules', err);
          return null;
        }),
      apiListSignalTasks()
        .then((list) => list.map(mapSignalTaskToTodo))
        .catch((err) => {
          reportBackendError('Failed to load signal tasks', err);
          return null;
        }),
      apiGetWorkspaceSync().catch((err) => {
        reportBackendError('Failed to sync Google Workspace', err);
        return null;
      }),
      apiListNotifications()
        .then((items) => setNotifications(items))
        .catch((err) => reportBackendError('Failed to load notifications', err)),
    ]);

    const syncedEvents =
      syncRes?.events.map((ev, idx) => mapSyncedEventToScheduleEvent(ev, idx)) ??
      [];
    if (schedulesRes !== null || syncRes !== null) {
      setScheduleEvents([...(schedulesRes ?? []), ...syncedEvents]);
    }

    const syncedTasks = syncRes?.tasks.map(mapSyncedTaskToTodo) ?? [];
    if (tasksRes !== null || syncRes !== null) {
      setTasks([...(tasksRes ?? []), ...syncedTasks]);
    }

    if (syncRes) {
      setAssignments(syncRes.assignments.map(mapSyncedAssignment));
      setSyncedEmails(syncRes.emails);
      setWorkspaceSyncAccounts(syncRes.accounts);
      setLastGoogleSyncLabel(formatSyncedAtLabel(syncRes.synced_at));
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
            userName: sys.user_name || prev.userName,
            userHandle: sys.user_handle || prev.userHandle,
            defaultModel: sys.active_model || sys.default_model || prev.defaultModel,
            useLocalOllama: sys.use_local_ollama,
            proactiveMailWatcher: sys.enable_mail_watcher,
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
    ]);
  }, [reportBackendError]);

  useEffect(() => {
    if (USE_MOCKS) return;
    void refreshSessionsList();
    void refreshOperationalData();
    void refreshConfigAndIntegrations();
    void fetchHelpersCatalog()
      .then((catalog) => {
        setHelpers(
          mergeCatalogWithFallbackHelpers(catalog.helpers, SPECIALIST_HELPERS)
        );
      })
      .catch((err) => reportBackendError('Failed to load helpers catalog', err));
    void apiListPersonas()
      .then((res) => {
        setPersonas(res.personas ?? []);
        if (res.active_persona) {
          setActivePersonaState(res.active_persona);
        }
      })
      .catch((err) => reportBackendError('Failed to load personas', err));
    void apiGetSpeechConfig()
      .then((cfg) => {
        setSpeechSettings(mapBackendSpeechToSettings(cfg));
      })
      .catch((err) => reportBackendError('Failed to load speech config', err));
  }, [refreshSessionsList, refreshOperationalData, refreshConfigAndIntegrations, reportBackendError]);

  useEffect(() => {
    if (USE_MOCKS) return;
    if (activeRoute === 'config' || activeRoute === 'integrations') {
      void refreshConfigAndIntegrations();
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
      void apiListArtifacts()
        .then(setArtifacts)
        .catch((err) => reportBackendError('Failed to load artifacts', err));
    } else if (activeRoute === 'evals') {
      void apiListEvalDashboard()
        .then((dash) => {
          setEvalSuites(dash.suites);
          setEvalTrend(dash.trend);
          setModelEvalScores(dash.modelScores);
        })
        .catch((err) => reportBackendError('Failed to load eval suites', err));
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
  }, [activeRoute, refreshConfigAndIntegrations, reportBackendError, hydrateSessionDetail, sessions]);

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
        setSessions((prev) =>
          applyStreamEventToSessions(prev, eventName, payload)
        );
        if (eventName === 'TURN_COMPLETE' || eventName === 'TURN_ERROR') {
          void refreshSessionsList();
        }
        if (eventName === 'HITL_REQUEST' || eventName === 'SYSTEM_LOG') {
          void apiListNotifications()
            .then((items) => setNotifications(items))
            .catch((err) => reportBackendError('Failed to refresh notifications', err));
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
  }, [refreshSessionsList, reportBackendError]);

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
              err instanceof Error
                ? err.message
                : 'Failed to update session helper'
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

    const chosenHelper = helperOverride ?? selectedHelper;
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

      const userMessage = buildUserMessage(displayPrompt, attachments);
      const streamingPlaceholder = {
        id: `stream-${Date.now()}`,
        role: 'assistant' as const,
        content: '',
        timestamp: 'Just now',
        helper: chosenHelper,
      };

      setSessions((prev) =>
        prev.map((s) =>
          s.id === targetSessionId
            ? {
                ...s,
                preview: displayPrompt,
                updatedAtLabel: 'Just now',
                updatedAtIso: new Date().toISOString(),
                status: 'active',
                helpers: Array.from(new Set([...s.helpers, chosenHelper])),
                messages: [...s.messages, userMessage, streamingPlaceholder],
              }
            : s
        )
      );

      const filesToUpload = (attachments ?? [])
        .map((att) => att.file)
        .filter((file): file is File => Boolean(file));
      const uploadedAttachments =
        filesToUpload.length > 0 ? await apiUploadAttachments(filesToUpload) : undefined;

      await waitForStreamReady();

      await apiSubmitTurn({
        sessionId: targetSessionId,
        prompt: trimmed,
        targetAgent: chosenHelper,
        attachments: uploadedAttachments,
      });
      setBackendError(null);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to submit turn to backend';
      setBackendError(msg);
      if (targetSessionId) {
        setSessions((prev) =>
          prev.map((s) => {
            if (s.id !== targetSessionId) return s;
            const msgs = [...s.messages];
            const last = msgs[msgs.length - 1];
            if (last?.role === 'assistant' && !last.content) {
              msgs[msgs.length - 1] = { ...last, content: `Error: ${msg}` };
            }
            return { ...s, messages: msgs };
          })
        );
      }
    }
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
        setBackendError(
          err instanceof Error ? err.message : 'Failed to submit approval'
        );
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
    setVaultDocs((prev) =>
      prev.map((doc) =>
        doc.id === id ? { ...doc, content, updatedAt: 'Saved just now' } : doc
      )
    );
    if (!USE_MOCKS) {
      void apiUpdateVaultDoc(id, content)
        .then((updated) => {
          setVaultDocs((prev) =>
            prev.map((doc) => (doc.id === id ? updated : doc))
          );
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
  }) => {
    const optimistic: ScheduleEvent = {
      id: `ev-${Date.now()}`,
      title: input.title.trim(),
      timeRange: input.timeRange.trim() || '12:00 PM – 12:30 PM',
      dayLabel: input.dayLabel.trim() || 'Today',
      calendarName: input.calendarName,
      color: input.color ?? 'blue',
      location: input.location?.trim() || undefined,
    };
    setScheduleEvents((prev) => [optimistic, ...prev]);

    if (!USE_MOCKS) {
      const runAt = resolveEventRunAt(optimistic.dayLabel, optimistic.timeRange);
      void apiCreateScheduleItem({
        name: input.title.trim(),
        description: optimistic.location || optimistic.timeRange,
        kind: 'schedule',
        ...(runAt ? { runAt, oneShot: true } : { scheduleExpr: '@daily' }),
        prompt: `Reminder: ${input.title.trim()}`,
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
            prev.map((ev) => (ev.id === optimistic.id ? mapped : ev))
          );
        })
        .catch((err) => reportBackendError('Failed to create schedule item', err));
    }
  };

  const deleteScheduleEvent = (id: string) => {
    setScheduleEvents((prev) => prev.filter((ev) => ev.id !== id));
    if (!USE_MOCKS) {
      void apiDeleteScheduleItem(id).catch((err) =>
        reportBackendError('Failed to delete schedule item', err)
      );
    }
  };

  const addTask = (title: string, dueLabel: string, listName: string) => {
    const optimistic: TodoTask = {
      id: `task-${Date.now()}`,
      title: title.trim(),
      dueLabel: dueLabel.trim() || 'Today',
      listName: listName.trim() || 'Personal',
      completed: false,
    };
    setTasks((prev) => [optimistic, ...prev]);

    if (!USE_MOCKS) {
      void apiCreateSignalTask({
        name: title.trim(),
        description: dueLabel.trim() || 'Today',
        signal: `assistant.${(listName.trim() || 'personal').toLowerCase()}`,
      })
        .then((created) => {
          const mapped = mapSignalTaskToTodo(created);
          setTasks((prev) =>
            prev.map((t) => (t.id === optimistic.id ? mapped : t))
          );
        })
        .catch((err) => reportBackendError('Failed to create task', err));
    }
  };

  const toggleTask = (id: string) => {
    const target = tasks.find((t) => t.id === id);
    const nextCompleted = !(target?.completed ?? false);
    setTasks((prev) =>
      prev.map((task) =>
        task.id === id ? { ...task, completed: nextCompleted } : task
      )
    );
    if (!USE_MOCKS && target?.source !== 'google_tasks') {
      void apiUpdateSignalTask(id, { enabled: !nextCompleted }).catch((err) =>
        reportBackendError('Failed to update task', err)
      );
    }
  };

  const syncGoogleWorkspace = () => {
    setLastGoogleSyncLabel('Syncing…');
    if (USE_MOCKS) {
      setLastGoogleSyncLabel('Synced just now');
      return;
    }
    void apiTriggerWorkspaceSync()
      .then((syncRes) => {
        setAssignments(syncRes.assignments.map(mapSyncedAssignment));
        setSyncedEmails(syncRes.emails);
        setWorkspaceSyncAccounts(syncRes.accounts);
        setLastGoogleSyncLabel(formatSyncedAtLabel(syncRes.synced_at));
        return Promise.all([
          apiListSchedules()
            .then((items) =>
              items.map((item, idx) => mapScheduledItemToEvent(item, idx))
            )
            .catch(() => [] as ScheduleEvent[]),
          apiListSignalTasks()
            .then((list) => list.map(mapSignalTaskToTodo))
            .catch(() => [] as TodoTask[]),
          apiListNotifications()
            .then((items) => setNotifications(items))
            .catch(() => undefined),
        ]).then(([localEvents, localTasks]) => {
          const syncedEvents = syncRes.events.map((ev, idx) =>
            mapSyncedEventToScheduleEvent(ev, idx)
          );
          const syncedTasks = syncRes.tasks.map(mapSyncedTaskToTodo);
          setScheduleEvents([...localEvents, ...syncedEvents]);
          setTasks([...localTasks, ...syncedTasks]);
        });
      })
      .catch((err) => {
        reportBackendError('Failed to sync Google Workspace', err);
        setLastGoogleSyncLabel('Sync failed');
      });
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
      for (let attempt = 0; attempt < 35; attempt += 1) {
        await new Promise((r) => window.setTimeout(r, 1500));
        const status = await apiGetEvalRunStatus(run.run_id);
        if (status.status !== 'running') {
          if (status.suite) {
            const mapped = mapEvalSuite(status.suite);
            setEvalSuites((prev) =>
              prev.map((s) => (s.id === suiteId ? mapped : s))
            );
          }
          const dash = await apiListEvalDashboard();
          setEvalSuites(dash.suites);
          setEvalTrend(dash.trend);
          setModelEvalScores(dash.modelScores);
          setBackendError(null);
          return;
        }
      }
      setBackendError(`Evaluation suite ${suiteId} timed out while polling status.`);
    } catch (err) {
      setBackendError(
        err instanceof Error ? err.message : `Failed to run suite ${suiteId}`
      );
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
      await playSynthesizedSpeech(text, speechSettings);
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
    setConfig((prev) => ({ ...prev, ...patch }));
    if (USE_MOCKS) return;
    const backendPatch: Record<string, unknown> = {};
    if (patch.userName !== undefined) backendPatch.user_name = patch.userName;
    if (patch.userHandle !== undefined) backendPatch.user_handle = patch.userHandle;
    if (patch.defaultModel !== undefined) {
      backendPatch.default_model = patch.defaultModel;
      backendPatch.active_model = patch.defaultModel;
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
        assignments,
        syncedEmails,
        workspaceSyncAccounts,
        lastGoogleSyncLabel,
        syncGoogleWorkspace,
        evalSuites,
        evalTrend,
        modelEvalScores,
        runEvalSuite,
        artifacts,
        shareArtifactToTelegram,
        mcpPlugins,
        toggleMcpPlugin,
        speechSettings,
        updateSpeechSettings,
        synthesizeAndPlaySpeech,
        personas,
        activePersona,
        setActivePersona,
        notifications,
        unreadNotificationCount,
        markAllNotificationsRead,
        markNotificationRead,
        config,
        availableModels,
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
