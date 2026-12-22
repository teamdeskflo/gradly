import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  AiProviderStatusResponse,
  PreferredAiProvider,
  UserAiSettings,
} from '../types/notesStudio';
import { fetchAiProviderStatus, testAiProviderConnection } from '../lib/studioApi';

interface AiProviderSettingsCardProps {
  aiSettings: UserAiSettings | null;
  onUpdateAiSettings: (
    updates: Partial<{
      preferredProvider: PreferredAiProvider;
      geminiModel: string;
      geminiLiteModel: string;
      openaiModel: string;
      paidCallConsentGranted: boolean;
      dailyRequestLimit: number;
      lastTestedProvider: string;
      lastTestedAt: string;
      lastTestOk: boolean;
    }>
  ) => Promise<void>;
}

export function AiProviderSettingsCard({
  aiSettings,
  onUpdateAiSettings,
}: AiProviderSettingsCardProps) {
  const [status, setStatus] = useState<AiProviderStatusResponse | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [testingProvider, setTestingProvider] = useState<'gemini' | 'openai' | null>(null);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);

  const loadStatus = async () => {
    setLoadingStatus(true);
    setStatusError(null);
    try {
      const res = await fetchAiProviderStatus();
      setStatus(res);
    } catch (err) {
      setStatusError(
        err instanceof Error ? err.message : 'Unable to reach server AI configuration.'
      );
    } finally {
      setLoadingStatus(false);
    }
  };

  useEffect(() => {
    loadStatus();
  }, []);

  if (!aiSettings) return null;

  const mainGeminiModel = aiSettings.geminiModel || status?.gemini.defaultModel || 'gemini-3.8-flash';
  const liteGeminiModel =
    aiSettings.geminiLiteModel || status?.gemini.defaultLiteModel || 'gemini-3.5-flash-lite';

  const handleTest = async (provider: 'gemini' | 'openai', modelOverride?: string) => {
    setTestingProvider(provider);
    setTestResult(null);
    const model =
      modelOverride ?? (provider === 'gemini' ? mainGeminiModel : aiSettings.openaiModel);
    try {
      const res = await testAiProviderConnection({
        provider,
        model,
        paidCallConsentGranted: aiSettings.paidCallConsentGranted,
      });
      setTestResult({
        ok: res.ok,
        text: `${res.provider.toUpperCase()} (${res.model}): ${res.message} in ${res.latencyMs}ms`,
      });
      await onUpdateAiSettings({
        lastTestedProvider: `${provider}:${model}`,
        lastTestedAt: new Date().toISOString(),
        lastTestOk: res.ok,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Connection test failed.';
      setTestResult({ ok: false, text: msg });
      await onUpdateAiSettings({
        lastTestedProvider: `${provider}:${model}`,
        lastTestedAt: new Date().toISOString(),
        lastTestOk: false,
      });
    } finally {
      setTestingProvider(null);
    }
  };

  const geminiModels = status?.gemini.models ?? [
    {
      id: 'gemini-3.8-flash',
      label: 'Gemini 3.8 Flash (Default)',
      tier: 'free' as const,
      notes: 'Primary default Gemini model.',
    },
    {
      id: 'gemini-3.5-flash-lite',
      label: 'Gemini 3.5 Flash-Lite (Light Tasks)',
      tier: 'free' as const,
      notes: 'Fast Flash-Lite model.',
    },
    {
      id: 'gemini-helium',
      label: 'Gemini Helium (Fast Fallback)',
      tier: 'free' as const,
      notes: 'Lightweight fast Gemini Flash alias.',
    },
  ];
  const openaiModels = status?.openai.models ?? [
    {
      id: 'gpt-4o-mini',
      label: 'GPT-4o Mini (Optional · Paid API)',
      tier: 'paid' as const,
      notes: 'Optional secondary provider.',
    },
  ];

  const effectiveLimit = Math.min(
    status?.serverDailyLimit ?? 40,
    aiSettings.dailyRequestLimit || 30
  );

  return (
    <section className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[20px] font-semibold leading-[1.3] tracking-[-0.015em] text-[#292723] dark:text-[#F5F0E6] flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#FF6A00]" />
            Notes Studio AI Providers
          </h2>
          <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] mt-0.5">
            Powered by Google Gemini via server-side <code>GEMINI_API_KEY</code>. API keys are never exposed in the browser.
          </p>
        </div>
        <button
          type="button"
          onClick={loadStatus}
          disabled={loadingStatus}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
          Refresh Status
        </button>
      </div>

      {statusError && (
        <div className="px-3.5 py-2.5 text-[13px] text-[#F5F0E6] bg-[#292723] border border-[#FF6A00] rounded-lg">
          {statusError}
        </div>
      )}

      {/* Server Key Readiness: Gemini Primary + OpenAI Optional */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 p-4 rounded-xl bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[14px] flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-[#FF6A00]" />
              Google Gemini (Primary)
            </span>
            <span
              className={`text-[12px] font-semibold ${
                status?.gemini.configured ? 'text-[#0F766E]' : 'text-[#FF6A00]'
              }`}
            >
              {loadingStatus
                ? 'Checking…'
                : status?.gemini.configured
                ? 'Server key ready'
                : 'GEMINI_API_KEY not set'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                Default Flash Model
              </label>
              <select
                value={
                  geminiModels.some((m) => m.id === mainGeminiModel) ? mainGeminiModel : '__custom__'
                }
                onChange={(e) => {
                  if (e.target.value !== '__custom__') {
                    onUpdateAiSettings({ geminiModel: e.target.value });
                  }
                }}
                className="w-full px-2.5 py-1.5 text-[13px] rounded-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27]"
              >
                {geminiModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
                {!geminiModels.some((m) => m.id === mainGeminiModel) && (
                  <option value="__custom__">Custom ({mainGeminiModel})</option>
                )}
              </select>
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
                Flash-Lite Model (Light Tasks)
              </label>
              <select
                value={liteGeminiModel}
                onChange={(e) => onUpdateAiSettings({ geminiLiteModel: e.target.value })}
                className="w-full px-2.5 py-1.5 text-[13px] rounded-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27]"
              >
                <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash-Lite (Default Lite)</option>
                <option value="gemini-helium">Gemini Helium (Fast Alias)</option>
                <option value="gemini-3.8-flash">Gemini 3.8 Flash</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={testingProvider !== null || !status?.gemini.configured}
              onClick={() => handleTest('gemini', mainGeminiModel)}
              className="flex-1 min-w-[160px] px-3 py-1.5 text-[13px] font-semibold rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] disabled:opacity-45"
            >
              {testingProvider === 'gemini' ? 'Testing Gemini…' : `Test ${mainGeminiModel}`}
            </button>
            <button
              type="button"
              disabled={testingProvider !== null || !status?.gemini.configured}
              onClick={() => handleTest('gemini', liteGeminiModel)}
              className="px-3 py-1.5 text-[13px] font-medium rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] disabled:opacity-45"
            >
              Test Lite ({liteGeminiModel})
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 p-4 rounded-xl bg-[#F5F0E6]/70 dark:bg-[#10100E]/70 border border-[#DDD4C3] dark:border-[#2F2C27] space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[14px] flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-[#665F54] dark:text-[#A9A193]" />
              OpenAI (Optional)
            </span>
            <span
              className={`text-[12px] font-medium ${
                status?.openai.configured
                  ? 'text-[#0F766E] font-semibold'
                  : 'text-[#665F54] dark:text-[#A9A193]'
              }`}
            >
              {loadingStatus
                ? 'Checking…'
                : status?.openai.configured
                ? 'Optional key ready'
                : 'Not configured (not required)'}
            </span>
          </div>
          <select
            value={aiSettings.openaiModel}
            onChange={(e) => onUpdateAiSettings({ openaiModel: e.target.value })}
            className="w-full px-2.5 py-1.5 text-[13px] rounded-lg bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27]"
          >
            {openaiModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={testingProvider !== null || !status?.openai.configured}
            onClick={() => handleTest('openai')}
            className="w-full px-3 py-1.5 text-[13px] font-semibold rounded-lg border border-[#DDD4C3] dark:border-[#2F2C27] hover:border-[#FF6A00] disabled:opacity-45"
          >
            {testingProvider === 'openai' ? 'Testing OpenAI…' : 'Test Optional OpenAI'}
          </button>
        </div>
      </div>

      {testResult && (
        <div
          className={`px-3.5 py-2.5 rounded-xl border text-[13px] flex items-start gap-2 ${
            testResult.ok
              ? 'border-[#0F766E] bg-[#0F766E]/10 text-[#292723] dark:text-[#F5F0E6]'
              : 'border-[#FF6A00] bg-[#292723] text-[#F5F0E6]'
          }`}
        >
          {testResult.ok ? (
            <CheckCircle2 className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-[#FF6A00] shrink-0 mt-0.5" />
          )}
          <span>{testResult.text}</span>
        </div>
      )}

      {/* Default Provider & Daily Limit */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27]">
        <div>
          <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1">
            Preferred Provider
          </label>
          <select
            value={aiSettings.preferredProvider}
            onChange={(e) =>
              onUpdateAiSettings({ preferredProvider: e.target.value as PreferredAiProvider })
            }
            className="w-full px-3 py-2 text-[14px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27]"
          >
            <option value="gemini">Google Gemini (Default)</option>
            <option value="auto">Auto (Gemini primary, optional OpenAI fallback)</option>
            <option value="openai">OpenAI (Optional — requires OPENAI_API_KEY)</option>
          </select>
        </div>

        <div>
          <label className="block text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] mb-1 tabular-nums">
            Daily AI Request Cap ({aiSettings.requestsToday}/{effectiveLimit} used today · total {aiSettings.totalRequests})
          </label>
          <input
            type="number"
            min={1}
            max={status?.serverDailyLimit ?? 40}
            value={aiSettings.dailyRequestLimit}
            onChange={(e) =>
              onUpdateAiSettings({
                dailyRequestLimit: Math.min(
                  status?.serverDailyLimit ?? 40,
                  Math.max(1, Number(e.target.value) || 1)
                ),
              })
            }
            className="w-full px-3 py-2 text-[14px] rounded-lg bg-[#F5F0E6] dark:bg-[#10100E] border border-[#DDD4C3] dark:border-[#2F2C27] tabular-nums"
          />
        </div>
      </div>

      {/* Explicit Paid Call Consent */}
      <div className="p-4 rounded-xl bg-[#EAE2D3]/50 dark:bg-[#24221E] border border-[#DDD4C3] dark:border-[#2F2C27] space-y-2">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#FF6A00] shrink-0 mt-0.5" />
          <div className="text-[13px] space-y-1 flex-1">
            <p className="font-semibold text-[#292723] dark:text-[#F5F0E6]">
              Optional Pro / Paid Model Consent
            </p>
            <p className="text-[#665F54] dark:text-[#A9A193] leading-relaxed">
              <strong>Gemini 3.8 Flash</strong> and <strong>Gemini 3.5 Flash-Lite</strong> run by default on your server <code>GEMINI_API_KEY</code>. Selecting higher-tier Pro models (<code>gemini-4-neon</code>, <code>gemini-4-carbon</code>, <code>gemini-3.1-pro-preview</code>) or optional <strong>OpenAI</strong> models requires explicit consent below.
            </p>
          </div>
        </div>
        <label className="inline-flex items-center gap-2 pt-1 text-[13px] font-semibold cursor-pointer">
          <input
            type="checkbox"
            checked={aiSettings.paidCallConsentGranted}
            onChange={(e) =>
              onUpdateAiSettings({ paidCallConsentGranted: e.target.checked })
            }
            className="w-4 h-4 accent-[#FF6A00]"
          />
          I consent to calling Pro-tier Gemini or optional OpenAI models when explicitly selected
        </label>
      </div>
    </section>
  );
}
