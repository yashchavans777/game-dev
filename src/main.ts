import './style.css';
import { soundManager } from './game/audio.ts';
import { CafeEngine } from './game/cafeEngine.ts';
import { CafeStore } from './game/store.ts';
import { createBusinessAdvisor } from './services/businessAdvisor.ts';
import { DaySummaryOverlay } from './ui/daySummaryOverlay.ts';
import { CashRegisterModal } from './ui/cashRegisterModal.ts';
import { CafeHud } from './ui/hud.ts';
import { OfficePcModal } from './ui/officePcModal.ts';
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

  const store = new CafeStore();
  const advisor = createBusinessAdvisor();

  let engine: CafeEngine | null = null;
  let hud: CafeHud | null = null;
  let pcModal: OfficePcModal | null = null;
  let registerModal: CashRegisterModal | null = null;
  let startOverlay: StartOverlay | null = null;
  let daySummaryOverlay: DaySummaryOverlay | null = null;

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
    if (registerModal?.isOpen()) return;
    pcModal.open(store.getOfficePcData());
    engine?.setModalOpen(true);
    store.recordOfficePcOpened();
    refreshInsight();
  };

  const closeOfficePc = (): void => {
    pcModal?.close();
    if (!registerModal?.isOpen()) {
      engine?.setModalOpen(false);
    }
  };

  const openCashRegister = (checkoutId: string): void => {
    if (store.phase !== 'playing' || store.daySummary || !registerModal) return;
    if (store.checkoutMode !== 'register' || pcModal?.isOpen()) return;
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
    if (!pcModal?.isOpen()) {
      engine?.setModalOpen(false);
    }
  };

  engine = new CafeEngine(viewport, store, {
    onOpenOfficePc: openOfficePc,
    onOpenCashRegister: openCashRegister,
  });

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
    onEndDay: () => {
      closeOfficePc();
      closeCashRegister();
      store.endDayNow();
    },
  });

  daySummaryOverlay = new DaySummaryOverlay(app, () => {
    soundManager.playClick();
    store.startNextDay();
  });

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
  });

  registerModal = new CashRegisterModal(app, {
    onClose: closeCashRegister,
    onQuickPay: (checkoutId) => {
      store.quickCheckout(checkoutId);
    },
    onSubmitChange: (checkoutId, givenAmount) => store.submitRegisterChange(checkoutId, givenAmount),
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

  const syncUi = (): void => {
    const snap = store.getHudSnapshot();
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

  // Periodic lightweight UI sync for live clock/order counters (CafeHud diffs every field)
  const syncTimer = window.setInterval(() => {
    if (store.phase !== 'playing') return;
    syncUi();
  }, 350);

  syncUi();

  if (import.meta.hot) {
    import.meta.hot.dispose(() => {
      window.removeEventListener('pointerdown', unlockAudio);
      window.removeEventListener('keydown', unlockAudio);
      window.removeEventListener('keydown', onEscape);
      window.clearInterval(syncTimer);
      unsubscribe();
      engine?.dispose();
      hud?.destroy();
      pcModal?.destroy();
      registerModal?.destroy();
      startOverlay?.destroy();
      daySummaryOverlay?.destroy();
    });
  }
}

bootstrap();