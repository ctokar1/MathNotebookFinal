import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import { SHARED_DEPARTMENT_SEED_DECKS } from './seedDecks';
import type { Deck, LibraryDeckMeta, Slide } from '../types/board';
import { createId } from './mathUtils';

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

function buildSlidePayload(slide: Slide, order: number) {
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

export async function ensureTeacherProfile(user: User): Promise<void> {
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    const displayName = (user.displayName || user.email?.split('@')[0] || 'Teacher').slice(0, 120);
    const email = (user.email || 'teacher@example.com').slice(0, 200);
    const photoURL = (user.photoURL || '').slice(0, 500);

    if (!snap.exists()) {
      await setDoc(ref, {
        uid: user.uid,
        displayName,
        email,
        ...(photoURL ? { photoURL } : {}),
        role: 'teacher',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(
        ref,
        {
          uid: user.uid,
          displayName,
          email,
          ...(photoURL ? { photoURL } : {}),
          role: 'teacher',
          createdAt: snap.data().createdAt,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function fetchSharedDecks(): Promise<LibraryDeckMeta[]> {
  const path = 'shared_decks';
  try {
    const q = query(
      collection(db, path),
      where('visibility', '==', 'shared'),
      orderBy('updatedAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        title: data.title,
        subject: data.subject,
        gradeLevel: data.gradeLevel,
        slideCount: data.slideCount,
        tags: data.tags || [],
        authorUid: data.authorUid,
        authorName: data.authorName,
        updatedAtMs: data.updatedAt?.toMillis?.() ?? Date.now(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchPersonalDecks(uid: string): Promise<LibraryDeckMeta[]> {
  const path = 'personal_decks';
  try {
    const q = query(
      collection(db, path),
      where('ownerUid', '==', uid),
      orderBy('updatedAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: data.id,
        title: data.title,
        subject: data.subject,
        gradeLevel: data.gradeLevel,
        slideCount: data.slideCount,
        tags: data.tags || [],
        ownerUid: data.ownerUid,
        sourceSharedDeckId: data.sourceSharedDeckId,
        sourceAuthorName: data.sourceAuthorName,
        updatedAtMs: data.updatedAt?.toMillis?.() ?? Date.now(),
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function loadDeckFromCloud(
  collectionName: 'shared_decks' | 'personal_decks' | 'cloud_links',
  deckId: string,
): Promise<Deck> {
  const deckPath = `${collectionName}/${deckId}`;
  try {
    const deckSnap = await getDoc(doc(db, collectionName, deckId));
    if (!deckSnap.exists()) {
      throw new Error('Presentation not found.');
    }
    const meta = deckSnap.data();

    const slidesSnap = await getDocs(
      query(collection(db, collectionName, deckId, 'slides'), orderBy('order', 'asc'), limit(200)),
    );
    const slides: Slide[] = slidesSnap.docs.map((s) => {
      const sd = s.data();
      return {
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
      };
    });

    return {
      id: meta.id,
      title: meta.title,
      subject: meta.subject,
      gradeLevel: meta.gradeLevel,
      tags: meta.tags || [],
      slides: slides.length > 0 ? slides : [],
      origin:
        collectionName === 'shared_decks'
          ? 'shared'
          : collectionName === 'personal_decks'
            ? 'personal'
            : 'cloud-link',
      authorUid: meta.authorUid,
      authorName: meta.authorName,
      ownerUid: meta.ownerUid,
      sourceSharedDeckId: meta.sourceSharedDeckId,
      sourceAuthorName: meta.sourceAuthorName,
      updatedAtMs: meta.updatedAt?.toMillis?.() ?? Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, deckPath);
  }
}

/**
 * Saves the deck to the teacher's Personal Library (`personal_decks`).
 * If the teacher opened a Shared Deck and starts editing/presenting, this automatically forks
 * it into their own Personal Library so colleagues' shared master decks remain clean.
 */
export async function saveToPersonalLibrary(user: User, deck: Deck): Promise<Deck> {
  const isAlreadyOwnPersonal = deck.origin === 'personal' && deck.ownerUid === user.uid;
  const targetDeckId = isAlreadyOwnPersonal ? sanitizeId(deck.id) : createId('pdeck');
  const sourceSharedDeckId =
    deck.origin === 'shared' ? sanitizeId(deck.id) : deck.sourceSharedDeckId;
  const sourceAuthorName =
    deck.origin === 'shared' ? deck.authorName || 'Department' : deck.sourceAuthorName;

  const deckRef = doc(db, 'personal_decks', targetDeckId);
  const path = `personal_decks/${targetDeckId}`;

  try {
    const existing = isAlreadyOwnPersonal ? await getDoc(deckRef) : null;
    const isUpdate = Boolean(existing && existing.exists());
    const cleanTags = (deck.tags || []).slice(0, 8).map((t) => String(t).slice(0, 40)).filter(Boolean);

    const metaPayload: Record<string, unknown> = {
      id: targetDeckId,
      ownerUid: user.uid,
      title: (deck.title || 'Untitled Presentation').slice(0, 160),
      subject: (deck.subject || 'Mathematics').slice(0, 64),
      gradeLevel: (deck.gradeLevel || 'Grades 9–12').slice(0, 64),
      slideCount: Math.max(1, Math.min(200, deck.slides.length)),
      tags: cleanTags,
      updatedAt: serverTimestamp(),
    };

    if (sourceSharedDeckId) metaPayload.sourceSharedDeckId = sourceSharedDeckId.slice(0, 128);
    if (sourceAuthorName) metaPayload.sourceAuthorName = sourceAuthorName.slice(0, 120);

    if (isUpdate && existing?.exists()) {
      metaPayload.createdAt = existing.data()?.createdAt || serverTimestamp();
    } else {
      metaPayload.createdAt = serverTimestamp();
    }

    await setDoc(deckRef, metaPayload);

    // Sync slides in batches
    const existingSlidesSnap = isUpdate
      ? await getDocs(collection(db, 'personal_decks', targetDeckId, 'slides'))
      : null;

    const batch = writeBatch(db);
    const keepIds = new Set<string>();
    deck.slides.slice(0, 200).forEach((slide, idx) => {
      const { slideId, payload } = buildSlidePayload(slide, idx);
      keepIds.add(slideId);
      batch.set(doc(db, 'personal_decks', targetDeckId, 'slides', slideId), payload);
    });

    if (existingSlidesSnap) {
      existingSlidesSnap.docs.forEach((d) => {
        if (!keepIds.has(d.id)) {
          batch.delete(d.ref);
        }
      });
    }

    await batch.commit();

    return {
      ...deck,
      id: targetDeckId,
      origin: 'personal',
      ownerUid: user.uid,
      sourceSharedDeckId,
      sourceAuthorName,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Publishes a presentation into the Shared Department Library (`shared_decks`).
 */
export async function publishToSharedLibrary(user: User, deck: Deck): Promise<LibraryDeckMeta> {
  const isOwnShared = deck.origin === 'shared' && deck.authorUid === user.uid;
  const targetDeckId = isOwnShared ? sanitizeId(deck.id) : createId('sdeck');
  const deckRef = doc(db, 'shared_decks', targetDeckId);
  const path = `shared_decks/${targetDeckId}`;
  const authorName = (user.displayName || user.email?.split('@')[0] || 'Teacher').slice(0, 120);

  try {
    const existing = isOwnShared ? await getDoc(deckRef) : null;
    const isUpdate = Boolean(existing && existing.exists());
    const cleanTags = (deck.tags || []).slice(0, 8).map((t) => String(t).slice(0, 40)).filter(Boolean);

    const metaPayload: Record<string, unknown> = {
      id: targetDeckId,
      title: (deck.title || 'Shared Math Lesson').slice(0, 160),
      subject: (deck.subject || 'Mathematics').slice(0, 64),
      gradeLevel: (deck.gradeLevel || 'Grades 9–12').slice(0, 64),
      slideCount: Math.max(1, Math.min(200, deck.slides.length)),
      authorUid: user.uid,
      authorName,
      visibility: 'shared',
      tags: cleanTags,
      createdAt: isUpdate && existing?.exists() ? existing.data()?.createdAt || serverTimestamp() : serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    await setDoc(deckRef, metaPayload);

    const existingSlidesSnap = isUpdate
      ? await getDocs(collection(db, 'shared_decks', targetDeckId, 'slides'))
      : null;

    const batch = writeBatch(db);
    const keepIds = new Set<string>();
    deck.slides.slice(0, 200).forEach((slide, idx) => {
      const { slideId, payload } = buildSlidePayload(slide, idx);
      keepIds.add(slideId);
      batch.set(doc(db, 'shared_decks', targetDeckId, 'slides', slideId), payload);
    });
    if (existingSlidesSnap) {
      existingSlidesSnap.docs.forEach((d) => {
        if (!keepIds.has(d.id)) {
          batch.delete(d.ref);
        }
      });
    }
    await batch.commit();

    return {
      id: targetDeckId,
      title: String(metaPayload.title),
      subject: String(metaPayload.subject),
      gradeLevel: String(metaPayload.gradeLevel),
      slideCount: Number(metaPayload.slideCount),
      tags: cleanTags,
      authorUid: user.uid,
      authorName,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteDeckFromCloud(
  collectionName: 'shared_decks' | 'personal_decks',
  deckId: string,
): Promise<void> {
  const path = `${collectionName}/${deckId}`;
  try {
    const slidesSnap = await getDocs(collection(db, collectionName, deckId, 'slides'));
    const batch = writeBatch(db);
    slidesSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, collectionName, deckId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createShareableCloudLink(user: User, deck: Deck): Promise<string> {
  const randomSuffix = `${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 10)}`;
  const linkId = `link_${Date.now().toString(36)}_${randomSuffix}`;
  const path = `cloud_links/${linkId}`;
  const authorName = (user.displayName || user.email?.split('@')[0] || 'Teacher').slice(0, 120);

  try {
    await setDoc(doc(db, 'cloud_links', linkId), {
      id: linkId,
      authorUid: user.uid,
      authorName,
      title: (deck.title || 'Class Notes').slice(0, 160),
      subject: (deck.subject || 'Mathematics').slice(0, 64),
      gradeLevel: (deck.gradeLevel || 'Grades 9–12').slice(0, 64),
      slideCount: Math.max(1, Math.min(200, deck.slides.length)),
      createdAt: serverTimestamp(),
    });

    const batch = writeBatch(db);
    deck.slides.slice(0, 200).forEach((slide, idx) => {
      const { slideId, payload } = buildSlidePayload(slide, idx);
      batch.set(doc(db, 'cloud_links', linkId, 'slides', slideId), payload);
    });
    await batch.commit();

    const url = new URL(window.location.href);
    url.searchParams.set('share', linkId);
    return url.toString();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function seedStarterSharedLessons(user: User): Promise<void> {
  const authorName = (user.displayName || user.email?.split('@')[0] || 'Department').slice(0, 120);
  for (const seed of SHARED_DEPARTMENT_SEED_DECKS) {
    const existing = await getDoc(doc(db, 'shared_decks', seed.id));
    if (existing.exists()) continue;

    try {
      await setDoc(doc(db, 'shared_decks', seed.id), {
        id: seed.id,
        title: seed.title,
        subject: seed.subject,
        gradeLevel: seed.gradeLevel,
        slideCount: seed.slides.length,
        authorUid: user.uid,
        authorName,
        visibility: 'shared',
        tags: seed.tags,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const batch = writeBatch(db);
      seed.slides.forEach((slide, idx) => {
        const { slideId, payload } = buildSlidePayload(slide, idx);
        batch.set(doc(db, 'shared_decks', seed.id, 'slides', slideId), payload);
      });
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `shared_decks/${seed.id}`);
    }
  }
}
