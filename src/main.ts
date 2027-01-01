import './style.css';
import { soundManager } from './game/audio.ts';
import { ProfileCloudManager } from './game/authCloud.ts';
import { CafeEngine } from './game/cafeEngine.ts';
import { CafeStore } from './game/store.ts';
import { createBusinessAdvisor } from './services/businessAdvisor.ts';
import { getMonetizationService } from './services/monetization.ts';
import { DaySummaryOverlay } from './ui/daySummaryOverlay.ts';
import { CashRegisterModal } from './ui/cashRegisterModal.ts';
import { CafeHud } from './ui/hud.ts';
import { OfficePcModal } from './ui/officePcModal.ts';
import { ProfileModal } from './ui/profileModal.ts';
import { StartOverlay } from './ui/startOverlay.ts';

function bootstrap(): void {
  const app = document.querySelector<HTMLDivElement>('#app');
  if (!app) {
    throw new Error('Root element #app not found.');
  }

  app.innerHTML = '';

  const viewport = document.createElement('div');
  viewport.id = 'game-viewport';
  app.appendChild(viewport);

  const profiles = new ProfileCloudManager();
  const store = new CafeStore(profiles);
  const advisor = createBusinessAdvisor();
  const monetization = getMonetizationService();

  let engine: CafeEngine | null = null;
  let hud: CafeHud | null = null;
  let pcModal: OfficePcModal | null = null;
  let registerModal: CashRegisterModal | null = null;
  let startOverlay: StartOverlay | null = null;
  let daySummaryOverlay: DaySummaryOverlay | null = null;
  let profileModal: ProfileModal | null = null;

  const unlockAudio = (): void => {
    soundManager.unlock();
    window.removeEventListener('pointerdown', unlockAudio);
    window.removeEventListener('keydown', unlockAudio);
  };
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });

  const refreshInsight = (): void => {
    void advisor.getInsight(store.getHudSnapshot()).then((insight) => {
      pcModal?.setInsight(insight);
    });
  };

  const openOfficePc = (): void => {
    if (store.phase !== 'playing' || store.daySummary || !pcModal) return;
    if (registerModal?.isOpen() || profileModal?.isOpen()) return;
    pcModal.open(store.getOfficePcData());
    engine?.setModalOpen(true);
    store.recordOfficePcOpened();
    refreshInsight();
  };

  const closeOfficePc = (): void => {
    pcModal?.close();
    if (!registerModal?.isOpen() && !profileModal?.isOpen()) {
      engine?.setModalOpen(false);
    }
  };

  const openCashRegister = (checkoutId: string): void => {
    if (store.phase !== 'playing' || store.daySummary || !registerModal) return;
    if (store.checkoutMode !== 'register' || pcModal?.isOpen() || profileModal?.isOpen()) return;
    const snap = store.getHudSnapshot();
    const checkout = snap.frontCheckout;
    if (!checkout) return;
    if (checkoutId && checkout.id !== checkoutId) return;
    registerModal.open(checkout, snap.pendingCheckoutsCount);
    engine?.setModalOpen(true);
  };

  const closeCashRegister = (): void => {
    if (!registerModal?.isOpen()) return;
    registerModal.close();
    if (!pcModal?.isOpen() && !profileModal?.isOpen()) {
      engine?.setModalOpen(false);
    }
  };

  const openProfileModal = (): void => {
    if (!profileModal || profileModal.isOpen()) return;
    if (pcModal?.isOpen() || registerModal?.isOpen()) return;
    if (store.daySummary) return;
    profileModal.open();
    if (store.phase === 'playing') {
      engine?.setModalOpen(true);
    }
  };

  const closeProfileModal = (): void => {
    if (!profileModal?.isOpen()) return;
    profileModal.close();
    if (store.phase === 'playing' && !pcModal?.isOpen() && !registerModal?.isOpen()) {
      engine?.setModalOpen(false);
    }
  };

  engine = new CafeEngine(viewport, store, {
    onOpenOfficePc: openOfficePc,
    onOpenCashRegister: openCashRegister,
  });

  monetization.setDefaultCallbacks({
    onPause: () => {
      engine?.setAdPaused(true);
    },
    onResume: () => {
      engine?.setAdPaused(false);
    },
    onMuteChange: (muted) => {
      soundManager.setAdMuted(muted);
    },
  });

  // Step 17: rewarded ad placements. Rewards are applied only when the ad
  // provider reports success === true; store methods re-validate caps/cooldowns.
  const handleCashBonus = async (): Promise<void> => {
    if (monetization.isAdInProgress() || !store.canClaimCashBonus()) return;
    const result = await monetization.showRewardedAd('cash_bonus');
    if (result.success === true) {
      store.grantCashBonus();
    }
  };

  const handleSpeedBoost = async (): Promise<void> => {
    if (monetization.isAdInProgress() || !store.canClaimSpeedBoost()) return;
    const result = await monetization.showRewardedAd('speed_boost');
    if (result.success === true) {
      store.activateSpeedBoost();
    }
  };

  const handleDoubleDayProfit = async (): Promise<void> => {
    if (monetization.isAdInProgress()) return;
    const summary = store.daySummary;
    if (
      !summary ||
      store.dayProfitDoubled ||
      summary.profitDoubled ||
      summary.netProfit <= 0
    ) {
      return;
    }
    soundManager.playClick();
    daySummaryOverlay?.setRewardPending(true);
    try {
      const result = await monetization.showRewardedAd('double_day_profit');
      if (result.success === true) {
        store.claimDayProfitDouble();
      }
    } finally {
      daySummaryOverlay?.setRewardPending(false);
    }
  };

  const handleEmergencyRestock = async (): Promise<void> => {
    if (monetization.isAdInProgress() || !store.canClaimEmergencyRestock()) return;
    soundManager.playClick();
    pcModal?.setRewardPending(true);
    try {
      const result = await monetization.showRewardedAd('emergency_restock');
      if (result.success === true) {
        store.grantEmergencyRestockBox();
      }
    } finally {
      pcModal?.setRewardPending(false);
    }
  };

  hud = new CafeHud(app, {
    onToggleCamera: () => {
      store.toggleCameraMode();
    },
    onOpenOfficePc: openOfficePc,
    onToggleCheckoutMode: () => {
      store.toggleCheckoutMode();
    },
    onInteract: () => {
      engine?.triggerInteract();
    },
    onOpenProfile: openProfileModal,
    onClaimCashBonus: () => {
      void handleCashBonus();
    },
    onClaimSpeedBoost: () => {
      void handleSpeedBoost();
    },
    onEndDay: () => {
      closeOfficePc();
      closeCashRegister();
      closeProfileModal();
      store.endDayNow();
    },
  });

  daySummaryOverlay = new DaySummaryOverlay(
    app,
    () => {
      soundManager.playClick();
      store.startNextDay();
    },
    () => {
      void handleDoubleDayProfit();
    },
  );

  pcModal = new OfficePcModal(app, {
    onClose: closeOfficePc,
    onBuyInventory: (key) => {
      store.buyInventory(key);
      refreshInsight();
    },
    onUpgradeTray: () => {
      store.upgradeServingTray();
      refreshInsight();
    },
    onHireCafeStaff: (role) => {
      store.hireCafeStaff(role);
      refreshInsight();
    },
    onToggleCafeStaff: (role) => {
      store.toggleCafeStaffActive(role);
      refreshInsight();
    },
    onUnlockDesk: () => {
      store.unlockNextDesk();
      refreshInsight();
    },
    onHireOfficeWorker: (tier) => {
      store.hireOfficeWorker(tier);
      refreshInsight();
    },
    onDismissOfficeWorker: (workerId) => {
      store.dismissOfficeWorker(workerId);
      refreshInsight();
    },
    onClaimEmergencyRestock: () => {
      void handleEmergencyRestock();
    },
    onBuyOwnerUpgrade: (id) => {
      store.buyOwnerUpgrade(id);
      refreshInsight();
    },
  });

  registerModal = new CashRegisterModal(app, {
    onClose: closeCashRegister,
    onQuickPay: (checkoutId) => {
      store.quickCheckout(checkoutId);
    },
    onSubmitChange: (checkoutId, givenAmount) => store.submitRegisterChange(checkoutId, givenAmount),
  });

  profileModal = new ProfileModal(app, profiles, {
    onClose: closeProfileModal,
    onRequestSync: () => {
      void store.saveAndSync();
    },
  });

  startOverlay = new StartOverlay(
    app,
    store.cafeName,
    store.gender,
    store.hasSave(),
    {
      onLivePreviewChange: (cafeName, gender) => {
        if (store.phase !== 'start') return;
        engine?.refreshBranding(cafeName || 'Oak & Ember Café', gender);
      },
      onOpenProfile: openProfileModal,
      onStart: (cafeName, gender, resetProgress) => {
        soundManager.unlock();
        soundManager.playClick();
        store.startNewOrContinue(cafeName, gender, resetProgress);
        engine?.refreshBranding(store.cafeName, store.gender);
        startOverlay?.setVisible(false);
        hud?.update(store.getHudSnapshot());
      },
    },
  );

  const onEscape = (e: KeyboardEvent): void => {
    if (e.code !== 'Escape') return;
    if (monetization.isAdInProgress()) return;
    if (profileModal?.isOpen()) {
      soundManager.playClick();
      closeProfileModal();
      return;
    }
    if (registerModal?.isOpen()) {
      soundManager.playClick();
      closeCashRegister();
      return;
    }
    if (pcModal?.isOpen()) {
      soundManager.playClick();
      closeOfficePc();
    }
  };
  window.addEventListener('keydown', onEscape);

  let lastBrandKey = '';
  const refreshProfileUi = (): void => {
    const active = profiles.getActiveProfile();
    const syncState = profiles.getSyncState();
    startOverlay?.updateProfile(active, syncState);
    hud?.setProfile(active, syncState);
    profileModal?.refresh();
  };

  const syncUi = (): void => {
    const snap = store.getHudSnapshot();
    const brandKey = `${snap.cafeName}|${snap.gender}|${store.hasSave()}`;
    if (brandKey !== lastBrandKey) {
      lastBrandKey = brandKey;
      engine?.refreshBranding(snap.cafeName, snap.gender);
      startOverlay?.refresh(snap.cafeName, snap.gender, store.hasSave());
    }
    hud?.update(snap);
    daySummaryOverlay?.update(snap.daySummary);
    if (pcModal?.isOpen()) {
      pcModal.update(store.getOfficePcData());
    }
    if (registerModal?.isOpen()) {
      const activeId = registerModal.activeCheckoutId;
      if (
        snap.phase !== 'playing' ||
        snap.daySummary !== null ||
        !snap.frontCheckout ||
        (activeId !== null && snap.frontCheckout.id !== activeId)
      ) {
        closeCashRegister();
      } else {
        registerModal.update(snap.frontCheckout, snap.pendingCheckoutsCount);
      }
    }
  };

  const unsubscribe = store.subscribe(syncUi);
  const unsubscribeProfiles = profiles.subscribe(refreshProfileUi);

  // Periodic lightweight UI sync for live clock/order counters (CafeHud diffs every field)
  const syncTimer = window.setInterval(() => {
    if (store.phase !== 'playing') return;
    syncUi();
  }, 350);

  syncUi();
  refreshProfileUi();

  // Kick off provider init without blocking first paint / startup.
  void monetization
    .init()
    .then(() => {
      monetization.gameLoadingFinished();
    })
    .catch(() => {
      // Provider-safe: never let monetization setup break bootstrap.
    });

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      window.removeEventListener('keydown', onEscape);
      window.clearInterval(syncTimer);
      unsubscribe();
      unsubscribeProfiles();
      profiles.dispose();
      engine?.dispose();
      hud?.destroy();
      pcModal?.destroy();
      registerModal?.destroy();
      profileModal?.destroy();
      startOverlay?.destroy();
      daySummaryOverlay?.destroy();
    });
  }
}

bootstrap();