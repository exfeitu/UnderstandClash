import {
  DIMENSION_META,
  type AssessmentOutcome,
  type CurriculumNode,
  type CurriculumStage,
  type DashboardSummary,
  type DimensionKey,
  type GraduationReadiness,
  type MasteryDimensions,
  type MasteryLevel,
  type MasteryStatus,
  type NodeProgressRecord,
  type ProgressMap,
  type RecommendationItem,
} from './types';

export const EMPTY_DIMENSIONS: MasteryDimensions = {
  concept: 0,
  principle: 0,
  mechanism: 0,
  connections: 0,
  application: 0,
  expression: 0,
};

export function createInitialNodeProgress(nodeId: string): NodeProgressRecord {
  return {
    nodeId,
    status: 'not_started',
    masteryLevel: 'unassessed',
    dimensions: { ...EMPTY_DIMENSIONS },
    readingCompleted: false,
    notesCompleted: false,
    labCompleted: false,
    studyNotes: '',
    activeStep: 1,
    verificationCount: 0,
    lastReviewedAt: null,
    lastAssessment: null,
    updatedAt: new Date(0).toISOString(),
  };
}

export function getNodeProgress(progressMap: ProgressMap, nodeId: string): NodeProgressRecord {
  return progressMap[nodeId] ?? createInitialNodeProgress(nodeId);
}

/**
 * Clamp each of the 6 evaluation dimensions to integer/half-step range [0, 4].
 */
export function normalizeDimensions(input: Partial<MasteryDimensions>): MasteryDimensions {
  const clamp = (val: unknown) => {
    const n = typeof val === 'number' && Number.isFinite(val) ? val : 0;
    return Math.max(0, Math.min(4, Math.round(n * 10) / 10));
  };
  return {
    concept: clamp(input.concept),
    principle: clamp(input.principle),
    mechanism: clamp(input.mechanism),
    connections: clamp(input.connections),
    application: clamp(input.application),
    expression: clamp(input.expression),
  };
}

export function getDimensionAverage(dimensions: MasteryDimensions): number {
  const vals = Object.values(dimensions);
  const sum = vals.reduce((acc, v) => acc + v, 0);
  return Math.round((sum / vals.length) * 100) / 100;
}

export function getMinDimensionScore(dimensions: MasteryDimensions): number {
  return Math.min(...Object.values(dimensions));
}

export function getWeakestDimensionLabel(dimensions: MasteryDimensions): string {
  let weakestKey: DimensionKey = 'concept';
  let minVal = Infinity;
  for (const item of DIMENSION_META) {
    const v = dimensions[item.key];
    if (v < minVal) {
      minVal = v;
      weakestKey = item.key;
    }
  }
  const meta = DIMENSION_META.find((d) => d.key === weakestKey)!;
  return `${meta.label} (${minVal}/4)`;
}

/**
 * Derives verified mastery tier strictly from 6-dimension scores, NEVER from reading time or checkboxes.
 */
export function computeMasteryLevel(dimensions: MasteryDimensions): MasteryLevel {
  const avg = getDimensionAverage(dimensions);
  const minScore = getMinDimensionScore(dimensions);

  if (avg === 0) return 'unassessed';
  if (avg >= 3.7 && minScore >= 3.5) return 'complete';
  if (avg >= 3.1 && minScore >= 2.5) return 'proficient';
  if (avg >= 2.2 && minScore >= 2) return 'deep';
  return 'initial';
}

/**
 * Activity updates (reading, notes, lab, step navigation) NEVER grant 'mastered'.
 * Core principle: reading/notes/lab != mastery.
 */
export function applyActivityUpdate(
  prev: NodeProgressRecord,
  patch: Partial<
    Pick<
      NodeProgressRecord,
      'readingCompleted' | 'notesCompleted' | 'labCompleted' | 'studyNotes' | 'activeStep'
    >
  >,
  nowIso: string = new Date().toISOString()
): NodeProgressRecord {
  const next: NodeProgressRecord = {
    ...prev,
    ...patch,
    updatedAt: nowIso,
  };

  // Never downgrade already mastered or needs_review just from reading/notes activity
  if (prev.status === 'mastered' || prev.status === 'needs_review') {
    return next;
  }

  const hasAnyActivity =
    next.readingCompleted ||
    next.notesCompleted ||
    next.labCompleted ||
    next.studyNotes.trim().length > 0 ||
    next.activeStep > 1;

  // Ready for verification only if reading done or user reached verification steps (7..9)
  const readyForVerification =
    (next.readingCompleted && (next.notesCompleted || next.labCompleted)) || next.activeStep >= 7;

  if (readyForVerification) {
    next.status = 'pending_verification';
  } else if (hasAnyActivity) {
    next.status = 'learning';
  } else {
    next.status = 'not_started';
  }

  return next;
}

/**
 * Explicitly mark a mastered or pending node as needing review (e.g., self-audit or failed spot check).
 */
export function markNeedsReview(
  prev: NodeProgressRecord,
  nowIso: string = new Date().toISOString()
): NodeProgressRecord {
  return {
    ...prev,
    status: 'needs_review',
    lastReviewedAt: nowIso,
    updatedAt: nowIso,
  };
}

/**
 * Strict mastery gate: ONLY passing an assessment with verified 6-dimension scores
 * (average >= 2.5 AND min dimension >= 2, i.e., at least 'deep' understanding across the board)
 * can upgrade status to 'mastered'.
 * If a previously 'mastered' node fails a re-assessment, it transitions to 'needs_review'.
 */
export function applyAssessmentResult(
  prev: NodeProgressRecord,
  rawOutcome: Omit<AssessmentOutcome, 'masteryLevel' | 'dimensions' | 'evaluatedAt'> & {
    dimensions: Partial<MasteryDimensions>;
    evaluatedAt?: string;
  },
  nowIso: string = new Date().toISOString()
): NodeProgressRecord {
  const evaluatedAt = rawOutcome.evaluatedAt ?? nowIso;
  const dimensions = normalizeDimensions(rawOutcome.dimensions);
  const masteryLevel = computeMasteryLevel(dimensions);
  const avg = getDimensionAverage(dimensions);
  const minScore = getMinDimensionScore(dimensions);

  // Hard verification bar: passed must be true, avg >= 2.5, no dimension below 2 (especially expression & mechanism)
  const meetsMasteryBar =
    rawOutcome.passed &&
    avg >= 2.5 &&
    minScore >= 2 &&
    (masteryLevel === 'deep' || masteryLevel === 'proficient' || masteryLevel === 'complete');

  let nextStatus: MasteryStatus;
  if (meetsMasteryBar) {
    nextStatus = 'mastered';
  } else if (prev.status === 'mastered' || prev.status === 'needs_review') {
    // Previously mastered (or under review) and failed check -> needs_review
    nextStatus = 'needs_review';
  } else {
    // Not yet mastered and failed -> stays pending_verification (if they got initial understanding) or learning
    nextStatus = avg >= 1.5 ? 'pending_verification' : 'learning';
  }

  const outcome: AssessmentOutcome = {
    passed: meetsMasteryBar,
    dimensions,
    masteryLevel,
    strengths: rawOutcome.strengths,
    flawedMentalModels: rawOutcome.flawedMentalModels,
    weakPrerequisiteIds: rawOutcome.weakPrerequisiteIds,
    reorganizedExplanation: rawOutcome.reorganizedExplanation,
    nextChallengeQuestion: rawOutcome.nextChallengeQuestion,
    evaluatedAt,
  };

  return {
    ...prev,
    status: nextStatus,
    masteryLevel,
    dimensions,
    verificationCount: prev.verificationCount + 1,
    lastReviewedAt: evaluatedAt,
    lastAssessment: outcome,
    activeStep: meetsMasteryBar ? 10 : 8, // If failed, route to Step 8 (Supplementary Remedial Study)
    updatedAt: evaluatedAt,
  };
}

/**
 * Validates that the knowledge dependency graph is a valid DAG with no missing nodes or cycles.
 */
export function validateDependencyGraph(nodes: CurriculumNode[]): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));

  for (const node of nodes) {
    for (const prereqId of node.prerequisites) {
      if (!nodeMap.has(prereqId)) {
        errors.push(`Node "${node.id}" references missing prerequisite "${prereqId}"`);
      }
      if (prereqId === node.id) {
        errors.push(`Node "${node.id}" cannot depend on itself`);
      }
    }
  }

  // Cycle detection via 3-color DFS
  const color = new Map<string, 0 | 1 | 2>();
  const dfs = (id: string, stack: string[]) => {
    color.set(id, 1);
    const node = nodeMap.get(id);
    if (node) {
      for (const prereqId of node.prerequisites) {
        const c = color.get(prereqId) ?? 0;
        if (c === 1) {
          errors.push(`Cycle detected: ${[...stack, prereqId].join(' -> ')}`);
        } else if (c === 0 && nodeMap.has(prereqId)) {
          dfs(prereqId, [...stack, prereqId]);
        }
      }
    }
    color.set(id, 2);
  };

  for (const node of nodes) {
    if ((color.get(node.id) ?? 0) === 0) {
      dfs(node.id, [node.id]);
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Returns direct and transitive unmastered prerequisites for a given node.
 */
export function getUnmetPrerequisites(
  nodeId: string,
  nodes: CurriculumNode[],
  progressMap: ProgressMap
): { direct: CurriculumNode[]; transitive: CurriculumNode[] } {
  const nodeMap = new Map(nodes.map((n) => [n.id, n]));
  const target = nodeMap.get(nodeId);
  if (!target) return { direct: [], transitive: [] };

  const direct: CurriculumNode[] = [];
  const transitiveSet = new Set<string>();
  const transitive: CurriculumNode[] = [];

  const isMastered = (id: string) => getNodeProgress(progressMap, id).status === 'mastered';

  for (const prereqId of target.prerequisites) {
    const pNode = nodeMap.get(prereqId);
    if (pNode && !isMastered(prereqId)) {
      direct.push(pNode);
    }
  }

  const visited = new Set<string>();
  const walk = (id: string) => {
    const n = nodeMap.get(id);
    if (!n) return;
    for (const pId of n.prerequisites) {
      if (visited.has(pId)) continue;
      visited.add(pId);
      walk(pId);
      const pNode = nodeMap.get(pId);
      if (pNode && !isMastered(pId) && !transitiveSet.has(pId)) {
        transitiveSet.add(pId);
        transitive.push(pNode);
      }
    }
  };
  walk(nodeId);

  return { direct, transitive };
}

/**
 * Returns nodes that directly depend on `nodeId`.
 */
export function getDownstreamDependents(
  nodeId: string,
  nodes: CurriculumNode[]
): CurriculumNode[] {
  return nodes.filter((n) => n.prerequisites.includes(nodeId));
}

/**
 * Computes the complete mastery-driven dashboard summary (strictly zero time/week/calendar logic).
 */
export function computeDashboardSummary(
  stages: CurriculumStage[],
  nodes: CurriculumNode[],
  progressMap: ProgressMap
): DashboardSummary {
  const masteredNodes: CurriculumNode[] = [];
  const learningNodes: CurriculumNode[] = [];
  const pendingNodes: CurriculumNode[] = [];
  const needsReviewNodes: CurriculumNode[] = [];
  const notStartedNodes: CurriculumNode[] = [];

  const weakNodes: DashboardSummary['weakNodes'] = [];
  const recentlyReviewed: DashboardSummary['recentlyReviewed'] = [];

  let assessedSum = 0;
  let assessedCount = 0;

  for (const node of nodes) {
    const rec = getNodeProgress(progressMap, node.id);
    switch (rec.status) {
      case 'mastered':
        masteredNodes.push(node);
        break;
      case 'learning':
        learningNodes.push(node);
        break;
      case 'pending_verification':
        pendingNodes.push(node);
        break;
      case 'needs_review':
        needsReviewNodes.push(node);
        break;
      case 'not_started':
      default:
        notStartedNodes.push(node);
        break;
    }

    const avg = getDimensionAverage(rec.dimensions);
    if (avg > 0) {
      assessedSum += avg;
      assessedCount += 1;
    }

    if (
      rec.status === 'needs_review' ||
      (rec.verificationCount > 0 && (avg < 2.5 || getMinDimensionScore(rec.dimensions) < 2))
    ) {
      weakNodes.push({
        node,
        reason:
          rec.status === 'needs_review'
            ? '考核或复查中发现理解不牢固，需要重新梳理机制'
            : `多维评估存在短板（均分 ${avg.toFixed(1)}/4）`,
        weakestDimension: getWeakestDimensionLabel(rec.dimensions),
      });
    }

    if (rec.lastReviewedAt) {
      recentlyReviewed.push({ node, record: rec });
    }
  }

  recentlyReviewed.sort((a, b) =>
    (b.record.lastReviewedAt ?? '').localeCompare(a.record.lastReviewedAt ?? '')
  );

  // Missing prerequisites: unmastered prerequisites blocking active (learning/pending/needs_review) nodes
  const blockingMap = new Map<string, { prereq: CurriculumNode; requiredBy: CurriculumNode[] }>();
  const activeNodes = [...learningNodes, ...pendingNodes, ...needsReviewNodes];
  for (const active of activeNodes) {
    const { direct } = getUnmetPrerequisites(active.id, nodes, progressMap);
    for (const prereq of direct) {
      const existing = blockingMap.get(prereq.id);
      if (existing) {
        if (!existing.requiredBy.some((r) => r.id === active.id)) {
          existing.requiredBy.push(active);
        }
      } else {
        blockingMap.set(prereq.id, { prereq, requiredBy: [active] });
      }
    }
  }
  const missingPrerequisites = Array.from(blockingMap.values()).sort(
    (a, b) => b.requiredBy.length - a.requiredBy.length
  );

  // Build dependency-driven next study recommendations (NEVER calendar-driven!)
  const recommendations: RecommendationItem[] = [];
  const addedRecIds = new Set<string>();

  const pushRec = (item: RecommendationItem) => {
    if (addedRecIds.has(item.node.id) || recommendations.length >= 4) return;
    addedRecIds.add(item.node.id);
    recommendations.push(item);
  };

  // Priority 1: Unmet prerequisites that are currently blocking the learner's active/weak nodes AND themselves have all prereqs mastered
  for (const mp of missingPrerequisites) {
    const { direct: subUnmet } = getUnmetPrerequisites(mp.prereq.id, nodes, progressMap);
    if (subUnmet.length === 0) {
      pushRec({
        node: mp.prereq,
        priority: 'remediate_prereq',
        reason: `你正在推进「${mp.requiredBy.map((n) => n.shortTitle).join('、')}」，但它的前置基础尚未掌握，建议先攻克此处。`,
        blockingForTitles: mp.requiredBy.map((n) => n.shortTitle),
      });
    }
  }

  // Priority 2: Needs review nodes whose prerequisites are satisfied
  for (const nr of needsReviewNodes) {
    const { direct } = getUnmetPrerequisites(nr.id, nodes, progressMap);
    if (direct.length === 0) {
      pushRec({
        node: nr,
        priority: 'review_weak',
        reason: '此前考核暴露出概念模型漏洞，前置基础已就绪，建议立刻重新梳理并通过独立考核。',
      });
    }
  }

  // Priority 3: Pending verification nodes whose prerequisites are mastered -> go prove mastery!
  for (const pending of pendingNodes) {
    const { direct } = getUnmetPrerequisites(pending.id, nodes, progressMap);
    if (direct.length === 0) {
      pushRec({
        node: pending,
        priority: 'verify_pending',
        reason: '已完成初步学习但尚未验证理解，现在可以通过 AI 严格导师考核来确认是否真正掌握。',
      });
    }
  }

  // Priority 4: Currently learning nodes whose prerequisites are mastered
  for (const learning of learningNodes) {
    const { direct } = getUnmetPrerequisites(learning.id, nodes, progressMap);
    if (direct.length === 0) {
      pushRec({
        node: learning,
        priority: 'continue_learning',
        reason: '所有前置依赖均已掌握，可以继续完成底层机制拆解与知识验证。',
      });
    }
  }

  // Priority 5: Next unlocked not_started nodes (all prerequisites mastered)
  for (const candidate of notStartedNodes) {
    const { direct } = getUnmetPrerequisites(candidate.id, nodes, progressMap);
    if (direct.length === 0) {
      const dependents = getDownstreamDependents(candidate.id, nodes);
      pushRec({
        node: candidate,
        priority: 'ready_next',
        reason:
          candidate.prerequisites.length === 0
            ? `零前置核心地基，掌握后将直接解锁「${dependents.slice(0, 2).map((d) => d.shortTitle).join('、')}」等后续主干。`
            : `前置知识已全部掌握，具备深入学习条件${dependents.length > 0 ? `，后续将支撑「${dependents[0].shortTitle}」` : ''}。`,
      });
    }
  }

  const stageSummaries = stages.map((stage) => {
    const stageNodes = nodes.filter((n) => n.stageId === stage.id);
    const counts = {
      mastered: 0,
      pending: 0,
      learning: 0,
      needsReview: 0,
      notStarted: 0,
    };
    for (const n of stageNodes) {
      const st = getNodeProgress(progressMap, n.id).status;
      if (st === 'mastered') counts.mastered += 1;
      else if (st === 'pending_verification') counts.pending += 1;
      else if (st === 'learning') counts.learning += 1;
      else if (st === 'needs_review') counts.needsReview += 1;
      else counts.notStarted += 1;
    }
    return {
      stage,
      totalNodes: stageNodes.length,
      masteredCount: counts.mastered,
      pendingCount: counts.pending,
      learningCount: counts.learning,
      needsReviewCount: counts.needsReview,
      notStartedCount: counts.notStarted,
    };
  });

  return {
    totalNodes: nodes.length,
    masteredNodes,
    learningNodes,
    pendingNodes,
    needsReviewNodes,
    notStartedNodes,
    weakNodes,
    missingPrerequisites,
    recentlyReviewed: recentlyReviewed.slice(0, 6),
    recommendations,
    stageSummaries,
    averageMasteryScore:
      assessedCount > 0 ? Math.round((assessedSum / assessedCount) * 10) / 10 : 0,
  };
}

/**
 * Evaluates readiness against the 4 core graduation criteria.
 */
export function evaluateGraduationReadiness(
  nodes: CurriculumNode[],
  progressMap: ProgressMap
): GraduationReadiness {
  const isMastered = (id: string) => getNodeProgress(progressMap, id).status === 'mastered';

  const pillars = [
    {
      id: 'lifecycle',
      title: '1. 独立解释完整网络请求生命周期',
      description: '从应用发包、DNS/Fake-IP 解析、OS 路由表与 TUN 截获，到物理网卡防环路出站全链路清晰无盲区。',
      requiredNodeIds: ['tcp-ip', 'tcp', 'ip-routing', 'dns-basics', 'tun-device', 'fake-ip'],
    },
    {
      id: 'mihomo-arch',
      title: '2. 掌握 Mihomo 内核架构与分流机制',
      description: '精通 Mixed/TUN 入站、域名恢复、Tunnel 调度、规则瀑布流、GEOIP no-resolve 与策略组协作。',
      requiredNodeIds: [
        'mihomo-inbound',
        'tun-inbound',
        'tunnel-core',
        'domain-recovery',
        'rule-matching',
        'geoip-no-resolve',
        'proxy-groups',
      ],
    },
    {
      id: 'source-code',
      title: '3. 具备阅读和修改 Mihomo Go 源码的能力',
      description: '掌握代理加密协议、Go 并发模型与核心源码模块，能定位并修改真实内核行为。',
      requiredNodeIds: ['anti-loop', 'proxy-adapter', 'ss-trojan-vless', 'go-concurrency', 'mihomo-source-walk'],
    },
    {
      id: 'kernel-dev',
      title: '4. 独立开发简化代理内核（毕业实战）',
      description: '从零设计并实现包含入站协议嗅探、规则分流、防环路拨号与双向 Relay 的简化代理内核。',
      requiredNodeIds: ['mini-proxy-core'],
    },
  ].map((p) => {
    const masteredCount = p.requiredNodeIds.filter(isMastered).length;
    return {
      ...p,
      masteredCount,
      ready: masteredCount === p.requiredNodeIds.length,
    };
  });

  const masteredNodeCount = nodes.filter((n) => isMastered(n.id)).length;
  return {
    overallReady: masteredNodeCount === nodes.length && pillars.every((p) => p.ready),
    masteredNodeCount,
    totalNodeCount: nodes.length,
    pillars,
  };
}
