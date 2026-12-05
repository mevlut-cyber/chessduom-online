import React, { useEffect, useRef, useState } from 'react';
import { Bot, Clock, Globe, MessageCircle, Send, Users } from 'lucide-react';
import type { MatchChatMessage } from '../services/matchChatService';

interface MatchChatPanelProps {
  timeControl: { label: string; category: string };
  subtitle: string;
  subtitleIcon?: 'bot' | 'users' | 'globe';
  headerExtra?: React.ReactNode;
  messages: MatchChatMessage[];
  disabled?: boolean;
  placeholder?: string;
  noticeText?: string | null;
  onSendMessage: (text: string) => void;
}

export const MatchChatPanel: React.FC<MatchChatPanelProps> = ({
  timeControl,
  subtitle,
  subtitleIcon = 'bot',
  headerExtra,
  messages,
  disabled = false,
  placeholder = 'Maç sohbetine yaz...',
  noticeText,
  onSendMessage,
}) => {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (disabled) return;
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSendMessage(trimmed);
    setDraft('');
  };

  return (
    <aside
      aria-label="Maç Sohbet Odası"
      className="flex h-full min-h-0 flex-col overflow-hidden rounded-xl border border-[#2b2924] bg-[#1e1d1a] shadow-[0_14px_40px_rgba(0,0,0,0.45)]"
    >
      {/* Üst: Maç Bilgisi / Tempo Özeti */}
      <div className="border-b border-[#282621] bg-[#191815] px-3.5 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <MessageCircle className="h-3.5 w-3.5 text-[#d4af37]" />
            <h2 className="text-xs font-bold tracking-wide text-[#f2ede2] uppercase">
              Sohbet Odası
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 rounded border border-[#d4af37]/35 bg-[#d4af37]/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#e5c458]">
            <Clock className="h-2.5 w-2.5" />
            {timeControl.label}
          </span>
        </div>

        <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#8f897d]">
          <span className="flex items-center gap-1.5 truncate">
            {subtitleIcon === 'bot' ? (
              <Bot className="h-3 w-3 shrink-0 text-[#d4af37]" />
            ) : subtitleIcon === 'globe' ? (
              <Globe className="h-3 w-3 shrink-0 text-[#d4af37]" />
            ) : (
              <Users className="h-3 w-3 shrink-0 text-[#d4af37]" />
            )}
            <span className="truncate">{subtitle}</span>
          </span>
          <span className="shrink-0 text-[10px] text-[#6d685e]">{timeControl.category}</span>
        </div>
      </div>

      {/* İsteğe bağlı oyuncu rolleri / bağlantı durumu özeti (online maçlar için) */}
      {headerExtra && (
        <div className="border-b border-[#282621] bg-[#171613] px-3 py-2">{headerExtra}</div>
      )}

      {/* Orta: Kaydırılabilir Mesaj Geçmişi */}
      <div
        ref={listRef}
        className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-3 custom-scrollbar"
      >
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center text-[11px] text-[#6d685e]">
            Henüz mesaj yok. İyi oyunlar dileyebilirsin!
          </div>
        ) : (
          messages.map((msg) => {
            if (msg.role === 'system') {
              return (
                <div
                  key={msg.id}
                  className="rounded-md border border-[#2a2823] bg-[#161512]/80 px-2.5 py-1.5 text-center text-[11px] text-[#969084]"
                >
                  {msg.text}
                </div>
              );
            }

            const isSelf = msg.role === 'self';
            return (
              <div key={msg.id} className="text-xs leading-snug">
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={`font-semibold ${
                      isSelf ? 'text-[#d4af37]' : 'text-[#cfc9bc]'
                    }`}
                  >
                    {msg.sender}
                  </span>
                  <span className="font-mono text-[10px] text-[#676258]">{msg.timestamp}</span>
                </div>
                <p className="mt-0.5 break-words text-[#e6e0d4]">{msg.text}</p>
              </div>
            );
          })
        )}
      </div>

      {noticeText && (
        <div className="border-t border-[#2a2823] bg-[#211d16] px-3 py-1 text-[10px] text-[#d4af37]">
          {noticeText}
        </div>
      )}

      {/* Alt: Mesaj Yazma Kutusu (Enter ile Gönder) */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-1.5 border-t border-[#282621] bg-[#171613] p-2"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          disabled={disabled}
          placeholder={placeholder}
          aria-label="Maç sohbetine mesaj yaz"
          maxLength={240}
          className="min-w-0 flex-1 rounded-lg border border-[#2f2d27] bg-[#131210] px-2.5 py-1.5 text-xs text-[#f2ede2] placeholder-[#6c665c] outline-none transition-colors focus:border-[#d4af37]/70 disabled:cursor-not-allowed disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={disabled || !draft.trim()}
          aria-label="Mesaj gönder"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#d4af37] text-[#161512] transition-colors hover:bg-[#e5c455] disabled:cursor-not-allowed disabled:opacity-30"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </aside>
  );
};
