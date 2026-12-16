import type { User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import type {
  Deck,
  LiveClassSession,
  LiveParticipant,
  SavedJoinedClass,
  Slide,
} from '../types/board';
import { createId } from './mathUtils';

const CLASS_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const JOINED_CLASSES_STORAGE_KEY = 'inkover_joined_classes_v1';
const GUEST_IDENTITY_STORAGE_KEY = 'inkover_student_guest_v1';

export function normalizeClassCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
}

export function isValidClassCodeFormat(code: string): boolean {
  return /^[A-Z0-9]{6,12}$/.test(code);
}

export function buildJoinClassUrl(classCode: string): string {
  const url = new URL(window.location.origin + window.location.pathname);
  url.searchParams.set('join', normalizeClassCode(classCode));
  return url.toString();
}

function generateCandidateClassCode(length = 6): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    const idx = Math.floor(Math.random() * CLASS_CODE_ALPHABET.length);
    code += CLASS_CODE_ALPHABET[idx];
  }
  return code;
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return cleaned || createId('item');
}

function stripUndefinedDeep<T>(val: T): T {
  if (Array.isArray(val)) {
    return val.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    }
    return out as T;
  }
  return val;
}

function buildLiveSlidePayload(slide: Slide, order: number) {
  const slideId = sanitizeId(slide.id);
  const payload: Record<string, unknown> = {
    id: slideId,
    order: Math.max(0, Math.min(200, Math.round(order))),
    title: (slide.title || `Slide ${order + 1}`).slice(0, 160),
    backgroundType: slide.backgroundType || 'blank',
    backgroundColor: (slide.backgroundColor || '#FFFFFF').slice(0, 32),
    strokes: stripUndefinedDeep((slide.strokes || []).slice(0, 500)),
    elements: stripUndefinedDeep((slide.elements || []).slice(0, 150)),
    updatedAt: serverTimestamp(),
  };

  if (slide.backgroundAsset && slide.backgroundAsset.length <= 540000) {
    payload.backgroundAsset = slide.backgroundAsset;
  }
  if (typeof slide.canvasHeight === 'number') {
    payload.canvasHeight = Math.max(720, Math.min(5000, Math.round(slide.canvasHeight)));
  }
  if (slide.curtain) {
    payload.curtain = stripUndefinedDeep(slide.curtain);
  }
  return { slideId, payload };
}

function mapDocToLiveSession(data: Record<string, any>): LiveClassSession {
  return {
    classCode: String(data.classCode || ''),
    hostUid: String(data.hostUid || ''),
    hostName: String(data.hostName || 'Teacher'),
    deckId: String(data.deckId || ''),
    deckTitle: String(data.deckTitle || 'Untitled Lesson'),
    isActive: Boolean(data.isActive),
    pacingMode: 'teacher',
    activeSlideIndex: typeof data.activeSlideIndex === 'number' ? data.activeSlideIndex : 0,
    activeSlideId: String(data.activeSlideId || ''),
    slideCount: typeof data.slideCount === 'number' ? data.slideCount : 1,
    updatedAtMs: data.updatedAt?.toMillis?.() ?? Date.now(),
  };
}

/**
 * Ensures the signed-in teacher has a permanent Class ID stored on their profile.
 * Once assigned, this Class ID never changes across sessions or devices.
 */
export async function ensureTeacherClassCode(user: User): Promise<string> {
  const userRef = doc(db, 'users', user.uid);
  const userPath = `users/${user.uid}`;
  try {
    const userSnap = await getDoc(userRef);
    const existingCode = userSnap.data()?.classCode;
    if (typeof existingCode === 'string' && isValidClassCodeFormat(existingCode)) {
      return existingCode;
    }

    let chosenCode = '';
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = generateCandidateClassCode(6);
      const classSnap = await getDoc(doc(db, 'live_classes', candidate));
      if (!classSnap.exists() || classSnap.data()?.hostUid === user.uid) {
        chosenCode = candidate;
        break;
      }
    }
    if (!chosenCode) {
      chosenCode = generateCandidateClassCode(8);
    }

    const displayName = (user.displayName || user.email?.split('@')[0] || 'Teacher').slice(0, 120);
    const email = (user.email || 'teacher@example.com').slice(0, 200);
    const photoURL = (user.photoURL || '').slice(0, 500);

    await setDoc(
      userRef,
      {
        uid: user.uid,
        displayName,
        email,
        ...(photoURL ? { photoURL } : {}),
        role: 'teacher',
        classCode: chosenCode,
        createdAt: userSnap.exists() ? userSnap.data()?.createdAt || serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );

    return chosenCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }
}

export async function startLiveBroadcast(
  user: User,
  classCode: string,
  deck: Deck,
  activeSlideIdx: number,
): Promise<LiveClassSession> {
  const code = normalizeClassCode(classCode);
  const classPath = `live_classes/${code}`;
  const safeSlides = deck.slides.slice(0, 200);
  const boundedIdx = Math.max(0, Math.min(safeSlides.length - 1, activeSlideIdx));
  const activeSlide = safeSlides[boundedIdx];
  const hostName = (user.displayName || user.email?.split('@')[0] || 'Teacher').slice(0, 120);
  const deckId = sanitizeId(deck.id || 'local_deck');
  const deckTitle = (deck.title || 'Live Lesson').slice(0, 160);
  const activeSlideId = sanitizeId(activeSlide.id);

  try {
    const classRef = doc(db, 'live_classes', code);
    const existingClassSnap = await getDoc(classRef);

    // Ensure parent live_classes/{code} document exists FIRST so subcollection slide rules
    // (which verify hostUid via get(/live_classes/{code})) pass on the teacher's first broadcast.
    if (!existingClassSnap.exists()) {
      await setDoc(classRef, {
        classCode: code,
        hostUid: user.uid,
        hostName,
        deckId,
        deckTitle,
        isActive: false,
        pacingMode: 'teacher',
        activeSlideIndex: boundedIdx,
        activeSlideId,
        slideCount: Math.max(1, safeSlides.length),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const existingSlidesSnap = existingClassSnap.exists()
      ? await getDocs(collection(db, 'live_classes', code, 'slides'))
      : null;

    const keepIds = new Set<string>();
    const pendingOps: Array<
      | { type: 'set'; slideId: string; payload: Record<string, unknown>; approxBytes: number }
      | { type: 'delete'; ref: (typeof existingSlidesSnap extends null ? never : NonNullable<typeof existingSlidesSnap>['docs'][number]['ref']); approxBytes: number }
    > = [];

    safeSlides.forEach((slide, idx) => {
      const { slideId, payload } = buildLiveSlidePayload(slide, idx);
      keepIds.add(slideId);
      const assetLen = typeof payload.backgroundAsset === 'string' ? payload.backgroundAsset.length : 0;
      pendingOps.push({
        type: 'set',
        slideId,
        payload,
        approxBytes: assetLen + 4096,
      });
    });

    if (existingSlidesSnap) {
      existingSlidesSnap.docs.forEach((d) => {
        if (!keepIds.has(d.id)) {
          pendingOps.push({ type: 'delete', ref: d.ref, approxBytes: 512 });
        }
      });
    }

    let currentBatch = writeBatch(db);
    let opCount = 0;
    let batchBytes = 0;

    for (const op of pendingOps) {
      if (opCount >= 15 || (opCount > 0 && batchBytes + op.approxBytes > 3_000_000)) {
        await currentBatch.commit();
        currentBatch = writeBatch(db);
        opCount = 0;
        batchBytes = 0;
      }
      if (op.type === 'set') {
        currentBatch.set(doc(db, 'live_classes', code, 'slides', op.slideId), op.payload);
      } else {
        currentBatch.delete(op.ref);
      }
      opCount += 1;
      batchBytes += op.approxBytes;
    }

    if (opCount > 0) {
      await currentBatch.commit();
    }

    await updateDoc(classRef, {
      hostName,
      deckId,
      deckTitle,
      isActive: true,
      pacingMode: 'teacher',
      activeSlideIndex: boundedIdx,
      activeSlideId,
      slideCount: Math.max(1, safeSlides.length),
      updatedAt: serverTimestamp(),
    });

    return {
      classCode: code,
      hostUid: user.uid,
      hostName,
      deckId,
      deckTitle,
      isActive: true,
      pacingMode: 'teacher',
      activeSlideIndex: boundedIdx,
      activeSlideId,
      slideCount: Math.max(1, safeSlides.length),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, classPath);
  }
}

export async function syncLiveSlideMeta(
  classCode: string,
  deck: Deck,
  activeSlideIdx: number,
): Promise<void> {
  const code = normalizeClassCode(classCode);
  const classPath = `live_classes/${code}`;
  const safeSlides = deck.slides.slice(0, 200);
  const boundedIdx = Math.max(0, Math.min(safeSlides.length - 1, activeSlideIdx));
  const activeSlide = safeSlides[boundedIdx];
  if (!activeSlide) return;

  try {
    await updateDoc(doc(db, 'live_classes', code), {
      deckId: sanitizeId(deck.id || 'local_deck'),
      deckTitle: (deck.title || 'Live Lesson').slice(0, 160),
      activeSlideIndex: boundedIdx,
      activeSlideId: sanitizeId(activeSlide.id),
      slideCount: Math.max(1, safeSlides.length),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, classPath);
  }
}

export async function syncLiveActiveSlide(
  classCode: string,
  slide: Slide,
  order: number,
): Promise<void> {
  const code = normalizeClassCode(classCode);
  const { slideId, payload } = buildLiveSlidePayload(slide, order);
  const slidePath = `live_classes/${code}/slides/${slideId}`;
  try {
    await setDoc(doc(db, 'live_classes', code, 'slides', slideId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, slidePath);
  }
}

export async function stopLiveBroadcast(classCode: string): Promise<void> {
  const code = normalizeClassCode(classCode);
  if (!isValidClassCodeFormat(code)) return;
  const classPath = `live_classes/${code}`;
  try {
    await updateDoc(doc(db, 'live_classes', code), {
      isActive: false,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, classPath);
  }
}

export async function getLiveClassByCode(rawCode: string): Promise<LiveClassSession | null> {
  const code = normalizeClassCode(rawCode);
  if (!isValidClassCodeFormat(code)) return null;
  const classPath = `live_classes/${code}`;
  try {
    const snap = await getDoc(doc(db, 'live_classes', code));
    if (!snap.exists()) return null;
    return mapDocToLiveSession(snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, classPath);
  }
}

export async function registerLiveParticipant(
  rawCode: string,
  participant: {
    participantId: string;
    displayName: string;
    authType: 'guest' | 'google';
    uid?: string;
  },
): Promise<void> {
  const code = normalizeClassCode(rawCode);
  const safePid = sanitizeId(participant.participantId);
  const path = `live_classes/${code}/participants/${safePid}`;
  const payload: Record<string, unknown> = {
    id: safePid,
    displayName: (participant.displayName || 'Student').trim().slice(0, 60) || 'Student',
    authType: participant.authType,
    joinedAt: serverTimestamp(),
    lastSeenAt: serverTimestamp(),
  };
  if (participant.authType === 'google' && participant.uid) {
    payload.uid = participant.uid;
  }

  try {
    await setDoc(doc(db, 'live_classes', code, 'participants', safePid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeLiveSession(
  rawCode: string,
  onSession: (session: LiveClassSession | null) => void,
  onError?: (error: unknown) => void,
): () => void {
  const code = normalizeClassCode(rawCode);
  const classPath = `live_classes/${code}`;
  return onSnapshot(
    doc(db, 'live_classes', code),
    (snap) => {
      if (!snap.exists()) {
        onSession(null);
        return;
      }
      onSession(mapDocToLiveSession(snap.data()));
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.GET, classPath);
    },
  );
}

export function subscribeLiveSlide(
  rawCode: string,
  slideId: string,
  onSlide: (slide: Slide | null) => void,
  onError?: (error: unknown) => void,
): () => void {
  const code = normalizeClassCode(rawCode);
  const safeSlideId = sanitizeId(slideId);
  const slidePath = `live_classes/${code}/slides/${safeSlideId}`;
  return onSnapshot(
    doc(db, 'live_classes', code, 'slides', safeSlideId),
    (snap) => {
      if (!snap.exists()) {
        onSlide(null);
        return;
      }
      const sd = snap.data();
      onSlide({
        id: sd.id,
        order: sd.order,
        title: sd.title,
        backgroundType: sd.backgroundType,
        backgroundColor: sd.backgroundColor,
        backgroundAsset: sd.backgroundAsset,
        canvasHeight: sd.canvasHeight,
        strokes: sd.strokes || [],
        elements: sd.elements || [],
        curtain: sd.curtain,
      });
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.GET, slidePath);
    },
  );
}

export function subscribeLiveParticipants(
  rawCode: string,
  onParticipants: (list: LiveParticipant[]) => void,
  onError?: (error: unknown) => void,
): () => void {
  const code = normalizeClassCode(rawCode);
  const path = `live_classes/${code}/participants`;
  const q = query(collection(db, 'live_classes', code, 'participants'), orderBy('lastSeenAt', 'desc'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      onParticipants(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: String(data.id || d.id),
            displayName: String(data.displayName || 'Student'),
            authType: data.authType === 'google' ? 'google' : 'guest',
            uid: typeof data.uid === 'string' ? data.uid : undefined,
            joinedAtMs: data.joinedAt?.toMillis?.() ?? Date.now(),
            lastSeenAtMs: data.lastSeenAt?.toMillis?.() ?? Date.now(),
          };
        }),
      );
    },
    (err) => {
      if (onError) onError(err);
      else handleFirestoreError(err, OperationType.LIST, path);
    },
  );
}

// --- Persistent Student Class Memory (Browser localStorage) ---

export function loadSavedJoinedClasses(): SavedJoinedClass[] {
  try {
    const raw = localStorage.getItem(JOINED_CLASSES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item.classCode === 'string' && isValidClassCodeFormat(item.classCode))
      .slice(0, 8);
  } catch {
    return [];
  }
}

export function saveJoinedClassToHistory(entry: SavedJoinedClass): SavedJoinedClass[] {
  const normalizedCode = normalizeClassCode(entry.classCode);
  const existing = loadSavedJoinedClasses().filter((c) => c.classCode !== normalizedCode);
  const next: SavedJoinedClass[] = [{ ...entry, classCode: normalizedCode }, ...existing].slice(0, 8);
  try {
    localStorage.setItem(JOINED_CLASSES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function removeSavedJoinedClass(classCode: string): SavedJoinedClass[] {
  const normalizedCode = normalizeClassCode(classCode);
  const next = loadSavedJoinedClasses().filter((c) => c.classCode !== normalizedCode);
  try {
    localStorage.setItem(JOINED_CLASSES_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function getStudentGuestIdentity(): { participantId: string; displayName: string } {
  try {
    const raw = localStorage.getItem(GUEST_IDENTITY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.participantId === 'string' && parsed.participantId.length >= 8) {
        return {
          participantId: parsed.participantId,
          displayName: typeof parsed.displayName === 'string' ? parsed.displayName : '',
        };
      }
    }
  } catch {
    // ignore
  }
  const freshId = `gst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  try {
    localStorage.setItem(
      GUEST_IDENTITY_STORAGE_KEY,
      JSON.stringify({ participantId: freshId, displayName: '' }),
    );
  } catch {
    // ignore
  }
  return { participantId: freshId, displayName: '' };
}

export function saveStudentGuestName(displayName: string): { participantId: string; displayName: string } {
  const current = getStudentGuestIdentity();
  const next = {
    participantId: current.participantId,
    displayName: displayName.trim().slice(0, 60),
  };
  try {
    localStorage.setItem(GUEST_IDENTITY_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
