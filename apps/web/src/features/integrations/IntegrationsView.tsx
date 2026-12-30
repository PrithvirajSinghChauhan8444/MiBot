import React from 'react';
import { Play, Plug, Send, Volume2 } from 'lucide-react';
import { Switch } from '../../components/ui/Switch';
import { useWorkspace } from '../../state/WorkspaceContext';
import '../../styles/workspaceToolsTheme.css';
import './connectionsTheme.css';

const VOICE_CHOICES = [
  { id: 'am_michael', label: 'Michael · Natural English (Kokoro)' },
  { id: 'en_US-lessac-medium.onnx', label: 'Lessac · Crisp English (Piper)' },
  { id: 'hi_IN-pratham-medium.onnx', label: 'Pratham · Hindi (Piper)' },
];

export const IntegrationsView: React.FC = () => {
  const {
    config,
    mcpPlugins,
    toggleMcpPlugin,
    speechSettings,
    updateSpeechSettings,
    synthesizeAndPlaySpeech,
    submitPrompt,
  } = useWorkspace();

  const telegramAccount = config.connectedAccounts.find(
    (account) => account.provider === 'Telegram'
  );
  const telegramConnected = telegramAccount?.status === 'connected';
  const enabledPlugins = mcpPlugins.filter((plugin) => plugin.enabled).length;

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
                remote Telegram companion.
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
              {telegramConnected ? 'Telegram connected' : 'Telegram setup needed'}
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

              <div className="mt-3 flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-card p-3">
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

          <section className="me2-tools-panel me2-connection-card">
            <div className="me2-connection-card__head">
              <div className="me2-connection-card__identity">
                <span className="me2-connection-card__icon" aria-hidden="true">
                  <Send className="h-4.5 w-4.5" />
                </span>
                <div className="min-w-0">
                  <div className="me2-connection-card__title-row">
                    <h2 className="me2-tools-panel__title">
                      Telegram Mobile Companion
                    </h2>
                    <span
                      className={`me2-tools-tag me2-tools-tag--${
                        telegramConnected ? 'emerald' : 'amber'
                      }`}
                    >
                      {telegramConnected ? 'Connected' : 'Setup needed'}
                    </span>
                  </div>
                  <p className="me2-tools-panel__desc">
                    Chat with Me2 from your phone, send files straight to your
                    PC, and approve remote HITL alerts.
                  </p>
                </div>
              </div>
            </div>

            <div className="me2-connection-card__body">
              <div className="me2-connection-status">
                <span className="me2-connection-status__label">Last sync</span>
                <span className="me2-connection-status__value">
                  {telegramAccount?.lastSync || 'TELEGRAM_BOT_TOKEN not set'}
                </span>
              </div>

              <div className="me2-connection-card__footer">
                <span className="me2-connection-card__hint">
                  {telegramConnected
                    ? 'Ready for remote approvals'
                    : 'Add your bot token in configuration'}
                </span>
                <button
                  type="button"
                  className="me2-tools-btn me2-tools-btn--secondary me2-tools-btn--sm"
                  onClick={() =>
                    submitPrompt(
                      'Show me how to pair and test my Telegram mobile bot with Me2.',
                      'system'
                    )
                  }
                >
                  Pairing guide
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
            <span className="me2-tools-chip me2-tools-chip--neutral">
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
                >
                  <div className="me2-plugin-card__head">
                    <span
                      className="me2-plugin-card__icon"
                      aria-hidden="true"
                    >
                      <Plug className="h-4 w-4" />
                    </span>
                    <Switch
                      checked={plugin.enabled}
                      onChange={() => toggleMcpPlugin(plugin.id)}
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
                      className={`me2-tools-tag me2-tools-tag--${
                        plugin.enabled ? 'emerald' : 'neutral'
                      }`}
                    >
                      {plugin.enabled ? 'Enabled' : 'Disabled'}
                    </span>
                    <button
                      type="button"
                      className="me2-tools-btn me2-tools-btn--ghost me2-tools-btn--sm"
                      disabled={!plugin.enabled}
                      onClick={() =>
                        submitPrompt(plugin.samplePrompt, 'research')
                      }
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      Try
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </section>
  );
};
