import { useEffect, useState } from 'react'
import { clearPersonalKeys, deleteMyAccount, generateRecoveryCode, listSaves, logoutMyDevice, restoreSession } from '../api'

export default function SaveSettingsForm() {
  const [code, setCode] = useState('')
  const [restoreCode, setRestoreCode] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [saves, setSaves] = useState<{ worldId: string; updatedAt: string }[]>([])
  useEffect(() => { listSaves().then((value) => setSaves(value.saves)).catch(() => setMessage('暂时无法读取存档列表。')) }, [])
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    try { await action() } catch (error) { setMessage(error instanceof Error ? error.message : '操作失败。') }
    finally { setBusy(false) }
  }
  return (
    <section className="space-y-3 rounded-xl border border-white/15 bg-black/35 p-4 text-xs">
      <h3 className="font-semibold">我的存档</h3>
      <p className="text-white/65">进度随回合自动保存。保存私密恢复码，换设备或清除浏览器数据后仍可找回。恢复码等同于存档密码，请勿分享。</p>
      <p className="text-white/70">已保存 {saves.length} 个世界{ saves.length ? ` · 最近更新 ${new Date(saves.map((s) => s.updatedAt).sort().at(-1)!).toLocaleString()}` : '' }</p>
      <button type="button" disabled={busy} className="rounded-full border border-white/25 px-3 py-1.5" onClick={() => {
        if (!window.confirm('生成新恢复码后，旧恢复码将立即失效。请妥善保存新恢复码。')) return
        void run(async () => { setCode((await generateRecoveryCode()).code); setMessage('新恢复码仅在此处显示，请复制并保存在安全的地方。') })
      }}>生成或更新恢复码</button>
      {code && <div className="space-y-2"><input aria-label="新恢复码" readOnly value={code} className="w-full rounded-lg border border-white/20 bg-black/50 p-2 font-mono" /><button type="button" onClick={() => void navigator.clipboard.writeText(code).then(() => setMessage('恢复码已复制。')).catch(() => setMessage('请手动复制上方恢复码。'))}>复制恢复码</button></div>}
      <div className="flex gap-2"><input type="password" aria-label="输入私密恢复码" autoComplete="off" value={restoreCode} onChange={(e) => setRestoreCode(e.target.value)} placeholder="输入私密恢复码" className="min-w-0 flex-1 rounded-lg border border-white/20 bg-black/50 p-2" /><button type="button" disabled={busy || !restoreCode.trim()} onClick={() => {
        if (!window.confirm('将切换到该恢复码对应的存档。当前进度仍保存在原存档中，请先保存原恢复码。')) return
        void run(async () => { await restoreSession(restoreCode.trim()); window.location.reload() })
      }}>恢复存档</button></div>
      <div className="flex gap-4 border-t border-white/10 pt-3">
        <a href="/functions/v1/app/api/saves/export" download="roleplay-saves.json">导出存档副本</a>
        <button type="button" disabled={busy} onClick={() => {
          if (!window.confirm('退出后需用恢复码找回存档。已保存恢复码了吗？当前浏览器的个人密钥也会清除。')) return
          void run(async () => { await logoutMyDevice(); window.location.reload() })
        }}>退出当前设备</button>
        <button type="button" disabled={busy} className="text-rose-300" onClick={() => {
          if (!window.confirm('永久删除当前玩家的所有世界存档、对话和恢复码？此操作无法撤销。')) return
          void run(async () => { await deleteMyAccount(); clearPersonalKeys(); window.location.reload() })
        }}>删除我的全部数据</button>
      </div>
      {message && <p role="status" className="text-white/75">{message}</p>}
    </section>
  )
}
