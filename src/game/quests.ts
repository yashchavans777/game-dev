export type QuestMetric =
  | 'ordersServed'
  | 'officePcOpened'
  | 'inventoryBought'
  | 'cafeStaffHired'
  | 'desksUnlocked'
  | 'officeWorkersHired'
  | 'daysCompleted'
  | 'cashEarned'
  | 'levelReached';

export interface QuestDefinition {
  id: string;
  stepNumber: number;
  textBefore: string;
  highlight: string;
  textAfter?: string;
  target: number;
  rewardCash: number;
  rewardXp: number;
  metric: QuestMetric;
}

export interface QuestHudState {
  stepNumber: number;
  totalSteps: number;
  textBefore: string;
  highlight: string;
  textAfter: string;
  progress: number;
  target: number;
  rewardCash: number;
  rewardXp: number;
  justCompleted?: boolean;
}

export interface QuestProgressMetrics {
  ordersServed: number;
  officePcOpened: number;
  inventoryBought: number;
  cafeStaffHired: number;
  desksUnlocked: number;
  officeWorkersHired: number;
  daysCompleted: number;
  cashEarned: number;
  levelReached: number;
}

export interface PersistedQuestData {
  currentStepIndex: number;
  officePcOpened: number;
  inventoryBought: number;
  daysCompleted: number;
}

export const QUEST_LIST: readonly QuestDefinition[] = [
  {
    id: 'q01-first-order',
    stepNumber: 1,
    textBefore: 'Serve 1',
    highlight: 'Customer',
    target: 1,
    rewardCash: 25,
    rewardXp: 20,
    metric: 'ordersServed',
  },
  {
    id: 'q02-serve-3',
    stepNumber: 2,
    textBefore: 'Serve 3',
    highlight: 'Customers',
    target: 3,
    rewardCash: 40,
    rewardXp: 30,
    metric: 'ordersServed',
  },
  {
    id: 'q03-open-pc',
    stepNumber: 3,
    textBefore: 'Open the',
    highlight: 'Office PC',
    target: 1,
    rewardCash: 30,
    rewardXp: 25,
    metric: 'officePcOpened',
  },
  {
    id: 'q04-buy-supplies',
    stepNumber: 4,
    textBefore: 'Buy',
    highlight: 'Supplies',
    textAfter: 'in Office PC',
    target: 1,
    rewardCash: 45,
    rewardXp: 35,
    metric: 'inventoryBought',
  },
  {
    id: 'q05-earn-100',
    stepNumber: 5,
    textBefore: 'Earn',
    highlight: '$100',
    textAfter: 'Total Cash',
    target: 100,
    rewardCash: 50,
    rewardXp: 40,
    metric: 'cashEarned',
  },
  {
    id: 'q06-complete-day-1',
    stepNumber: 6,
    textBefore: 'Complete',
    highlight: 'Day 1',
    target: 1,
    rewardCash: 75,
    rewardXp: 50,
    metric: 'daysCompleted',
  },
  {
    id: 'q07-serve-10',
    stepNumber: 7,
    textBefore: 'Serve 10',
    highlight: 'Customers',
    target: 10,
    rewardCash: 80,
    rewardXp: 60,
    metric: 'ordersServed',
  },
  {
    id: 'q08-hire-staff-1',
    stepNumber: 8,
    textBefore: 'Hire 1',
    highlight: 'Café Staff',
    target: 1,
    rewardCash: 100,
    rewardXp: 75,
    metric: 'cafeStaffHired',
  },
  {
    id: 'q09-level-2',
    stepNumber: 9,
    textBefore: 'Reach',
    highlight: 'Level 2',
    target: 2,
    rewardCash: 90,
    rewardXp: 60,
    metric: 'levelReached',
  },
  {
    id: 'q10-unlock-desk-1',
    stepNumber: 10,
    textBefore: 'Unlock 1',
    highlight: 'Upstairs Desk',
    target: 1,
    rewardCash: 120,
    rewardXp: 80,
    metric: 'desksUnlocked',
  },
  {
    id: 'q11-hire-worker-1',
    stepNumber: 11,
    textBefore: 'Hire 1',
    highlight: 'Office Worker',
    target: 1,
    rewardCash: 150,
    rewardXp: 100,
    metric: 'officeWorkersHired',
  },
  {
    id: 'q12-serve-20',
    stepNumber: 12,
    textBefore: 'Serve 20',
    highlight: 'Customers',
    target: 20,
    rewardCash: 130,
    rewardXp: 90,
    metric: 'ordersServed',
  },
  {
    id: 'q13-earn-500',
    stepNumber: 13,
    textBefore: 'Earn',
    highlight: '$500',
    textAfter: 'Total Cash',
    target: 500,
    rewardCash: 160,
    rewardXp: 110,
    metric: 'cashEarned',
  },
  {
    id: 'q14-hire-staff-2',
    stepNumber: 14,
    textBefore: 'Hire 2',
    highlight: 'Café Staff',
    target: 2,
    rewardCash: 180,
    rewardXp: 120,
    metric: 'cafeStaffHired',
  },
  {
    id: 'q15-unlock-desk-2',
    stepNumber: 15,
    textBefore: 'Unlock 2',
    highlight: 'Upstairs Desks',
    target: 2,
    rewardCash: 200,
    rewardXp: 135,
    metric: 'desksUnlocked',
  },
  {
    id: 'q16-hire-worker-2',
    stepNumber: 16,
    textBefore: 'Hire 2',
    highlight: 'Office Workers',
    target: 2,
    rewardCash: 230,
    rewardXp: 150,
    metric: 'officeWorkersHired',
  },
  {
    id: 'q17-complete-day-3',
    stepNumber: 17,
    textBefore: 'Complete',
    highlight: '3 Days',
    target: 3,
    rewardCash: 250,
    rewardXp: 160,
    metric: 'daysCompleted',
  },
  {
    id: 'q18-serve-35',
    stepNumber: 18,
    textBefore: 'Serve 35',
    highlight: 'Customers',
    target: 35,
    rewardCash: 280,
    rewardXp: 180,
    metric: 'ordersServed',
  },
  {
    id: 'q19-earn-1500',
    stepNumber: 19,
    textBefore: 'Earn',
    highlight: '$1,500',
    textAfter: 'Total Cash',
    target: 1500,
    rewardCash: 340,
    rewardXp: 210,
    metric: 'cashEarned',
  },
  {
    id: 'q20-serve-50',
    stepNumber: 20,
    textBefore: 'Serve 50',
    highlight: 'Customers',
    target: 50,
    rewardCash: 400,
    rewardXp: 240,
    metric: 'ordersServed',
  },
  {
    id: 'q21-complete-day-5',
    stepNumber: 21,
    textBefore: 'Complete',
    highlight: '5 Days',
    target: 5,
    rewardCash: 460,
    rewardXp: 270,
    metric: 'daysCompleted',
  },
  {
    id: 'q22-earn-3000',
    stepNumber: 22,
    textBefore: 'Earn',
    highlight: '$3,000',
    textAfter: 'Total Cash',
    target: 3000,
    rewardCash: 550,
    rewardXp: 320,
    metric: 'cashEarned',
  },
  {
    id: 'q23-serve-80',
    stepNumber: 23,
    textBefore: 'Serve 80',
    highlight: 'Customers',
    target: 80,
    rewardCash: 680,
    rewardXp: 380,
    metric: 'ordersServed',
  },
  {
    id: 'q24-level-5',
    stepNumber: 24,
    textBefore: 'Reach',
    highlight: 'Level 5',
    target: 5,
    rewardCash: 800,
    rewardXp: 450,
    metric: 'levelReached',
  },
  {
    id: 'q25-earn-6000',
    stepNumber: 25,
    textBefore: 'Earn',
    highlight: '$6,000',
    textAfter: 'Total Cash',
    target: 6000,
    rewardCash: 1000,
    rewardXp: 600,
    metric: 'cashEarned',
  },
] as const;

export function getQuestHudState(
  currentStepIndex: number,
  metrics: QuestProgressMetrics,
  justCompleted = false,
): QuestHudState | null {
  if (currentStepIndex < 0 || currentStepIndex >= QUEST_LIST.length) {
    return null;
  }
  const quest = QUEST_LIST[currentStepIndex];
  const rawProgress = metrics[quest.metric];
  const progress = Math.max(0, Math.min(quest.target, Math.floor(rawProgress)));
  return {
    stepNumber: quest.stepNumber,
    totalSteps: QUEST_LIST.length,
    textBefore: quest.textBefore,
    highlight: quest.highlight,
    textAfter: quest.textAfter ?? '',
    progress,
    target: quest.target,
    rewardCash: quest.rewardCash,
    rewardXp: quest.rewardXp,
    justCompleted,
  };
}
