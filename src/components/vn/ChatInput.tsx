import { useState, type KeyboardEvent } from 'react'
import { Send, Smile } from 'lucide-react'

interface Props {
  disabled: boolean
  onSend: (text: string) => void
}

const QUICK_EMOJIS = ['✨', '🌙', '🍵', '💫', '😊', '🥺']

export default function ChatInput({ disabled, onSend }: Props) {
  const [text, setText] = useState('')
  const [showEmoji, setShowEmoji] = useState(false)

  function handleSend() {
    const trimmed = text.trim()
    if (!trimmed || disabled) return
    onSend(trimmed)
    setText('')
    setShowEmoji(false)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      handleSend()
    }
  }

  return (
    <div className="relative flex min-w-0 flex-1 items-center gap-2">
      <div className="relative flex min-h-[40px] min-w-0 flex-1 items-center rounded-full border border-white/18 bg-black/45 px-3.5 py-1.5 backdrop-blur-md focus-within:border-white/45">
        <button
          type="button"
          onClick={() => setShowEmoji((v) => !v)}
          className="mr-2 shrink-0 text-white/65 transition hover:text-white"
          aria-label="插入表情"
        >
          <Smile className="h-4 w-4" />
        </button>

        <textarea
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder="输入你的话……（Enter 发送，Shift+Enter 换行）"
          className="max-h-20 min-w-0 flex-1 resize-none bg-transparent text-xs leading-5 text-white placeholder:text-white/45 focus:outline-none disabled:opacity-50 sm:text-sm"
        />

        {showEmoji && (
          <div className="vn-glass-card absolute bottom-12 left-0 z-30 flex items-center gap-1.5 rounded-full px-3 py-1.5">
            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => {
                  setText((prev) => prev + em)
                  setShowEmoji(false)
                }}
                className="rounded-full p-1 text-sm transition hover:scale-125 hover:bg-white/10"
              >
                {em}
              </button>
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={handleSend}
        disabled={disabled || !text.trim()}
        aria-label="发送"
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-black shadow-md transition-transform duration-150 hover:scale-105 disabled:opacity-40 disabled:hover:scale-100"
      >
        <Send className="h-4 w-4" />
      </button>
    </div>
  )
}
