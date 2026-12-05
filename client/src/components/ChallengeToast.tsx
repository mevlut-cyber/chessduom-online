import React, { useEffect, useState } from 'react';
import { Check, Swords, X } from 'lucide-react';
import { useSocket } from '../context/SocketContext';
import type { IncomingChallenge } from '../types/online';

const CHALLENGE_DURATION_MS = 15_000;

const ChallengeCard: React.FC<{
  challenge: IncomingChallenge;
  onAccept: (id: string) => void;
  onDecline: (id: string) => void;
}> = ({ challenge, onAccept, onDecline }) => {
  const [remainingMs, setRemainingMs] = useState<number>(() =>
    Math.max(0, challenge.expiresAt - Date.now())
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setRemainingMs(Math.max(0, challenge.expiresAt - Date.now()));
    }, 100);
    return () => window.clearInterval(timer);
  }, [challenge.expiresAt]);

  const secondsLeft = Math.ceil(remainingMs / 1000);
  const progressPct = Math.min(100, Math.max(0, (remainingMs / CHALLENGE_DURATION_MS) * 100));

  return (
    <div
      role="alertdialog"
      aria-label="Meydan okuma bildirimi"
      className="w-[min(92vw,340px)] overflow-hidden rounded-xl border border-[#d4af37]/65 bg-[#1e1d1a]/98 shadow-[0_18px_48px_rgba(0,0,0,0.82)] backdrop-blur-md"
    >
      <div className="p-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/50 bg-[#d4af37]/15 text-[#d4af37]">
              <Swords className="h-4 w-4" />
            </span>
            <div>
              <div className="text-xs font-bold text-[#f4efe4]">Canlı Meydan Okuma</div>
              <div className="font-mono text-[10px] text-[#d4af37]">
                {challenge.timeControl.label} {challenge.timeControl.category} •{' '}
                {challenge.rated ? 'Dereceli' : 'Derecesiz'}
              </div>
            </div>
          </div>
          <span className="rounded bg-[#161512] px-1.5 py-0.5 font-mono text-[11px] font-bold text-[#e6c65d]">
            {secondsLeft}s
          </span>
        </div>

        <p className="mt-2.5 text-xs leading-relaxed text-[#ddd6c8]">
          <strong className="text-[#f7f2e7]">{challenge.from.username}</strong>{' '}
          <span className="font-mono text-[11px] text-[#9c968a]">({challenge.from.elo})</span>{' '}
          sana{' '}
          <strong className="text-[#e8c65a]">
            {challenge.timeControl.label} {challenge.timeControl.category}
          </strong>{' '}
          meydan okuması gönderdi.
        </p>

        <div className="mt-3 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onAccept(challenge.challengeId)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#d4af37] py-2 text-xs font-bold text-[#161512] transition-colors hover:bg-[#e5c455]"
          >
            <Check className="h-3.5 w-3.5" />
            <span>Kabul Et</span>
          </button>
          <button
            type="button"
            onClick={() => onDecline(challenge.challengeId)}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#3a362e] bg-[#161512] py-2 text-xs font-semibold text-[#d2ccbe] transition-colors hover:border-[#b94444]/70 hover:text-[#f2a4a4]"
          >
            <X className="h-3.5 w-3.5" />
            <span>Reddet</span>
          </button>
        </div>
      </div>

      {/* 15 saniyelik altın ilerleme çubuğu */}
      <div className="h-1 w-full bg-[#151411]">
        <div
          className="h-full bg-[#d4af37] transition-[width] duration-100 ease-linear"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
};

export const ChallengeToast: React.FC = () => {
  const {
    incomingChallenges,
    challengeNotice,
    clearChallengeNotice,
    acceptChallenge,
    declineChallenge,
  } = useSocket();

  if (incomingChallenges.length === 0 && !challengeNotice) return null;

  return (
    <div className="fixed top-16 right-4 z-50 flex flex-col items-end gap-2.5">
      {incomingChallenges.map((ch) => (
        <ChallengeCard
          key={ch.challengeId}
          challenge={ch}
          onAccept={(id) => void acceptChallenge(id)}
          onDecline={(id) => void declineChallenge(id)}
        />
      ))}

      {challengeNotice && (
        <div
          role="status"
          className={`flex max-w-[340px] items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 text-xs shadow-lg ${
            challengeNotice.kind === 'error'
              ? 'border-[#7a3333] bg-[#2c1919]/95 text-[#f2a6a6]'
              : 'border-[#d4af37]/45 bg-[#1e1d1a]/95 text-[#f2df9a]'
          }`}
        >
          <span>{challengeNotice.text}</span>
          <button
            type="button"
            onClick={clearChallengeNotice}
            aria-label="Bildirimi kapat"
            className="text-current opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
