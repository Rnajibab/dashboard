import { initializeApp, type FirebaseApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type Auth,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Firestore,
  type Timestamp,
} from 'firebase/firestore';
import firebaseAppletConfig from '../../firebase-applet-config.json';
import {
  SavedWeekSnapshot,
  formatIsoStartDate,
  parsePeriodStartTimestamp,
  sortWeeksChronologically,
  toWeekDocumentId,
} from '../types/operations';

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

interface ResolvedFirebaseConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket: string;
  messagingSenderId: string;
  appId: string;
  firestoreDatabaseId?: string;
}

function resolveFirebaseConfig(): ResolvedFirebaseConfig | null {
  const envApiKey = import.meta.env.VITE_FIREBASE_API_KEY?.trim();
  const envProjectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();

  if (envApiKey && envProjectId) {
    return {
      apiKey: envApiKey,
      authDomain:
        import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() ||
        `${envProjectId}.firebaseapp.com`,
      projectId: envProjectId,
      storageBucket:
        import.meta.env.VITE_FIREBASE_STORAGE_BUCKET?.trim() ||
        `${envProjectId}.firebasestorage.app`,
      messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() || '',
      appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || '',
      firestoreDatabaseId: firebaseAppletConfig.firestoreDatabaseId || undefined,
    };
  }

  if (firebaseAppletConfig?.apiKey && firebaseAppletConfig?.projectId) {
    return {
      apiKey: firebaseAppletConfig.apiKey,
      authDomain: firebaseAppletConfig.authDomain,
      projectId: firebaseAppletConfig.projectId,
      storageBucket: firebaseAppletConfig.storageBucket,
      messagingSenderId: firebaseAppletConfig.messagingSenderId,
      appId: firebaseAppletConfig.appId,
      firestoreDatabaseId: firebaseAppletConfig.firestoreDatabaseId,
    };
  }

  return null;
}

const resolvedConfig = resolveFirebaseConfig();

export const isFirebaseConfigured = Boolean(resolvedConfig);

let app: FirebaseApp | null = null;
export let auth: Auth | null = null;
export let db: Firestore | null = null;
const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

if (resolvedConfig) {
  app = initializeApp({
    apiKey: resolvedConfig.apiKey,
    authDomain: resolvedConfig.authDomain,
    projectId: resolvedConfig.projectId,
    storageBucket: resolvedConfig.storageBucket,
    messagingSenderId: resolvedConfig.messagingSenderId,
    appId: resolvedConfig.appId,
  });
  auth = getAuth(app);
  db = resolvedConfig.firestoreDatabaseId
    ? getFirestore(app, resolvedConfig.firestoreDatabaseId)
    : getFirestore(app);

  // Startup connectivity check per Firebase integration guidelines
  const activeDb = db;
  void (async function testConnection() {
    try {
      await getDocFromServer(doc(activeDb, 'test', 'connection'));
    } catch (error) {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        console.error('Please check your Firebase configuration.');
      }
    }
  })();
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth?.currentUser?.uid,
      email: auth?.currentUser?.email,
      emailVerified: auth?.currentUser?.emailVerified,
      isAnonymous: auth?.currentUser?.isAnonymous,
      tenantId: auth?.currentUser?.tenantId,
      providerInfo:
        auth?.currentUser?.providerData?.map((provider) => ({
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

export async function signInWithGoogle() {
  if (!auth) {
    throw new Error('Firebase Authentication is not configured.');
  }
  return signInWithPopup(auth, googleProvider);
}

export async function signOutFromGoogle() {
  if (!auth) return;
  await signOut(auth);
}

export async function getAuthBearerHeader(): Promise<Record<string, string>> {
  if (!auth?.currentUser) return {};
  const token = await auth.currentUser.getIdToken();
  return { Authorization: `Bearer ${token}` };
}

interface FirestoreWeeklyReportDoc {
  periodLabel: string;
  startDate: string;
  revenueStreams: Array<{ id: string; name: string; amount: number }>;
  expenseItems: Array<{ id: string; name: string; current: number; prior: number }>;
  operationalNotes: string;
  aiBriefing: string | null;
  updatedAt?: Timestamp;
}

export async function saveWeeklyReportToFirestore(
  uid: string,
  snapshot: SavedWeekSnapshot,
): Promise<string> {
  if (!db) {
    throw new Error('Cloud Firestore is not configured.');
  }

  const weekDocId = toWeekDocumentId(snapshot.period);
  const path = `users/${uid}/weeklyReports/${weekDocId}`;

  // Enforce blueprint payload bounds strictly before writing
  const sanitizedRevenues = snapshot.revenues.slice(0, 50).map((item, idx) => ({
    id: String(item.id || `rev-${idx}`).slice(0, 80),
    name: String(item.name || '').slice(0, 120),
    amount: Math.max(0, Math.round(Number(item.amount) || 0)),
  }));

  const sanitizedExpenses = snapshot.expenses.slice(0, 50).map((item, idx) => ({
    id: String(item.id || `exp-${idx}`).slice(0, 80),
    name: String(item.name || '').slice(0, 120),
    current: Math.max(0, Math.round(Number(item.current) || 0)),
    prior: Math.max(0, Math.round(Number(item.prior) || 0)),
  }));

  const docPayload = {
    periodLabel: (snapshot.period || 'Untitled Week').trim().slice(0, 80),
    startDate: formatIsoStartDate(snapshot.period),
    revenueStreams: sanitizedRevenues,
    expenseItems: sanitizedExpenses,
    operationalNotes: (snapshot.notes || '').slice(0, 5000),
    aiBriefing: snapshot.aiBriefing ? snapshot.aiBriefing.slice(0, 20000) : null,
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'users', uid, 'weeklyReports', weekDocId), docPayload);
    return weekDocId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeToUserWeeklyReports(
  uid: string,
  onWeeks: (weeks: SavedWeekSnapshot[]) => void,
  onFailure?: (err: Error) => void,
): () => void {
  if (!db) {
    return () => {};
  }

  const colPath = `users/${uid}/weeklyReports`;
  const reportsQuery = query(
    collection(db, 'users', uid, 'weeklyReports'),
    orderBy('startDate', 'asc'),
    limit(100),
  );

  return onSnapshot(
    reportsQuery,
    (snapshot) => {
      const weeks: SavedWeekSnapshot[] = snapshot.docs.map((docSnap) => {
        const data = docSnap.data() as Partial<FirestoreWeeklyReportDoc>;
        const periodLabel =
          typeof data.periodLabel === 'string' && data.periodLabel.trim()
            ? data.periodLabel
            : docSnap.id;

        const updatedAtIso =
          data.updatedAt && typeof data.updatedAt.toDate === 'function'
            ? data.updatedAt.toDate().toISOString()
            : new Date().toISOString();

        return {
          id: docSnap.id,
          period: periodLabel,
          startDateMs: parsePeriodStartTimestamp(periodLabel),
          revenues: Array.isArray(data.revenueStreams)
            ? data.revenueStreams.map((r, i) => ({
                id: typeof r.id === 'string' ? r.id : `rev-${i}`,
                name: typeof r.name === 'string' ? r.name : '',
                amount: Number(r.amount) || 0,
              }))
            : [],
          expenses: Array.isArray(data.expenseItems)
            ? data.expenseItems.map((e, i) => ({
                id: typeof e.id === 'string' ? e.id : `exp-${i}`,
                name: typeof e.name === 'string' ? e.name : '',
                current: Number(e.current) || 0,
                prior: Number(e.prior) || 0,
              }))
            : [],
          notes: typeof data.operationalNotes === 'string' ? data.operationalNotes : '',
          aiBriefing: typeof data.aiBriefing === 'string' ? data.aiBriefing : null,
          updatedAt: updatedAtIso,
        };
      });

      onWeeks(sortWeeksChronologically(weeks));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, colPath);
      } catch (wrapped) {
        if (onFailure && wrapped instanceof Error) {
          onFailure(wrapped);
        }
      }
    },
  );
}
