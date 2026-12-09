import type { KnowledgeTopicId } from '../knowledge/networkKnowledge';

export type MasteryStatus =
  | 'not_started'
  | 'learning'
  | 'pending_verification'
  | 'mastered'
  | 'needs_review';

export type MasteryLevel =
  | 'unassessed'
  | 'initial'
  | 'deep'
  | 'proficient'
  | 'complete';

export type DimensionKey =
  | 'concept'
  | 'principle'
  | 'mechanism'
  | 'connections'
  | 'application'
  | 'expression';

export type MasteryDimensions = Record<DimensionKey, number>; // 0..4 per dimension

export const DIMENSION_META: Array<{
  key: DimensionKey;
  label: string;
  question: string;
}> = [
  { key: 'concept', label: '概念理解', question: '能否准确解释基本概念？' },
  { key: 'principle', label: '原理理解', question: '能否解释为什么这样设计？' },
  { key: 'mechanism', label: '工作机制', question: '能否完整描述实际运行过程？' },
  { key: 'connections', label: '技术联系', question: '能否说明与其他知识点的关系？' },
  { key: 'application', label: '实际应用', question: '能否结合实际场景分析问题？' },
  { key: 'expression', label: '独立表达', question: '能否不依赖教材完整讲清楚？' },
];

export const MASTERY_STATUS_META: Record<
  MasteryStatus,
  { label: string; shortLabel: string; description: string }
> = {
  not_started: {
    label: '未开始',
    shortLabel: '未开始',
    description: '尚未学习该知识点',
  },
  learning: {
    label: '学习中',
    shortLabel: '学习中',
    description: '正在阅读、做笔记或实操，尚未证明理解',
  },
  pending_verification: {
    label: '待验证',
    shortLabel: '待验证',
    description: '已完成初步学习，等待通过独立考核验证理解',
  },
  mastered: {
    label: '已掌握',
    shortLabel: '已掌握',
    description: '已能独立解释原理并通过多维度考核',
  },
  needs_review: {
    label: '需要复习',
    shortLabel: '需复习',
    description: '先前掌握或评估中暴露理解不牢固，需回到薄弱点强化',
  },
};

export const MASTERY_LEVEL_META: Record<
  MasteryLevel,
  { label: string; criteria: string; minAverage: number }
> = {
  unassessed: {
    label: '未评估',
    criteria: '尚未完成独立表达与原理考核',
    minAverage: 0,
  },
  initial: {
    label: '初步理解',
    criteria: '能够解释基本概念，但对底层机制仍不熟悉',
    minAverage: 1,
  },
  deep: {
    label: '深入理解',
    criteria: '能够解释工作流程、关键机制和技术联系',
    minAverage: 2.2,
  },
  proficient: {
    label: '熟练掌握',
    criteria: '能够独立分析问题、完成实验、阅读相关源码',
    minAverage: 3.1,
  },
  complete: {
    label: '完全掌握',
    criteria: '能够独立讲解、验证、比较、排查问题并应用于实际开发',
    minAverage: 3.7,
  },
};

export interface CurriculumStage {
  id: number;
  title: string;
  subtitle: string;
  graduationPillar: string;
}

export interface TechnicalDocLink {
  title: string;
  source: string;
  url: string;
  whyRead: string;
}

export interface CurriculumNode {
  id: string;
  stageId: number;
  title: string;
  shortTitle: string;
  prerequisites: string[];
  /** Graph visual layout hints (column 0..5, row 0..8) */
  graphCol: number;
  graphRow: number;
  /** Step 1: Learning Goals */
  learningGoals: string[];
  /** Step 3: Concept Model */
  conceptSummary: string;
  analogy: string;
  /** Step 4: Technical Mechanism */
  mechanismSteps: string[];
  sourceCodeModule?: string;
  sourceCodeSnippet?: string;
  /** Step 5: Real Authoritative Docs */
  docs: TechnicalDocLink[];
  /** Step 6: Engineering Case Analysis */
  caseTitle: string;
  caseScenario: string;
  caseResolution: string;
  /** Optional link to the interactive Dual-NIC / Clash Lab */
  interactiveLab?: {
    mode: 'dual-nic' | 'clash';
    guidedLabId?: string;
    knowledgeTopicId?: KnowledgeTopicId;
    label: string;
  };
  /** Step 7: Probing Socratic Verification Questions */
  probingQuestions: string[];
  /** Step 8: Common Flawed Mental Models & Supplementary Clarifications */
  commonMisconceptions: Array<{ misconception: string; correction: string }>;
  /** Step 9: Comprehensive Mastery Defense Prompt */
  assessmentTask: string;
  diagramOrTracePrompt: string;
}

export interface MentorMessage {
  role: 'mentor' | 'learner';
  content: string;
  misconceptions?: string[];
  missingPrerequisiteIds?: string[];
  followUpQuestion?: string;
  timestamp: string;
}

export interface AssessmentOutcome {
  passed: boolean;
  dimensions: MasteryDimensions;
  masteryLevel: MasteryLevel;
  strengths: string[];
  flawedMentalModels: string[];
  weakPrerequisiteIds: string[];
  reorganizedExplanation: string;
  nextChallengeQuestion: string;
  evaluatedAt: string;
}

export interface NodeProgressRecord {
  nodeId: string;
  /** Mastery status (strictly distinct from reading/notes/lab completion!) */
  status: MasteryStatus;
  masteryLevel: MasteryLevel;
  dimensions: MasteryDimensions;
  /** Distinct learning activity states - never equated with mastery */
  readingCompleted: boolean;
  notesCompleted: boolean;
  labCompleted: boolean;
  studyNotes: string;
  activeStep: number; // 1..10
  verificationCount: number;
  lastReviewedAt: string | null;
  lastAssessment: AssessmentOutcome | null;
  updatedAt: string;
}

export type ProgressMap = Record<string, NodeProgressRecord>;

export interface RecommendationItem {
  node: CurriculumNode;
  reason: string;
  priority: 'remediate_prereq' | 'review_weak' | 'verify_pending' | 'continue_learning' | 'ready_next';
  blockingForTitles?: string[];
}

export interface StageMasterySummary {
  stage: CurriculumStage;
  totalNodes: number;
  masteredCount: number;
  pendingCount: number;
  learningCount: number;
  needsReviewCount: number;
  notStartedCount: number;
}

export interface DashboardSummary {
  totalNodes: number;
  masteredNodes: CurriculumNode[];
  learningNodes: CurriculumNode[];
  pendingNodes: CurriculumNode[];
  needsReviewNodes: CurriculumNode[];
  notStartedNodes: CurriculumNode[];
  weakNodes: Array<{
    node: CurriculumNode;
    reason: string;
    weakestDimension: string;
  }>;
  missingPrerequisites: Array<{
    prereq: CurriculumNode;
    requiredBy: CurriculumNode[];
  }>;
  recentlyReviewed: Array<{
    node: CurriculumNode;
    record: NodeProgressRecord;
  }>;
  recommendations: RecommendationItem[];
  stageSummaries: StageMasterySummary[];
  averageMasteryScore: number; // 0..4 across assessed nodes
}

export interface GraduationReadiness {
  overallReady: boolean;
  masteredNodeCount: number;
  totalNodeCount: number;
  pillars: Array<{
    id: string;
    title: string;
    description: string;
    requiredNodeIds: string[];
    masteredCount: number;
    ready: boolean;
  }>;
}
