import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Clock,
  LogIn,
  Radio,
  Trash2,
  UserCheck,
  UserCircle2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { LiveClassSession, SavedJoinedClass } from '../types/board';
import {
  getLiveClassByCode,
  getStudentGuestIdentity,
  isValidClassCodeFormat,
  loadSavedJoinedClasses,
  normalizeClassCode,
  registerLiveParticipant,
  removeSavedJoinedClass,
  saveJoinedClassToHistory,
  saveStudentGuestName,
} from '../lib/liveClassService';
import { InkOverIcon } from './InkOverLogo';

export interface JoinedStudentConnection {
  classCode: string;
  displayName: string;
  authType: 'guest' | 'google';
  participantId: string;
  uid?: string;
  initialSession: LiveClassSession;
}

interface StudentJoinModalProps {
  user: User | null;
  initialClassCode?: string;
  onClose: () => void;
  onSignInGoogle: () => Promise<User | null>;
  onConnected: (connection: JoinedStudentConnection) => void;
}

export function StudentJoinModal({
  user,
  initialClassCode = '',
  onClose,
  onSignInGoogle,
  onConnected,
}: StudentJoinModalProps) {
  const [classCodeInput, setClassCodeInput] = useState(() => normalizeClassCode(initialClassCode));
  const [accessMode, setAccessMode] = useState<'guest' | 'account'>(() =>
    user ? 'account' : 'guest',
  );
  const [guestName, setGuestName] = useState(() => getStudentGuestIdentity().displayName);
  const [savedClasses, setSavedClasses] = useState<SavedJoinedClass[]>(() =>
    loadSavedJoinedClasses(),
  );
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (initialClassCode) {
      setClassCodeInput(normalizeClassCode(initialClassCode));
    }
  }, [initialClassCode]);

  useEffect(() => {
    if (user && accessMode === 'account') {
      setErrorMsg(null);
    }
  }, [user, accessMode]);

  const connectWithIdentity = async (
    rawCode: string,
    mode: 'guest' | 'account',
    activeUser: User | null,
    explicitName?: string,
  ) => {
    const code = normalizeClassCode(rawCode);
    if (!isValidClassCodeFormat(code)) {
      setErrorMsg('Please enter a valid 6+ character Class ID from your teacher.');
      return;
    }

    const nameToUse =
      mode === 'account' && activeUser
        ? (activeUser.displayName || activeUser.email?.split('@')[0] || 'Student').trim()
        : (explicitName ?? guestName).trim();

    if (mode === 'guest' && !nameToUse) {
      setErrorMsg('Please enter your name to join as a guest.');
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    try {
      const session = await getLiveClassByCode(code);
      if (!session) {
        setErrorMsg(
          `No classroom was found for Class ID "${code}". Double-check the code with your teacher.`,
        );
        return;
      }

      const participantId =
        mode === 'account' && activeUser
          ? `stu_${activeUser.uid.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 60)}`
          : saveStudentGuestName(nameToUse).participantId;

      if (session.isActive) {
        await registerLiveParticipant(code, {
          participantId,
          displayName: nameToUse,
          authType: mode === 'account' && activeUser ? 'google' : 'guest',
          uid: mode === 'account' && activeUser ? activeUser.uid : undefined,
        });
      }

      const updatedHistory = saveJoinedClassToHistory({
        classCode: code,
        hostName: session.hostName,
        lastDeckTitle: session.deckTitle,
        studentName: nameToUse,
        authType: mode === 'account' && activeUser ? 'google' : 'guest',
        lastJoinedAtMs: Date.now(),
      });
      setSavedClasses(updatedHistory);

      onConnected({
        classCode: code,
        displayName: nameToUse,
        authType: mode === 'account' && activeUser ? 'google' : 'guest',
        participantId,
        uid: mode === 'account' && activeUser ? activeUser.uid : undefined,
        initialSession: session,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to connect to classroom.';
      setErrorMsg(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (accessMode === 'account' && !user) {
      setBusy(true);
      setErrorMsg(null);
      try {
        const signedInUser = await onSignInGoogle();
        if (signedInUser) {
          await connectWithIdentity(classCodeInput, 'account', signedInUser);
        } else {
          setBusy(false);
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Google sign-in was cancelled.');
        setBusy(false);
      }
      return;
    }
    await connectWithIdentity(classCodeInput, accessMode, user);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/65 dark:bg-slate-950/85 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-lg max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <InkOverIcon className="w-9 h-9 shrink-0" />
            <div>
              <h2 className="text-lg font-semibold text-[#142033] dark:text-white">
                Join Live Classroom
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Enter your teacher&apos;s permanent Class ID to follow along in real time.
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

        <div className="p-6 overflow-y-auto space-y-5">
          {/* Remembered Classes (One-Click Reconnect) */}
          {savedClasses.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <Clock className="w-3.5 h-3.5" />
                <span>Your Remembered Classes</span>
              </div>
              <div className="space-y-2">
                {savedClasses.slice(0, 3).map((item) => (
                  <div
                    key={item.classCode}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-800/50"
                  >
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        connectWithIdentity(
                          item.classCode,
                          item.authType === 'google' && user ? 'account' : 'guest',
                          user,
                          item.studentName,
                        )
                      }
                      className="flex-1 flex items-center gap-3 text-left min-w-0 hover:opacity-85 disabled:opacity-50"
                    >
                      <span className="px-2.5 py-1 rounded-lg bg-[#155DFC] text-white font-mono-math text-xs font-bold tracking-wider shrink-0">
                        {item.classCode}
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#142033] dark:text-white truncate">
                          {item.hostName}&apos;s Class
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          Reconnect as {item.studentName || 'Student'} · {item.lastDeckTitle}
                        </div>
                      </div>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          connectWithIdentity(
                            item.classCode,
                            item.authType === 'google' && user ? 'account' : 'guest',
                            user,
                            item.studentName,
                          )
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-[#155DFC] dark:text-blue-400"
                      >
                        Rejoin
                      </button>
                      <button
                        type="button"
                        onClick={() => setSavedClasses(removeSavedJoinedClass(item.classCode))}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                        title="Forget saved class"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Join Form */}
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                Class ID (Share Code)
              </label>
              <input
                type="text"
                value={classCodeInput}
                onChange={(e) => {
                  setErrorMsg(null);
                  setClassCodeInput(normalizeClassCode(e.target.value));
                }}
                placeholder="e.g. 7K4M9P"
                maxLength={12}
                autoFocus
                className="w-full px-4 py-3 text-center font-mono-math text-2xl font-bold tracking-[0.25em] uppercase bg-slate-50 dark:bg-slate-800 border-2 border-slate-200 dark:border-slate-700 focus:border-[#155DFC] dark:focus:border-blue-500 rounded-xl text-[#142033] dark:text-white focus:outline-none"
              />
            </div>

            {/* Guest vs Account Mode Switch */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => {
                  setAccessMode('guest');
                  setErrorMsg(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  accessMode === 'guest'
                    ? 'bg-white dark:bg-slate-900 text-[#142033] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <UserCircle2 className="w-4 h-4" />
                Join as Guest
              </button>
              <button
                type="button"
                onClick={() => {
                  setAccessMode('account');
                  setErrorMsg(null);
                }}
                className={`py-2 px-3 rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
                  accessMode === 'account'
                    ? 'bg-white dark:bg-slate-900 text-[#142033] dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <UserCheck className="w-4 h-4" />
                School Account
              </button>
            </div>

            {accessMode === 'guest' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                  Your Name
                </label>
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => {
                    setErrorMsg(null);
                    setGuestName(e.target.value);
                  }}
                  placeholder="Enter your first and last name"
                  maxLength={60}
                  className="w-full px-3.5 py-2.5 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 focus:border-[#155DFC] rounded-xl text-slate-900 dark:text-white focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">
                  No sign-in required. Your browser will remember this Class ID for one-click rejoining later.
                </p>
              </div>
            ) : user ? (
              <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-emerald-950 dark:text-emerald-200 truncate">
                    Signed in as {user.displayName || user.email}
                  </div>
                  <div className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate">
                    {user.email}
                  </div>
                </div>
                <span className="px-2 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-semibold uppercase shrink-0">
                  Google
                </span>
              </div>
            ) : (
              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Sign in with your school Google account to save your identity across devices and rejoin seamlessly.
              </div>
            )}

            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-xs font-medium text-rose-700 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            <button
              type="submit"
              disabled={busy || !classCodeInput}
              className="w-full py-3 bg-[#155DFC] hover:bg-[#0F4CE0] disabled:opacity-50 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2 shadow-xs transition-colors"
            >
              {accessMode === 'account' && !user ? (
                <>
                  <LogIn className="w-4 h-4" />
                  {busy ? 'Signing in & Connecting...' : 'Sign in with Google & Join Class'}
                </>
              ) : (
                <>
                  <Radio className="w-4 h-4" />
                  {busy ? 'Connecting...' : 'Join Live Class'}
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
