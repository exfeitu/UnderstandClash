import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { CURRICULUM_NODES, CURRICULUM_STAGES } from '../curriculum/curriculumData';
import {
  applyActivityUpdate,
  applyAssessmentResult,
  computeDashboardSummary,
  evaluateGraduationReadiness,
  getNodeProgress,
  markNeedsReview,
} from '../curriculum/masteryEngine';
import type { NodeProgressRecord, ProgressMap } from '../curriculum/types';
import {
  auth,
  ensureUserProfile,
  loadUserMasteryMap,
  saveUserMasteryNode,
  signInWithGoogle,
  signOutUser,
} from '../firebase';

const LOCAL_STORAGE_KEY = 'clash_mastery_progress_v1';

function loadLocalProgress(): ProgressMap {
  try {
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as ProgressMap;
    }
  } catch {
    // Ignore malformed local storage
  }
  return {};
}

function saveLocalProgress(map: ProgressMap): void {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore quota errors in private browsing
  }
}

function mergeProgressMaps(localMap: ProgressMap, cloudMap: ProgressMap): ProgressMap {
  const merged: ProgressMap = { ...localMap };
  for (const [nodeId, cloudRec] of Object.entries(cloudMap)) {
    const localRec = merged[nodeId];
    if (!localRec) {
      merged[nodeId] = cloudRec;
    } else if (
      cloudRec.verificationCount > localRec.verificationCount ||
      cloudRec.updatedAt > localRec.updatedAt
    ) {
      merged[nodeId] = {
        ...cloudRec,
        lastAssessment: cloudRec.lastAssessment ?? localRec.lastAssessment,
      };
    }
  }
  return merged;
}

export function useMasteryProgress() {
  const [progressMap, setProgressMap] = useState<ProgressMap>(() => loadLocalProgress());
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setAuthUser(user);
      if (user && user.emailVerified) {
        try {
          await ensureUserProfile(user);
          const cloudMap = await loadUserMasteryMap(user.uid);
          setProgressMap((prev) => {
            const merged = mergeProgressMaps(prev, cloudMap);
            saveLocalProgress(merged);
            return merged;
          });
          setSyncNotice(null);
        } catch (err) {
          console.error('[CloudSync] Failed to load Firestore mastery records:', err);
          setSyncNotice('云端掌握记录读取受限，当前已自动切换为本地持久化模式。');
        }
      }
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const persistNodeChange = useCallback(
    (nextRecord: NodeProgressRecord, action: 'activity' | 'assessment' | 'review') => {
      setProgressMap((prev) => {
        const nextMap: ProgressMap = { ...prev, [nextRecord.nodeId]: nextRecord };
        saveLocalProgress(nextMap);
        return nextMap;
      });

      if (authUser && authUser.emailVerified) {
        void saveUserMasteryNode(authUser.uid, nextRecord, action).catch((err) => {
          console.error('[CloudSync] Failed to write Firestore mastery node:', err);
          setSyncNotice('本次云端同步未完成，进度已可靠保存在本地浏览器中。');
        });
      }
    },
    [authUser]
  );

  const handleSignIn = useCallback(async () => {
    setSyncNotice(null);
    setAuthLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google 登录取消或失败';
      setSyncNotice(`未完成 Google 登录：${msg}`);
      setAuthLoading(false);
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    setSyncNotice(null);
    await signOutUser();
  }, []);

  const updateNodeActivity = useCallback(
    (
      nodeId: string,
      patch: Partial<
        Pick<
          NodeProgressRecord,
          'readingCompleted' | 'notesCompleted' | 'labCompleted' | 'studyNotes' | 'activeStep'
        >
      >
    ) => {
      const current = getNodeProgress(progressMap, nodeId);
      const updated = applyActivityUpdate(current, patch);
      persistNodeChange(updated, 'activity');
    },
    [progressMap, persistNodeChange]
  );

  const recordAssessmentResult = useCallback(
    (nodeId: string, rawOutcome: Parameters<typeof applyAssessmentResult>[1]) => {
      const current = getNodeProgress(progressMap, nodeId);
      const updated = applyAssessmentResult(current, rawOutcome);
      persistNodeChange(updated, 'assessment');
    },
    [progressMap, persistNodeChange]
  );

  const markNodeNeedsReview = useCallback(
    (nodeId: string) => {
      const current = getNodeProgress(progressMap, nodeId);
      const updated = markNeedsReview(current);
      persistNodeChange(updated, 'review');
    },
    [progressMap, persistNodeChange]
  );

  const dashboardSummary = useMemo(
    () => computeDashboardSummary(CURRICULUM_STAGES, CURRICULUM_NODES, progressMap),
    [progressMap]
  );

  const graduationReadiness = useMemo(
    () => evaluateGraduationReadiness(CURRICULUM_NODES, progressMap),
    [progressMap]
  );

  return {
    progressMap,
    authUser,
    authLoading,
    syncNotice,
    setSyncNotice,
    dashboardSummary,
    graduationReadiness,
    handleSignIn,
    handleSignOut,
    updateNodeActivity,
    recordAssessmentResult,
    markNodeNeedsReview,
  };
}
