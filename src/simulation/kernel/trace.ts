import type {
  KernelCrossingModeId,
  KernelNodeId,
  SkBuffMetadata,
  KernelCrossingStep,
  KernelCrossingPlan,
} from './types';

export function createTrace(mode: KernelCrossingModeId) {
  const plan: KernelCrossingPlan = {
    mode,
    modeTitle: '',
    trajectoryShapeLabel: '',
    summary: '',
    verdictTone: 'sky',
    verdictTitle: '',
    verdictDetail: '',
    hasRoutingLoop: false,
    mtuWarning: false,
    totalDataCrossings: 0,
    totalControlCrossings: 0,
    steps: [],
    fakeIpLedger: null,
    routeTable: [],
    activeNodes: [],
  };
  const nodes = new Set<KernelNodeId>();

  const pushStep = (
    step: Omit<KernelCrossingStep, 'skBuff'> & {
      skBuff: Omit<SkBuffMetadata, 'crossingsSoFar'>;
    }
  ) => {
    if (step.crossesBoundary) {
      if (step.plane === 'control') plan.totalControlCrossings += 1;
      else plan.totalDataCrossings += 1;
    }
    nodes.add(step.from);
    nodes.add(step.to);
    plan.steps.push({
      ...step,
      skBuff: {
        ...step.skBuff,
        crossingsSoFar: step.plane === 'control' ? plan.totalControlCrossings : plan.totalDataCrossings,
      },
    });
  };

  function finish() {
    plan.activeNodes = Array.from(nodes);
    return plan;
  }

  return { plan, pushStep, finish };
}
