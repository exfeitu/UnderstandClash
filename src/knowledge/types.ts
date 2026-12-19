import type {
  ClashConfig,
  ClashNodeId,
  ClashScenarioId,
  DualNicConfig,
  DualNicNodeId,
  DualNicScenarioId,
  LabMode,
} from '../simulation/types';

export type KnowledgeTopicId =
  | DualNicNodeId
  | ClashNodeId
  | 'lpm-principle'
  | 'eth-gateway-danger'
  | 'static-route-cmd'
  | 'ics-isolation'
  | 'wifi-failover'
  | 'system-proxy-vs-tun'
  | 'fakeip-principle'
  | 'geoip-no-resolve-trap'
  | 'allow-lan-principle'
  | 'anti-loop-principle'
  | 'tun-split-route';

export interface GuidedExperiment {
  id: string;
  mode: LabMode;
  shortTitle: string;
  question: string;
  summary: string;
  dualConfig?: DualNicConfig;
  dualScenario?: DualNicScenarioId;
  clashConfig?: ClashConfig;
  clashScenario?: ClashScenarioId;
  focusTopicId?: KnowledgeTopicId;
}

export interface KnowledgeArticle {
  id: KnowledgeTopicId;
  title: string;
  category: string;
  layerTag: string;
  analogyTitle: string;
  analogy: string;
  howItWorks: string[];
  codeLabel?: string;
  codeSnippet?: string;
  pitfalls: Array<{ myth: string; truth: string }>;
  relatedTopics: KnowledgeTopicId[];
  demoExperimentId?: string;
}
