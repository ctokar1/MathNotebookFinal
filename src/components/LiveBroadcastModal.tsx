import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Link2,
  LogIn,
  Presentation,
  Radio,
  Square,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { LiveClassSession, LiveParticipant } from '../types/board';
import { buildJoinClassUrl } from '../lib/liveClassService';
import { InkOverIcon } from './InkOverLogo';

interface LiveBroadcastModalProps {
  user: User | null;
  classCode: string | null;
  classCodeLoading: boolean;
  isLive: boolean;
  liveSession: LiveClassSession | null;
  participants: LiveParticipant[];
  deckTitle: string;
  slideCount: number;
  busy: boolean;
  onClose: () => void;
  onSignIn: () => void;
  onStartLive: () => Promise<void>;
  onStopLive: () => Promise<void>;
  onEnterPresentMode: () => void;
}

export function LiveBroadcastModal({
  user,
  classCode,
  classCodeLoading,
  isLive,
  liveSession,
  participants,
  deckTitle,
  slideCount,
  busy,
  onClose,
  onSignIn,
  onStartLive,
  onStopLive,
  onEnterPresentMode,
}: LiveBroadcastModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const joinUrl = classCode ? buildJoinClassUrl(classCode) : '';

  useEffect(() => {
    let active = true;
    if (!joinUrl) {
      setQrDataUrl('');
      return;
    }
    QRCode.toDataURL(joinUrl, {
      width: 240,
      margin: 2,
      color: {
        dark: '#142033',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [joinUrl]);

  const handleCopyCode = async () => {
    if (!classCode) return;
    await navigator.clipboard.writeText(classCode);
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleCopyLink = async () => {
    if (!joinUrl) return;
    await navigator.clipboard.writeText(joinUrl);
    setCopiedLink(true);
    window.setTimeout(() => setCopiedLink(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 dark:bg-slate-950/80 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <InkOverIcon className="w-9 h-9 shrink-0" />
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-semibold text-[#142033] dark:text-white">
                  Live Classroom Broadcast
                </h2>
                {isLive && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 text-xs font-semibold">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    LIVE
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Broadcast slides, ink, and reveals in real time to student phones, tablets, Chromebooks, and laptops.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5">
          {!user ? (
            <div className="border border-slate-200 dark:border-slate-700 rounded-2xl p-6 text-center space-y-4 bg-slate-50/70 dark:bg-slate-800/40">
              <div className="w-12 h-12 rounded-2xl bg-[#155DFC]/10 text-[#155DFC] dark:text-blue-400 flex items-center justify-center mx-auto">
                <Radio className="w-6 h-6" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="text-base font-semibold text-[#142033] dark:text-white">
                  Sign in to get your Permanent Class ID
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Your InkOver Class ID stays the same every day so students can bookmark or reconnect in one click without installing any app.
                </p>
              </div>
              <button
                type="button"
                onClick={onSignIn}
                className="px-5 py-2.5 bg-[#155DFC] hover:bg-[#0F4CE0] text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 shadow-xs transition-colors"
              >
                <LogIn className="w-4 h-4" />
                Sign in with Google
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                {/* Permanent Class ID + Direct Join URL */}
                <div className="md:col-span-7 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 bg-slate-50/70 dark:bg-slate-800/40 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Permanent Class ID
                      </span>
                      <span className="text-[11px] font-medium text-[#155DFC] dark:text-blue-400">
                        Never changes
                      </span>
                    </div>

                    <div className="mt-2.5 flex items-center gap-3">
                      <div className="flex-1 bg-white dark:bg-slate-900 border-2 border-[#155DFC]/30 dark:border-blue-500/40 rounded-xl px-4 py-3 text-center">
                        <span className="font-mono-math text-3xl sm:text-4xl font-bold tracking-[0.22em] text-[#142033] dark:text-white select-all">
                          {classCodeLoading ? '......' : classCode || '------'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyCode}
                        disabled={!classCode}
                        className="h-14 px-3.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex flex-col items-center justify-center gap-1 disabled:opacity-40"
                        title="Copy Class ID"
                      >
                        {copiedCode ? (
                          <Check className="w-4 h-4 text-emerald-600" />
                        ) : (
                          <Copy className="w-4 h-4 text-[#155DFC] dark:text-blue-400" />
                        )}
                        <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Direct Quick-Join URL (auto-fills Class ID)
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        readOnly
                        value={joinUrl}
                        onClick={(e) => (e.target as HTMLInputElement).select()}
                        className="flex-1 text-xs font-mono-math bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-2 text-slate-700 dark:text-slate-200 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleCopyLink}
                        disabled={!joinUrl}
                        className="px-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 shrink-0"
                      >
                        {copiedLink ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Link2 className="w-3.5 h-3.5 text-[#155DFC] dark:text-blue-400" />
                        )}
                        {copiedLink ? 'Copied' : 'Copy Link'}
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
                    <span>
                      Pacing: <strong className="text-[#142033] dark:text-white">Teacher-Paced Screen Sync</strong>
                    </span>
                    <span className="font-mono-math">
                      {slideCount} {slideCount === 1 ? 'slide' : 'slides'}
                    </span>
                  </div>
                </div>

                {/* Scannable QR Code */}
                <div className="md:col-span-5 border border-slate-200 dark:border-slate-700 rounded-2xl p-5 flex flex-col items-center justify-center text-center bg-white dark:bg-slate-800/40">
                  {qrDataUrl ? (
                    <div className="p-2.5 bg-white rounded-xl border border-slate-200 shadow-xs">
                      <img
                        src={qrDataUrl}
                        alt={`QR code to join class ${classCode || ''}`}
                        className="w-40 h-40 block"
                      />
                    </div>
                  ) : (
                    <div className="w-40 h-40 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-xs text-slate-400">
                      Generating QR...
                    </div>
                  )}
                  <div className="mt-3 text-xs font-semibold text-[#142033] dark:text-white">
                    Scan to Join Instantly
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 max-w-[210px]">
                    Students can scan with any phone or Chromebook camera, or click Join Class in InkOver.
                  </p>
                </div>
              </div>

              {/* Connected Students Roster */}
              <div className="border border-slate-200 dark:border-slate-700 rounded-2xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#142033] dark:text-white">
                    <Users className="w-4 h-4 text-[#155DFC] dark:text-blue-400" />
                    <span>Connected Students ({participants.length})</span>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 truncate max-w-[260px]">
                    Lesson: {liveSession?.deckTitle || deckTitle}
                  </span>
                </div>

                {participants.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                    {isLive
                      ? 'Broadcast is live — waiting for students to enter the Class ID or scan the QR code.'
                      : 'Start your live broadcast so students can connect and sync to your screen.'}
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto">
                    {participants.map((p) => (
                      <div
                        key={p.id}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200"
                      >
                        <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                        <span>{p.displayName}</span>
                        <span className="text-[10px] uppercase tracking-wide text-slate-400">
                          {p.authType === 'google' ? 'Google' : 'Guest'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Broadcast Controls Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {isLive
                    ? 'Every slide change, annotation, and reveal syncs automatically to student screens.'
                    : 'Students connecting before you start will wait safely until you go live.'}
                </div>
                <div className="flex items-center gap-2 ml-auto">
                  {isLive && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onEnterPresentMode();
                      }}
                      className="px-4 py-2 border border-slate-300 dark:border-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                    >
                      <Presentation className="w-4 h-4 text-[#155DFC] dark:text-blue-400" />
                      Present Board
                    </button>
                  )}
                  {isLive ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={onStopLive}
                      className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 shadow-xs"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      {busy ? 'Stopping...' : 'End Broadcast'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busy || !classCode}
                      onClick={onStartLive}
                      className="px-5 py-2.5 bg-[#155DFC] hover:bg-[#0F4CE0] disabled:opacity-50 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 shadow-xs"
                    >
                      <Radio className="w-4 h-4" />
                      {busy ? 'Starting Live Session...' : 'Start Live Broadcast'}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
