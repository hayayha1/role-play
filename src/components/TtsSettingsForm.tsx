import { useEffect, useState } from 'react'
import { CheckCircle2, Loader2, RefreshCw, Volume2 } from 'lucide-react'
import type { NpcDef, TtsConfigStatus } from '../../server/types'
import { fetchBreezeVoices, fetchTtsConfig, saveTtsConfig } from '../api'

interface Props {
  npcs: NpcDef[]
  onConfigChange?: (status: TtsConfigStatus) => void
}

const PRESET_VOICES = [
  { label: '大肥鱼·机灵版', id: 'voc_u3nxkd5578wc' },
  { label: '大肥鱼·迷糊版', id: 'voc_8yud7hz7c9q2' },
]

export default function TtsSettingsForm({ npcs, onConfigChange }: Props) {
  const [status, setStatus] = useState<TtsConfigStatus | null>(null)
  const [apiKey, setApiKey] = useState('')
  const [defaultVoiceId, setDefaultVoiceId] = useState('voc_u3nxkd5578wc')
  const [autoPlayNpc, setAutoPlayNpc] = useState(true)
  const [npcVoices, setNpcVoices] = useState<Record<string, string>>({})
  const [accountVoices, setAccountVoices] = useState<Array<{ voice_id: string; name: string }>>([])
  const [loadingVoices, setLoadingVoices] = useState(false)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ text: string; isError?: boolean } | null>(null)

  useEffect(() => {
    fetchTtsConfig()
      .then((res) => {
        setStatus(res)
        setDefaultVoiceId(res.defaultVoiceId || 'voc_u3nxkd5578wc')
        setAutoPlayNpc(res.autoPlayNpc)
        setNpcVoices(res.npcVoices ?? {})
      })
      .catch(() => {})
  }, [])

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setMsg(null)
    try {
      const next = await saveTtsConfig({
        apiKey: apiKey.trim() ? apiKey.trim() : undefined,
        defaultVoiceId: defaultVoiceId.trim(),
        autoPlayNpc,
        npcVoices,
      })
      setStatus(next)
      setApiKey('')
      onConfigChange?.(next)
      setMsg({
        text: next.configured ? '已保存并启用 BreezeBlue 语音' : '已保存（未填 Key，语音未启用）',
      })
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : '保存失败', isError: true })
    } finally {
      setSaving(false)
    }
  }

  async function handleLoadMyVoices() {
    setLoadingVoices(true)
    setMsg(null)
    try {
      const res = await fetchBreezeVoices()
      setAccountVoices(res.voices)
      setMsg({ text: `已拉取 ${res.voices.length} 个账号音色` })
    } catch (err) {
      setMsg({ text: err instanceof Error ? err.message : '拉取音色失败', isError: true })
    } finally {
      setLoadingVoices(false)
    }
  }

  return (
    <form onSubmit={handleSave} className="space-y-3 rounded-xl border border-white/15 bg-black/35 p-4 text-xs">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-semibold text-white">
          <Volume2 className="h-3.5 w-3.5 text-[#FDE68A]" />
          <span>NPC 语音配置（BreezeBlue API）</span>
        </div>
        {status && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] ${
              status.configured ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-200'
            }`}
          >
            {status.configured ? (
              <>
                <CheckCircle2 className="h-3 w-3" />
                已连接 ({status.maskedKey})
              </>
            ) : (
              '未配置 Key'
            )}
          </span>
        )}
      </div>

      <div>
        <label className="mb-1 block text-[11px] text-white/65">BreezeBlue API Key（留空则保持当前配置）</label>
        <input
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder={status?.configured ? `当前：${status.maskedKey}` : 'brz_...'}
          className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-1.5 text-xs text-white placeholder:text-white/35 focus:border-white/45 focus:outline-none"
        />
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <label className="text-[11px] text-white/65">默认 Voice ID</label>
          {status?.configured && (
            <button
              type="button"
              onClick={handleLoadMyVoices}
              disabled={loadingVoices}
              className="inline-flex items-center gap-1 text-[11px] text-[#FDE68A] hover:underline disabled:opacity-50"
            >
              {loadingVoices ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
              拉取账号音色库
            </button>
          )}
        </div>
        <input
          type="text"
          value={defaultVoiceId}
          onChange={(e) => setDefaultVoiceId(e.target.value)}
          placeholder="voc_..."
          className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-1.5 text-xs text-white focus:border-white/45 focus:outline-none"
        />
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {PRESET_VOICES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setDefaultVoiceId(p.id)}
              className={`rounded-full border px-2.5 py-0.5 text-[10px] transition ${
                defaultVoiceId === p.id
                  ? 'border-[#FDE68A]/70 bg-[#FDE68A]/20 text-[#FDE68A]'
                  : 'border-white/15 bg-white/5 text-white/70 hover:border-white/35'
              }`}
            >
              {p.label}
            </button>
          ))}
          {accountVoices.map((v) => (
            <button
              key={v.voice_id}
              type="button"
              onClick={() => setDefaultVoiceId(v.voice_id)}
              className={`rounded-full border px-2.5 py-0.5 text-[10px] transition ${
                defaultVoiceId === v.voice_id
                  ? 'border-[#FDE68A]/70 bg-[#FDE68A]/20 text-[#FDE68A]'
                  : 'border-white/15 bg-white/5 text-white/70 hover:border-white/35'
              }`}
            >
              {v.name}
            </button>
          ))}
        </div>
      </div>

      {npcs.length > 0 && (
        <div className="space-y-1.5 border-t border-white/10 pt-2">
          <div className="text-[11px] text-white/65">当前剧本角色专属 Voice ID（选填，留空则用默认）</div>
          <div className="grid gap-2 sm:grid-cols-2">
            {npcs.map((npc) => (
              <div key={npc.id} className="flex items-center gap-2">
                <span className="w-20 shrink-0 truncate text-[11px] text-white/80">{npc.name}</span>
                <input
                  type="text"
                  value={npcVoices[npc.id] ?? ''}
                  onChange={(e) =>
                    setNpcVoices((prev) => ({
                      ...prev,
                      [npc.id]: e.target.value,
                    }))
                  }
                  placeholder="默认 Voice ID"
                  className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/50 px-2.5 py-1 text-[11px] text-white placeholder:text-white/30 focus:border-white/45 focus:outline-none"
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between pt-1">
        <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-white/80">
          <input
            type="checkbox"
            checked={autoPlayNpc}
            onChange={(e) => setAutoPlayNpc(e.target.checked)}
            className="accent-[#FDE68A]"
          />
          <span>新 NPC 回复自动朗读</span>
        </label>
        <div className="flex items-center gap-3">
          {msg && (
            <span className={`text-[11px] ${msg.isError ? 'text-rose-300' : 'text-emerald-300'}`}>
              {msg.text}
            </span>
          )}
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-semibold text-black transition hover:bg-white/90 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-3 w-3 animate-spin" />}
            保存语音设置
          </button>
        </div>
      </div>
    </form>
  )
}
