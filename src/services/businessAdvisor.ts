import type { BusinessInsight, CafeHudSnapshot } from '../game/types.ts';

/**
 * Service boundary for future Generative AI integrations (menu naming,
 * pricing optimization, social campaign copy, or dynamic guest feedback).
 * Uses deterministic offline fallbacks so Phase 1 runs with zero API keys.
 */
export interface BusinessAdvisorService {
  getInsight(snapshot: CafeHudSnapshot): Promise<BusinessInsight>;
}

export class DeterministicBusinessAdvisor implements BusinessAdvisorService {
  public async getInsight(snapshot: CafeHudSnapshot): Promise<BusinessInsight> {
    if (snapshot.lowStockKeys.length > 0) {
      return {
        headline: 'Restock Alert',
        tip: `Low on ${snapshot.lowStockKeys.join(', ')}. Order refills in Inventory to keep the espresso bar flowing.`,
        source: 'fallback',
      };
    }

    if (snapshot.dirtyTables >= 2) {
      return {
        headline: 'Floor Hygiene Slipping',
        tip: 'Dirty tables reduce popularity and tips. Wipe them with [E] or hire a Floor Cleaner.',
        source: 'fallback',
      };
    }

    if (snapshot.officeWorkers.length === 0 && snapshot.cash >= 160) {
      return {
        headline: 'Growth Desk Available',
        tip: 'Hire a Growth Analyst (MBA) in Office Staffing to boost popularity and your profit multiplier.',
        source: 'fallback',
      };
    }

    if (snapshot.inventory.coffeeMachines < 2 && snapshot.cash >= 190) {
      return {
        headline: 'Scale Espresso Output',
        tip: 'Add a second Espresso Machine in Inventory to speed up brew times during peak waves.',
        source: 'fallback',
      };
    }

    return {
      headline: `${snapshot.cafeName} Running Smoothly`,
      tip: `Profit multiplier is ${snapshot.profitMultiplier.toFixed(2)}x with ${snapshot.popularity} popularity. Keep seats turning fast!`,
      source: 'fallback',
    };
  }
}

export function createBusinessAdvisor(): BusinessAdvisorService {
  return new DeterministicBusinessAdvisor();
}
