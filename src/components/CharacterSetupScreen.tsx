import { useState } from 'react'
import { ArrowLeft, Camera, Compass, Loader2, User } from 'lucide-react'
import type { GameState, World } from '../../server/types'

const AVATARS = ['🌙', '🍃', '🦊', '🐈', '🪶', '⭐', '🎭', '🧭']

async function prepareAvatar(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 8 * 1024 * 1024) throw new Error('请选择 8MB 以内的 PNG、JPEG 或 WebP 图片。')
  const bitmap = await createImageBitmap(file)
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 128
    const ctx = canvas.getContext('2d')!
    const side = Math.min(bitmap.width, bitmap.height)
    ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 128, 128)
    return canvas.toDataURL('image/jpeg', 0.72)
  } finally { bitmap.close() }
}

export default function CharacterSetupScreen({ world, state, onBack, onStart }: {
  world: World
  state: GameState
  onBack: () => void
  onStart: (profile: { name: string; avatar: string }) => Promise<void>
}) {
  const [name, setName] = useState(state.playerProfile?.name ?? world.playerRole?.suggestedName ?? '旅人')
  const [avatar, setAvatar] = useState(state.playerProfile?.avatar ?? AVATARS[0])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const role = world.playerRole
  return (
    <div className="relative min-h-screen overflow-y-auto bg-[#09090c] text-white">
      <div className="pointer-events-none fixed inset-0 bg-cover bg-center opacity-40" style={{ backgroundImage: `url('${world.visual.background}')` }} />
      <div className="pointer-events-none fixed inset-0 bg-gradient-to-r from-black/90 via-black/65 to-black/80" />
      <main className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-5 py-6 sm:px-10">
        <button type="button" disabled={busy} onClick={onBack} className="mb-6 inline-flex w-fit items-center gap-2 text-sm text-white/70 hover:text-white"><ArrowLeft className="h-4 w-4" />返回世界选择</button>
        <div className="my-auto grid gap-6 pb-8 md:grid-cols-[1.1fr_1fr]">
          <section className="vn-glass-panel rounded-3xl p-6 sm:p-8">
            <p className="mb-3 text-xs tracking-[0.2em] text-[#FDE68A]">新的世界 · 你的故事</p>
            <h1 className="text-2xl font-bold sm:text-3xl">{world.title}</h1>
            <div className="mt-4 flex flex-wrap gap-2">{world.tags.map((tag) => <span key={tag} className="rounded-full border border-white/15 px-3 py-1 text-xs text-white/70">{tag}</span>)}</div>
            <p className="mt-6 text-sm leading-7 text-white/75">{world.intro}</p>
            <div className="mt-6 space-y-5 border-t border-white/15 pt-6">
              <div><h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><User className="h-4 w-4 text-[#FDE68A]" />你是谁 · {role?.title ?? '旅人'}</h2><p className="text-sm leading-7 text-white/70">{role?.background ?? '一位刚刚踏入这个世界的旅人。'}</p></div>
              <div><h2 className="mb-2 flex items-center gap-2 text-sm font-semibold"><Compass className="h-4 w-4 text-[#FDE68A]" />接下来做什么</h2><p className="text-sm leading-7 text-white/70">{role?.openingGoal ?? '与在场角色交谈，并调查身边的线索。'}</p></div>
              <p className="text-xs leading-6 text-white/45">进入后可随时打开地图、背包、任务与线索本。有效行动会推进世界时间，AI 等待和查看面板不会计时。</p>
            </div>
          </section>
          <form className="vn-glass-panel flex flex-col rounded-3xl p-6 sm:p-8" onSubmit={(event) => {
            event.preventDefault()
            if (busy || !name.trim()) return
            setBusy(true); setError('')
            void onStart({ name: name.trim(), avatar }).catch((error) => setError(error instanceof Error ? error.message : '保存失败，请重试。')).finally(() => setBusy(false))
          }}>
            <h2 className="text-xl font-bold">准备好踏入这个世界了吗？</h2>
            <p className="mt-2 text-xs leading-6 text-white/60">设置你的名字和头像，让角色认识你。配置会跟随此世界的存档保存。</p>
            <div className="mx-auto my-7 flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border border-white/30 bg-white/10 text-5xl shadow-xl">{avatar.startsWith('data:') ? <img src={avatar} alt="你的头像预览" className="h-full w-full object-cover" /> : avatar}</div>
            <div className="grid grid-cols-4 gap-2">{AVATARS.map((item) => <button key={item} type="button" aria-label={`使用${item}头像`} aria-pressed={avatar === item} disabled={busy} onClick={() => setAvatar(item)} className={`rounded-xl border py-3 text-2xl ${avatar === item ? 'border-[#FDE68A]/70 bg-white/15' : 'border-white/10 bg-black/25 hover:bg-white/10'}`}>{item}</button>)}</div>
            <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-full border border-white/25 px-4 py-2 text-xs text-white/75"><Camera className="h-4 w-4" />上传自己的头像<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} className="sr-only" onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) { setError(''); setBusy(true); void prepareAvatar(file).then(setAvatar).catch((error) => setError(error.message)).finally(() => setBusy(false)) }
              event.target.value = ''
            }} /></label>
            <label className="mt-7 block text-xs text-white/70" htmlFor="player-name">你的名字</label>
            <input id="player-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={24} required disabled={busy} autoComplete="off" className="mt-2 rounded-xl border border-white/20 bg-black/40 px-4 py-3 text-base focus:border-white/60 focus:outline-none" />
            {error && <p role="alert" className="mt-3 text-xs text-rose-300">{error}</p>}
            <button type="submit" disabled={busy || !name.trim()} className="mt-7 flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3 text-sm font-semibold text-black disabled:opacity-50">{busy && <Loader2 className="h-4 w-4 animate-spin" />}{state.turn ? '继续我的故事' : '以这个身份进入世界'}</button>
          </form>
        </div>
      </main>
    </div>
  )
}
