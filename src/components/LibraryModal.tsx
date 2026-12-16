import { useState } from 'react';
import {
  Check,
  Copy,
  FileDown,
  FileJson,
  FileUp,
  FolderOpen,
  Globe,
  Image as ImageIcon,
  Link2,
  LogIn,
  LogOut,
  Plus,
  Search,
  Share2,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { Deck, LibraryDeckMeta } from '../types/board';
import { InkOverIcon } from './InkOverLogo';

interface LibraryModalProps {
  user: User | null;
  currentDeck: Deck;
  sharedDecks: LibraryDeckMeta[];
  personalDecks: LibraryDeckMeta[];
  loading: boolean;
  onClose: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onOpenSharedDeck: (deckId: string) => void;
  onOpenPersonalDeck: (deckId: string) => void;
  onSavePersonalCopy: () => Promise<void>;
  onPublishToShared: () => Promise<void>;
  onDeleteDeck: (collection: 'shared_decks' | 'personal_decks', deckId: string) => Promise<void>;
  onCreateCloudLink: () => Promise<string | null>;
  onSeedStarterLessons: () => Promise<void>;
  onNewBlankDeck: () => void;
  onImportPdf: (file: File, mode?: 'append' | 'replace') => void;
  onImportJson: (file: File) => void;
  onImportImageSlide: (file: File) => void;
  onExportPdf: () => void;
  onExportJson: () => void;
  onExportPng: () => void;
}

export function LibraryModal({
  user,
  currentDeck,
  sharedDecks,
  personalDecks,
  loading,
  onClose,
  onSignIn,
  onSignOut,
  onOpenSharedDeck,
  onOpenPersonalDeck,
  onSavePersonalCopy,
  onPublishToShared,
  onDeleteDeck,
  onCreateCloudLink,
  onSeedStarterLessons,
  onNewBlankDeck,
  onImportPdf,
  onImportJson,
  onImportImageSlide,
  onExportPdf,
  onExportJson,
  onExportPng,
}: LibraryModalProps) {
  const [tab, setTab] = useState<'shared' | 'personal' | 'import-export'>('shared');
  const [searchQuery, setSearchQuery] = useState('');
  const [cloudUrl, setCloudUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const filteredSharedDecks = normalizedQuery
    ? sharedDecks.filter((d) => d.title.toLowerCase().includes(normalizedQuery))
    : sharedDecks;
  const filteredPersonalDecks = normalizedQuery
    ? personalDecks.filter((d) => d.title.toLowerCase().includes(normalizedQuery))
    : personalDecks;

  const handleAction = async (label: string, fn: () => Promise<unknown>) => {
    setBusyAction(label);
    try {
      await fn();
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 dark:bg-slate-950/80 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl shadow-2xl w-full max-w-4xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <InkOverIcon className="w-9 h-9 shrink-0" />
            <div>
              <h2 className="text-lg font-semibold text-[#142033] dark:text-slate-100">
                InkOver Presentation Library &amp; Export
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Access shared department lessons and automatically save classroom edits to your personal library.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {user ? (
              <div className="flex items-center gap-2.5 text-xs">
                <div className="text-right">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">{user.displayName || 'Teacher'}</div>
                  <div className="text-slate-500 dark:text-slate-400">{user.email}</div>
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="px-2.5 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center gap-1"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Sign out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="px-4 py-2 bg-[#155DFC] hover:bg-[#0F4CE0] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 shadow-xs"
              >
                <LogIn className="w-3.5 h-3.5" />
                Sign in with Google / Gmail
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 pt-3 pb-2 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 bg-slate-50 dark:bg-slate-800/50">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => setTab('shared')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors ${
                tab === 'shared'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              Shared Department Library ({sharedDecks.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('personal')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors ${
                tab === 'personal'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <FolderOpen className="w-3.5 h-3.5" />
              My Personal Library ({personalDecks.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('import-export')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors ${
                tab === 'import-export'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Share2 className="w-3.5 h-3.5" />
              Import, Export & Cloud Links
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onNewBlankDeck();
                onClose();
              }}
              className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-medium rounded-lg inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              New Blank Lesson
            </button>
            {user && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => handleAction('save-personal', onSavePersonalCopy)}
                className="px-3 py-1.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white text-xs font-medium rounded-lg"
              >
                {busyAction === 'save-personal' ? 'Saving...' : 'Save Current to My Library'}
              </button>
            )}
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {(tab === 'shared' || tab === 'personal') && !user && (
            <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-8 text-center bg-slate-50 dark:bg-slate-800/50">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Sign in with your Teacher Google Account
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 max-w-md mx-auto mt-1.5 mb-5">
                Teachers such as <span className="font-mono-math">c_tokar@chuh.org</span> and{' '}
                <span className="font-mono-math">ky_baker@chuh.org</span> can sign in with Google to share master math presentations and keep private annotated copies in their own personal library.
              </p>
              <button
                type="button"
                onClick={onSignIn}
                className="px-5 py-2.5 bg-blue-700 hover:bg-blue-800 text-white text-sm font-semibold rounded-lg inline-flex items-center gap-2"
              >
                <LogIn className="w-4 h-4" />
                Sign in with Google
              </button>
            </div>
          )}

          {tab === 'shared' && user && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Opening a shared lesson lets you present and annotate immediately. Your classroom edits automatically save to <span className="font-semibold text-slate-900 dark:text-slate-100">My Personal Library</span> without altering the shared master.
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleAction('seed', onSeedStarterLessons)}
                    className="px-3 py-1.5 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-medium rounded-lg inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    {busyAction === 'seed' ? 'Adding...' : 'Add Sample Math Decks'}
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => handleAction('publish', onPublishToShared)}
                    className="px-3 py-1.5 bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-600 text-white text-xs font-medium rounded-lg inline-flex items-center gap-1.5"
                  >
                    <Globe className="w-3.5 h-3.5" />
                    {busyAction === 'publish' ? 'Publishing...' : 'Publish Current Deck'}
                  </button>
                </div>
              </div>

              {(tab === 'shared' || tab === 'personal') && user && (
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search saved presentations by title..."
                    aria-label="Search saved presentations by title"
                    className="w-full pl-9 pr-9 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#155DFC] transition-colors"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
                      title="Clear search"
                      aria-label="Clear search"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              )}

              {loading ? (
                <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">Loading shared lessons...</div>
              ) : sharedDecks.length === 0 ? (
                <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 text-center">
                  <p className="text-sm text-slate-600 dark:text-slate-300 mb-3">
                    No presentations in the Shared Department Library yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleAction('seed', onSeedStarterLessons)}
                    className="px-4 py-2 bg-blue-700 text-white text-xs font-semibold rounded-lg hover:bg-blue-800"
                  >
                    Populate 3 Starter High School Math Lessons
                  </button>
                </div>
              ) : filteredSharedDecks.length === 0 ? (
                <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 text-center space-y-2.5">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    No shared presentations match <span className="font-semibold">&ldquo;{searchQuery}&rdquo;</span>.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="px-3.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium rounded-lg"
                  >
                    Clear Search
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredSharedDecks.map((d) => (
                    <div
                      key={d.id}
                      className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 bg-white dark:bg-slate-800/60 hover:border-blue-400 dark:hover:border-blue-500 transition-colors flex flex-col justify-between gap-3"
                    >
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{d.title}</h4>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span>{d.subject}</span>
                          <span aria-hidden="true">·</span>
                          <span>{d.gradeLevel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{d.slideCount} slides</span>
                          {d.authorName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>By {d.authorName}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => {
                            onOpenSharedDeck(d.id);
                            onClose();
                          }}
                          className="px-3.5 py-1.5 bg-blue-700 hover:bg-blue-800 text-white text-xs font-medium rounded-lg"
                        >
                          Present & Edit Copy
                        </button>
                        {d.authorUid === user.uid && (
                          <button
                            type="button"
                            onClick={() => handleAction(`del_${d.id}`, () => onDeleteDeck('shared_decks', d.id))}
                            className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg"
                            title="Delete shared master"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'personal' && user && (
            <div className="space-y-4">
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Your private workspace. Every shared presentation you teach and annotate saves here with your own ink, student examples, and edits.
              </p>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search your saved presentations by title..."
                  aria-label="Search your saved presentations by title"
                  className="w-full pl-9 pr-9 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#155DFC] transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded"
                    title="Clear search"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {loading ? (
                <div className="py-12 text-center text-sm text-slate-500 dark:text-slate-400">Loading your library...</div>
              ) : personalDecks.length === 0 ? (
                <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 text-center">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    Your personal library is empty. Save the current board or open a presentation from the Shared Library to create your personal copy.
                  </p>
                </div>
              ) : filteredPersonalDecks.length === 0 ? (
                <div className="border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-8 text-center space-y-2.5">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    No saved presentations match <span className="font-semibold">&ldquo;{searchQuery}&rdquo;</span>.
                  </p>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="px-3.5 py-1.5 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 text-xs font-medium rounded-lg"
                  >
                    Clear Search
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredPersonalDecks.map((d) => (
                    <div
                      key={d.id}
                      className="border border-slate-200 dark:border-slate-700 rounded-xl p-4 bg-white dark:bg-slate-800/60 hover:border-blue-400 dark:hover:border-blue-500 transition-colors flex flex-col justify-between gap-3"
                    >
                      <div>
                        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{d.title}</h4>
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                          <span>{d.subject}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">{d.slideCount} slides</span>
                          {d.sourceAuthorName && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>Forked from {d.sourceAuthorName}</span>
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
                        <button
                          type="button"
                          onClick={() => {
                            onOpenPersonalDeck(d.id);
                            onClose();
                          }}
                          className="px-3.5 py-1.5 bg-slate-900 dark:bg-blue-700 hover:bg-slate-800 dark:hover:bg-blue-600 text-white text-xs font-medium rounded-lg"
                        >
                          Open & Resume
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAction(`del_${d.id}`, () => onDeleteDeck('personal_decks', d.id))}
                          className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg"
                          title="Delete personal copy"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'import-export' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Upload / Import */}
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Import Files to Annotate
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Upload a PDF handout/slide deck, an image diagram, or an editable <span className="font-mono-math">.inkover.json</span> board file.
                </p>
                <div className="space-y-2.5">
                  <label className="w-full px-4 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                    <FileUp className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                    <span>Append PDF Pages to Current Slideshow</span>
                    <input
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          onImportPdf(f, 'append');
                          onClose();
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <label className="w-full px-4 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                    <FileUp className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                    <span>Start New Slideshow from PDF</span>
                    <input
                      type="file"
                      accept="application/pdf"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          onImportPdf(f, 'replace');
                          onClose();
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <label className="w-full px-4 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                    <ImageIcon className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                    <span>Import Slide Image (PNG / JPG)</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          onImportImageSlide(f);
                          onClose();
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                  <label className="w-full px-4 py-2.5 border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-2.5 text-xs font-medium text-slate-800 dark:text-slate-200">
                    <FileJson className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                    <span>Load Editable Board File (.inkover.json)</span>
                    <input
                      type="file"
                      accept=".json,.inkover.json,.axiom.json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          onImportJson(f);
                          onClose();
                        }
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              {/* Export & Cloud Link */}
              <div className="border border-slate-200 dark:border-slate-700 rounded-xl p-5 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Export & Share Class Notes ({currentDeck.slides.length} slides)
                </h3>
                <div className="space-y-2.5">
                  <button
                    type="button"
                    onClick={onExportPdf}
                    className="w-full px-4 py-2.5 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white rounded-lg flex items-center gap-2.5 text-xs font-medium border border-transparent dark:border-slate-600"
                  >
                    <FileDown className="w-4 h-4" />
                    <span>Export Full Lesson as Multi-Page PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={onExportJson}
                    className="w-full px-4 py-2.5 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg flex items-center gap-2.5 text-xs font-medium"
                  >
                    <FileJson className="w-4 h-4 text-[#155DFC] dark:text-blue-400" />
                    <span>Download Editable Board File (.inkover.json)</span>
                  </button>
                  <button
                    type="button"
                    onClick={onExportPng}
                    className="w-full px-4 py-2.5 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 rounded-lg flex items-center gap-2.5 text-xs font-medium"
                  >
                    <ImageIcon className="w-4 h-4 text-sky-700 dark:text-sky-400" />
                    <span>Export Current Slide as PNG Image</span>
                  </button>

                  <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      disabled={!user || busyAction === 'link'}
                      onClick={() =>
                        handleAction('link', async () => {
                          const url = await onCreateCloudLink();
                          if (url) setCloudUrl(url);
                        })
                      }
                      className="w-full px-4 py-2.5 bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white rounded-lg flex items-center justify-center gap-2 text-xs font-semibold"
                    >
                      <Link2 className="w-4 h-4" />
                      {user
                        ? busyAction === 'link'
                          ? 'Generating Cloud Link...'
                          : 'Create Shareable Post-Class Cloud Link'
                        : 'Sign in with Google to Create Cloud Links'}
                    </button>

                    {cloudUrl && (
                      <div className="mt-2.5 flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg p-2">
                        <input
                          readOnly
                          value={cloudUrl}
                          className="flex-1 bg-transparent text-[11px] font-mono-math text-slate-700 dark:text-slate-200 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard.writeText(cloudUrl);
                            setCopied(true);
                            setTimeout(() => setCopied(false), 2000);
                          }}
                          className="px-2.5 py-1 bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded text-[11px] font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1"
                        >
                          {copied ? <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3" />}
                          {copied ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
