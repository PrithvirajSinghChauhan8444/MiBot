import React, { useCallback, useState } from 'react';
import { Play, Plug, Settings2, Volume2 } from 'lucide-react';
import { getTelegramSetupStatus } from '../../api/integrations';
import { Switch } from '../../components/ui/Switch';
import { useWorkspace } from '../../state/WorkspaceContext';
import type { McpPlugin } from '../../types/memory';
import { McpPluginIcon, getMcpPluginAccent } from './McpPluginIcon';
import { TelegramSetupDialog } from './TelegramSetupDialog';
import '../../styles/workspaceToolsTheme.css';
import './connectionsTheme.css';

const VOICE_CHOICES = [
  { id: 'am_michael', label: 'Michael · Natural English (Kokoro)' },
  { id: 'en_US-lessac-medium.onnx', label: 'Lessac · Crisp English (Piper)' },
  { id: 'hi_IN-pratham-medium.onnx', label: 'Pratham · Hindi (Piper)' },
];

export const IntegrationsView: React.FC = () => {
  const {
    mcpPlugins,
    toggleMcpPlugin,
    refreshConfig,
    speechSettings,
    updateSpeechSettings,
    synthesizeAndPlaySpeech,
    submitPrompt,
  } = useWorkspace();
  const [telegramDialogOpen, setTelegramDialogOpen] = useState(false);
  const [telegramCheckBusy, setTelegramCheckBusy] = useState(false);

  const telegramConnected = Boolean(
    mcpPlugins.find((plugin) => plugin.id === 'telegram')?.enabled
  );
  const enabledPlugins = mcpPlugins.filter((plugin) => plugin.enabled).length;

  const closeTelegramDialog = useCallback(() => setTelegramDialogOpen(false), []);

  const handlePluginToggle = (plugin: McpPlugin) => {
    if (plugin.id !== 'telegram' || plugin.enabled) {
      toggleMcpPlugin(plugin.id);
      return;
    }
    setTelegramCheckBusy(true);
    getTelegramSetupStatus()
      .then((status) => {
        const configured = Boolean(
          status.installed &&
            status.synced &&
            status.credentials_configured &&
            status.session_configured
        );
        if (configured) {
          toggleMcpPlugin(plugin.id);
        } else {
          setTelegramDialogOpen(true);
        }
      })
      .catch(() => setTelegramDialogOpen(true))
      .finally(() => setTelegramCheckBusy(false));
  };

  return (
    <section className="me2-tools-page me2-connections-page me2-scroll flex h-full min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="me2-tools-page__inner">
        <header className="me2-tools-header me2-animate-stagger">
          <div className="me2-tools-header__lead">
            <span className="me2-tools-mark" aria-hidden="true">
              <Plug className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="me2-tools-title">Connections</h1>
              <p className="me2-tools-subtitle">
                Manage Me2&apos;s MCP tool plugins, local neural speech, and
                the Telegram personal-account agent (separate from the Telegram bot gateway).
              </p>
            </div>
          </div>
          <div className="me2-tools-header__actions">
            <span className="me2-tools-chip me2-tools-chip--neutral">
              {enabledPlugins}/{mcpPlugins.length} plugins on
            </span>
            <span
              className={`me2-tools-chip me2-tools-chip--${
                telegramConnected ? 'safe' : 'review'
              }`}
            >
              {telegramConnected ? 'Telegram Personal connected' : 'Telegram Personal setup needed'}
            </span>
          </div>
        </header>

        <div className="me2-connections-grid">
          <section className="me2-tools-panel me2-connection-card">
            <div className="me2-connection-card__head">
              <div className="me2-connection-card__identity">
                <span
                  className="me2-connection-card__icon me2-connection-card__icon--iris"
                  aria-hidden="true"
                >
                  <Volume2 className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0">
                  <h2 className="me2-tools-panel__title">
                    Local Neural Voice
                  </h2>
                  <p className="me2-tools-panel__desc">
                    Local Kokoro / Piper for replies; live mode uses Gemini Live
                    audio-to-audio when enabled.
                  </p>
                </div>
              </div>
              <Switch
                checked={speechSettings.enabled}
                onChange={(checked) =>
                  updateSpeechSettings({ enabled: checked })
                }
                label="Speak replies aloud (TTS)"
              />
            </div>

            <div className="me2-connection-card__body">
              <div className="me2-connection-fields">
                <div>
                  <label htmlFor="voice-select" className="me2-tools-label">
                    Voice preset
                  </label>
                  <select
                    id="voice-select"
                    value={speechSettings.voice}
                    onChange={(e) =>
                      updateSpeechSettings({ voice: e.target.value })
                    }
                    className="me2-tools-select"
                  >
                    {VOICE_CHOICES.map((voice) => (
                      <option key={voice.id} value={voice.id}>
                        {voice.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <div className="me2-connection-speed-row">
                    <label htmlFor="voice-speed" className="me2-tools-label">
                      Playback speed
                    </label>
                    <span
                      key={speechSettings.speed}
                      className="me2-connection-speed me2-check-pop"
                    >
                      {speechSettings.speed.toFixed(1)}×
                    </span>
                  </div>
                  <input
                    id="voice-speed"
                    type="range"
                    min={0.8}
                    max={1.4}
                    step={0.1}
                    value={speechSettings.speed}
                    onChange={(e) =>
                      updateSpeechSettings({ speed: Number(e.target.value) })
                    }
                    className="me2-connection-range"
                    style={
                      {
                        '--me2-range-fill': `${((speechSettings.speed - 0.8) / 0.6) * 100}%`,
                      } as React.CSSProperties
                    }
                  />
                </div>
              </div>

              <div className="me2-connection-stt flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="me2-tools-label">Voice input (STT)</div>
                  <p className="me2-tools-panel__desc">
                    Microphone transcription and live listening. Turn off to stop
                    the assistant from hearing the microphone.
                  </p>
                </div>
                <Switch
                  checked={speechSettings.sttEnabled !== false}
                  onChange={(checked) =>
                    updateSpeechSettings({ sttEnabled: checked })
                  }
                  label="Enable voice input (STT)"
                />
              </div>

              <div className="me2-connection-card__footer">
                <span className="me2-connection-card__hint">
                  {speechSettings.enabled
                    ? 'Ready to preview offline'
                    : 'Turn on to speak replies in chats'}
                </span>
                <button
                  type="button"
                  className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
                  onClick={() =>
                    void synthesizeAndPlaySpeech(
                      'Hello! Local neural speech is ready.'
                    )
                  }
                >
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  Test voice
                </button>
              </div>
            </div>
          </section>
        </div>

        <section className="me2-connections-plugins">
          <div className="me2-connections-section-head">
            <div>
              <h2 className="me2-tools-section-title">MCP tool plugins</h2>
              <p className="me2-connections-section-desc">
                Toggle extra abilities Me2 can reach for—like YouTube
                transcripts or Excalidraw diagrams.
              </p>
            </div>
            <span className="me2-connections-count">
              {mcpPlugins.length} available
            </span>
          </div>

          {mcpPlugins.length === 0 ? (
            <div className="me2-tools-empty">
              <span className="me2-tools-empty__icon" aria-hidden="true">
                <Plug className="h-4 w-4" />
              </span>
              <p className="me2-tools-empty__title">No plugins configured</p>
              <p className="me2-tools-empty__desc">
                Add an MCP server in configuration and it will appear here.
              </p>
            </div>
          ) : (
            <div className="me2-connections-plugin-grid">
              {mcpPlugins.map((plugin) => (
                <article
                  key={plugin.id}
                  className="me2-tools-panel me2-plugin-card"
                  data-enabled={plugin.enabled}
                  style={
                    {
                      '--mcp-card-accent': getMcpPluginAccent(plugin.id),
                    } as React.CSSProperties
                  }
                >
                  <div className="me2-plugin-card__head">
                    <span
                      className="me2-plugin-card__icon"
                      aria-hidden="true"
                    >
                      <McpPluginIcon pluginId={plugin.id} />
                    </span>
                    <Switch
                      checked={plugin.enabled}
                      onChange={() => handlePluginToggle(plugin)}
                      disabled={telegramCheckBusy && plugin.id === 'telegram'}
                      label={`Enable ${plugin.name}`}
                    />
                  </div>

                  <div className="me2-plugin-card__body">
                    <h3 className="me2-plugin-card__name">{plugin.name}</h3>
                    <span className="me2-plugin-card__runtime">
                      {plugin.runtimeLabel}
                    </span>
                    <p className="me2-plugin-card__desc">
                      {plugin.description}
                    </p>
                  </div>

                  <div className="me2-plugin-card__footer">
                    <span
                      className={`me2-plugin-card__status${
                        plugin.enabled ? ' is-on' : ''
                      }`}
                    >
                      <span
                        className="me2-plugin-card__status-dot"
                        aria-hidden="true"
                      />
                      {plugin.enabled ? 'Enabled' : 'Off'}
                    </span>
                    <div className="me2-plugin-card__actions">
                      {plugin.id === 'telegram' && (
                        <button
                          type="button"
                          className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
                          onClick={() => setTelegramDialogOpen(true)}
                        >
                          <Settings2 className="h-3 w-3" aria-hidden="true" />
                          Configure
                        </button>
                      )}
                      <button
                        type="button"
                        className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
                        disabled={!plugin.enabled}
                        onClick={() =>
                          submitPrompt(
                            plugin.samplePrompt,
                            plugin.id === 'telegram' ? 'telegram_personal' : 'research'
                          )
                        }
                      >
                        <Play className="h-3 w-3" aria-hidden="true" />
                        Try
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
      <TelegramSetupDialog
        open={telegramDialogOpen}
        onClose={closeTelegramDialog}
        onConnected={refreshConfig}
      />
    </section>
  );
};
