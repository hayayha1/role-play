import { useEffect, useState } from 'react'
import { CheckCircle2, KeyRound } from 'lucide-react'
import { getLocalLlmConfig, setLocalLlmConfig, testLlmConfig } from '../api'
import SaveSettingsForm from './SaveSettingsForm'
import { roleplayApi } from '../services/roleplayApi'

export default function LlmSettingsForm() {
  const initial = getLocalLlmConfig()
  const [apiKey, setApiKey] = useState(initial.apiKey)
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl)
  const [model, setModel] = useState(initial.model)
  const [serverHasDefault, setServerHasDefault] = useState(false)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)
  const [testMessage, setTestMessage] = useState('')

  useEffect(() => {
    roleplayApi
      .getServerConfig()
      .then((res) => {
        setServerHasDefault(res.configured)
        if (res.configured && !initial.apiKey.trim()) {
          setBaseUrl(res.baseUrl)
          setModel(res.model)
        }
      })
      .catch(() => {})
  }, [])

  function handleSaveLlm(e: React.FormEvent) {
    e.preventDefault()
    setLocalLlmConfig({
      apiKey: apiKey.trim(),
      baseUrl: baseUrl.trim() || 'https://api.deepseek.com/v1',
      model: model.trim() || 'deepseek-chat',
    })
    setSavedMsg(apiKey.trim() ? '已保存在你的浏览器中（仅你本人使用）' : '已清空个人 Key')
    window.setTimeout(() => setSavedMsg(null), 2500)
  }

  return (
    <div className="space-y-3 text-xs">
      {/* Per-user BYOK LLM Config */}
      <form onSubmit={handleSaveLlm} className="space-y-3 rounded-xl border border-white/15 bg-black/35 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-white">
            <KeyRound className="h-3.5 w-3.5 text-[#FDE68A]" />
            <span>个人 AI 模型配置（仅存本地浏览器）</span>
          </div>
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] ${
              apiKey.trim()
                ? 'bg-emerald-500/20 text-emerald-300'
                : serverHasDefault
                  ? 'bg-sky-500/20 text-sky-200'
                  : 'bg-amber-500/20 text-amber-200'
            }`}
          >
            {apiKey.trim() ? (
              <>
                <CheckCircle2 className="h-3 w-3" />
                使用你的个人 Key
              </>
            ) : serverHasDefault ? (
              '使用默认接口'
            ) : (
              '未填 Key（离线模式）'
            )}
          </span>
        </div>

        <div>
          <label className="mb-1 block text-[11px] text-white/65">你的 API Key（OpenAI 兼容接口）</label>
          <input
            type="password"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="sk-..."
            className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:border-white/45 focus:outline-none"
          />
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-[11px] text-white/65">Base URL</label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.deepseek.com/v1"
              className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-1.5 text-xs text-white focus:border-white/45 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-[11px] text-white/65">Model</label>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="deepseek-chat"
              className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-1.5 text-xs text-white focus:border-white/45 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-1">
          <span className="text-[11px] text-emerald-300">{savedMsg ?? ''}</span>
          <button
            type="button"
            disabled={testing}
            onClick={async () => {
              setTesting(true)
              setTestMessage('正在测试连接……')
              try {
                const result = await testLlmConfig({ apiKey, baseUrl, model })
                setTestMessage(result.message)
              } catch { setTestMessage('无法连接，请检查服务是否启动。') }
              finally { setTesting(false) }
            }}
            className="rounded-full border border-white/25 px-3 py-1.5 text-xs disabled:opacity-50"
          >
            {testing ? '测试中……' : '测试连接'}
          </button>
          <button
            type="submit"
            className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black transition hover:bg-white/90"
          >
            保存个人配置
          </button>
        </div>
        {testMessage && <p role="status" className="text-[11px] text-white/80">{testMessage}</p>}
      </form>

      <SaveSettingsForm />
    </div>
  )
}
