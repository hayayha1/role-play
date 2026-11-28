import { useEffect, useState } from 'react'
import { CheckCircle2, Copy, KeyRound, UserCheck } from 'lucide-react'
import { getLocalLlmConfig, getPlayerId, setLocalLlmConfig, setPlayerId } from '../api'
import { roleplayApi } from '../services/roleplayApi'

export default function LlmSettingsForm() {
  const initial = getLocalLlmConfig()
  const [apiKey, setApiKey] = useState(initial.apiKey)
  const [baseUrl, setBaseUrl] = useState(initial.baseUrl)
  const [model, setModel] = useState(initial.model)
  const [serverHasDefault, setServerHasDefault] = useState(false)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)

  const [playerCode, setPlayerCode] = useState(getPlayerId())
  const [codeMsg, setCodeMsg] = useState<string | null>(null)

  useEffect(() => {
    roleplayApi
      .getServerConfig()
      .then((res) => setServerHasDefault(res.configured))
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

  function handleCopyCode() {
    navigator.clipboard?.writeText(playerCode).catch(() => {})
    setCodeMsg('已复制存档码，换设备时输入即可恢复进度')
    window.setTimeout(() => setCodeMsg(null), 2500)
  }

  function handleApplyCode() {
    const cleaned = playerCode.trim()
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(cleaned)) {
      setCodeMsg('存档码仅支持 1~64 位字母、数字、下划线或短横线')
      return
    }
    setPlayerId(cleaned)
    window.location.reload()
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
            type="submit"
            className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black transition hover:bg-white/90"
          >
            保存个人配置
          </button>
        </div>
      </form>

      {/* Player Save Isolation / Cross-device Migration Code */}
      <div className="space-y-2 rounded-xl border border-white/15 bg-black/35 p-4">
        <div className="flex items-center gap-1.5 font-semibold text-white">
          <UserCheck className="h-3.5 w-3.5 text-[#FDE68A]" />
          <span>专属存档识别码（多玩家隔离 · 跨设备可恢复）</span>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={playerCode}
            onChange={(e) => setPlayerCode(e.target.value)}
            className="font-mono-tech min-w-0 flex-1 rounded-lg border border-white/15 bg-black/50 px-3 py-1.5 text-xs text-white focus:border-white/45 focus:outline-none"
          />
          <button
            type="button"
            onClick={handleCopyCode}
            className="inline-flex items-center gap-1 rounded-lg border border-white/20 bg-white/10 px-2.5 py-1.5 text-xs text-white hover:bg-white/20"
          >
            <Copy className="h-3 w-3" />
            复制
          </button>
          <button
            type="button"
            onClick={handleApplyCode}
            className="rounded-lg bg-white/90 px-3 py-1.5 text-xs font-semibold text-black hover:bg-white"
          >
            切换存档
          </button>
        </div>
        {codeMsg && <p className="text-[11px] text-white/70">{codeMsg}</p>}
      </div>
    </div>
  )
}
