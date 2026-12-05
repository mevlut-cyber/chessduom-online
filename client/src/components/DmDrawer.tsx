import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, MessageSquare, Search, Send, X } from 'lucide-react';
import { useDm } from '../context/DmContext';

const norm = (s: string) => s.trim().toLocaleLowerCase('tr-TR');

function formatDmTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString('tr-TR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const DmDrawer: React.FC = () => {
  const {
    isOpen,
    closeDrawer,
    contacts,
    threads,
    activeUsername,
    selectContact,
    sendMessage,
    getUnreadForContact,
    currentUsername,
  } = useDm();

  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState('');
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const filteredContacts = useMemo(() => {
    const q = norm(query);
    const list = q
      ? contacts.filter(
          (c) => norm(c.username).includes(q) || norm(c.roleLabel).includes(q)
        )
      : contacts;

    return [...list].sort((a, b) => {
      const ta = threads[norm(a.username)]?.updatedAt ?? '';
      const tb = threads[norm(b.username)]?.updatedAt ?? '';
      if (ta && tb) return tb.localeCompare(ta);
      if (ta) return -1;
      if (tb) return 1;
      if (a.online !== b.online) return a.online ? -1 : 1;
      return b.elo - a.elo;
    });
  }, [contacts, query, threads]);

  const activeContact =
    contacts.find((c) => norm(c.username) === norm(activeUsername)) ?? contacts[0] ?? null;
  const activeMessages = activeContact
    ? threads[norm(activeContact.username)]?.messages ?? []
    : [];

  useEffect(() => {
    if (!isOpen) return;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [isOpen, activeUsername, activeMessages.length]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeDrawer();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, closeDrawer]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContact || !draft.trim()) return;
    sendMessage(activeContact.username, draft);
    setDraft('');
    inputRef.current?.focus();
  };

  const myKey = norm(currentUsername);

  return (
    <section
      role="dialog"
      aria-label="Özel Mesajlar (DM)"
      className="fixed right-3 bottom-3 z-50 flex h-[min(74vh,470px)] w-[min(94vw,620px)] flex-col overflow-hidden rounded-xl border border-[#d4af37]/40 bg-[#1e1d1a] shadow-[0_24px_70px_rgba(0,0,0,0.82)] sm:right-5 sm:bottom-5"
    >
      {/* Üst Başlık */}
      <header className="flex items-center justify-between border-b border-[#2b2924] bg-[#181714] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-[#d4af37]" />
          <h2 className="text-xs font-bold tracking-wide text-[#f3eee3] uppercase">
            Canlı Mesajlar (DM)
          </h2>
        </div>
        <button
          type="button"
          onClick={closeDrawer}
          aria-label="Mesaj penceresini kapat"
          className="rounded-md p-1 text-[#928c80] transition-colors hover:bg-[#2a2824] hover:text-[#f5f0e5]"
        >
          <X className="h-4 w-4" />
        </button>
      </header>

      {/* Gövde */}
      <div className="flex min-h-0 flex-1">
        {/* Sol Sütun: Arama + Kişi Listesi */}
        <aside className="flex w-[195px] shrink-0 flex-col border-r border-[#2a2824] bg-[#191815] sm:w-[225px]">
          <div className="border-b border-[#262420] p-2">
            <label className="relative block">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#7c766b]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Üye ara..."
                aria-label="Üye ara"
                className="w-full rounded-md border border-[#2f2d27] bg-[#141311] py-1.5 pr-2.5 pl-8 text-xs text-[#f1ece0] placeholder-[#6f695f] outline-none focus:border-[#d4af37]/70"
              />
            </label>
          </div>

          <div className="flex-1 overflow-y-auto py-1 custom-scrollbar">
            {filteredContacts.length === 0 ? (
              <div className="px-3 py-6 text-center text-[11px] text-[#7c766b]">
                Eşleşen üye bulunamadı
              </div>
            ) : (
              filteredContacts.map((contact) => {
                const isSelected =
                  activeContact && norm(activeContact.username) === norm(contact.username);
                const unread = getUnreadForContact(contact.username);
                const thread = threads[norm(contact.username)];
                const lastMsg = thread?.messages[thread.messages.length - 1];

                return (
                  <button
                    key={contact.username}
                    type="button"
                    onClick={() => selectContact(contact.username)}
                    className={`flex w-full items-start gap-2.5 px-3 py-2.5 text-left transition-colors ${
                      isSelected
                        ? 'border-l-2 border-[#d4af37] bg-[#26231c]'
                        : 'border-l-2 border-transparent hover:bg-[#21201c]'
                    }`}
                  >
                    <div className="relative mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#322f28] bg-[#161512] text-xs font-bold text-[#d4af37] uppercase">
                      {contact.username.charAt(0)}
                      <span
                        className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#191815] ${
                          contact.online ? 'bg-[#4caf78]' : 'bg-[#635e55]'
                        }`}
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-semibold text-[#f1ece0]">
                          {contact.username}
                        </span>
                        {unread > 0 && (
                          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-[#d4af37] px-1 text-[10px] font-extrabold text-[#161512]">
                            {unread}
                          </span>
                        )}
                      </div>
                      <div className="truncate text-[10px] text-[#8a8478]">
                        {lastMsg ? lastMsg.text : `${contact.roleLabel} • ${contact.elo}`}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Sağ Sütun: Aktif Özel Mesajlaşma */}
        <div className="flex min-w-0 flex-1 flex-col bg-[#161512]">
          {activeContact ? (
            <>
              <div className="flex items-center justify-between border-b border-[#262420] bg-[#1b1a17] px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-xs font-bold text-[#f3eee3]">
                      {activeContact.username}
                    </span>
                    <span className="rounded bg-[#26231c] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#d4af37]">
                      {activeContact.elo} Elo
                    </span>
                  </div>
                  <div className="text-[10px] text-[#8a8478]">
                    {activeContact.roleLabel} •{' '}
                    <span className={activeContact.online ? 'text-[#5cc489]' : 'text-[#7c766b]'}>
                      {activeContact.online ? 'Çevrimiçi' : 'Çevrimdışı'}
                    </span>
                  </div>
                </div>
                <Link
                  to={`/player/${encodeURIComponent(activeContact.username)}`}
                  onClick={closeDrawer}
                  title="Profili görüntüle"
                  className="inline-flex items-center gap-1 rounded-md border border-[#2f2d27] bg-[#161512] px-2 py-1 text-[10px] font-semibold text-[#cfc9bc] hover:border-[#d4af37]/60 hover:text-[#f4df96]"
                >
                  <span>Profil</span>
                  <ExternalLink className="h-3 w-3 text-[#d4af37]" />
                </Link>
              </div>

              <div className="flex-1 space-y-2.5 overflow-y-auto px-3.5 py-3 custom-scrollbar">
                {activeMessages.length === 0 ? (
                  <div className="flex h-full flex-col items-center justify-center text-center">
                    <span className="text-xs font-medium text-[#918b7f]">
                      {activeContact.username} ile sohbeti başlat
                    </span>
                    <span className="mt-1 text-[11px] text-[#6d685e]">
                      Mesajlar canlı olarak iletilir ve sunucuda saklanır.
                    </span>
                  </div>
                ) : (
                  activeMessages.map((msg) => {
                    const isMine = norm(msg.from) === myKey;
                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[85%] rounded-xl px-3 py-2 text-xs leading-relaxed ${
                            isMine
                              ? 'rounded-br-xs border border-[#d4af37]/40 bg-[#2a2417] text-[#f5ecd0]'
                              : 'rounded-bl-xs border border-[#2c2a25] bg-[#1f1e1b] text-[#e4ded2]'
                          }`}
                        >
                          <p className="break-words">{msg.text}</p>
                        </div>
                        <span className="mt-0.5 px-1 text-[10px] text-[#6e685e]">
                          {formatDmTime(msg.timestamp)}
                        </span>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              <form
                onSubmit={handleSubmit}
                className="flex items-center gap-2 border-t border-[#262420] bg-[#1b1a17] p-2.5"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder={`${activeContact.username} kullanıcısına yaz...`}
                  className="flex-1 rounded-lg border border-[#302d27] bg-[#141311] px-3 py-2 text-xs text-[#f2ede2] placeholder-[#6f695f] outline-none focus:border-[#d4af37]/75"
                />
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  aria-label="Mesaj gönder"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#d4af37] text-[#161512] transition-colors hover:bg-[#e5c455] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-xs text-[#7c766b]">
              Bir kişi seçin
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
