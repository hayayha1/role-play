import { useEffect, useRef, useState } from 'react'
import { Loader2, Sparkles, Volume2, VolumeX } from 'lucide-react'
import type { Emotion, NpcDef } from '../../../server/types'
import { EMOTION_LABEL } from '../../../server/types'
import { fetchNpcSpeechAudio } from '../../api'

interface Props {
  npc: NpcDef
  emotion: Emotion
  affinity: number
  spokenText: string
  sceneLabel: string
}

export default function CharacterInfoCard({ npc, emotion, affinity, spokenText, sceneLabel }: Props) {
  const [speaking, setSpeaking] = useState(false)
  const [loading, setLoading] = useState(false)
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const audioUrlRef = useRef<string | null>(null)
  const line = spokenText || npc.greeting

  function stopAudio() {
    if (audioRef.current) {
      audioRef.current.pause()
      audioRef.current.onended = null
      audioRef.current.onerror = null
      audioRef.current = null
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current)
      audioUrlRef.current = null
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel()
    }
    setSpeaking(false)
  }

  useEffect(() => {
    return () => {
      stopAudio()
    }
  }, [])

  function speakWithBrowserFallback() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
    const synth = window.speechSynthesis
    synth.cancel()
    const utter = new SpeechSynthesisUtterance(line)
    utter.lang = 'zh-CN'
    utter.rate = 0.96
    utter.pitch = 1.05
    const voices = synth.getVoices()
    const zhVoice =
      voices.find((v) => v.lang.startsWith('zh') && /Xiaoxiao|Xiaoyi|Mei|Ting|Yaoyao|Female/i.test(v.name)) ??
      voices.find((v) => v.lang.startsWith('zh'))
    if (zhVoice) utter.voice = zhVoice
    utter.onend = () => setSpeaking(false)
    utter.onerror = () => setSpeaking(false)
    setSpeaking(true)
    synth.speak(utter)
  }

  async function handleSpeak() {
    if (speaking) {
      stopAudio()
      return
    }
    if (!line.trim()) return

    stopAudio()
    setLoading(true)
    try {
      const blob = await fetchNpcSpeechAudio({ text: line, npcId: npc.id })
      const url = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audioUrlRef.current = url
      audioRef.current = audio
      setSpeaking(true)
      audio.onended = () => stopAudio()
      audio.onerror = () => stopAudio()
      await audio.play()
    } catch {
      stopAudio()
      speakWithBrowserFallback()
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="vn-scene-caption relative z-10 w-full py-2">
      {/* Compact horizontal title overlaid directly without background */}
      <div className="relative mb-2 flex items-center gap-2.5">
        <div
          className="inline-flex items-center gap-2 py-0.5"
          style={{ textShadow: '0 2px 10px rgba(0, 0, 0, 0.92), 0 1px 3px rgba(0, 0, 0, 0.95)' }}
        >
          <Sparkles className="h-3.5 w-3.5 text-[#FDE68A]" />
          <span className="text-[15px] font-bold tracking-wide text-white">{npc.name}</span>
          <button
            type="button"
            onClick={handleSpeak}
            disabled={loading}
            title={speaking ? '停止朗读' : '朗读台词'}
            className={`rounded-full p-0.5 transition ${
              speaking ? 'text-[#FDE68A]' : 'text-white/75 hover:text-white'
            } disabled:opacity-60`}
          >
            {loading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : speaking ? (
              <VolumeX className="h-3.5 w-3.5" />
            ) : (
              <Volume2 className="h-3.5 w-3.5" />
            )}
          </button>
          <span className="ml-1 text-[11px] font-medium text-white/75">{EMOTION_LABEL[emotion]}</span>
          <span className="font-mono-tech text-[11px] text-[#FDE68A]">♥ {affinity}</span>
        </div>
      </div>

      {/* Dialogue body overlaid directly on the scene (no card, no border, crisp text with soft shadow) */}
      <p
        className="vn-scene-line relative"
        style={{ textShadow: '0 2px 10px rgba(0, 0, 0, 0.92), 0 1px 3px rgba(0, 0, 0, 0.95)' }}
      >
        {line}
      </p>

      <p
        className="relative mt-1.5 truncate text-[11px] text-white/75"
        style={{ textShadow: '0 1px 6px rgba(0, 0, 0, 0.9)' }}
      >
        {sceneLabel}
      </p>
    </div>
  )
}
