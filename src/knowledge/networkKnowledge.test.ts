import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_GUIDED_LABS,
  KNOWLEDGE_BASE,
  explainRouteEntry,
  type KnowledgeTopicId,
} from './networkKnowledge';
import { buildDualNicRouteTable } from '../simulation/dualNicEngine';
import { buildClashRouteTable } from '../simulation/clashEngine';
import { SOURCE_CODE_DEEP_DIVES } from './clashSourceCode';

const ALL_DUAL_NODES: KnowledgeTopicId[] = [
  'app',
  'route-engine',
  'nic-wifi',
  'nic-eth',
  'internet',
  'switch',
  'nas',
  'router',
  'subnet',
];

const ALL_CLASH_NODES: KnowledgeTopicId[] = [
  'chrome',
  'game',
  'lan-device',
  'os-stack',
  'tun-nic',
  'clash-inbound',
  'clash-dns',
  'clash-rules',
  'upstream-dns',
  'phys-nic',
  'proxy-server',
  'direct-target',
];

test('Every Mode 1 and Mode 2 topology node has a complete beginner knowledge article', () => {
  for (const id of [...ALL_DUAL_NODES, ...ALL_CLASH_NODES]) {
    const article = KNOWLEDGE_BASE[id];
    assert.ok(article, `Missing knowledge article for node ${id}`);
    assert.ok(article.title.length > 0);
    assert.ok(article.analogy.length > 20);
    assert.ok(article.howItWorks.length >= 2);
    assert.ok(article.pitfalls.length >= 1);
  }
});

test('Every guided lab references a valid focusTopicId and valid config/scenario', () => {
  assert.ok(ALL_GUIDED_LABS.length >= 8);
  for (const lab of ALL_GUIDED_LABS) {
    assert.ok(lab.shortTitle.length > 0);
    assert.ok(lab.question.length > 0);
    if (lab.focusTopicId) {
      assert.ok(KNOWLEDGE_BASE[lab.focusTopicId], `Invalid focusTopicId ${lab.focusTopicId}`);
    }
    if (lab.mode === 'dual-nic') {
      assert.ok(lab.dualConfig && lab.dualScenario);
    } else {
      assert.ok(lab.clashConfig && lab.clashScenario);
    }
  }
});

const REQUIRED_SOURCE_TOPICS: KnowledgeTopicId[] = [
  'route-engine',
  'lpm-principle',
  'ics-isolation',
  'clash-inbound',
  'tun-nic',
  'tun-split-route',
  'clash-dns',
  'fakeip-principle',
  'clash-rules',
  'geoip-no-resolve-trap',
  'anti-loop-principle',
  'phys-nic',
  'allow-lan-principle',
  'system-proxy-vs-tun',
];

test('explainRouteEntry returns beginner-friendly explanations for TUN /1, dangerous /0, static /24, and on-link routes', () => {
  const dualRoutes = buildDualNicRouteTable({
    wifiEnabled: true,
    ethGatewayEnabled: true,
    staticRouteEnabled: true,
    icsEnabled: false,
  });
  for (const r of dualRoutes) {
    const exp = explainRouteEntry(r);
    assert.ok(exp.title.length > 0);
    assert.ok(exp.analogy.length > 10);
  }

  const tunRoutes = buildClashRouteTable({
    inboundMode: 'tun',
    dnsMode: 'fake_ip',
    geoipBeforeDomain: false,
    geoipNoResolve: true,
    allowLan: false,
  });
  const splitLow = tunRoutes.find((r) => r.prefixLength === 1)!;
  assert.equal(explainRouteEntry(splitLow).id, 'tun-split-route');
});

test('SOURCE_CODE_DEEP_DIVES provides annotated Go/kernel source principles for all core Clash and routing topics', () => {
  for (const topicId of REQUIRED_SOURCE_TOPICS) {
    const dive = SOURCE_CODE_DEEP_DIVES[topicId];
    assert.ok(dive, `Missing source code deep dive for ${topicId}`);
    assert.ok(dive.modulePath.length > 0);
    assert.ok(dive.callChain.length >= 2);
    assert.ok(dive.code.length > 50);
    assert.ok(dive.keyTakeaways.length >= 2);
  }
});
