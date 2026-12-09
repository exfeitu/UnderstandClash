import test from 'node:test';
import assert from 'node:assert/strict';
import { CURRICULUM_NODES, CURRICULUM_STAGES } from './curriculumData';
import {
  applyActivityUpdate,
  applyAssessmentResult,
  computeDashboardSummary,
  computeMasteryLevel,
  createInitialNodeProgress,
  evaluateGraduationReadiness,
  getUnmetPrerequisites,
  markNeedsReview,
  validateDependencyGraph,
} from './masteryEngine';
import type { ProgressMap } from './types';

test('Curriculum has all 9 stages and a valid acyclic dependency graph', () => {
  assert.equal(CURRICULUM_STAGES.length, 9);
  for (let i = 1; i <= 9; i++) {
    assert.ok(
      CURRICULUM_NODES.some((n) => n.stageId === i),
      `Stage ${i} must have at least one knowledge node`
    );
  }
  const validation = validateDependencyGraph(CURRICULUM_NODES);
  assert.equal(validation.valid, true, validation.errors.join('\n'));
});

test('Core dependency chains match required architecture paths', () => {
  const map = new Map(CURRICULUM_NODES.map((n) => [n.id, n]));

  // TCP/IP -> TCP -> SOCKS5 -> Mihomo Inbound -> Tunnel -> Proxy Adapter
  assert.ok(map.get('tcp')!.prerequisites.includes('tcp-ip'));
  assert.ok(map.get('socks5')!.prerequisites.includes('tcp'));
  assert.ok(map.get('mihomo-inbound')!.prerequisites.includes('socks5'));
  assert.ok(map.get('tunnel-core')!.prerequisites.includes('mihomo-inbound'));
  assert.ok(map.get('proxy-adapter')!.prerequisites.includes('tunnel-core'));

  // TCP/IP -> IP Routing -> TUN -> TUN Inbound
  assert.ok(map.get('ip-routing')!.prerequisites.includes('tcp-ip'));
  assert.ok(map.get('tun-device')!.prerequisites.includes('ip-routing'));
  assert.ok(map.get('tun-inbound')!.prerequisites.includes('tun-device'));

  // TCP/IP -> DNS -> Redir-Host vs Fake-IP -> Fake-IP -> Domain Recovery -> Rule Matching
  assert.ok(map.get('dns-basics')!.prerequisites.includes('tcp-ip'));
  assert.ok(map.get('redir-host-vs-fakeip')!.prerequisites.includes('dns-basics'));
  assert.ok(map.get('fake-ip')!.prerequisites.includes('redir-host-vs-fakeip'));
  assert.ok(map.get('domain-recovery')!.prerequisites.includes('fake-ip'));
  assert.ok(map.get('rule-matching')!.prerequisites.includes('domain-recovery'));
});

test('Mastery principle: reading, notes, and lab completion NEVER auto-upgrade a node to mastered', () => {
  let rec = createInitialNodeProgress('fake-ip');
  assert.equal(rec.status, 'not_started');

  rec = applyActivityUpdate(rec, { readingCompleted: true });
  assert.equal(rec.status, 'learning');

  rec = applyActivityUpdate(rec, {
    readingCompleted: true,
    notesCompleted: true,
    labCompleted: true,
    studyNotes: '详细笔记',
    activeStep: 9,
  });
  // Must stop at pending_verification, never mastered!
  assert.equal(rec.status, 'pending_verification');
  assert.equal(rec.masteryLevel, 'unassessed');
});

test('Strict mastery gate: passing 6-dimension assessment upgrades to mastered; failing re-test moves to needs_review', () => {
  let rec = createInitialNodeProgress('fake-ip');
  rec = applyActivityUpdate(rec, { readingCompleted: true, notesCompleted: true });

  // Weak assessment (shallow answers) must NOT grant mastery even if passed flag were true
  const shallow = applyAssessmentResult(rec, {
    passed: true,
    dimensions: {
      concept: 2,
      principle: 1,
      mechanism: 1,
      connections: 1,
      application: 1,
      expression: 1,
    },
    strengths: ['基本知道 Fake-IP 是假 IP'],
    flawedMentalModels: ['未讲清域名恢复与 DstIP 清空'],
    weakPrerequisiteIds: ['dns-basics'],
    reorganizedExplanation: '换个角度重新讲解...',
    nextChallengeQuestion: '如果映射失效怎么办？',
  });
  assert.notEqual(shallow.status, 'mastered');
  assert.equal(shallow.masteryLevel, 'initial');
  assert.equal(shallow.activeStep, 8); // routed to supplementary study

  // Strong 6-dimension assessment grants mastered + proficient
  const passed = applyAssessmentResult(shallow, {
    passed: true,
    dimensions: {
      concept: 4,
      principle: 3.5,
      mechanism: 3.5,
      connections: 3,
      application: 3,
      expression: 3.5,
    },
    strengths: ['完整覆盖七连问与抓包验证'],
    flawedMentalModels: [],
    weakPrerequisiteIds: [],
    reorganizedExplanation: '',
    nextChallengeQuestion: '尝试阅读 pool.go LRU 淘汰源码',
  });
  assert.equal(passed.status, 'mastered');
  assert.equal(passed.masteryLevel, 'proficient');
  assert.equal(passed.activeStep, 10);

  // Subsequent failed re-test transitions mastered -> needs_review
  const regressed = applyAssessmentResult(passed, {
    passed: false,
    dimensions: {
      concept: 3,
      principle: 2,
      mechanism: 1,
      connections: 2,
      application: 2,
      expression: 1,
    },
    strengths: [],
    flawedMentalModels: ['忘记映射失效的后果'],
    weakPrerequisiteIds: ['dns-basics'],
    reorganizedExplanation: '重讲 LRU 淘汰',
    nextChallengeQuestion: '再解释一次',
  });
  assert.equal(regressed.status, 'needs_review');

  // Explicit review flag also works
  const flagged = markNeedsReview(passed);
  assert.equal(flagged.status, 'needs_review');
});

test('Dependency-driven dashboard recommends missing prerequisites before advanced nodes', () => {
  const progress: ProgressMap = {};
  // Learner jumps ahead to fake-ip without mastering prerequisites
  progress['fake-ip'] = applyActivityUpdate(createInitialNodeProgress('fake-ip'), {
    readingCompleted: true,
  });

  const unmet = getUnmetPrerequisites('fake-ip', CURRICULUM_NODES, progress);
  assert.ok(unmet.direct.some((n) => n.id === 'redir-host-vs-fakeip'));
  assert.ok(unmet.transitive.some((n) => n.id === 'tcp-ip'));

  const summary = computeDashboardSummary(CURRICULUM_STAGES, CURRICULUM_NODES, progress);
  assert.equal(summary.masteredNodes.length, 0);
  assert.equal(summary.learningNodes.length, 1);
  assert.ok(summary.missingPrerequisites.length >= 1);
  // Top recommendation should point to root foundation tcp-ip since no prereqs are mastered yet
  assert.equal(summary.recommendations[0].node.id, 'tcp-ip');
});

test('computeMasteryLevel and evaluateGraduationReadiness behave accurately', () => {
  assert.equal(
    computeMasteryLevel({
      concept: 4,
      principle: 4,
      mechanism: 4,
      connections: 3.5,
      application: 4,
      expression: 4,
    }),
    'complete'
  );

  const emptyGrad = evaluateGraduationReadiness(CURRICULUM_NODES, {});
  assert.equal(emptyGrad.overallReady, false);
  assert.equal(emptyGrad.pillars.length, 4);
  assert.equal(emptyGrad.masteredNodeCount, 0);
});
