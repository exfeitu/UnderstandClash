import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';
import type { MasteryLevel, MasteryStatus, NodeProgressRecord, ProgressMap } from './curriculum/types';

const app = initializeApp(firebaseConfig);
export const db: Firestore = (() => {
  try {
    return initializeFirestore(
      app,
      { experimentalAutoDetectLongPolling: true },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
})();
export const auth = getAuth(app);

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// Validate Connection to Firestore on startup
async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export async function signInWithGoogle(): Promise<User> {
  const provider = new GoogleAuthProvider();
  const result = await signInWithPopup(auth, provider);
  await ensureUserProfile(result.user);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function ensureUserProfile(user: User): Promise<void> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const displayName = (user.displayName?.trim() || 'Learner').slice(0, 80);
    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: user.uid,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (snap.data()?.displayName !== displayName) {
      await updateDoc(ref, {
        displayName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function loadUserMasteryMap(uid: string): Promise<ProgressMap> {
  const path = `users/${uid}/mastery`;
  try {
    const q = query(
      collection(db, 'users', uid, 'mastery'),
      where('ownerId', '==', uid),
      limit(100)
    );
    const snap = await getDocs(q);
    const result: ProgressMap = {};
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      const nodeId = typeof d.nodeId === 'string' ? d.nodeId : docSnap.id;
      result[nodeId] = {
        nodeId,
        status: (d.status as MasteryStatus) ?? 'not_started',
        masteryLevel: (d.masteryLevel as MasteryLevel) ?? 'unassessed',
        dimensions: {
          concept: Number(d.dimConcept ?? 0),
          principle: Number(d.dimPrinciple ?? 0),
          mechanism: Number(d.dimMechanism ?? 0),
          connections: Number(d.dimConnections ?? 0),
          application: Number(d.dimApplication ?? 0),
          expression: Number(d.dimExpression ?? 0),
        },
        readingCompleted: Boolean(d.readingCompleted),
        notesCompleted: Boolean(d.notesCompleted),
        labCompleted: Boolean(d.labCompleted),
        studyNotes: typeof d.studyNotes === 'string' ? d.studyNotes : '',
        activeStep: Number(d.activeStep ?? 1),
        verificationCount: Number(d.verificationCount ?? 0),
        lastReviewedAt:
          typeof d.lastReviewedAt === 'string' && d.lastReviewedAt.length > 0
            ? d.lastReviewedAt
            : null,
        lastAssessment: null,
        updatedAt:
          typeof d.lastReviewedAt === 'string' && d.lastReviewedAt.length > 0
            ? d.lastReviewedAt
            : new Date().toISOString(),
      };
    });
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveUserMasteryNode(
  uid: string,
  record: NodeProgressRecord,
  action: 'activity' | 'assessment' | 'review'
): Promise<void> {
  const path = `users/${uid}/mastery/${record.nodeId}`;
  const clampedNotes = record.studyNotes.slice(0, 8000);
  const clampedStep = Math.max(1, Math.min(10, Math.round(record.activeStep)));
  const clampedLastReviewed = (record.lastReviewedAt ?? '').slice(0, 64);
  const clampedFeedback = (record.lastAssessment?.reorganizedExplanation ?? '').slice(0, 4000);

  try {
    const ref = doc(db, 'users', uid, 'mastery', record.nodeId);
    const snap = await getDoc(ref);

    if (!snap.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        nodeId: record.nodeId,
        status: record.status,
        masteryLevel: record.masteryLevel,
        dimConcept: record.dimensions.concept,
        dimPrinciple: record.dimensions.principle,
        dimMechanism: record.dimensions.mechanism,
        dimConnections: record.dimensions.connections,
        dimApplication: record.dimensions.application,
        dimExpression: record.dimensions.expression,
        readingCompleted: record.readingCompleted,
        notesCompleted: record.notesCompleted,
        labCompleted: record.labCompleted,
        studyNotes: clampedNotes,
        activeStep: clampedStep,
        verificationCount: Math.max(0, Math.min(1000, Math.round(record.verificationCount))),
        lastReviewedAt: clampedLastReviewed,
        lastFeedback: clampedFeedback,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    if (action === 'assessment') {
      await updateDoc(ref, {
        status: record.status,
        masteryLevel: record.masteryLevel,
        dimConcept: record.dimensions.concept,
        dimPrinciple: record.dimensions.principle,
        dimMechanism: record.dimensions.mechanism,
        dimConnections: record.dimensions.connections,
        dimApplication: record.dimensions.application,
        dimExpression: record.dimensions.expression,
        verificationCount: Math.max(0, Math.min(1000, Math.round(record.verificationCount))),
        lastReviewedAt: clampedLastReviewed,
        lastFeedback: clampedFeedback,
        activeStep: clampedStep,
        updatedAt: serverTimestamp(),
      });
    } else if (action === 'review') {
      await updateDoc(ref, {
        status: 'needs_review',
        lastReviewedAt: clampedLastReviewed,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        readingCompleted: record.readingCompleted,
        notesCompleted: record.notesCompleted,
        labCompleted: record.labCompleted,
        studyNotes: clampedNotes,
        activeStep: clampedStep,
        status: record.status,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
