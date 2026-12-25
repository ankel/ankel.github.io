/**
 * Astral Empire — Client UI Controller.
 * Multi-planet view, Solar Station (Station & Logistics sub-tabs), smooth 1s UI ticks
 * over 5s economy cadence, strict v2 save error modal, and ?unlock_all / ?tick_rate /
 * ?checkpoint query params (see doc/DEV_MODE.md).
 */
(function () {
  'use strict';

  const Engine = window.AstralEngine;
  if (!Engine) return;

  const params = new URLSearchParams(window.location.search);

  // ?unlock_all=1 (or ?unlock_all) unlocks all buildings, resources, tech, and Solar tab for preview
  const rawUnlockAll = params.get('unlock_all');
  const isUnlockAll = rawUnlockAll !== null && !['0', 'false', 'off'].includes(rawUnlockAll.toLowerCase());

  // ?tick_rate=N controls how many in-game seconds pass per real second (default 1)
  const rawTickRate = Number(params.get('tick_rate'));
  const tickRate = Number.isFinite(rawTickRate) && rawTickRate > 0
    ? Math.max(0.1, Math.min(1000, rawTickRate))
    : 1;

  // ?checkpoint=1|2 boots into a pre-configured dev checkpoint (overwrites local save)
  const checkpointId = Engine.parseCheckpointId(params.get('checkpoint'));

  const ART_PATHS = {
    solar: 'assets/art/solar.jpg',
    storage_depot: 'assets/art/storage_depot.jpg',
    ferrite_miner: 'assets/art/ferrite_miner.jpg',
    silicate_extractor: 'assets/art/silicate_extractor.jpg',
    volatile_harvester: 'assets/art/volatile_harvester.jpg',
    space_elevator: 'assets/art/space_elevator.jpg',
    solar_satellites: 'assets/art/solar_satellites.jpg',
    orbital_storage: 'assets/art/orbital_storage.jpg',
    orbital_drop_pods: 'assets/art/orbital_drop_pods.jpg',
    shipyard: 'assets/art/shipyard.jpg',
    colony_ship: 'assets/art/colony_ship.jpg',
    colonize_shuttle: 'assets/art/colonize_shuttle.jpg'
  };

  const RESOURCE_LABELS = {
    ferrite: 'Ferrite',
    silicates: 'Silicates',
    volatiles: 'Volatiles'
  };

  const RESOURCE_SHORT_LABELS = {
    ferrite: 'Fer',
    silicates: 'Sil',
    volatiles: 'Vol'
  };

  const LIFT_STATUS_META = {
    not_built: { label: 'Not Built', cls: 'is-idle' },
    off: { label: 'Off', cls: 'is-idle' },
    brownout: { label: 'Paused — brownout', cls: 'is-warning' },
    low_upkeep: { label: 'Paused — low upkeep', cls: 'is-warning' },
    station_locked: { label: 'Idle — station locked', cls: 'is-idle' },
    orbit_full: { label: 'Idle — orbit full', cls: 'is-idle' },
    no_surplus: { label: 'Idle — output ≤ upkeep', cls: 'is-idle' },
    below_cap: { label: 'Idle — below cap', cls: 'is-idle' },
    lifting: { label: 'Lifting', cls: 'is-lifting' }
  };

  const DROP_LOSS_PCT = Math.round((1 - Engine.DROP_DELIVERY_RATIO) * 100);
  const DROP_POWER_PER_LV = Engine.STATION_BUILDING_DEFS.orbital_drop_pods.powerDrawPerLevel;
  const SHIPYARD_POWER_PER_LV = Engine.STATION_BUILDING_DEFS.shipyard.powerDrawPerLevel;
  const TICK_SEC = Engine.TICK_INTERVAL_SECONDS;
  const DROP_CYCLE_SEC = Engine.DROP_CYCLE_SECONDS;

  const DROP_STATUS_META = {
    not_built: { label: 'Not Built', cls: 'is-idle' },
    paused: { label: 'Paused', cls: 'is-idle' },
    brownout: { label: 'Paused — brownout', cls: 'is-warning' },
    ready: { label: 'Ready — next tick', cls: 'is-lifting' },
    charging: { label: 'Charging', cls: 'is-charging' }
  };

  const SHIPYARD_STATUS_META = {
    not_built: { label: 'Not Built', cls: 'is-idle' },
    idle: { label: 'Idle', cls: 'is-idle' },
    assembling: { label: 'Assembling', cls: 'is-charging' },
    assembling_brownout: { label: 'Assembling — brownout', cls: 'is-warning' },
    waiting_resources: { label: 'Waiting for resources', cls: 'is-warning' }
  };

  const dom = {
    tierPill: document.getElementById('tierPill'),
    planetHeaderBar: document.getElementById('planetHeaderBar'),
    planetPrevBtn: document.getElementById('planetPrevBtn'),
    planetNextBtn: document.getElementById('planetNextBtn'),
    planetName: document.getElementById('planetName'),
    planetClass: document.getElementById('planetClass'),
    planetStatusBadge: document.getElementById('planetStatusBadge'),
    planetColonizedView: document.getElementById('planetColonizedView'),
    planetUncolonizedView: document.getElementById('planetUncolonizedView'),
    uncolonizedHeroBtn: document.getElementById('uncolonizedHeroBtn'),
    uncolonizedYieldsGrid: document.getElementById('uncolonizedYieldsGrid'),
    colonizeShipStatus: document.getElementById('colonizeShipStatus'),
    colonizePlanetBtn: document.getElementById('colonizePlanetBtn'),
    seedValue: document.getElementById('seedValue'),
    copySeedBtn: document.getElementById('copySeedBtn'),
    devModePill: document.getElementById('devModePill'),
    openResetBtn: document.getElementById('openResetBtn'),

    powerSupply: document.getElementById('powerSupply'),
    powerDemand: document.getElementById('powerDemand'),
    powerStatus: document.getElementById('powerStatus'),

    storageResourcesViewport: document.getElementById('storageResourcesViewport'),
    storageResourcesPrimary: document.getElementById('storageResourcesPrimary'),
    storageResourcesClone: document.getElementById('storageResourcesClone'),

    resFerrite: document.getElementById('resFerrite'),
    capFerrite: document.getElementById('capFerrite'),
    rateFerrite: document.getElementById('rateFerrite'),

    silicatesItem: document.getElementById('silicatesItem'),
    resSilicates: document.getElementById('resSilicates'),
    capSilicates: document.getElementById('capSilicates'),
    rateSilicates: document.getElementById('rateSilicates'),

    volatilesItem: document.getElementById('volatilesItem'),
    resVolatiles: document.getElementById('resVolatiles'),
    capVolatiles: document.getElementById('capVolatiles'),
    rateVolatiles: document.getElementById('rateVolatiles'),

    buildingsList: document.getElementById('buildingsList'),
    techPanelContent: document.getElementById('techPanelContent'),

    tabSolar: document.getElementById('tab-solar'),
    solarSystemName: document.getElementById('solarSystemName'),
    stationPowerDemand: document.getElementById('stationPowerDemand'),
    stationPowerSupply: document.getElementById('stationPowerSupply'),
    stationPowerStatus: document.getElementById('stationPowerStatus'),
    orbitalResourcesViewport: document.getElementById('orbitalResourcesViewport'),
    orbitalResourcesPrimary: document.getElementById('orbitalResourcesPrimary'),
    orbitalResourcesClone: document.getElementById('orbitalResourcesClone'),
    orbFerrite: document.getElementById('orbFerrite'),
    orbCapFerrite: document.getElementById('orbCapFerrite'),
    orbRateFerrite: document.getElementById('orbRateFerrite'),
    orbSilicates: document.getElementById('orbSilicates'),
    orbCapSilicates: document.getElementById('orbCapSilicates'),
    orbRateSilicates: document.getElementById('orbRateSilicates'),
    orbVolatiles: document.getElementById('orbVolatiles'),
    orbCapVolatiles: document.getElementById('orbCapVolatiles'),
    orbRateVolatiles: document.getElementById('orbRateVolatiles'),
    subtabStation: document.getElementById('subtab-station'),
    subtabLogistics: document.getElementById('subtab-logistics'),
    subtabShipyard: document.getElementById('subtab-shipyard'),
    subtabFleet: document.getElementById('subtab-fleet'),
    solarSubpanelStation: document.getElementById('solarSubpanelStation'),
    solarSubpanelLogistics: document.getElementById('solarSubpanelLogistics'),
    solarSubpanelShipyard: document.getElementById('solarSubpanelShipyard'),
    solarSubpanelFleet: document.getElementById('solarSubpanelFleet'),
    stationBuildingsList: document.getElementById('stationBuildingsList'),
    solarLogisticsContent: document.getElementById('solarLogisticsContent'),
    solarShipyardContent: document.getElementById('solarShipyardContent'),
    solarFleetContent: document.getElementById('solarFleetContent'),

    saveStatus: document.getElementById('saveStatus'),
    statsSummary: document.getElementById('statsSummary'),
    commitSha: document.getElementById('commitSha'),
    toast: document.getElementById('toast'),
    artPreviewDialog: document.getElementById('artPreviewDialog'),
    artPreviewCloseBtn: document.getElementById('artPreviewCloseBtn'),
    artPreviewImg: document.getElementById('artPreviewImg'),
    artPreviewCaption: document.getElementById('artPreviewCaption'),

    saveErrorDialog: document.getElementById('saveErrorDialog'),
    saveErrorText: document.getElementById('saveErrorText'),
    resetDialog: document.getElementById('resetDialog'),
    cancelResetBtn: document.getElementById('cancelResetBtn'),
    customSeedInput: document.getElementById('customSeedInput'),
    offlineDialog: document.getElementById('offlineDialog'),
    offlineElapsedText: document.getElementById('offlineElapsedText'),
    offlineGainsBox: document.getElementById('offlineGainsBox'),
    victoryDialog: document.getElementById('victoryDialog'),

    tabs: Array.from(document.querySelectorAll('[role="tab"]')),
    panels: Array.from(document.querySelectorAll('[role="tabpanel"]'))
  };

  const PLANET_STORAGE_REFS = {
    ferrite: { val: dom.resFerrite, cap: dom.capFerrite, rate: dom.rateFerrite, item: null, techId: null },
    silicates: { val: dom.resSilicates, cap: dom.capSilicates, rate: dom.rateSilicates, item: dom.silicatesItem, techId: 'silicate_extraction' },
    volatiles: { val: dom.resVolatiles, cap: dom.capVolatiles, rate: dom.rateVolatiles, item: dom.volatilesItem, techId: 'volatiles' }
  };

  const ORBITAL_STORAGE_REFS = {
    ferrite: { val: dom.orbFerrite, cap: dom.orbCapFerrite, rate: dom.orbRateFerrite, item: null, techId: null },
    silicates: { val: dom.orbSilicates, cap: dom.orbCapSilicates, rate: dom.orbRateSilicates, item: null, techId: null },
    volatiles: { val: dom.orbVolatiles, cap: dom.orbCapVolatiles, rate: dom.orbRateVolatiles, item: null, techId: null }
  };

  let state = null;
  let lastFrameAt = Date.now();
  let lastSavedTickCount = 0;
  let toastTimeoutId = null;
  let victoryModalShown = false;
  let pendingVictoryAfterOffline = false;
  let buildingEls = {};
  let stationBuildingEls = {};
  const logisticsView = {
    els: {},
    headerMount: null,
    headerEls: null,
    sectionHeaderEl: null,
    sectionHintEl: null,
    liveEl: null,
    listEl: null,
    announceTimerId: null,
    activeDrag: null,
    dragTokenSeq: 0,
    lastIdSetSig: '',
    lastHeaderMode: '',
    lastOrderSig: ''
  };
  const shipyardView = {
    slipwayEls: null,
    blueprintListEl: null,
    blueprintEls: {},
    lastQueueSig: ''
  };
  const fleetView = { lastSig: '' };
  const surveyView = { lastSig: '' };
  const techView = {
    labPill: null,
    frame: null,
    overdrive: null,
    nodeRefs: {},
    resizeObserver: null,
    drawRaf: null,
    scrollState: null,
    cleanupDrag: null
  };
  let selectedPlanetId = null;
  let activeSolarSubtab = 'station';

  function resetViewCaches() {
    if (techView.cleanupDrag) {
      techView.cleanupDrag();
      techView.cleanupDrag = null;
    }
    if (techView.resizeObserver) {
      techView.resizeObserver.disconnect();
      techView.resizeObserver = null;
    }
    if (techView.drawRaf !== null) {
      cancelAnimationFrame(techView.drawRaf);
      techView.drawRaf = null;
    }
    if (logisticsView.announceTimerId !== null) {
      clearTimeout(logisticsView.announceTimerId);
      logisticsView.announceTimerId = null;
    }
    logisticsView.els = {};
    logisticsView.headerMount = null;
    logisticsView.headerEls = null;
    logisticsView.sectionHeaderEl = null;
    logisticsView.sectionHintEl = null;
    logisticsView.liveEl = null;
    logisticsView.listEl = null;
    logisticsView.lastIdSetSig = '';
    logisticsView.lastHeaderMode = '';
    logisticsView.lastOrderSig = '';
    shipyardView.slipwayEls = null;
    shipyardView.blueprintListEl = null;
    shipyardView.blueprintEls = {};
    shipyardView.lastQueueSig = '';
    fleetView.lastSig = '';
    surveyView.lastSig = '';
    techView.labPill = null;
    techView.frame = null;
    techView.overdrive = null;
    techView.nodeRefs = {};
    techView.scrollState = null;
  }

  function invalidatePostColonizeViews() {
    logisticsView.lastIdSetSig = '';
    logisticsView.lastOrderSig = '';
    fleetView.lastSig = '';
    surveyView.lastSig = '';
  }

  const UI_TICK_INTERVAL_MS = 1000;
  const MIN_UI_TICK_INTERVAL_MS = 100;
  const SAVE_EVERY_TICKS = 20;
  const TOUCH_HOLD_DELAY_MS = 120;
  const TOUCH_SCROLL_CANCEL_PX = 12;
  const TOUCH_ENGAGED_CANCEL_PX = 24;
  let hoveredDesktopBuildingId = null;
  let touchHoldState = null;
  let hoveredDesktopTechMap = false;
  let techTouchHoldState = null;
  let saveWriteLocked = false;
  const reducedMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  const marquees = [];

  function isPlanetTabActive() {
    const planetPanel = document.getElementById('panel-planet');
    return Boolean(planetPanel && !planetPanel.hidden);
  }

  function isTechTabActive() {
    const techPanel = document.getElementById('panel-tech');
    return Boolean(techPanel && !techPanel.hidden);
  }

  function getActivePointerBuildingId() {
    return (touchHoldState && touchHoldState.engaged) ? touchHoldState.buildingId : hoveredDesktopBuildingId;
  }

  function syncOverdriveTarget(shouldFlush = false, now = Date.now()) {
    if (!state || saveWriteLocked) return;
    const ctx = getSelectedPlanetContext();
    const buildingId = getActivePointerBuildingId();
    const valid = Boolean(
      isPlanetTabActive() &&
      ctx.isColonized &&
      ctx.planet &&
      buildingId &&
      Engine.isOverdriveBuilding(buildingId) &&
      (ctx.planet.buildings[buildingId] || 0) >= 1 &&
      !Engine.isPlanetBrownout(state, ctx.planet.id)
    );
    const desiredPlanetId = valid ? ctx.planet.id : null;
    const desiredBuildingId = valid ? buildingId : null;
    const cur = state.overdriveTarget;
    const curPlanetId = cur ? cur.planetId : null;
    const curBuildingId = cur ? cur.buildingId : null;
    if (desiredPlanetId === curPlanetId && desiredBuildingId === curBuildingId) {
      return;
    }
    if (shouldFlush) {
      flushPendingTick(now);
    }
    if (desiredPlanetId && desiredBuildingId) {
      Engine.setOverdriveTarget(state, desiredPlanetId, desiredBuildingId);
    } else {
      Engine.clearOverdriveTarget(state);
    }
    updateUI();
  }

  function syncResearchOverdrive(shouldFlush = false, now = Date.now()) {
    if (!state || saveWriteLocked) return;
    const desired = Boolean(
      isTechTabActive() &&
      (hoveredDesktopTechMap || Boolean(techTouchHoldState && techTouchHoldState.engaged))
    );
    if (desired === Boolean(state.researchOverdriveActive)) {
      return;
    }
    if (shouldFlush) {
      flushPendingTick(now);
    }
    Engine.setResearchOverdriveActive(state, desired);
    updateUI();
  }

  function cancelTouchHold(shouldFlush = false, now = Date.now()) {
    if (touchHoldState && touchHoldState.timerId !== null) {
      clearTimeout(touchHoldState.timerId);
    }
    touchHoldState = null;
    syncOverdriveTarget(shouldFlush, now);
  }

  function cancelTechTouchHold(shouldFlush = false, now = Date.now()) {
    if (techTouchHoldState && techTouchHoldState.timerId !== null) {
      clearTimeout(techTouchHoldState.timerId);
    }
    techTouchHoldState = null;
    syncResearchOverdrive(shouldFlush, now);
  }

  function clearPlanetPointerOverdrive(shouldFlush = false, now = Date.now()) {
    hoveredDesktopBuildingId = null;
    if (touchHoldState && touchHoldState.timerId !== null) {
      clearTimeout(touchHoldState.timerId);
    }
    touchHoldState = null;
    syncOverdriveTarget(shouldFlush, now);
  }

  function clearResearchPointerOverdrive(shouldFlush = false, now = Date.now()) {
    hoveredDesktopTechMap = false;
    if (techTouchHoldState && techTouchHoldState.timerId !== null) {
      clearTimeout(techTouchHoldState.timerId);
    }
    techTouchHoldState = null;
    syncResearchOverdrive(shouldFlush, now);
  }

  function clearAllPointerOverdrive(shouldFlush = false, now = Date.now()) {
    clearPlanetPointerOverdrive(shouldFlush, now);
    clearResearchPointerOverdrive(shouldFlush, now);
  }

  function createMarqueeController(viewport, primary, clone, ariaLabel) {
    let userPaused = false;
    let lastSig = '';
    let lastDuration = 0;
    let scrollSentinelsAdded = false;

    function sync() {
      if (!viewport || !primary || !clone || viewport.clientWidth === 0) return;

      if (reducedMotionQuery && reducedMotionQuery.matches) {
        userPaused = false;
        viewport.classList.remove('is-scrolling', 'is-paused');
        viewport.removeAttribute('tabindex');
        viewport.removeAttribute('role');
        viewport.removeAttribute('aria-label');
        viewport.style.removeProperty('--marquee-duration');
        clone.hidden = true;
        clone.innerHTML = '';
        lastSig = '';
        lastDuration = 0;
        return;
      }

      const isCurrentlyScrolling = viewport.classList.contains('is-scrolling');
      const rawContentWidth = isCurrentlyScrolling
        ? Math.max(0, primary.scrollWidth - 24)
        : primary.scrollWidth;
      const shouldScroll = rawContentWidth > viewport.clientWidth + 2;

      if (!shouldScroll) {
        userPaused = false;
        viewport.classList.remove('is-scrolling', 'is-paused');
        viewport.removeAttribute('tabindex');
        viewport.removeAttribute('role');
        viewport.removeAttribute('aria-label');
        viewport.style.removeProperty('--marquee-duration');
        clone.hidden = true;
        clone.innerHTML = '';
        lastSig = '';
        lastDuration = 0;
        return;
      }

      const visibleItems = Array.from(primary.querySelectorAll('.storage-item')).filter((el) => !el.hidden);
      const sig = visibleItems.map((el) => {
        const val = el.querySelector('.storage-val');
        const rate = el.querySelector('.storage-rate');
        const fullFlag = val && val.classList.contains('is-full') ? 'F' : '';
        const odFlag = rate && rate.classList.contains('is-overdrive-boosted') ? 'O' : '';
        return `${el.textContent}:${fullFlag}${odFlag}`;
      }).join('|');
      if (sig !== lastSig || clone.hidden) {
        const frag = document.createDocumentFragment();
        for (const item of visibleItems) {
          const copy = item.cloneNode(true);
          copy.removeAttribute('id');
          copy.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
          frag.appendChild(copy);
        }
        clone.innerHTML = '';
        clone.appendChild(frag);
        clone.hidden = false;
        lastSig = sig;
      }

      viewport.classList.add('is-scrolling');
      viewport.tabIndex = 0;
      viewport.setAttribute('role', 'region');
      viewport.setAttribute('aria-label', ariaLabel);
      viewport.classList.toggle('is-paused', userPaused);
      const MARQUEE_SPEED_PX_PER_SEC = 32;
      const groupWidth = rawContentWidth + 24;
      const duration = Math.max(8.8, Math.round((groupWidth / MARQUEE_SPEED_PX_PER_SEC) * 10) / 10);
      if (Math.abs(duration - lastDuration) >= 0.5) {
        viewport.style.setProperty('--marquee-duration', `${duration}s`);
        lastDuration = duration;
      }
    }

    function ensureReducedMotionSentinels() {
      if (
        scrollSentinelsAdded ||
        !viewport ||
        !primary ||
        !(reducedMotionQuery && reducedMotionQuery.matches) ||
        !(window.CSS && typeof CSS.supports === 'function' && !CSS.supports('animation-timeline', 'scroll()') && window.IntersectionObserver)
      ) {
        return;
      }
      scrollSentinelsAdded = true;
      const [startSentinel, endSentinel] = [document.createElement('div'), document.createElement('div')];
      for (const s of [startSentinel, endSentinel]) {
        s.setAttribute('aria-hidden', 'true');
        s.style.cssText = 'min-inline-size: 1px; min-block-size: 1px; flex-shrink: 0;';
      }
      primary.prepend(startSentinel);
      primary.append(endSentinel);
      const io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          viewport.classList.toggle(entry.target === startSentinel ? 'more-start' : 'more-end', !entry.isIntersecting);
        }
      }, { root: viewport, rootMargin: '1px' });
      io.observe(startSentinel);
      io.observe(endSentinel);
    }

    function bind() {
      if (!viewport) return;
      const resumeMarquee = () => {
        if (!userPaused) viewport.classList.remove('is-paused');
      };
      const toggleMarqueePause = () => {
        if (!viewport.classList.contains('is-scrolling')) return;
        userPaused = !userPaused;
        viewport.classList.toggle('is-paused', userPaused);
      };
      viewport.addEventListener('pointerdown', () => {
        if (viewport.classList.contains('is-scrolling')) viewport.classList.add('is-paused');
      });
      viewport.addEventListener('pointerup', resumeMarquee);
      viewport.addEventListener('pointercancel', resumeMarquee);
      viewport.addEventListener('pointerleave', resumeMarquee);
      viewport.addEventListener('click', toggleMarqueePause);
      viewport.addEventListener('keydown', (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          if (!viewport.classList.contains('is-scrolling')) return;
          e.preventDefault();
          toggleMarqueePause();
        }
      });

      if (window.ResizeObserver) {
        const ro = new ResizeObserver(() => sync());
        ro.observe(viewport);
      } else {
        window.addEventListener('resize', sync);
      }

      ensureReducedMotionSentinels();
    }

    return { sync, bind, ensureReducedMotionSentinels };
  }

  const planetMarquee = createMarqueeController(
    dom.storageResourcesViewport,
    dom.storageResourcesPrimary,
    dom.storageResourcesClone,
    'Planetary resources — click or press Space to pause scrolling'
  );
  const solarMarquee = createMarqueeController(
    dom.orbitalResourcesViewport,
    dom.orbitalResourcesPrimary,
    dom.orbitalResourcesClone,
    'Orbital resources — click or press Space to pause scrolling'
  );
  marquees.push(planetMarquee, solarMarquee);

  function openArtPreview(src, caption) {
    if (!dom.artPreviewDialog) return;
    clearAllPointerOverdrive(true);
    dom.artPreviewImg.src = src;
    dom.artPreviewImg.alt = `${caption} full-size concept illustration`;
    dom.artPreviewCaption.textContent = caption;
    if (!dom.artPreviewDialog.open) {
      dom.artPreviewDialog.showModal();
    }
  }

  function fmt(num) {
    if (!Number.isFinite(num)) return '0';
    if (num >= 10000) return `${(Math.floor(num / 100) / 10).toFixed(1)}k`;
    return Math.floor(num).toLocaleString();
  }

  function fmtCost(amount) {
    if (!Number.isFinite(amount)) return '0';
    const rounded = Math.round(amount);
    if (rounded >= 10000 && rounded % 100 === 0) {
      return `${(rounded / 1000).toFixed(1)}k`;
    }
    return rounded.toLocaleString();
  }

  function fmtPositiveAmount(num) {
    if (!Number.isFinite(num) || num <= 1e-4) return '0';
    if (num < 1) return '<1';
    return fmt(num);
  }

  function reopenSaveErrorDialogIfLocked() {
    if (saveWriteLocked && dom.saveErrorDialog && !dom.saveErrorDialog.open) {
      dom.saveErrorDialog.showModal();
    }
  }

  function summarizeCompletedShips(list) {
    if (!Array.isArray(list) || list.length === 0) return [];
    const counts = new Map();
    for (const s of list) {
      counts.set(s.id, (counts.get(s.id) || 0) + 1);
    }
    return Array.from(counts.entries()).map(([id, n]) => {
      const def = Engine.SHIP_DEFS[id];
      const name = def ? def.name : id;
      return n > 1 ? `${n}× ${name}` : name;
    });
  }

  function handleMilestoneTransition(wasWon, opts = {}) {
    const wonNow = !wasWon && Boolean(state && state.milestoneWon);
    if (!wonNow) return false;
    if (opts.renderHeader !== false) renderPlanetHeader();
    if (opts.save !== false) saveState();
    if (opts.deferIfOfflineOpen && dom.offlineDialog && dom.offlineDialog.open) {
      pendingVictoryAfterOffline = true;
    } else if (opts.showModal !== false) {
      maybeShowVictoryModal();
    }
    return true;
  }

  function performAction(fn, opts = {}) {
    if (!state || saveWriteLocked) return false;
    const now = opts.now !== undefined ? opts.now : Date.now();
    if (opts.flush !== false) {
      flushPendingTick(now);
    }
    const wasWon = state.milestoneWon;
    const outcome = fn(now);
    if (outcome === false || outcome === null || outcome === undefined) {
      return false;
    }
    if (opts.renderHeader) renderPlanetHeader();
    if (opts.syncOverdrive) syncOverdriveTarget(false, now);
    if (opts.renderTech) renderTechPanel();
    updateUI();
    if (opts.save !== false) saveState();
    handleMilestoneTransition(wasWon, {
      renderHeader: !opts.renderHeader,
      save: opts.save === false,
      showModal: opts.showVictoryModal !== false
    });
    if (typeof opts.after === 'function') {
      opts.after(outcome, { wonNow: !wasWon && state.milestoneWon });
    }
    return outcome;
  }

  function fmtRate(num) {
    return Engine.roundWhole(num).toLocaleString();
  }

  function fmtDuration(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
    if (m > 0) return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
    return `${rem}s`;
  }

  function fmtCountdownClock(seconds) {
    const total = Math.max(0, Math.ceil((Number(seconds) || 0) - 1e-9));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mm = String(m).padStart(2, '0');
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function showToast(message) {
    dom.toast.textContent = message;
    dom.toast.classList.add('is-visible');
    if (toastTimeoutId) clearTimeout(toastTimeoutId);
    toastTimeoutId = setTimeout(() => {
      dom.toast.classList.remove('is-visible');
    }, 2200);
  }

  function saveState() {
    if (!state) return;
    if (saveWriteLocked) {
      dom.saveStatus.textContent = 'Save error detected — autosave paused';
      return;
    }
    try {
      localStorage.setItem(Engine.SAVE_KEY, Engine.serializeState(state));
      const savedAt = Date.now();
      lastSavedTickCount = state.tickCount || 0;
      dom.saveStatus.textContent = `Saved locally (${new Date(savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })})`;
    } catch {
      lastSavedTickCount = state.tickCount || 0;
      dom.saveStatus.textContent = 'Save unavailable (storage full/blocked)';
    }
  }

  function loadSaveResult() {
    let raw = null;
    try {
      raw = localStorage.getItem(Engine.SAVE_KEY);
    } catch {
      return { status: 'empty' };
    }
    if (!raw) return { status: 'empty' };

    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {
        status: 'invalid',
        reason: 'Your saved game data could not be parsed (corrupted JSON). Autosave is paused until you start a new game.'
      };
    }

    if (Engine.isFutureSaveVersion(parsed)) {
      return {
        status: 'invalid',
        reason: 'Your saved game was created by a newer version of Astral Empire. Autosave is paused until you start a new game.'
      };
    }

    const validated = Engine.validateLoadedState(parsed, Date.now());
    if (!validated) {
      return {
        status: 'invalid',
        reason: 'Your saved game uses an older or incompatible format. Autosave is paused until you start a new game.'
      };
    }

    return { status: 'ok', state: validated };
  }

  function setYieldBadge(el, mult) {
    const pct = Math.round(mult * 100);
    el.textContent = `${pct}% Yield`;
    el.classList.remove('is-high', 'is-low');
    if (pct >= 105) el.classList.add('is-high');
    else if (pct <= 95) el.classList.add('is-low');
  }

  function getLiftStatusMeta(status) {
    return LIFT_STATUS_META[status] || LIFT_STATUS_META.not_built;
  }

  function getSelectedPlanetContext() {
    const systemPlanets = Engine.getSystemPlanets(state, 0);
    if (!selectedPlanetId) {
      selectedPlanetId = state.activePlanetId;
    }
    const colonized = Engine.getPlanetById(state, selectedPlanetId);
    if (colonized) {
      return { isColonized: true, planet: colonized, planetDef: null };
    }
    const uncolonizedDef = systemPlanets.find((p) => p && p.id === selectedPlanetId) || null;
    if (uncolonizedDef) {
      return { isColonized: false, planet: null, planetDef: uncolonizedDef };
    }
    const fallback = Engine.getActivePlanet(state);
    if (fallback) {
      selectedPlanetId = fallback.id;
      return { isColonized: true, planet: fallback, planetDef: null };
    }
    return { isColonized: false, planet: null, planetDef: null };
  }

  function renderPlanetNav() {
    if (!dom.planetHeaderBar || !dom.planetPrevBtn || !dom.planetNextBtn) return;
    const systemPlanets = Engine.getSystemPlanets(state, 0);
    const showNav = Boolean(
      (state.solarStation.unlocked || isUnlockAll || state.planets.length > 1) &&
      systemPlanets.length > 1
    );
    dom.planetHeaderBar.classList.toggle('has-nav', showNav);
    dom.planetPrevBtn.hidden = !showNav;
    dom.planetNextBtn.hidden = !showNav;
    if (!showNav) {
      selectedPlanetId = state.activePlanetId;
      return;
    }
    if (!selectedPlanetId || !systemPlanets.some((p) => p.id === selectedPlanetId)) {
      selectedPlanetId = state.activePlanetId;
    }
    dom.planetPrevBtn.disabled = false;
    dom.planetNextBtn.disabled = false;
  }

  function selectPlanetById(planetId) {
    if (!planetId || !state || saveWriteLocked) return;
    clearAllPointerOverdrive(true);
    selectedPlanetId = planetId;
    const colonized = Engine.getPlanetById(state, selectedPlanetId);
    if (colonized) {
      Engine.setActivePlanet(state, colonized.id);
      saveState();
    }
    renderPlanetHeader();
    updateUI();
    if (colonized) {
      requestAnimationFrame(() => planetMarquee.sync());
    }
  }

  function stepSelectedPlanet(delta) {
    const systemPlanets = Engine.getSystemPlanets(state, 0);
    const len = systemPlanets.length;
    if (len <= 1) return;
    const currentIdx = systemPlanets.findIndex((p) => p && p.id === selectedPlanetId);
    const baseIdx = currentIdx >= 0 ? currentIdx : 0;
    const nextIdx = (baseIdx + delta + len) % len;
    const nextPlanet = systemPlanets[nextIdx];
    if (nextPlanet && nextPlanet.id) {
      selectPlanetById(nextPlanet.id);
    }
  }

  function renderPlanetHeader() {
    renderPlanetNav();
    const ctx = getSelectedPlanetContext();
    if (ctx.isColonized && ctx.planet) {
      dom.planetName.textContent = ctx.planet.name;
      dom.planetClass.textContent = ctx.planet.classification;
      if (dom.planetStatusBadge) dom.planetStatusBadge.hidden = true;
    } else if (ctx.planetDef) {
      dom.planetName.textContent = ctx.planetDef.name;
      dom.planetClass.textContent = ctx.planetDef.classification;
      if (dom.planetStatusBadge) dom.planetStatusBadge.hidden = false;
    }
    dom.seedValue.textContent = state.seed;

    const solarUnlocked = Boolean(state.solarStation.unlocked || isUnlockAll);
    dom.tabSolar.hidden = !solarUnlocked;
    dom.tierPill.textContent = state.solarStation.unlocked ? 'Solar Orbit' : 'Tier-1 Colony';

    const badges = [];
    if (checkpointId !== null) badges.push(Engine.DEV_CHECKPOINTS[checkpointId].label);
    if (isUnlockAll) badges.push('Unlock All');
    if (tickRate !== 1) badges.push(`${tickRate}× Tick`);
    if (badges.length > 0) {
      dom.devModePill.hidden = false;
      dom.devModePill.textContent = badges.join(' • ');
    } else {
      dom.devModePill.hidden = true;
    }

    const sysName = state.galaxy && state.galaxy.systems && state.galaxy.systems[0]
      ? state.galaxy.systems[0].name
      : 'Local System';
    dom.solarSystemName.textContent = `${sysName} High Orbit`;
  }

  function createProgressBar(ariaLabel) {
    const wrap = document.createElement('div');
    wrap.className = 'build-progress';
    wrap.setAttribute('role', 'progressbar');
    wrap.setAttribute('aria-label', ariaLabel || 'Progress');
    wrap.setAttribute('aria-valuemin', '0');
    wrap.setAttribute('aria-valuemax', '100');
    wrap.setAttribute('aria-valuenow', '0');
    wrap.setAttribute('aria-valuetext', '0%');
    wrap.hidden = true;

    const fill = document.createElement('div');
    fill.className = 'build-progress-fill';

    const label = document.createElement('span');
    label.className = 'build-progress-label';

    wrap.append(fill, label);
    return { wrap, fill, label };
  }

  function updateProgressBar(refs, labelText, progress, duration, remainingOverride) {
    const pct = duration > 0 ? Math.min(100, Math.max(0, (progress / duration) * 100)) : 100;
    const ariaRemaining = remainingOverride !== undefined
      ? Math.max(0, remainingOverride)
      : Math.max(0, duration - progress);
    refs.wrap.setAttribute('aria-valuemax', String(duration));
    refs.wrap.setAttribute('aria-valuenow', String(Math.floor(progress)));
    refs.wrap.setAttribute('aria-valuetext', `${fmtCountdownClock(ariaRemaining)} remaining (${Math.round(pct)}%)`);
    refs.fill.style.width = `${pct.toFixed(2)}%`;
    refs.label.textContent = labelText;
  }

  function setToggleButton(btn, isOn, onText, offText) {
    if (!btn) return;
    btn.textContent = isOn ? onText : offText;
    btn.classList.toggle('is-on', isOn);
    btn.classList.toggle('is-off', !isOn);
    btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
  }

  function createArtThumb(artPath, name, eager = false) {
    const thumb = document.createElement('button');
    thumb.type = 'button';
    thumb.className = 'building-thumb';
    thumb.setAttribute('aria-label', `View full-size ${name} artwork`);
    const img = document.createElement('img');
    img.src = artPath;
    img.alt = `${name} concept illustration`;
    img.loading = eager ? 'eager' : 'lazy';
    thumb.appendChild(img);
    thumb.addEventListener('click', () => openArtPreview(artPath, name));
    return thumb;
  }

  function createBuildingRowShell({ dataAttr, id, name, shortDesc, artPath, eagerThumb = false, hasPowerDraw = false, extraClass = '' }) {
    const row = document.createElement('article');
    row.className = `building-row${extraClass ? ` ${extraClass}` : ''}`;
    row.setAttribute(dataAttr, id);

    const thumb = createArtThumb(artPath, name, eagerThumb);

    const info = document.createElement('div');
    info.className = 'building-info';

    const titleRow = document.createElement('div');
    titleRow.className = 'building-title-row';
    const title = document.createElement('h2');
    title.className = 'building-name';
    title.textContent = name;
    const levelPill = document.createElement('span');
    levelPill.className = 'level-pill';
    levelPill.textContent = 'Lv 0';
    titleRow.append(title, levelPill);

    const desc = document.createElement('p');
    desc.className = 'building-desc';
    desc.textContent = shortDesc;

    const statsInline = document.createElement('div');
    statsInline.className = 'building-stats-inline';
    const primaryWrap = document.createElement('span');
    primaryWrap.className = 'stat-inline';
    const primaryLabel = document.createElement('span');
    primaryLabel.className = 'stat-label';
    const primaryValue = document.createElement('span');
    primaryValue.className = 'stat-value';
    primaryWrap.append(primaryLabel, primaryValue);

    const powerWrap = document.createElement('span');
    powerWrap.className = 'stat-inline';
    const powerLabel = document.createElement('span');
    powerLabel.className = 'stat-label';
    powerLabel.textContent = 'Power:';
    const powerValue = document.createElement('span');
    powerValue.className = 'stat-value';
    powerWrap.append(powerLabel, powerValue);
    if (!hasPowerDraw) powerWrap.hidden = true;

    statsInline.append(primaryWrap, powerWrap);
    info.append(titleRow, desc, statsInline);

    const actionCol = document.createElement('div');
    actionCol.className = 'building-action-col';
    const costList = document.createElement('div');
    costList.className = 'cost-list';
    const actionBtn = document.createElement('button');
    actionBtn.type = 'button';
    actionBtn.className = 'btn btn-primary interactive-scale';
    const rushBtn = document.createElement('button');
    rushBtn.type = 'button';
    rushBtn.className = 'btn btn-primary build-rush-btn interactive-scale';
    rushBtn.textContent = 'Rush (-50%)';
    rushBtn.setAttribute('aria-label', `Rush (-50%) — ${name} construction`);
    rushBtn.hidden = true;
    const progress = createProgressBar(`${name} construction progress`);
    actionCol.append(progress.wrap, costList, actionBtn, rushBtn);

    row.append(thumb, info, actionCol);
    return { row, titleRow, info, levelPill, primaryLabel, primaryValue, powerWrap, powerValue, costList, actionBtn, rushBtn, progress };
  }

  function handleToggleElevator(planetId) {
    performAction((now) => {
      const planet = Engine.getPlanetById(state, planetId);
      if (!planet || (planet.buildings.space_elevator || 0) < 1) return false;
      Engine.setSpaceElevatorEnabled(state, planet.elevatorEnabled === false, planet.id, now);
      return planet;
    }, {
      renderHeader: true,
      syncOverdrive: true,
      after: (planet, { wonNow }) => {
        showToast(wonNow
          ? 'Space Elevator online — Solar Station unlocked!'
          : `${planet.name} Space Elevator turned ${planet.elevatorEnabled ? 'ON' : 'OFF'}`);
      }
    });
  }

  function buildRowsOnce() {
    dom.buildingsList.innerHTML = '';
    buildingEls = {};
    const activePlanet = Engine.getActivePlanet(state);

    for (const id of Engine.BUILDING_ORDER) {
      const def = Engine.BUILDING_DEFS[id];
      const isOverdriveCapable = Engine.isOverdriveBuilding(id);
      const shell = createBuildingRowShell({
        dataAttr: 'data-building-id',
        id,
        name: def.name,
        shortDesc: def.shortDesc,
        artPath: ART_PATHS[id],
        eagerThumb: !def.requiresTech,
        hasPowerDraw: def.powerDrawPerLevel > 0,
        extraClass: isOverdriveCapable ? 'is-overdrive-capable' : ''
      });
      const { row, titleRow, info, actionBtn, rushBtn } = shell;

      let yieldBadge = null;
      if (def.outputResource && activePlanet) {
        yieldBadge = document.createElement('span');
        yieldBadge.className = 'yield-badge';
        setYieldBadge(yieldBadge, activePlanet.multipliers[def.outputResource]);
        titleRow.appendChild(yieldBadge);
      }

      let liftStatusBadge = null;
      let elevatorToggleBtn = null;
      if (id === 'space_elevator') {
        const controls = document.createElement('span');
        controls.className = 'elevator-controls';
        liftStatusBadge = document.createElement('span');
        liftStatusBadge.className = 'lift-status-badge is-idle';
        liftStatusBadge.hidden = true;
        elevatorToggleBtn = document.createElement('button');
        elevatorToggleBtn.type = 'button';
        elevatorToggleBtn.className = 'elevator-toggle-btn interactive-scale is-on';
        elevatorToggleBtn.hidden = true;
        elevatorToggleBtn.addEventListener('click', () => {
          const p = Engine.getActivePlanet(state);
          if (p) handleToggleElevator(p.id);
        });
        controls.append(liftStatusBadge, elevatorToggleBtn);
        titleRow.appendChild(controls);
      }

      let overdrive = null;
      if (isOverdriveCapable) {
        const odWrap = document.createElement('div');
        odWrap.className = 'overdrive-meter';
        odWrap.hidden = true;

        const odHeader = document.createElement('div');
        odHeader.className = 'overdrive-header';

        const odLabelGroup = document.createElement('div');
        odLabelGroup.className = 'overdrive-label-group';
        const odLabel = document.createElement('span');
        odLabel.className = 'overdrive-label';
        odLabel.textContent = 'Overdrive';
        const odRatePill = document.createElement('span');
        odRatePill.className = 'overdrive-rate-pill';
        odRatePill.hidden = true;

        const odHints = document.createElement('span');
        odHints.className = 'overdrive-hints';
        const hintDesktop = document.createElement('span');
        hintDesktop.className = 'overdrive-hint-desktop';
        hintDesktop.textContent = 'Hover to boost';
        const hintTouch = document.createElement('span');
        hintTouch.className = 'overdrive-hint-touch';
        hintTouch.textContent = 'Hold to boost';
        odHints.append(hintDesktop, hintTouch);

        odLabelGroup.append(odLabel, odRatePill, odHints);

        const odValue = document.createElement('span');
        odValue.className = 'overdrive-value';
        odValue.textContent = '+0%';

        odHeader.append(odLabelGroup, odValue);

        const maxPct = Math.round(Engine.OVERDRIVE_MAX * 100);
        const odTrack = document.createElement('div');
        odTrack.className = 'overdrive-track';
        odTrack.setAttribute('role', 'progressbar');
        odTrack.setAttribute('aria-label', `${def.name} overdrive`);
        odTrack.setAttribute('aria-valuemin', '0');
        odTrack.setAttribute('aria-valuemax', String(maxPct));
        odTrack.setAttribute('aria-valuenow', '0');
        odTrack.setAttribute('aria-valuetext', `+0% production (max +${maxPct}%)`);

        const odFill = document.createElement('div');
        odFill.className = 'overdrive-fill';
        odTrack.appendChild(odFill);

        odWrap.append(odHeader, odTrack);
        info.appendChild(odWrap);

        overdrive = {
          wrap: odWrap,
          label: odLabel,
          ratePill: odRatePill,
          hints: odHints,
          hintDesktop,
          hintTouch,
          value: odValue,
          track: odTrack,
          fill: odFill
        };

        row.addEventListener('pointerenter', (e) => {
          if (e.pointerType === 'touch') return;
          hoveredDesktopBuildingId = id;
          syncOverdriveTarget(true);
        });
        row.addEventListener('pointerleave', (e) => {
          if (e.pointerType === 'touch') return;
          if (hoveredDesktopBuildingId === id) {
            hoveredDesktopBuildingId = null;
            syncOverdriveTarget(true);
          }
        });
        row.addEventListener('pointerdown', (e) => {
          if (e.pointerType !== 'touch') return;
          if (e.target && e.target.closest && e.target.closest('button')) return;
          cancelTouchHold(false);
          const hold = {
            buildingId: id,
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            engaged: false,
            timerId: null
          };
          hold.timerId = setTimeout(() => {
            if (touchHoldState !== hold) return;
            hold.timerId = null;
            hold.engaged = true;
            syncOverdriveTarget(true);
          }, TOUCH_HOLD_DELAY_MS);
          touchHoldState = hold;
        });
        row.addEventListener('pointermove', (e) => {
          if (!touchHoldState || touchHoldState.pointerId !== e.pointerId) return;
          const dist = Math.hypot(e.clientX - touchHoldState.startX, e.clientY - touchHoldState.startY);
          if (!touchHoldState.engaged && dist > TOUCH_SCROLL_CANCEL_PX) {
            cancelTouchHold(false);
          } else if (touchHoldState.engaged && dist > TOUCH_ENGAGED_CANCEL_PX) {
            cancelTouchHold(true);
          }
        });
        row.addEventListener('pointerup', (e) => {
          if (touchHoldState && touchHoldState.pointerId === e.pointerId) {
            cancelTouchHold(touchHoldState.engaged);
          }
        });
        row.addEventListener('pointercancel', (e) => {
          if (touchHoldState && touchHoldState.pointerId === e.pointerId) {
            cancelTouchHold(touchHoldState.engaged);
          }
        });
        row.addEventListener('contextmenu', (e) => {
          if (e.target && e.target.closest && e.target.closest('.building-thumb')) return;
          if (touchHoldState || (window.matchMedia && window.matchMedia('(hover: none)').matches)) {
            e.preventDefault();
          }
        });
      }

      actionBtn.addEventListener('click', () => {
        performAction((now) => {
          const planet = Engine.getActivePlanet(state);
          return Boolean(planet && Engine.startBuildingUpgrade(state, id, now, isUnlockAll, planet.id));
        });
      });

      rushBtn.addEventListener('click', () => {
        performAction((now) => {
          const planet = Engine.getActivePlanet(state);
          if (!planet || !Engine.rushBuildingUpgrade(state, id, now, isUnlockAll, planet.id)) return false;
          return planet;
        }, {
          after: (planet) => {
            const prefix = state.planets.length > 1 && planet ? `${planet.name}: ` : '';
            showToast(`${prefix}Rushed ${def.name} (-50% remaining time)`);
          }
        });
      });

      dom.buildingsList.appendChild(row);
      buildingEls[id] = {
        ...shell,
        yieldBadge,
        liftStatusBadge,
        elevatorToggleBtn,
        overdrive
      };
    }
  }

  function buildStationRowsOnce() {
    dom.stationBuildingsList.innerHTML = '';
    stationBuildingEls = {};

    for (const id of Engine.STATION_BUILDING_ORDER) {
      const def = Engine.STATION_BUILDING_DEFS[id];
      const shell = createBuildingRowShell({
        dataAttr: 'data-station-building-id',
        id,
        name: def.name,
        shortDesc: def.shortDesc,
        artPath: ART_PATHS[id],
        eagerThumb: false,
        hasPowerDraw: def.powerDrawPerLevel > 0
      });
      const { row, titleRow, actionBtn, rushBtn } = shell;

      let dropStatusBadge = null;
      let dropToggleBtn = null;
      if (id === 'orbital_drop_pods') {
        const controls = document.createElement('span');
        controls.className = 'elevator-controls';
        dropStatusBadge = document.createElement('span');
        dropStatusBadge.className = 'lift-status-badge is-idle';
        dropStatusBadge.hidden = true;
        dropToggleBtn = document.createElement('button');
        dropToggleBtn.type = 'button';
        dropToggleBtn.className = 'elevator-toggle-btn interactive-scale is-on';
        dropToggleBtn.hidden = true;
        dropToggleBtn.addEventListener('click', handleToggleDropPods);
        controls.append(dropStatusBadge, dropToggleBtn);
        titleRow.appendChild(controls);
      }

      actionBtn.addEventListener('click', () => {
        performAction((now) => Engine.startStationBuildingUpgrade(state, id, now, isUnlockAll));
      });

      rushBtn.addEventListener('click', () => {
        performAction((now) => Engine.rushStationBuildingUpgrade(state, id, now, isUnlockAll), {
          after: () => showToast(`Rushed ${def.name} (-50% remaining time)`)
        });
      });

      dom.stationBuildingsList.appendChild(row);
      stationBuildingEls[id] = {
        ...shell,
        dropStatusBadge,
        dropToggleBtn
      };
    }
  }

  function renderCostChips(container, cost, resourcePool) {
    if (!cost) {
      container.innerHTML = '';
      container.dataset.costSig = '';
      return;
    }
    const entries = Object.entries(cost);
    const sig = entries.map(([k, v]) => `${k}:${v}`).join('|');
    if (container.dataset.costSig !== sig) {
      container.innerHTML = '';
      container.dataset.costSig = sig;
      for (const [key, amount] of entries) {
        const chip = document.createElement('span');
        const short = (resourcePool[key] || 0) + 1e-9 < amount;
        chip.className = `cost-chip${short ? ' is-short' : ''}`;
        chip.textContent = `${fmtCost(amount)} ${RESOURCE_SHORT_LABELS[key] || key}`;
        chip.title = `${Math.round(amount).toLocaleString()} ${RESOURCE_LABELS[key] || key}`;
        container.appendChild(chip);
      }
      return;
    }
    const chips = container.querySelectorAll('.cost-chip');
    entries.forEach(([key, amount], idx) => {
      if (!chips[idx]) return;
      const short = (resourcePool[key] || 0) + 1e-9 < amount;
      chips[idx].classList.toggle('is-short', short);
    });
  }

  function updatePowerStrip(demandEl, supplyEl, statusEl, powerState) {
    const pctEff = Math.round(powerState.gridEfficiency * 100);
    demandEl.textContent = Engine.roundWhole(powerState.powerDemand).toLocaleString();
    supplyEl.textContent = Engine.roundWhole(powerState.powerSupply).toLocaleString();
    statusEl.textContent = powerState.isBrownout ? `Brownout ${pctEff}%` : '100%';
    statusEl.classList.toggle('is-brownout', powerState.isBrownout);
    statusEl.classList.toggle('is-stable', !powerState.isBrownout);
  }

  function updateResourceStrip(refsByKey, resources, caps, ratesPerTick, opts = {}) {
    for (const key of Engine.RESOURCE_KEYS) {
      const ref = refsByKey[key];
      if (!ref) continue;
      if (ref.item && ref.techId) {
        ref.item.hidden = !(Engine.getTechLevel(state, ref.techId) >= 1 || isUnlockAll);
      }
      const value = resources[key] || 0;
      const cap = caps[key] || 0;
      ref.val.textContent = fmt(value);
      ref.cap.textContent = fmt(cap);
      if (ref.val.parentElement) {
        ref.val.parentElement.classList.toggle('is-full', cap > 0 && value >= cap - 1e-6);
      }
      ref.rate.textContent = `+${fmtRate(ratesPerTick[key] || 0)}`;
      if (opts.overdrive) {
        ref.rate.classList.toggle('is-overdrive-boosted', Boolean(opts.overdrive[key] > 1e-6));
      }
    }
    if (opts.marquee) opts.marquee.sync();
  }

  function updatePowerWrap(refs, def, activeDraw, wouldExceedPower, warningText) {
    if (!refs.powerWrap || !refs.powerValue) return;
    if (def.powerDrawPerLevel > 0) {
      refs.powerWrap.hidden = false;
      refs.powerWrap.classList.toggle('is-power-warning', wouldExceedPower);
      refs.powerWrap.title = wouldExceedPower ? warningText : '';
      refs.powerValue.textContent = `${activeDraw} MW (+${def.powerDrawPerLevel}/Lv)`;
    } else {
      refs.powerWrap.hidden = true;
      refs.powerWrap.classList.remove('is-power-warning');
      refs.powerWrap.title = '';
    }
  }

  function getRushButtonTitle(rushQuote, domain) {
    if (!rushQuote) return '';
    if (rushQuote.reason === 'below_threshold') {
      if (domain === 'ship') {
        return Number.isFinite(rushQuote.etaSeconds)
          ? 'Completing on next 5s tick (≤ 5s remaining)'
          : 'Already at minimum remaining Hull Points';
      }
      return 'Completing imminently (≤ 5s remaining)';
    }
    if (rushQuote.reason === 'zero_cost') {
      return 'Rush cost rounded to 0';
    }
    if (rushQuote.reason === 'insufficient_resources') {
      return domain === 'building'
        ? 'Insufficient planetary resources to rush'
        : 'Insufficient Orbital Storage resources to rush';
    }
    if (domain === 'ship') {
      return 'Pay proportional Orbital Storage cost to cut remaining Hull Points in half';
    }
    return domain === 'station'
      ? 'Pay proportional Orbital Storage cost to halve remaining construction time'
      : 'Pay proportional cost to halve remaining construction time';
  }

  function updateBuildActionArea(refs, { activeJob, isMax = false, cost, duration, pool, nextLevel, canUpgrade, rushQuote = null, rushDomain = 'building' }) {
    if (activeJob) {
      refs.actionBtn.hidden = true;
      refs.progress.wrap.hidden = false;
      const remaining = Math.max(0, activeJob.duration - activeJob.progress);
      updateProgressBar(refs.progress, fmtCountdownClock(remaining), activeJob.progress, activeJob.duration);
      if (refs.rushBtn && rushQuote && rushQuote.unlocked) {
        refs.rushBtn.hidden = false;
        refs.rushBtn.disabled = !rushQuote.canRush;
        refs.rushBtn.title = getRushButtonTitle(rushQuote, rushDomain);
        if (rushQuote.totalCost > 0) {
          refs.costList.hidden = false;
          renderCostChips(refs.costList, rushQuote.displayCost, pool);
        } else {
          refs.costList.hidden = true;
          renderCostChips(refs.costList, null, pool);
        }
      } else {
        refs.costList.hidden = true;
        if (refs.rushBtn) refs.rushBtn.hidden = true;
      }
    } else if (isMax) {
      refs.costList.hidden = true;
      refs.progress.wrap.hidden = true;
      refs.progress.fill.style.width = '0%';
      refs.actionBtn.hidden = false;
      refs.actionBtn.disabled = true;
      refs.actionBtn.textContent = 'Constructed';
      if (refs.rushBtn) refs.rushBtn.hidden = true;
    } else {
      refs.progress.wrap.hidden = true;
      refs.progress.fill.style.width = '0%';
      refs.costList.hidden = false;
      refs.actionBtn.hidden = false;
      renderCostChips(refs.costList, cost, pool);
      refs.actionBtn.disabled = !canUpgrade;
      refs.actionBtn.textContent = `Upgrade to Lv. ${nextLevel} (${fmtDuration(duration)})`;
      if (refs.rushBtn) refs.rushBtn.hidden = true;
    }
  }

  function updateStorageLine(planet, derived) {
    updatePowerStrip(dom.powerDemand, dom.powerSupply, dom.powerStatus, derived);
    updateResourceStrip(PLANET_STORAGE_REFS, planet.resources, derived.caps, derived.ratesPerTick, {
      overdrive: derived.overdrive,
      marquee: planetMarquee
    });
  }

  function updateBuildings(planet, derived, orbitalDerived) {
    const activeBuilds = planet.activeBuilds || {};
    const liftEntry = orbitalDerived.planetUplifts[planet.id] || null;
    const techMods = Engine.getTechModifiers(state);

    for (const id of Engine.BUILDING_ORDER) {
      const def = Engine.BUILDING_DEFS[id];
      const refs = buildingEls[id];
      if (!refs) continue;

      const unlocked = Engine.isBuildingUnlocked(state, id, isUnlockAll);
      refs.row.hidden = !unlocked;
      if (!unlocked) continue;

      const level = planet.buildings[id] || 0;
      const isMax = level >= def.maxLevel;
      const activeJob = activeBuilds[id] || null;

      refs.levelPill.textContent = `Lv ${level}`;
      refs.levelPill.classList.remove('is-online', 'is-warning');
      refs.row.classList.toggle('is-complete', id === 'space_elevator' && level >= 1 && liftEntry && liftEntry.status === 'lifting');

      if (refs.yieldBadge && def.outputResource) {
        setYieldBadge(refs.yieldBadge, planet.multipliers[def.outputResource]);
      }

      if (id === 'solar') {
        const curMw = Engine.getSolarPowerSupply(level, planet.multipliers.power, techMods.solarOutputMult);
        const nextMw = Engine.getSolarPowerSupply(level + 1, planet.multipliers.power, techMods.solarOutputMult);
        refs.primaryLabel.textContent = 'Output:';
        refs.primaryValue.textContent = `+${curMw.toLocaleString()} MW (+${(nextMw - curMw).toLocaleString()} next Lv)`;
        refs.primaryValue.classList.remove('is-overdrive-boosted');
      } else if (id === 'storage_depot') {
        const nextCap = Engine.getUnifiedStorageCap(level + 1, state);
        refs.primaryLabel.textContent = 'Capacity:';
        refs.primaryValue.textContent = `${fmt(derived.cap)} each (next: ${fmt(nextCap)})`;
        refs.primaryValue.classList.remove('is-overdrive-boosted');
      } else if (id === 'space_elevator') {
        const built = level >= 1;
        const enabled = planet.elevatorEnabled !== false;
        if (refs.liftStatusBadge && refs.elevatorToggleBtn) {
          refs.liftStatusBadge.hidden = !built;
          refs.elevatorToggleBtn.hidden = !built;
          if (built && liftEntry) {
            const meta = getLiftStatusMeta(liftEntry.status);
            refs.liftStatusBadge.textContent = meta.label;
            refs.liftStatusBadge.className = `lift-status-badge ${meta.cls}`;
            setToggleButton(refs.elevatorToggleBtn, enabled, 'Elevator: ON', 'Elevator: OFF');
          }
        }
        if (built && liftEntry) {
          const nextLiftCap = Engine.getElevatorLiftCapPerTick(level + 1, state);
          refs.primaryLabel.textContent = 'Lift Cap:';
          refs.primaryValue.textContent = `${fmtRate(liftEntry.liftCap.ferrite)} Fer / ${fmtRate(liftEntry.liftCap.silicates)} Sil / ${fmtRate(liftEntry.liftCap.volatiles)} Vol per ${TICK_SEC}s (next: ${fmtRate(nextLiftCap.ferrite)} each)`;
        } else {
          refs.primaryLabel.textContent = 'Status:';
          refs.primaryValue.textContent = 'Awaiting Construction';
        }
        refs.primaryValue.classList.remove('is-overdrive-boosted');
      } else {
        const resKey = def.outputResource;
        const isBrownout = Boolean(derived.isBrownout);
        const od = isBrownout ? 0 : Engine.getBuildingOverdrive(state, id, planet.id);
        const curOut = Engine.getExtractorOutputPerTick(id, level, planet.multipliers[resKey], {
          gridEfficiency: derived.gridEfficiency,
          overdrive: od,
          techMult: techMods.extractorOutputMult
        });
        const curUnboosted = Engine.getExtractorOutputPerTick(id, level, planet.multipliers[resKey], {
          gridEfficiency: derived.gridEfficiency,
          overdrive: 0,
          techMult: techMods.extractorOutputMult
        });
        const nextUnboosted = Engine.getExtractorOutputPerTick(id, level + 1, planet.multipliers[resKey], {
          gridEfficiency: derived.gridEfficiency,
          overdrive: 0,
          techMult: techMods.extractorOutputMult
        });
        const delta = Math.max(0, nextUnboosted - curUnboosted);
        refs.primaryLabel.textContent = 'Output:';
        refs.primaryValue.textContent = `${fmtRate(curOut)}/${TICK_SEC}s (+${fmtRate(delta)} next Lv)`;
        refs.primaryValue.classList.toggle('is-overdrive-boosted', level >= 1 && od > 1e-6);

        if (refs.overdrive) {
          const isBuilt = level >= 1;
          refs.overdrive.wrap.hidden = !isBuilt;
          refs.overdrive.wrap.classList.toggle('is-brownout', isBuilt && isBrownout);
          const isTargeted = Boolean(
            isBuilt &&
            !isBrownout &&
            state.overdriveTarget &&
            state.overdriveTarget.planetId === planet.id &&
            state.overdriveTarget.buildingId === id
          );
          const isActive = isBuilt && od > 1e-6;
          const isOdMax = isBuilt && od >= Engine.OVERDRIVE_MAX - 1e-6;
          const maxPct = Math.round(Engine.OVERDRIVE_MAX * 100);
          const pctInt = Math.min(maxPct, Math.round(od * 100));
          const fillPct = Math.min(100, Math.max(0, (od / Engine.OVERDRIVE_MAX) * 100));

          refs.row.classList.toggle('is-overdriving', isTargeted);
          refs.row.classList.toggle('is-overdrive-active', isActive);
          refs.row.classList.toggle('is-overdrive-max', isOdMax);

          refs.overdrive.fill.style.width = `${fillPct.toFixed(2)}%`;
          refs.overdrive.track.setAttribute('aria-valuenow', String(pctInt));
          refs.overdrive.track.setAttribute(
            'aria-valuetext',
            isBrownout ? 'Disabled during brownout' : `+${pctInt}% production (max +${maxPct}%)`
          );
          refs.overdrive.value.textContent = `+${pctInt}%`;

          const pill = refs.overdrive.ratePill;
          pill.className = 'overdrive-rate-pill';
          if (isBrownout) {
            pill.hidden = false;
            pill.textContent = 'Disabled — brownout';
            pill.classList.add('is-brownout');
            refs.overdrive.hints.hidden = true;
          } else {
            pill.hidden = true;
            pill.textContent = '';
            refs.overdrive.hints.hidden = isTargeted || isActive;
          }
        }
      }

      const activeDraw = id === 'space_elevator' && planet.elevatorEnabled === false ? 0 : level * def.powerDrawPerLevel;
      updatePowerWrap(
        refs,
        def,
        activeDraw,
        Engine.wouldUpgradeExceedPower(state, id, derived, planet.id),
        'Upgrading would push power consumption above grid capacity'
      );

      const cost = activeJob || isMax ? null : Engine.getBuildingCost(planet, id);
      const duration = activeJob || isMax ? 0 : Engine.getBuildingDuration(planet, id);
      const rushQuote = activeJob ? Engine.getBuildingRushQuote(state, id, isUnlockAll, planet.id) : null;
      updateBuildActionArea(refs, {
        activeJob,
        isMax,
        cost,
        duration,
        pool: planet.resources,
        nextLevel: level + 1,
        canUpgrade: Boolean(cost && Engine.canAfford(planet, cost)),
        rushQuote,
        rushDomain: 'building'
      });
    }
  }

  function updateSolarTab(orbitalDerived) {
    const station = state.solarStation;
    const techMods = Engine.getTechModifiers(state);
    updatePowerStrip(dom.stationPowerDemand, dom.stationPowerSupply, dom.stationPowerStatus, orbitalDerived);
    updateResourceStrip(ORBITAL_STORAGE_REFS, station.resources, orbitalDerived.caps, orbitalDerived.inflowPerTick, {
      marquee: solarMarquee
    });

    const shipyardUnlocked = orbitalDerived.shipyardLevel >= 1;
    if (dom.subtabShipyard) {
      dom.subtabShipyard.disabled = !shipyardUnlocked;
      dom.subtabShipyard.textContent = shipyardUnlocked ? 'Shipyard' : 'Shipyard 🔒';
      dom.subtabShipyard.classList.toggle('interactive-scale', shipyardUnlocked);
      dom.subtabShipyard.title = shipyardUnlocked
        ? 'Assemble ships from Orbital Storage'
        : 'Unlocks after building a 2nd Space Elevator → Orbital Shipyard → Shipyard Lv 1';
      if (!shipyardUnlocked && activeSolarSubtab === 'shipyard') {
        selectSolarSubtab('station');
      }
    }

    for (const id of Engine.STATION_BUILDING_ORDER) {
      const def = Engine.STATION_BUILDING_DEFS[id];
      const refs = stationBuildingEls[id];
      if (!refs) continue;
      const unlocked = Engine.isStationBuildingUnlocked(state, id, isUnlockAll);
      refs.row.hidden = !unlocked;
      if (!unlocked) continue;
      const level = station.buildings[id] || 0;
      const activeJob = station.activeBuilds[id] || null;

      refs.levelPill.textContent = `Lv ${level}`;
      if (id === 'solar_satellites') {
        const curMw = Engine.getSatellitePowerSupply(level, techMods.solarOutputMult);
        const nextMw = Engine.getSatellitePowerSupply(level + 1, techMods.solarOutputMult);
        refs.primaryLabel.textContent = 'Output:';
        refs.primaryValue.textContent = `+${curMw.toLocaleString()} MW (+${(nextMw - curMw).toLocaleString()} next Lv)`;
      } else if (id === 'orbital_storage') {
        const nextCap = Engine.getOrbitalStorageCap(level + 1, state);
        refs.primaryLabel.textContent = 'Capacity:';
        refs.primaryValue.textContent = `${fmt(orbitalDerived.cap)} each (next: ${fmt(nextCap)})`;
      } else if (id === 'orbital_drop_pods') {
        const built = level >= 1;
        if (refs.dropStatusBadge && refs.dropToggleBtn) {
          refs.dropStatusBadge.hidden = !built;
          refs.dropToggleBtn.hidden = !built;
          if (built) {
            const meta = getDropStatusMeta(orbitalDerived.dropStatus);
            refs.dropStatusBadge.textContent = meta.label;
            refs.dropStatusBadge.className = `lift-status-badge ${meta.cls}`;
            setToggleButton(refs.dropToggleBtn, orbitalDerived.dropPodsEnabled, 'Drops: Active', 'Drops: Paused');
          }
        }
        refs.primaryLabel.textContent = 'Drop Budget:';
        if (built) {
          const netBudget = orbitalDerived.dropBudget * Engine.DROP_DELIVERY_RATIO;
          const nextBudget = Engine.getDropPodBudget(level + 1, state);
          refs.primaryValue.textContent = `${fmt(orbitalDerived.dropBudget)} gross (${fmt(netBudget)} net) / ${DROP_CYCLE_SEC}s (next: ${fmt(nextBudget)})`;
        } else {
          refs.primaryValue.textContent = `${fmt(Engine.getDropPodBudget(1, state))} gross / ${DROP_CYCLE_SEC}s at Lv 1 (${DROP_LOSS_PCT}% pod loss)`;
        }
      } else if (id === 'shipyard') {
        refs.primaryLabel.textContent = 'Assembly:';
        if (level >= 1) {
          const nextHp = Engine.getShipyardBaseHullPointsPerTick(level + 1, techMods.shipyardHullMult);
          const brownoutNote = orbitalDerived.isBrownout ? ' (brownout)' : '';
          refs.primaryValue.textContent = `${fmtRate(orbitalDerived.shipyardHpPerTick)} HP/${TICK_SEC}s${brownoutNote} (next: ${fmtRate(nextHp)} HP/${TICK_SEC}s)`;
        } else {
          refs.primaryValue.textContent = `${fmtRate(Engine.getShipyardBaseHullPointsPerTick(1, techMods.shipyardHullMult))} HP/${TICK_SEC}s at Lv 1 (constant ${SHIPYARD_POWER_PER_LV} MW/Lv)`;
        }
      }

      const activeDraw = id === 'orbital_drop_pods' ? orbitalDerived.dropPowerDraw : level * def.powerDrawPerLevel;
      updatePowerWrap(
        refs,
        def,
        activeDraw,
        Engine.wouldStationUpgradeExceedPower(state, id, orbitalDerived),
        'Upgrading would push Station power consumption above capacity'
      );

      const cost = activeJob ? null : Engine.getStationBuildingCost(state, id);
      const duration = activeJob ? 0 : Engine.getStationBuildingDuration(state, id);
      const rushQuote = activeJob ? Engine.getStationBuildingRushQuote(state, id, isUnlockAll) : null;
      updateBuildActionArea(refs, {
        activeJob,
        cost,
        duration,
        pool: station.resources,
        nextLevel: level + 1,
        canUpgrade: Boolean((station.unlocked || isUnlockAll) && cost && Engine.canAfford(station, cost)),
        rushQuote,
        rushDomain: 'station'
      });
    }

    updateLogisticsPanel(orbitalDerived);
    updateShipyardPanel(orbitalDerived);
    updateFleetPanel();
  }

  function handleQueueShipBuild(shipId) {
    performAction((now) => {
      const res = Engine.queueShipBuild(state, shipId, now, isUnlockAll);
      if (!res.ok) {
        if (res.reason === 'queue_full') {
          showToast(`Shipyard queue is full (${Engine.MAX_SHIP_QUEUE_LENGTH}/${Engine.MAX_SHIP_QUEUE_LENGTH}).`);
        }
        return false;
      }
      return res;
    }, {
      after: (res) => {
        const def = Engine.SHIP_DEFS[shipId];
        const name = def ? def.name : shipId;
        if (res.status === 'started') {
          showToast(`Started assembling ${name}`);
        } else if (res.status === 'waiting_resources') {
          showToast(`Queued ${name} — awaiting Orbital Storage resources`);
        } else {
          showToast(`Queued ${name} (#${res.queueLength} in queue)`);
        }
      }
    });
  }

  function handleCancelQueuedShip(queueIndex) {
    if (!state || saveWriteLocked) return;
    const preQueue = state.solarStation && Array.isArray(state.solarStation.shipQueue)
      ? state.solarStation.shipQueue
      : [];
    const prevQueueLen = preQueue.length;
    const intendedShipId = preQueue[queueIndex] || null;
    const now = Date.now();
    flushPendingTick(now);
    const nextQueue = state.solarStation && Array.isArray(state.solarStation.shipQueue)
      ? state.solarStation.shipQueue
      : [];
    const promoted = Math.max(0, prevQueueLen - nextQueue.length);
    const adjustedIndex = queueIndex - promoted;
    if (adjustedIndex < 0) {
      const def = Engine.SHIP_DEFS[intendedShipId];
      showToast(`${def ? def.name : 'Ship'} order already entered assembly`);
      return;
    }
    const shipId = nextQueue[adjustedIndex];
    if (!Engine.cancelQueuedShip(state, adjustedIndex)) return;
    const def = Engine.SHIP_DEFS[shipId];
    showToast(`Cancelled queued ${def ? def.name : 'ship'} order`);
    updateUI();
    saveState();
  }

  function handleRushShipBuild() {
    performAction((now) => {
      const station = state.solarStation;
      const active = station && station.activeShipBuild ? station.activeShipBuild : null;
      const shipId = active ? active.shipId : null;
      if (!shipId || !Engine.rushShipBuild(state, now, isUnlockAll)) return false;
      return shipId;
    }, {
      after: (shipId) => {
        const def = Engine.SHIP_DEFS[shipId];
        showToast(`Rushed ${def ? def.name : 'ship'} assembly (-50% remaining HP)`);
      }
    });
  }

  function ensureShipyardShell() {
    if (!dom.solarShipyardContent || (shipyardView.slipwayEls && shipyardView.blueprintListEl)) return;
    dom.solarShipyardContent.innerHTML = '';

    const card = document.createElement('section');
    card.className = 'slipway-card is-idle';
    card.setAttribute('aria-label', 'Shipyard slipway and queue');

    const top = document.createElement('div');
    top.className = 'drop-cycle-top';
    const titleRow = document.createElement('div');
    titleRow.className = 'drop-cycle-title-row';
    const title = document.createElement('h2');
    title.className = 'drop-cycle-title';
    title.textContent = 'Shipyard Slipway';
    const levelPill = document.createElement('span');
    levelPill.className = 'level-pill';
    const statusBadge = document.createElement('span');
    statusBadge.className = 'lift-status-badge is-idle';
    titleRow.append(title, levelPill, statusBadge);

    const queueCountPill = document.createElement('span');
    queueCountPill.className = 'level-pill';
    top.append(titleRow, queueCountPill);

    const progWrap = document.createElement('div');
    progWrap.className = 'drop-cycle-progress-wrap';
    const progMeta = document.createElement('div');
    progMeta.className = 'drop-cycle-progress-meta';
    const progLabel = document.createElement('label');
    progLabel.htmlFor = 'shipyardProgress';
    progLabel.textContent = 'Active Assembly';
    const progText = document.createElement('span');
    progMeta.append(progLabel, progText);

    const progress = document.createElement('progress');
    progress.id = 'shipyardProgress';
    progress.className = 'drop-cycle-progress';
    progress.max = 1200;
    progress.value = 0;

    const rushRow = document.createElement('div');
    rushRow.className = 'slipway-rush-row';
    rushRow.hidden = true;
    const rushCostList = document.createElement('div');
    rushCostList.className = 'cost-list';
    const rushBtn = document.createElement('button');
    rushBtn.type = 'button';
    rushBtn.className = 'btn btn-primary build-rush-btn interactive-scale';
    rushBtn.textContent = 'Rush (-50%)';
    rushBtn.addEventListener('click', handleRushShipBuild);
    rushRow.append(rushCostList, rushBtn);

    progWrap.append(progMeta, progress, rushRow);

    const waitingBox = document.createElement('div');
    waitingBox.className = 'slipway-waiting';
    waitingBox.hidden = true;
    const waitingText = document.createElement('span');
    const waitingCostList = document.createElement('div');
    waitingCostList.className = 'cost-list';
    waitingBox.append(waitingText, waitingCostList);

    const idleHint = document.createElement('div');
    idleHint.className = 'drop-cycle-meta';

    const queueSection = document.createElement('div');
    queueSection.className = 'ship-queue-section';
    const queueHeader = document.createElement('div');
    queueHeader.className = 'ship-queue-header';
    const queueTitle = document.createElement('span');
    queueTitle.className = 'ship-queue-title';
    queueTitle.textContent = 'Queued Orders';
    const queueHint = document.createElement('span');
    queueHint.textContent = 'Cost is deducted when a ship enters assembly';
    queueHeader.append(queueTitle, queueHint);

    const queueList = document.createElement('div');
    queueList.className = 'ship-queue-list';
    queueSection.append(queueHeader, queueList);

    card.append(top, progWrap, waitingBox, idleHint, queueSection);

    const bpHeader = document.createElement('div');
    bpHeader.className = 'logistics-section-header';
    const bpTitle = document.createElement('h2');
    bpTitle.className = 'logistics-section-title';
    bpTitle.textContent = 'Ship Blueprints';
    bpHeader.appendChild(bpTitle);

    shipyardView.blueprintListEl = document.createElement('div');
    shipyardView.blueprintListEl.className = 'buildings-list';
    shipyardView.blueprintEls = {};

    for (const shipId of Engine.SHIP_ORDER) {
      const def = Engine.SHIP_DEFS[shipId];
      if (!def) continue;
      const artPath = ART_PATHS[shipId] || null;
      const row = document.createElement('article');
      row.className = 'building-row';
      row.dataset.shipBlueprintId = shipId;

      if (artPath) {
        row.appendChild(createArtThumb(artPath, def.name, false));
      }

      const info = document.createElement('div');
      info.className = 'building-info';

      const titleRowBp = document.createElement('div');
      titleRowBp.className = 'building-title-row';
      const titleBp = document.createElement('h2');
      titleBp.className = 'building-name';
      titleBp.textContent = def.name;
      const rolePill = document.createElement('span');
      rolePill.className = 'level-pill';
      rolePill.textContent = def.role;
      const dockedPill = document.createElement('span');
      dockedPill.className = 'yield-badge';
      dockedPill.textContent = 'Docked: 0';
      titleRowBp.append(titleBp, rolePill, dockedPill);

      const desc = document.createElement('p');
      desc.className = 'building-desc';
      desc.textContent = def.shortDesc;

      const statsInline = document.createElement('div');
      statsInline.className = 'building-stats-inline';
      const hpWrap = document.createElement('span');
      hpWrap.className = 'stat-inline';
      const hpLabel = document.createElement('span');
      hpLabel.className = 'stat-label';
      hpLabel.textContent = 'Hull Points:';
      const hpVal = document.createElement('span');
      hpVal.className = 'stat-value';
      hpVal.textContent = `${fmt(def.hullPoints)} HP`;
      hpWrap.append(hpLabel, hpVal);

      const etaWrap = document.createElement('span');
      etaWrap.className = 'stat-inline';
      const etaLabel = document.createElement('span');
      etaLabel.className = 'stat-label';
      etaLabel.textContent = 'Est. Time:';
      const etaVal = document.createElement('span');
      etaVal.className = 'stat-value';
      etaWrap.append(etaLabel, etaVal);

      statsInline.append(hpWrap, etaWrap);
      info.append(titleRowBp, desc, statsInline);

      const actionCol = document.createElement('div');
      actionCol.className = 'building-action-col';
      const costList = document.createElement('div');
      costList.className = 'cost-list';
      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'btn btn-primary interactive-scale';
      actionBtn.addEventListener('click', () => handleQueueShipBuild(shipId));
      actionCol.append(costList, actionBtn);

      row.append(info, actionCol);
      shipyardView.blueprintListEl.appendChild(row);
      shipyardView.blueprintEls[shipId] = { dockedPill, etaVal, costList, actionBtn };
    }

    dom.solarShipyardContent.append(card, bpHeader, shipyardView.blueprintListEl);
    shipyardView.slipwayEls = {
      card,
      levelPill,
      statusBadge,
      queueCountPill,
      progWrap,
      progLabel,
      progText,
      progress,
      rushRow,
      rushCostList,
      rushBtn,
      waitingBox,
      waitingText,
      waitingCostList,
      idleHint,
      queueList
    };
    shipyardView.lastQueueSig = '';
  }

  function updateShipyardPanel(orbitalDerived) {
    if (!dom.solarShipyardContent) return;
    ensureShipyardShell();
    if (!shipyardView.slipwayEls) return;

    const station = state.solarStation;
    const refs = shipyardView.slipwayEls;
    const active = orbitalDerived.activeShipBuild;
    const queue = Array.isArray(orbitalDerived.shipQueue) ? orbitalDerived.shipQueue : [];
    const hpPerTick = orbitalDerived.shipyardHpPerTick;
    const isBrownout = orbitalDerived.isBrownout;
    const statusKey = orbitalDerived.shipyardStatus === 'assembling' && isBrownout
      ? 'assembling_brownout'
      : orbitalDerived.shipyardStatus;
    const meta = SHIPYARD_STATUS_META[statusKey] || SHIPYARD_STATUS_META.idle;

    refs.card.className = `slipway-card${statusKey === 'idle' ? ' is-idle' : ''}${isBrownout && active ? ' is-brownout' : ''}${statusKey === 'waiting_resources' ? ' is-waiting' : ''}`;
    refs.levelPill.textContent = `Lv ${orbitalDerived.shipyardLevel}`;
    refs.statusBadge.textContent = meta.label;
    refs.statusBadge.className = `lift-status-badge ${meta.cls}`;
    refs.queueCountPill.textContent = `Queue: ${queue.length} / ${Engine.MAX_SHIP_QUEUE_LENGTH}`;

    if (active) {
      const def = Engine.SHIP_DEFS[active.shipId];
      const targetHp = active.totalHullPoints || (def ? def.hullPoints : 1);
      const curHp = Math.min(targetHp, Math.max(0, active.hullPoints || 0));
      const etaSec = orbitalDerived.activeShipEtaSeconds !== null && orbitalDerived.activeShipEtaSeconds !== undefined
        ? orbitalDerived.activeShipEtaSeconds
        : Engine.getShipBuildEtaSeconds(targetHp - curHp, hpPerTick);
      const etaText = Number.isFinite(etaSec) ? `ETA ~${fmtDuration(etaSec)}` : 'Stalled (0 MW)';
      refs.progWrap.hidden = false;
      refs.waitingBox.hidden = true;
      refs.progLabel.textContent = def ? def.name : active.shipId;
      refs.progText.textContent = `${fmt(curHp)} / ${fmt(targetHp)} HP • ${etaText}`;
      refs.progress.max = targetHp;
      refs.progress.value = curHp;
      refs.progress.className = `drop-cycle-progress${isBrownout ? ' is-brownout' : ''}`;
      const rushQuote = Engine.getShipRushQuote(state, isUnlockAll);
      if (refs.rushRow && rushQuote.unlocked) {
        refs.rushRow.hidden = false;
        refs.rushBtn.disabled = !rushQuote.canRush;
        refs.rushBtn.setAttribute('aria-label', `Rush (-50%) — ${def ? def.name : active.shipId} assembly`);
        refs.rushBtn.title = getRushButtonTitle(rushQuote, 'ship');
        if (rushQuote.totalCost > 0) {
          refs.rushCostList.hidden = false;
          renderCostChips(refs.rushCostList, rushQuote.displayCost, station.resources);
        } else {
          refs.rushCostList.hidden = true;
          renderCostChips(refs.rushCostList, null, station.resources);
        }
      } else if (refs.rushRow) {
        refs.rushRow.hidden = true;
      }
      refs.idleHint.hidden = false;
      refs.idleHint.textContent = `Rate: ${fmtRate(hpPerTick)} HP/${TICK_SEC}s • Power: ${orbitalDerived.shipyardPowerDraw} MW constant${isBrownout ? ' • Brownout reduces assembly speed proportionally' : ''}`;
    } else if (queue.length > 0) {
      const headId = queue[0];
      const def = Engine.SHIP_DEFS[headId];
      refs.progWrap.hidden = true;
      if (refs.rushRow) refs.rushRow.hidden = true;
      refs.waitingBox.hidden = false;
      refs.waitingText.textContent = `Next: ${def ? def.name : headId} — waiting for Orbital Storage (retries every ${TICK_SEC}s tick)`;
      renderCostChips(refs.waitingCostList, def ? def.cost : null, station.resources);
      refs.idleHint.hidden = false;
      refs.idleHint.textContent = `Rate: ${fmtRate(hpPerTick)} HP/${TICK_SEC}s • Power: ${orbitalDerived.shipyardPowerDraw} MW constant (no refund needed on cancel)`;
    } else {
      refs.progWrap.hidden = true;
      if (refs.rushRow) refs.rushRow.hidden = true;
      refs.waitingBox.hidden = true;
      refs.idleHint.hidden = false;
      refs.idleHint.textContent = `Slipway idle — select a blueprint below to start or queue assembly. Rate: ${fmtRate(hpPerTick)} HP/${TICK_SEC}s • Power: ${orbitalDerived.shipyardPowerDraw} MW constant.`;
    }

    const waitingHead = !active && queue.length > 0;
    const queueSig = `${waitingHead ? 1 : 0}:${queue.join('|')}`;
    if (queueSig !== shipyardView.lastQueueSig) {
      shipyardView.lastQueueSig = queueSig;
      refs.queueList.innerHTML = '';
      if (queue.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'ship-queue-empty';
        empty.textContent = 'No orders queued.';
        refs.queueList.appendChild(empty);
      } else {
        queue.forEach((shipId, idx) => {
          const def = Engine.SHIP_DEFS[shipId];
          const pill = document.createElement('span');
          pill.className = `ship-queue-pill${waitingHead && idx === 0 ? ' is-head' : ''}`;
          const label = document.createElement('span');
          label.textContent = `#${idx + 1} ${def ? def.name : shipId}`;
          const cancelBtn = document.createElement('button');
          cancelBtn.type = 'button';
          cancelBtn.className = 'ship-queue-cancel interactive-scale';
          cancelBtn.textContent = '×';
          cancelBtn.setAttribute('aria-label', `Cancel queued ${def ? def.name : shipId} order #${idx + 1}`);
          cancelBtn.title = 'Remove from queue (no resources were deducted)';
          cancelBtn.addEventListener('click', () => handleCancelQueuedShip(idx));
          pill.append(label, cancelBtn);
          refs.queueList.appendChild(pill);
        });
      }
    }

    for (const shipId of Engine.SHIP_ORDER) {
      const def = Engine.SHIP_DEFS[shipId];
      const bp = shipyardView.blueprintEls[shipId];
      if (!def || !bp) continue;
      const docked = Math.floor((station.ships && station.ships[shipId]) || 0);
      bp.dockedPill.textContent = `Docked: ${docked}`;
      const etaSec = Engine.getShipBuildEtaSeconds(def.hullPoints, hpPerTick);
      bp.etaVal.textContent = Number.isFinite(etaSec)
        ? `${fmtDuration(etaSec)}${isBrownout ? ' (brownout)' : ''}`
        : 'Stalled';
      renderCostChips(bp.costList, def.cost, station.resources);
      const check = Engine.canQueueShipBuild(state, shipId, isUnlockAll);
      bp.actionBtn.disabled = !check.ok;
      if (!check.ok && check.reason === 'queue_full') {
        bp.actionBtn.textContent = `Queue Full (${Engine.MAX_SHIP_QUEUE_LENGTH})`;
        bp.actionBtn.title = 'Maximum slipway queue reached';
      } else if (check.willStartImmediately) {
        bp.actionBtn.textContent = 'Build +1';
        bp.actionBtn.title = 'Deducts flat cost from Orbital Storage and starts immediately';
      } else if (check.reason === 'waiting_resources') {
        bp.actionBtn.textContent = 'Queue +1';
        bp.actionBtn.title = 'Queues without deducting cost — starts automatically once Orbital Storage can afford it';
      } else {
        bp.actionBtn.textContent = 'Queue +1';
        bp.actionBtn.title = 'Appends to queue — cost is deducted only when assembly begins';
      }
    }
  }

  function updateFleetPanel() {
    if (!dom.solarFleetContent) return;
    const fleet = Engine.getOrbitalFleetList(state);
    const uncolonized = Engine.getUncolonizedPlanets(state, 0);
    const shipyardBuilt = ((state.solarStation && state.solarStation.buildings && state.solarStation.buildings.shipyard) || 0) >= 1;
    const sig = `${fleet.map((s) => s.uid).join('|')}@${uncolonized.length}@${shipyardBuilt ? 1 : 0}`;
    if (sig === fleetView.lastSig) return;
    fleetView.lastSig = sig;
    dom.solarFleetContent.innerHTML = '';

    if (fleet.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'tech-hint-box';
      empty.textContent = shipyardBuilt
        ? 'No ships docked in high orbit. Queue a Colony Ship on the Shipyard sub-tab.'
        : 'No ships docked in high orbit. Build a 2nd Space Elevator on a colony to unlock the Orbital Shipyard.';
      dom.solarFleetContent.appendChild(empty);
      return;
    }

    for (const ship of fleet) {
      const artPath = ART_PATHS[ship.type] || null;
      const card = document.createElement('article');
      card.className = 'building-row';
      card.dataset.shipUid = ship.uid;

      if (artPath) {
        card.appendChild(createArtThumb(artPath, ship.name, false));
      }

      const info = document.createElement('div');
      info.className = 'building-info';

      const titleRow = document.createElement('div');
      titleRow.className = 'building-title-row';
      const title = document.createElement('h2');
      title.className = 'building-name';
      title.textContent = ship.name;
      const rolePill = document.createElement('span');
      rolePill.className = 'level-pill';
      rolePill.textContent = ship.role;
      const statusBadge = document.createElement('span');
      statusBadge.className = 'lift-status-badge is-lifting';
      statusBadge.textContent = ship.status;
      titleRow.append(title, rolePill, statusBadge);

      const desc = document.createElement('p');
      desc.className = 'building-desc';
      desc.textContent = ship.shortDesc;
      info.append(titleRow, desc);

      const actions = document.createElement('div');
      actions.className = 'building-action-col';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary interactive-scale';
      if (uncolonized.length > 0) {
        btn.textContent = 'Choose Planet…';
        btn.addEventListener('click', () => {
          const target = uncolonized[0];
          selectedPlanetId = target.id;
          renderPlanetHeader();
          updateUI();
          selectTab(document.getElementById('tab-planet'));
          if (dom.planetNextBtn && !dom.planetNextBtn.hidden) {
            dom.planetNextBtn.focus();
          }
        });
      } else {
        btn.disabled = true;
        btn.textContent = 'All Planets Colonized';
      }
      actions.appendChild(btn);

      card.append(info, actions);
      dom.solarFleetContent.appendChild(card);
    }
  }

  function updateUncolonizedPanel(planetDef) {
    if (!dom.uncolonizedYieldsGrid || !dom.colonizePlanetBtn || !dom.colonizeShipStatus) return;
    const techMods = Engine.getTechModifiers(state);
    const sig = `${planetDef.id}@${techMods.solarOutputMult}@${techMods.extractorOutputMult}`;
    if (surveyView.lastSig !== sig) {
      surveyView.lastSig = sig;
      dom.uncolonizedYieldsGrid.innerHTML = '';

      const items = [
        {
          dot: 'power',
          label: 'Power',
          mult: planetDef.multipliers.power,
          rate: `${Engine.getSolarPowerSupply(1, planetDef.multipliers.power, techMods.solarOutputMult).toLocaleString()} MW at Lv 1`
        },
        {
          dot: 'ferrite',
          label: 'Fer',
          mult: planetDef.multipliers.ferrite,
          rate: `${fmtRate(Engine.getExtractorOutputPerTick('ferrite_miner', 1, planetDef.multipliers.ferrite, { techMult: techMods.extractorOutputMult }))}/${TICK_SEC}s at Lv 1`
        },
        {
          dot: 'silicates',
          label: 'Sil',
          mult: planetDef.multipliers.silicates,
          rate: `${fmtRate(Engine.getExtractorOutputPerTick('silicate_extractor', 1, planetDef.multipliers.silicates, { techMult: techMods.extractorOutputMult }))}/${TICK_SEC}s at Lv 1`
        },
        {
          dot: 'volatiles',
          label: 'Vol',
          mult: planetDef.multipliers.volatiles,
          rate: `${fmtRate(Engine.getExtractorOutputPerTick('volatile_harvester', 1, planetDef.multipliers.volatiles, { techMult: techMods.extractorOutputMult }))}/${TICK_SEC}s at Lv 1`
        }
      ];

      for (const item of items) {
        const card = document.createElement('div');
        card.className = 'survey-yield-card';

        const top = document.createElement('div');
        top.className = 'survey-yield-top';
        const label = document.createElement('span');
        label.className = 'survey-yield-label';
        const dot = document.createElement('span');
        dot.className = `storage-dot ${item.dot}`;
        dot.setAttribute('aria-hidden', 'true');
        label.append(dot, document.createTextNode(item.label));

        const badge = document.createElement('span');
        badge.className = 'yield-badge';
        setYieldBadge(badge, item.mult);
        top.append(label, badge);

        const rate = document.createElement('div');
        rate.className = 'survey-yield-rate';
        rate.textContent = item.rate;

        card.append(top, rate);
        dom.uncolonizedYieldsGrid.appendChild(card);
      }
    }

    const dockedColonyShips = Math.floor(
      (state.solarStation && state.solarStation.ships && state.solarStation.ships.colony_ship) || 0
    );
    const shipyardBuilt = ((state.solarStation && state.solarStation.buildings && state.solarStation.buildings.shipyard) || 0) >= 1;
    const canColonize = Engine.canColonizePlanet(state, planetDef.id);
    dom.colonizeShipStatus.textContent = dockedColonyShips > 0
      ? `Docked Colony Ships: ${dockedColonyShips} — deploys a Colony Lander with ${Engine.COLONY_STARTER_FERRITE} Fer.`
      : (shipyardBuilt
        ? 'No Colony Ship docked — assemble one on Solar Station → Shipyard.'
        : 'No Colony Ship docked — build a 2nd Space Elevator to unlock Orbital Shipyard.');
    dom.colonizePlanetBtn.disabled = !canColonize;
    dom.colonizePlanetBtn.textContent = `Colonize ${planetDef.name}`;
  }

  function getDropStatusMeta(status) {
    return DROP_STATUS_META[status] || DROP_STATUS_META.not_built;
  }

  function moveCardBefore(listEl, cardEl, refEl) {
    if (!listEl || !cardEl || cardEl === refEl) return;
    if (typeof listEl.moveBefore === 'function') {
      listEl.moveBefore(cardEl, refEl || null);
    } else if (refEl) {
      refEl.before(cardEl);
    } else {
      listEl.append(cardEl);
    }
  }

  function announcePriority(message) {
    if (!logisticsView.liveEl) return;
    if (logisticsView.announceTimerId !== null) {
      clearTimeout(logisticsView.announceTimerId);
      logisticsView.announceTimerId = null;
    }
    logisticsView.liveEl.textContent = '';
    logisticsView.announceTimerId = setTimeout(() => {
      logisticsView.announceTimerId = null;
      if (logisticsView.liveEl) logisticsView.liveEl.textContent = message;
    }, 500);
  }

  function flipAnimateReorder(beforeRects, movedCard, releasedRect) {
    if (!logisticsView.listEl || (reducedMotionQuery && reducedMotionQuery.matches)) {
      if (movedCard) {
        movedCard.classList.remove('is-drop-settling');
        movedCard.style.translate = '';
      }
      return;
    }
    const cards = Array.from(logisticsView.listEl.querySelectorAll('.logistics-priority-card'));
    for (const card of cards) {
      const pId = card.dataset.planetId;
      const oldRect = card === movedCard && releasedRect ? releasedRect : beforeRects.get(pId);
      if (!oldRect) continue;
      card.getAnimations().forEach((anim) => anim.finish());
      const newRect = card.getBoundingClientRect();
      const dx = oldRect.left - newRect.left;
      const dy = oldRect.top - newRect.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
        if (card === movedCard) card.classList.remove('is-drop-settling');
        continue;
      }
      const token = card.dataset.dragToken || '';
      const anim = card.animate(
        [{ translate: `${dx}px ${dy}px` }, { translate: '0px 0px' }],
        { duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
      );
      if (card === movedCard) {
        anim.addEventListener('finish', () => {
          if ((card.dataset.dragToken || '') === token && (!logisticsView.activeDrag || logisticsView.activeDrag.card !== card)) {
            card.classList.remove('is-drop-settling');
          }
        });
        anim.addEventListener('cancel', () => {
          if ((card.dataset.dragToken || '') === token && (!logisticsView.activeDrag || logisticsView.activeDrag.card !== card)) {
            card.classList.remove('is-drop-settling');
          }
        });
      }
    }
  }

  function clearDropMarker() {
    if (!logisticsView.listEl) return;
    logisticsView.listEl.removeAttribute('data-drop');
    logisticsView.listEl.style.removeProperty('--drop-y');
  }

  function updateDropMarker(drag, clientY) {
    if (!logisticsView.listEl) return;
    const cards = Array.from(logisticsView.listEl.querySelectorAll('.logistics-priority-card'));
    const listRect = logisticsView.listEl.getBoundingClientRect();
    const clampedY = Math.max(0, Math.min(listRect.height, clientY - listRect.top));

    let dropIndex = cards.length;
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      const midY = c.offsetTop + c.offsetHeight / 2;
      if (clampedY < midY) {
        dropIndex = i;
        break;
      }
    }
    drag.dropIndex = dropIndex;

    // Hide marker for no-op drop positions (the item's own slot)
    if (dropIndex === drag.startIndex || dropIndex === drag.startIndex + 1 || cards.length < 2) {
      clearDropMarker();
      return;
    }

    let markerY = 0;
    if (dropIndex === 0) {
      markerY = Math.max(0, cards[0].offsetTop - 6);
    } else if (dropIndex >= cards.length) {
      const last = cards[cards.length - 1];
      markerY = last.offsetTop + last.offsetHeight + 6;
    } else {
      const prev = cards[dropIndex - 1];
      const next = cards[dropIndex];
      const prevBottom = prev.offsetTop + prev.offsetHeight;
      markerY = (prevBottom + next.offsetTop) / 2;
    }
    logisticsView.listEl.setAttribute('data-drop', 'vertical');
    logisticsView.listEl.style.setProperty('--drop-y', `${markerY.toFixed(1)}px`);
  }

  function detachDropDragListeners() {
    document.removeEventListener('pointermove', onDropDragPointerMove);
    document.removeEventListener('pointerup', onDropDragPointerUp);
    document.removeEventListener('pointercancel', onDropDragPointerCancel);
    document.removeEventListener('keydown', onDropDragKeyDown);
  }

  function finishDropDrag(mode) {
    if (!logisticsView.activeDrag) return;
    const drag = logisticsView.activeDrag;
    logisticsView.activeDrag = null;
    detachDropDragListeners();
    document.documentElement.classList.remove('is-reordering-drag');
    clearDropMarker();

    const card = drag.card;
    const releasedRect = card.getBoundingClientRect();
    card.classList.remove('is-dragging');
    card.classList.add('is-drop-settling');
    card.style.translate = '';

    try {
      if (drag.handle.hasPointerCapture(drag.pointerId)) {
        drag.handle.releasePointerCapture(drag.pointerId);
      }
    } catch {
      // ignore if capture already released
    }

    const planet = Engine.getPlanetById(state, drag.planetId);
    const planetName = planet ? planet.name : 'Planet';
    const cards = logisticsView.listEl ? Array.from(logisticsView.listEl.querySelectorAll('.logistics-priority-card')) : [];
    const total = cards.length;

    if (mode === 'commit' && !saveWriteLocked && logisticsView.listEl && total >= 2) {
      const targetIndex = drag.dropIndex > drag.startIndex ? drag.dropIndex - 1 : drag.dropIndex;
      if (targetIndex !== drag.startIndex) {
        const beforeRects = new Map();
        for (const c of cards) {
          beforeRects.set(c.dataset.planetId, c.getBoundingClientRect());
        }
        const refCard = drag.dropIndex < cards.length ? cards[drag.dropIndex] : null;
        moveCardBefore(logisticsView.listEl, card, refCard);
        card.scrollIntoView({ block: 'nearest' });
        Engine.moveDropPriorityPlanet(state, drag.planetId, targetIndex);
        updateUI();
        saveState();
        flipAnimateReorder(beforeRects, card, releasedRect);
        announcePriority(`${planetName} moved to drop priority #${targetIndex + 1} of ${total}.`);
        return;
      }
    }

    flipAnimateReorder(new Map(), card, releasedRect);
    if (mode === 'cancel') {
      announcePriority(`${planetName} reorder cancelled; stayed at priority #${drag.startIndex + 1}.`);
    }
  }

  function cancelActiveDropDrag(announce = false) {
    if (!logisticsView.activeDrag) return;
    finishDropDrag(announce ? 'cancel' : 'abort');
  }

  function onDropDragPointerMove(e) {
    if (!logisticsView.activeDrag || e.pointerId !== logisticsView.activeDrag.pointerId) return;
    const dy = (e.clientY - logisticsView.activeDrag.startClientY) + (window.scrollY - logisticsView.activeDrag.startScrollY);
    logisticsView.activeDrag.card.style.translate = `0px ${dy}px`;
    updateDropMarker(logisticsView.activeDrag, e.clientY);
  }

  function onDropDragPointerUp(e) {
    if (!logisticsView.activeDrag || e.pointerId !== logisticsView.activeDrag.pointerId) return;
    finishDropDrag('commit');
  }

  function onDropDragPointerCancel(e) {
    if (!logisticsView.activeDrag || e.pointerId !== logisticsView.activeDrag.pointerId) return;
    finishDropDrag('cancel');
  }

  function onDropDragKeyDown(e) {
    if (logisticsView.activeDrag && e.key === 'Escape') {
      e.preventDefault();
      finishDropDrag('cancel');
    }
  }

  function startDropDrag(e, planetId, card, handle) {
    if (e.button !== 0 || saveWriteLocked || logisticsView.activeDrag || !logisticsView.listEl) return;
    const cards = Array.from(logisticsView.listEl.querySelectorAll('.logistics-priority-card'));
    if (cards.length < 2) return;
    const startIndex = cards.indexOf(card);
    if (startIndex === -1) return;

    e.preventDefault();
    card.getAnimations().forEach((anim) => anim.finish());
    const token = String(++logisticsView.dragTokenSeq);
    card.dataset.dragToken = token;
    card.classList.remove('is-drop-settling');
    card.classList.add('is-dragging');
    document.documentElement.classList.add('is-reordering-drag');

    logisticsView.activeDrag = {
      pointerId: e.pointerId,
      planetId,
      card,
      handle,
      startClientY: e.clientY,
      startScrollY: window.scrollY,
      startIndex,
      dropIndex: startIndex,
      token
    };

    try {
      handle.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }

    document.addEventListener('pointermove', onDropDragPointerMove);
    document.addEventListener('pointerup', onDropDragPointerUp);
    document.addEventListener('pointercancel', onDropDragPointerCancel);
    document.addEventListener('keydown', onDropDragKeyDown);
    updateDropMarker(logisticsView.activeDrag, e.clientY);
  }

  function handleToggleDropPods() {
    performAction(() => {
      const station = state.solarStation;
      if (!station || (station.buildings.orbital_drop_pods || 0) < 1) return false;
      const nextEnabled = station.dropPodsEnabled === false;
      Engine.setDropPodsEnabled(state, nextEnabled);
      return nextEnabled;
    }, {
      after: (nextEnabled) => {
        showToast(nextEnabled ? 'Orbital Drop Pods resumed' : `Orbital Drop Pods paused — ${DROP_POWER_PER_LV} MW/Lv shed`);
      }
    });
  }

  function handleToggleDropFilter(planetId, resourceKey) {
    performAction(() => {
      const planet = Engine.getPlanetById(state, planetId);
      if (!planet) return false;
      const currentlyOn = !(planet.dropReceiveFilter && planet.dropReceiveFilter[resourceKey] === false);
      return Engine.setPlanetDropReceiveFilter(state, planetId, resourceKey, !currentlyOn);
    });
  }

  function handleMoveDropPriority(planetId, delta, triggerBtn) {
    if (!logisticsView.listEl || logisticsView.activeDrag || saveWriteLocked) return;
    let movedMeta = null;
    performAction(() => {
      const order = Engine.syncDropPriorityOrder(state);
      const curIdx = order.indexOf(planetId);
      const targetIdx = curIdx + delta;
      if (curIdx === -1 || targetIdx < 0 || targetIdx >= order.length) return false;

      const cards = Array.from(logisticsView.listEl.querySelectorAll('.logistics-priority-card'));
      const beforeRects = new Map();
      for (const c of cards) beforeRects.set(c.dataset.planetId, c.getBoundingClientRect());
      const refs = logisticsView.els[planetId];
      const movedCard = refs ? refs.card : null;

      if (!Engine.moveDropPriorityPlanet(state, planetId, targetIdx)) return false;
      if (movedCard) {
        const refCard = delta < 0 ? cards[targetIdx] : (targetIdx + 1 < cards.length ? cards[targetIdx + 1] : null);
        moveCardBefore(logisticsView.listEl, movedCard, refCard);
        movedCard.scrollIntoView({ block: 'nearest' });
      }
      movedMeta = { beforeRects, movedCard, refs, targetIdx, total: order.length };
      return true;
    }, {
      after: () => {
        if (!movedMeta) return;
        const { beforeRects, movedCard, refs, targetIdx, total } = movedMeta;
        flipAnimateReorder(beforeRects, movedCard, null);
        if (triggerBtn && refs) {
          const focusTarget = triggerBtn.disabled
            ? (delta < 0 ? refs.downBtn : refs.upBtn)
            : triggerBtn;
          if (focusTarget && !focusTarget.disabled) {
            focusTarget.focus({ preventScroll: true });
          }
        }
        const planet = Engine.getPlanetById(state, planetId);
        announcePriority(`${planet ? planet.name : 'Planet'} moved to drop priority #${targetIdx + 1} of ${total}.`);
      }
    });
  }

  function ensureLogisticsShell() {
    if (logisticsView.headerMount && logisticsView.listEl && logisticsView.sectionHeaderEl && logisticsView.liveEl) return;
    dom.solarLogisticsContent.innerHTML = '';

    logisticsView.headerMount = document.createElement('div');
    logisticsView.lastHeaderMode = '';

    logisticsView.sectionHeaderEl = document.createElement('div');
    logisticsView.sectionHeaderEl.className = 'logistics-section-header';
    const secTitle = document.createElement('h2');
    secTitle.className = 'logistics-section-title';
    secTitle.textContent = 'Planet Logistics & Drop Priority';
    const secHint = document.createElement('span');
    secHint.className = 'logistics-section-hint';
    secHint.textContent = 'Drag handle or use ↑/↓ to prioritize drops top-to-bottom';
    logisticsView.sectionHeaderEl.append(secTitle, secHint);
    logisticsView.sectionHintEl = secHint;

    logisticsView.liveEl = document.createElement('div');
    logisticsView.liveEl.className = 'sr-only';
    logisticsView.liveEl.setAttribute('aria-live', 'polite');
    logisticsView.liveEl.setAttribute('aria-atomic', 'true');

    logisticsView.listEl = document.createElement('div');
    logisticsView.listEl.className = 'logistics-priority-list';
    logisticsView.listEl.addEventListener('focusin', (e) => {
      const card = e.target && e.target.closest ? e.target.closest('.logistics-priority-card') : null;
      if (!card) return;
      if (e.target.matches && e.target.matches(':focus-visible') && card.getAnimations().length === 0) {
        card.scrollIntoView({ block: 'nearest' });
      }
    });

    dom.solarLogisticsContent.append(
      logisticsView.headerMount,
      logisticsView.sectionHeaderEl,
      logisticsView.liveEl,
      logisticsView.listEl
    );
  }

  function ensureDropHeader(orbitalDerived) {
    const mode = orbitalDerived.dropPodsLevel >= 1 ? 'active' : 'hint';
    if (mode === logisticsView.lastHeaderMode && logisticsView.headerEls) return;
    logisticsView.lastHeaderMode = mode;
    logisticsView.headerMount.innerHTML = '';

    if (mode === 'hint') {
      const hint = document.createElement('div');
      hint.className = 'tech-hint-box';
      logisticsView.headerMount.appendChild(hint);
      logisticsView.headerEls = { hint };
      return;
    }

    const card = document.createElement('section');
    card.className = 'drop-cycle-card';
    card.setAttribute('aria-label', 'Orbital Drop Pods cycle');

    const top = document.createElement('div');
    top.className = 'drop-cycle-top';
    const titleRow = document.createElement('div');
    titleRow.className = 'drop-cycle-title-row';
    const title = document.createElement('h2');
    title.className = 'drop-cycle-title';
    title.textContent = 'Orbital Drop Pods';
    const levelPill = document.createElement('span');
    levelPill.className = 'level-pill';
    const statusBadge = document.createElement('span');
    statusBadge.className = 'lift-status-badge is-charging';
    titleRow.append(title, levelPill, statusBadge);

    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'elevator-toggle-btn interactive-scale is-on';
    toggleBtn.addEventListener('click', handleToggleDropPods);
    top.append(titleRow, toggleBtn);

    const progWrap = document.createElement('div');
    progWrap.className = 'drop-cycle-progress-wrap';
    const progMeta = document.createElement('div');
    progMeta.className = 'drop-cycle-progress-meta';
    const progLabel = document.createElement('label');
    progLabel.htmlFor = 'dropCycleProgress';
    progLabel.textContent = 'Drop Progress';
    const progText = document.createElement('span');
    progMeta.append(progLabel, progText);

    const progress = document.createElement('progress');
    progress.id = 'dropCycleProgress';
    progress.className = 'drop-cycle-progress';
    progress.max = DROP_CYCLE_SEC;
    progress.value = 0;
    progWrap.append(progMeta, progress);

    const meta = document.createElement('div');
    meta.className = 'drop-cycle-meta';

    card.append(top, progWrap, meta);
    logisticsView.headerMount.appendChild(card);
    logisticsView.headerEls = { card, levelPill, statusBadge, toggleBtn, progText, progress, meta };
  }

  function createDragHandleIcon() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 12 16');
    svg.setAttribute('width', '12');
    svg.setAttribute('height', '16');
    svg.setAttribute('aria-hidden', 'true');
    const coords = [[3, 3], [9, 3], [3, 8], [9, 8], [3, 13], [9, 13]];
    for (const [cx, cy] of coords) {
      const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      dot.setAttribute('cx', String(cx));
      dot.setAttribute('cy', String(cy));
      dot.setAttribute('r', '1.3');
      dot.setAttribute('fill', 'currentColor');
      svg.appendChild(dot);
    }
    return svg;
  }

  function buildLogisticsCard(planet) {
    const card = document.createElement('article');
    card.className = 'logistics-card logistics-priority-card';
    card.dataset.planetId = planet.id;

    const rail = document.createElement('div');
    rail.className = 'priority-rail';

    const dragHandle = document.createElement('button');
    dragHandle.type = 'button';
    dragHandle.className = 'drag-handle';
    dragHandle.setAttribute('aria-label', `Drag to reorder ${planet.name} drop priority`);
    dragHandle.title = 'Drag to reorder priority';
    dragHandle.appendChild(createDragHandleIcon());
    dragHandle.addEventListener('pointerdown', (e) => startDropDrag(e, planet.id, card, dragHandle));
    dragHandle.addEventListener('lostpointercapture', (e) => {
      if (logisticsView.activeDrag && logisticsView.activeDrag.pointerId === e.pointerId && logisticsView.activeDrag.handle === dragHandle) {
        finishDropDrag('cancel');
      }
    });

    const rankPill = document.createElement('span');
    rankPill.className = 'priority-rank';
    rankPill.textContent = '#1';

    const moveBtns = document.createElement('div');
    moveBtns.className = 'priority-move-btns';
    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'priority-move-btn interactive-scale';
    upBtn.textContent = '↑';
    upBtn.setAttribute('aria-label', `Move ${planet.name} up in drop priority`);
    upBtn.addEventListener('click', () => handleMoveDropPriority(planet.id, -1, upBtn));

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'priority-move-btn interactive-scale';
    downBtn.textContent = '↓';
    downBtn.setAttribute('aria-label', `Move ${planet.name} down in drop priority`);
    downBtn.addEventListener('click', () => handleMoveDropPriority(planet.id, 1, downBtn));
    moveBtns.append(upBtn, downBtn);

    rail.append(dragHandle, rankPill, moveBtns);

    const main = document.createElement('div');
    main.className = 'logistics-main';

    const elevRow = document.createElement('div');
    elevRow.className = 'logistics-elevator-row';

    const info = document.createElement('div');
    info.className = 'logistics-info';

    const titleRow = document.createElement('div');
    titleRow.className = 'logistics-title-row';
    const title = document.createElement('h3');
    title.className = 'logistics-title';
    title.textContent = planet.name;
    const levelPill = document.createElement('span');
    levelPill.className = 'level-pill';
    const statusBadge = document.createElement('span');
    statusBadge.className = 'lift-status-badge is-idle';
    titleRow.append(title, levelPill, statusBadge);

    const liftStats = document.createElement('div');
    liftStats.className = 'logistics-stats';
    const capStats = document.createElement('div');
    capStats.className = 'logistics-stats';
    info.append(titleRow, liftStats, capStats);

    const actions = document.createElement('div');
    actions.className = 'logistics-actions';
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'elevator-toggle-btn interactive-scale';
    toggleBtn.addEventListener('click', () => handleToggleElevator(planet.id));
    actions.appendChild(toggleBtn);
    elevRow.append(info, actions);

    const dropRow = document.createElement('div');
    dropRow.className = 'logistics-drop-row';
    const filterControls = document.createElement('div');
    filterControls.className = 'drop-filter-controls';
    const filterLabel = document.createElement('span');
    filterLabel.className = 'drop-filter-label';
    filterLabel.textContent = 'Receive Drops';
    filterControls.appendChild(filterLabel);

    const filterBtns = {};
    for (const key of Engine.RESOURCE_KEYS) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'drop-filter-chip interactive-scale is-on';
      chip.dataset.resourceKey = key;
      chip.setAttribute('aria-pressed', 'true');
      chip.setAttribute('aria-label', `Receive ${RESOURCE_LABELS[key]} drops on ${planet.name}`);
      chip.addEventListener('click', () => handleToggleDropFilter(planet.id, key));
      filterControls.appendChild(chip);
      filterBtns[key] = chip;
    }

    const headroomEl = document.createElement('div');
    headroomEl.className = 'drop-headroom';
    const previewEl = document.createElement('div');
    previewEl.className = 'drop-preview';

    dropRow.append(filterControls, headroomEl, previewEl);
    main.append(elevRow, dropRow);
    card.append(rail, main);

    return {
      card,
      dragHandle,
      rankPill,
      moveBtns,
      upBtn,
      downBtn,
      levelPill,
      statusBadge,
      liftStats,
      capStats,
      toggleBtn,
      dropRow,
      filterBtns,
      headroomEl,
      previewEl
    };
  }

  function formatDropPreview(dropStatus, planetPlan) {
    if (dropStatus === 'paused') {
      return { text: 'Next Drop: Paused (drops disabled)', cls: 'is-muted' };
    }
    if (dropStatus === 'brownout') {
      return { text: 'Next Drop: Paused — Station brownout', cls: 'is-warning' };
    }
    const parts = [];
    for (const key of Engine.RESOURCE_KEYS) {
      const amt = planetPlan.net[key] || 0;
      if (amt > 1e-4) {
        parts.push(`+${fmtPositiveAmount(amt)} ${RESOURCE_SHORT_LABELS[key]}`);
      }
    }
    if (parts.length > 0) {
      return { text: `Next Drop: ${parts.join(', ')} (net)`, cls: 'is-active' };
    }
    if (planetPlan.planHint === 'filters_off') {
      return { text: 'Next Drop: 0 — all resource filters off', cls: 'is-muted' };
    }
    if (planetPlan.planHint === 'vaults_full') {
      return { text: 'Next Drop: 0 — surface vaults full', cls: 'is-muted' };
    }
    if (planetPlan.planHint === 'orbit_empty') {
      return { text: 'Next Drop: 0 — no orbital stock for selected resources', cls: 'is-muted' };
    }
    return { text: 'Next Drop: 0 — cycle budget claimed by higher-priority planets', cls: 'is-muted' };
  }

  function updateLogisticsPanel(orbitalDerived) {
    ensureLogisticsShell();
    ensureDropHeader(orbitalDerived);

    if (orbitalDerived.dropPodsLevel >= 1 && logisticsView.headerEls && logisticsView.headerEls.card) {
      const h = logisticsView.headerEls;
      const meta = getDropStatusMeta(orbitalDerived.dropStatus);
      const isPaused = orbitalDerived.dropStatus === 'paused';
      const isBrownout = orbitalDerived.dropStatus === 'brownout';
      const isReady = orbitalDerived.dropStatus === 'ready';
      const sec = Math.floor(orbitalDerived.dropProgressSeconds);
      const suffix = isReady
        ? ' • Ready (next tick)'
        : (isPaused ? ' • Frozen (Paused)' : (isBrownout ? ' • Frozen (Brownout)' : ''));

      h.card.className = `drop-cycle-card${isPaused ? ' is-paused' : ''}${isBrownout ? ' is-brownout' : ''}${isReady ? ' is-ready' : ''}`;
      h.levelPill.textContent = `Lv ${orbitalDerived.dropPodsLevel}`;
      h.statusBadge.textContent = meta.label;
      h.statusBadge.className = `lift-status-badge ${meta.cls}`;
      setToggleButton(h.toggleBtn, orbitalDerived.dropPodsEnabled, 'Pause Drops', 'Resume Drops');

      h.progress.max = orbitalDerived.dropCycleSeconds;
      h.progress.value = Math.min(orbitalDerived.dropCycleSeconds, Math.max(0, orbitalDerived.dropProgressSeconds));
      h.progress.className = `drop-cycle-progress${isPaused ? ' is-paused' : ''}${isBrownout ? ' is-brownout' : ''}${isReady ? ' is-ready' : ''}`;
      h.progText.textContent = `${sec}s / ${orbitalDerived.dropCycleSeconds}s${suffix}`;

      const netBudget = orbitalDerived.dropBudget * Engine.DROP_DELIVERY_RATIO;
      const drawNote = orbitalDerived.dropPodsEnabled
        ? `Power: ${orbitalDerived.dropPowerDraw} MW`
        : 'Power: 0 MW (paused)';
      h.meta.textContent = `Budget: ${fmt(orbitalDerived.dropBudget)} gross (${fmt(netBudget)} net) / ${orbitalDerived.dropCycleSeconds}s • ${drawNote} • ${DROP_LOSS_PCT}% payload loss • Priority: top planet first`;
    } else if (logisticsView.headerEls && logisticsView.headerEls.hint) {
      if (state.planets.length < 2 && Engine.getTechLevel(state, 'orbital_drop_pods') < 1) {
        logisticsView.headerEls.hint.textContent = 'Colonize a 2nd planet to unlock Orbital Drop Pods research.';
      } else if (Engine.getTechLevel(state, 'orbital_drop_pods') < 1) {
        logisticsView.headerEls.hint.textContent = 'Research Orbital Drop Pods on the Technology Tree tab to unlock automated cargo drops.';
      } else {
        logisticsView.headerEls.hint.textContent = `Build Orbital Drop Pods Lv 1 on the Station tab to enable ${DROP_CYCLE_SEC}s cargo drops.`;
      }
    }

    const orderedIds = orbitalDerived.dropPlan.orderedPlanetIds;
    const sortedIdSetSig = [...orderedIds].sort().join('|');
    if (sortedIdSetSig !== logisticsView.lastIdSetSig) {
      cancelActiveDropDrag(false);
      logisticsView.lastIdSetSig = sortedIdSetSig;
      logisticsView.lastOrderSig = orderedIds.join('|');
      logisticsView.listEl.innerHTML = '';
      logisticsView.els = {};

      for (const planetId of orderedIds) {
        const planet = Engine.getPlanetById(state, planetId);
        if (!planet) continue;
        const refs = buildLogisticsCard(planet);
        logisticsView.listEl.appendChild(refs.card);
        logisticsView.els[planet.id] = refs;
      }
    } else if (!logisticsView.activeDrag) {
      const orderSig = orderedIds.join('|');
      if (orderSig !== logisticsView.lastOrderSig) {
        logisticsView.lastOrderSig = orderSig;
        orderedIds.forEach((pId, idx) => {
          const refs = logisticsView.els[pId];
          if (refs && refs.card && logisticsView.listEl.children[idx] !== refs.card) {
            moveCardBefore(logisticsView.listEl, refs.card, logisticsView.listEl.children[idx] || null);
          }
        });
      }
    }

    const multiPlanet = orderedIds.length >= 2;
    if (logisticsView.sectionHintEl) {
      logisticsView.sectionHintEl.hidden = !multiPlanet;
    }

    orderedIds.forEach((planetId, idx) => {
      const planet = Engine.getPlanetById(state, planetId);
      const refs = logisticsView.els[planetId];
      const entry = orbitalDerived.planetUplifts[planetId];
      const planetPlan = orbitalDerived.dropPlan.perPlanet[planetId];
      if (!planet || !refs || !entry) return;

      refs.rankPill.textContent = `#${idx + 1}`;
      refs.dragHandle.hidden = !multiPlanet;
      refs.moveBtns.hidden = !multiPlanet;
      refs.upBtn.disabled = idx === 0;
      refs.downBtn.disabled = idx === orderedIds.length - 1;

      const meta = getLiftStatusMeta(entry.status);
      refs.levelPill.textContent = `Elevator Lv ${entry.level}`;
      refs.statusBadge.textContent = meta.label;
      refs.statusBadge.className = `lift-status-badge ${meta.cls}`;
      refs.liftStats.textContent = `Lifting: +${fmtRate(entry.lifted.ferrite)} Fer / +${fmtRate(entry.lifted.silicates)} Sil / +${fmtRate(entry.lifted.volatiles)} Vol per ${TICK_SEC}s`;
      refs.capStats.textContent = entry.level > 0
        ? `Cap: ${fmtRate(entry.liftCap.ferrite)}/${fmtRate(entry.liftCap.silicates)}/${fmtRate(entry.liftCap.volatiles)} • Upkeep: ${fmtRate(entry.upkeep.ferrite)}/${fmtRate(entry.upkeep.silicates)}/${fmtRate(entry.upkeep.volatiles)} per ${TICK_SEC}s`
        : 'Build Space Elevator Lv 1 on this planet to enable orbital uplift.';
      refs.toggleBtn.hidden = entry.level < 1;
      setToggleButton(refs.toggleBtn, entry.enabled, 'Elevator: ON', 'Elevator: OFF');

      const showDropRow = orbitalDerived.dropPodsLevel >= 1 && Boolean(planetPlan);
      refs.dropRow.hidden = !showDropRow;
      if (showDropRow) {
        for (const key of Engine.RESOURCE_KEYS) {
          const on = planetPlan.filter[key];
          const chip = refs.filterBtns[key];
          chip.classList.toggle('is-on', on);
          chip.setAttribute('aria-pressed', on ? 'true' : 'false');
          chip.textContent = `${on ? '✓ ' : ''}${RESOURCE_SHORT_LABELS[key]}`;
        }
        refs.headroomEl.textContent = `Free: ${fmt(planetPlan.freeSpace.ferrite)} Fer • ${fmt(planetPlan.freeSpace.silicates)} Sil • ${fmt(planetPlan.freeSpace.volatiles)} Vol`;
        const preview = formatDropPreview(orbitalDerived.dropStatus, planetPlan);
        refs.previewEl.textContent = preview.text;
        refs.previewEl.className = `drop-preview ${preview.cls}`;
      }
    });
  }

  function getTechPrereqItems(def) {
    const status = Engine.getTechPrereqStatus(state, def.id, isUnlockAll);
    const items = [];
    const anyParentUnmet = status.parents.some((p) => !p.met);
    if (status.parents.length > 1 || anyParentUnmet || status.parents.some((p) => p.requiredLevel > 1)) {
      for (const p of status.parents) {
        const pDef = Engine.TECH_DEFS[p.id];
        if (!pDef) continue;
        let text;
        if (p.requiredLevel > 1) {
          text = `Requires: ${pDef.name} Lv ${p.requiredLevel} (Lv ${p.currentLevel})`;
        } else if (p.met) {
          text = `Tech: ${pDef.name} ✓`;
        } else {
          text = `Requires: ${pDef.name}`;
        }
        items.push({ met: p.met, text });
      }
    }

    for (const req of status.buildings) {
      const reqBuilding = Engine.BUILDING_DEFS[req.id];
      if (!reqBuilding) continue;
      if (req.requiredCount > 1) {
        items.push({
          met: req.met,
          text: `Requires: ${reqBuilding.name} Lv ${req.requiredLevel} on ${req.requiredCount} planets (current: ${req.currentCount})`
        });
      } else {
        items.push({
          met: req.met,
          text: `Requires: ${reqBuilding.name} Lv ${req.requiredLevel} (best: Lv ${req.currentLevel})`
        });
      }
    }

    if (status.planets) {
      items.push({
        met: status.planets.met,
        text: `Requires: ${status.planets.required} colonized planets (current: ${status.planets.current})`
      });
    }
    return items;
  }

  function updateTechMapScrollAffordances(frame, viewport) {
    if (!frame || !viewport) return;
    if (viewport.clientWidth === 0 || viewport.clientHeight === 0) {
      frame.classList.remove('can-scroll-top', 'can-scroll-bottom', 'can-scroll-left', 'can-scroll-right');
      return;
    }
    frame.classList.toggle('can-scroll-top', viewport.scrollTop > 2);
    frame.classList.toggle('can-scroll-bottom', viewport.scrollTop + viewport.clientHeight < viewport.scrollHeight - 2);
    frame.classList.toggle('can-scroll-left', viewport.scrollLeft > 2);
    frame.classList.toggle('can-scroll-right', viewport.scrollLeft + viewport.clientWidth < viewport.scrollWidth - 2);
  }

  function centerTechMap(viewport, opts = {}) {
    if (!viewport || viewport.clientWidth === 0) return;
    const smooth = Boolean(opts.smooth) && !(reducedMotionQuery && reducedMotionQuery.matches);
    const maxLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    const maxTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
    let targetLeft = maxLeft / 2;
    let targetTop = 0;

    const focusNode =
      viewport.querySelector('.tech-node.is-researching') ||
      viewport.querySelector('.tech-node.is-available') ||
      viewport.querySelector('.tech-node.is-locked-frontier') ||
      viewport.querySelector('.tech-node');

    if (focusNode) {
      const vpRect = viewport.getBoundingClientRect();
      const nodeRect = focusNode.getBoundingClientRect();
      const nodeCenterX = viewport.scrollLeft + (nodeRect.left - vpRect.left) + nodeRect.width / 2;
      const nodeCenterY = viewport.scrollTop + (nodeRect.top - vpRect.top) + nodeRect.height / 2;
      targetLeft = Math.max(0, Math.min(maxLeft, nodeCenterX - viewport.clientWidth / 2));
      targetTop = Math.max(0, Math.min(maxTop, nodeCenterY - viewport.clientHeight / 2));
    }

    if (typeof viewport.scrollTo === 'function') {
      viewport.scrollTo({ left: targetLeft, top: targetTop, behavior: smooth ? 'smooth' : 'auto' });
    } else {
      viewport.scrollLeft = targetLeft;
      viewport.scrollTop = targetTop;
    }
    techView.scrollState = { left: targetLeft, top: targetTop };
    const frame = viewport.closest('.tech-dag-frame');
    if (frame) updateTechMapScrollAffordances(frame, viewport);
  }

  function bindTechMapInteractions(frame, viewport) {
    viewport.addEventListener('scroll', () => {
      if (viewport.clientWidth > 0) {
        techView.scrollState = { left: viewport.scrollLeft, top: viewport.scrollTop };
      }
      updateTechMapScrollAffordances(frame, viewport);
    }, { passive: true });

    let dragState = null;

    const detachWindowListeners = () => {
      window.removeEventListener('pointerup', onWindowEnd);
      window.removeEventListener('pointercancel', onWindowEnd);
      window.removeEventListener('blur', onWindowBlur);
      if (techView.cleanupDrag === cancelDrag) {
        techView.cleanupDrag = null;
      }
    };

    const endDrag = (e) => {
      if (!dragState) return;
      if (e && e.pointerId !== undefined && e.pointerId !== dragState.pointerId) return;
      const wasDragging = dragState.dragging;
      const pointerId = dragState.pointerId;
      dragState = null;
      detachWindowListeners();
      if (wasDragging) {
        viewport.classList.remove('is-dragging');
        try {
          if (viewport.hasPointerCapture && viewport.hasPointerCapture(pointerId)) {
            viewport.releasePointerCapture(pointerId);
          }
        } catch {
          // ignore
        }
      }
      if (hoveredDesktopTechMap && (!frame.isConnected || !frame.matches(':hover'))) {
        hoveredDesktopTechMap = false;
        syncResearchOverdrive(true);
      }
    };

    const onWindowEnd = (e) => endDrag(e);
    const onWindowBlur = () => endDrag(null);
    const cancelDrag = () => endDrag(null);

    frame.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch') return;
      hoveredDesktopTechMap = true;
      syncResearchOverdrive(true);
    });
    frame.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      if (!hoveredDesktopTechMap) {
        hoveredDesktopTechMap = true;
        syncResearchOverdrive(true);
      }
    });
    frame.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      if (dragState && dragState.dragging) return;
      if (hoveredDesktopTechMap) {
        hoveredDesktopTechMap = false;
        syncResearchOverdrive(true);
      }
    });

    viewport.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        if (e.target && e.target.closest && e.target.closest('button, a, input, select, textarea')) return;
        cancelTechTouchHold(false);
        const hold = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          engaged: false,
          timerId: null
        };
        hold.timerId = setTimeout(() => {
          if (techTouchHoldState !== hold) return;
          hold.timerId = null;
          hold.engaged = true;
          syncResearchOverdrive(true);
        }, TOUCH_HOLD_DELAY_MS);
        techTouchHoldState = hold;
        return;
      }
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      if (e.target && e.target.closest && e.target.closest('button, a, input, select, textarea')) return;
      endDrag(null);
      dragState = {
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startLeft: viewport.scrollLeft,
        startTop: viewport.scrollTop,
        dragging: false
      };
      techView.cleanupDrag = cancelDrag;
      window.addEventListener('pointerup', onWindowEnd);
      window.addEventListener('pointercancel', onWindowEnd);
      window.addEventListener('blur', onWindowBlur);
    });

    viewport.addEventListener('pointermove', (e) => {
      if (techTouchHoldState && techTouchHoldState.pointerId === e.pointerId) {
        const dist = Math.hypot(e.clientX - techTouchHoldState.startX, e.clientY - techTouchHoldState.startY);
        if (!techTouchHoldState.engaged && dist > TOUCH_SCROLL_CANCEL_PX) {
          cancelTechTouchHold(false);
        } else if (techTouchHoldState.engaged && dist > TOUCH_ENGAGED_CANCEL_PX) {
          cancelTechTouchHold(true);
        }
        return;
      }
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      if ((e.buttons & 1) === 0) {
        endDrag(null);
        return;
      }
      const dx = e.clientX - dragState.startX;
      const dy = e.clientY - dragState.startY;
      if (!dragState.dragging) {
        if (Math.hypot(dx, dy) < 4) return;
        dragState.dragging = true;
        viewport.classList.add('is-dragging');
        try {
          viewport.setPointerCapture(e.pointerId);
        } catch {
          // ignore
        }
      }
      viewport.scrollLeft = dragState.startLeft - dx;
      viewport.scrollTop = dragState.startTop - dy;
    });

    viewport.addEventListener('pointerup', (e) => {
      if (techTouchHoldState && techTouchHoldState.pointerId === e.pointerId) {
        cancelTechTouchHold(techTouchHoldState.engaged);
        return;
      }
      endDrag(e);
    });
    viewport.addEventListener('pointercancel', (e) => {
      if (techTouchHoldState && techTouchHoldState.pointerId === e.pointerId) {
        cancelTechTouchHold(techTouchHoldState.engaged);
        return;
      }
      endDrag(e);
    });
    viewport.addEventListener('lostpointercapture', endDrag);
    viewport.addEventListener('contextmenu', (e) => {
      if (e.target && e.target.closest && e.target.closest('button')) return;
      if (techTouchHoldState || (window.matchMedia && window.matchMedia('(hover: none)').matches)) {
        e.preventDefault();
      }
    });
  }

  function scheduleTechTreeConnectors() {
    if (techView.drawRaf !== null) {
      cancelAnimationFrame(techView.drawRaf);
    }
    techView.drawRaf = requestAnimationFrame(() => {
      techView.drawRaf = null;
      drawTechTreeConnectors();
      const frame = dom.techPanelContent.querySelector('.tech-dag-frame');
      const viewport = frame ? frame.querySelector('.tech-dag-viewport') : null;
      if (frame && viewport) {
        updateTechMapScrollAffordances(frame, viewport);
      }
    });
  }

  function drawTechTreeConnectors() {
    const techPanel = document.getElementById('panel-tech');
    if (!techPanel || techPanel.hidden) return;
    const canvas = dom.techPanelContent.querySelector('.tech-dag-canvas');
    const svg = canvas ? canvas.querySelector('.tech-tree-svg') : null;
    if (!canvas || !svg || canvas.offsetWidth === 0 || canvas.offsetHeight === 0) return;

    const width = Math.ceil(canvas.offsetWidth);
    const height = Math.ceil(canvas.offsetHeight);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);

    const canvasRect = canvas.getBoundingClientRect();
    const activeTechs = state.activeTechBuilds || {};
    const rectMap = {};
    canvas.querySelectorAll('.tech-node[data-tech-id]').forEach((node) => {
      const r = node.getBoundingClientRect();
      const left = r.left - canvasRect.left;
      const top = r.top - canvasRect.top;
      rectMap[node.dataset.techId] = {
        left,
        top,
        right: left + r.width,
        bottom: top + r.height,
        width: r.width,
        height: r.height,
        cx: left + r.width / 2
      };
    });

    const visibleEdges = Engine.TECH_EDGES.filter((edge) => rectMap[edge.from] && rectMap[edge.to]);
    const outMap = {};
    const inMap = {};
    for (const edge of visibleEdges) {
      if (!outMap[edge.from]) outMap[edge.from] = [];
      outMap[edge.from].push(edge);
      if (!inMap[edge.to]) inMap[edge.to] = [];
      inMap[edge.to].push(edge);
    }
    for (const key of Object.keys(outMap)) {
      outMap[key].sort((a, b) => rectMap[a.to].cx - rectMap[b.to].cx);
    }
    for (const key of Object.keys(inMap)) {
      inMap[key].sort((a, b) => rectMap[a.from].cx - rectMap[b.from].cx);
    }

    const svgNs = 'http://www.w3.org/2000/svg';
    const rendered = visibleEdges.map((edge) => {
      const pRect = rectMap[edge.from];
      const cRect = rectMap[edge.to];
      const outList = outMap[edge.from];
      const inList = inMap[edge.to];
      const outIdx = outList.indexOf(edge);
      const inIdx = inList.indexOf(edge);

      let sx = pRect.cx;
      if (outList.length > 1) {
        const spacing = Math.min(16, (pRect.width * 0.4) / (outList.length - 1));
        sx = pRect.cx + (outIdx - (outList.length - 1) / 2) * spacing;
      }
      const sy = pRect.bottom;

      let tx = cRect.cx;
      if (inList.length > 1) {
        const spacing = Math.min(18, (cRect.width * 0.45) / (inList.length - 1));
        tx = cRect.cx + (inIdx - (inList.length - 1) / 2) * spacing;
      }
      const ty = cRect.top;

      const parentMet = isUnlockAll || Engine.getTechLevel(state, edge.from) >= edge.level;
      const childDef = Engine.TECH_DEFS[edge.to];
      const childLevel = Engine.getTechLevel(state, edge.to);
      const childActive = Boolean(activeTechs[edge.to]);
      const childPrereqMet = Engine.isTechPrereqMet(state, edge.to, isUnlockAll);
      const childCollapsed = Boolean(childDef && Number.isFinite(childDef.maxLevel) && childLevel >= childDef.maxLevel);

      let edgeClass = 'is-locked';
      let priority = 0;
      if (childCollapsed) {
        edgeClass = 'is-researched';
        priority = 1;
      } else if (!parentMet) {
        edgeClass = 'is-locked';
        priority = 0;
      } else if (childLevel >= 1 || childActive || childPrereqMet) {
        edgeClass = 'is-available';
        priority = 3;
      } else {
        edgeClass = 'is-satisfied';
        priority = 2;
      }

      const layerSpan = (Engine.TECH_DEPTH[edge.to] || 0) - (Engine.TECH_DEPTH[edge.from] || 0);
      let d;
      if (layerSpan > 1) {
        const bow = Math.abs(tx - sx) < 28 ? (sx <= width / 2 ? -36 : 36) : 0;
        const c1y = sy + (ty - sy) * 0.35;
        const c2y = sy + (ty - sy) * 0.65;
        d = `M ${sx} ${sy} C ${sx + bow} ${c1y}, ${tx + bow} ${c2y}, ${tx} ${ty}`;
      } else if (Math.abs(tx - sx) < 2) {
        d = `M ${sx} ${sy} L ${tx} ${ty}`;
      } else {
        const midY = inList.length > 1
          ? Math.max(sy + 12, ty - 18)
          : Math.min(ty - 12, sy + Math.max(12, Math.min(20, (ty - sy) / 2)));
        const r = Math.max(0, Math.min(8, Math.abs(tx - sx) / 2, (midY - sy) / 2, (ty - midY) / 2));
        const dir = tx > sx ? 1 : -1;
        d = [
          `M ${sx} ${sy}`,
          `L ${sx} ${midY - r}`,
          `Q ${sx} ${midY} ${sx + dir * r} ${midY}`,
          `L ${tx - dir * r} ${midY}`,
          `Q ${tx} ${midY} ${tx} ${midY + r}`,
          `L ${tx} ${ty}`
        ].join(' ');
      }

      return { d, edgeClass, priority };
    });

    rendered.sort((a, b) => a.priority - b.priority);
    const frag = document.createDocumentFragment();
    for (const item of rendered) {
      const path = document.createElementNS(svgNs, 'path');
      path.setAttribute('class', `tech-edge ${item.edgeClass}`);
      path.setAttribute('d', item.d);
      frag.appendChild(path);
    }

    svg.innerHTML = '';
    svg.appendChild(frag);
  }

  function updateTechNodeProgress(progressRefs, activeJob) {
    if (!progressRefs || !activeJob) return;
    progressRefs.wrap.hidden = false;
    const remaining = Engine.getTechRemainingEtaSeconds(state, activeJob);
    const od = Engine.getResearchOverdrive(state);
    progressRefs.wrap.classList.toggle('is-overdrive-boosted', od > 1e-6);
    updateProgressBar(progressRefs, fmtCountdownClock(remaining), activeJob.progress, activeJob.duration, remaining);
  }

  function createTechNodeCard(techId, nodeState, slotFull) {
    const def = Engine.TECH_DEFS[techId];
    const {
      level,
      isRepeatable,
      maxed,
      isCollapsedResearched,
      activeJob,
      prereqMet,
      isFrontierLocked,
      researchable,
      nextDuration
    } = nodeState;

    const classes = ['tech-node'];
    if (isCollapsedResearched) classes.push('is-researched', 'is-collapsed');
    else if (maxed) classes.push('is-researched');
    else if (isRepeatable) classes.push('is-repeatable');
    if (activeJob) classes.push('is-researching');
    else if (isFrontierLocked) classes.push('is-locked-frontier');
    else if (!maxed) classes.push('is-available');

    const node = document.createElement('article');
    node.className = classes.join(' ');
    node.dataset.techId = techId;

    if (isCollapsedResearched) {
      const title = document.createElement('h2');
      title.className = 'tech-title';
      title.textContent = def.name;
      const srStatus = document.createElement('span');
      srStatus.className = 'sr-only';
      srStatus.textContent = def.maxLevel === 1 ? ' (Researched)' : ` (Max Lv ${level}, researched)`;
      title.appendChild(srStatus);
      node.appendChild(title);
      return node;
    }

    const info = document.createElement('div');
    info.className = 'tech-info';

    const titleRow = document.createElement('div');
    titleRow.className = 'tech-title-row';
    const title = document.createElement('h2');
    title.className = 'tech-title';
    title.textContent = def.name;
    const status = document.createElement('span');
    if (maxed) {
      status.className = 'tech-status researched';
      status.textContent = isRepeatable ? `Max Lv ${level}` : 'Researched';
    } else if (activeJob) {
      status.className = 'tech-status researching';
      status.textContent = isRepeatable ? `Lv ${level} • Active` : 'Researching';
    } else if (isRepeatable && level >= 1) {
      status.className = 'tech-status repeatable';
      status.textContent = `Lv ${level}`;
    } else if (prereqMet) {
      status.className = 'tech-status ready';
      status.textContent = 'Available';
    } else {
      status.className = 'tech-status locked';
      status.textContent = 'Locked';
    }
    titleRow.append(title, status);

    const desc = document.createElement('p');
    desc.className = 'tech-desc';
    desc.textContent = def.shortDesc;

    info.append(titleRow, desc);

    if (typeof def.getBonus === 'function') {
      const bonusEl = document.createElement('span');
      bonusEl.className = 'tech-bonus';
      const curPct = Math.round(Number(def.getBonus(level) || 0) * 100);
      if (maxed) {
        bonusEl.textContent = `Bonus: +${curPct}%`;
      } else {
        const nextPct = Math.round(Number(def.getBonus(level + 1) || 0) * 100);
        bonusEl.textContent = `Bonus: +${curPct}% → +${nextPct}%`;
      }
      info.appendChild(bonusEl);
    }

    const prereqItems = getTechPrereqItems(def);
    if (prereqItems.length > 0) {
      const prereqList = document.createElement('div');
      prereqList.className = 'tech-prereq-list';
      for (const item of prereqItems) {
        const prereq = document.createElement('span');
        prereq.className = `tech-prereq${item.met ? ' is-met' : ''}`;
        prereq.textContent = item.text;
        prereqList.appendChild(prereq);
      }
      info.appendChild(prereqList);
    }

    const action = document.createElement('div');
    action.className = 'tech-action';
    const refs = { progress: null, researchBtn: null, slotHint: null, costList: null };
    if (maxed) {
      const done = document.createElement('span');
      done.className = 'tech-prereq is-met';
      done.textContent = Array.isArray(def.unlocks) && def.unlocks.length > 0
        ? `Unlocked: ${def.unlocks.join(', ')}`
        : 'Max level reached';
      action.appendChild(done);
    } else if (activeJob) {
      const progress = createProgressBar(`${def.name} research progress`);
      updateTechNodeProgress(progress, activeJob);
      refs.progress = progress;

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'btn btn-secondary tech-cancel-btn interactive-scale';
      cancelBtn.append(document.createTextNode('Cancel'));
      const srCancel = document.createElement('span');
      srCancel.className = 'sr-only';
      srCancel.textContent = ` ${def.name} research`;
      cancelBtn.appendChild(srCancel);
      cancelBtn.addEventListener('click', () => {
        performAction((now) => Engine.cancelTechResearch(state, techId, now), {
          renderTech: true,
          after: () => showToast(`Cancelled ${def.name} research.`)
        });
      });
      action.append(progress.wrap, cancelBtn);
    } else if (isFrontierLocked) {
      const lockedLabel = document.createElement('span');
      lockedLabel.className = 'tech-locked-label';
      lockedLabel.textContent = 'Locked';
      action.appendChild(lockedLabel);
    } else {
      const hasCost = def.cost && Object.keys(def.cost).length > 0;
      if (hasCost) {
        const costList = document.createElement('div');
        costList.className = 'cost-list';
        const activePlanet = Engine.getActivePlanet(state);
        renderCostChips(costList, def.cost, activePlanet ? activePlanet.resources : {});
        action.appendChild(costList);
        refs.costList = costList;
      }

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary tech-research-btn interactive-scale';
      btn.disabled = !researchable;
      const effectiveDuration = nodeState.nextEffectiveDuration !== undefined ? nodeState.nextEffectiveDuration : nextDuration;
      const btnLabel = isRepeatable
        ? `Research Lv ${level + 1} (${fmtDuration(effectiveDuration)})`
        : `Research (${fmtDuration(effectiveDuration)})`;
      btn.append(document.createTextNode(btnLabel));
      const srName = document.createElement('span');
      srName.className = 'sr-only';
      srName.textContent = ` — ${def.name}`;
      btn.appendChild(srName);
      btn.addEventListener('click', () => {
        performAction((now) => Engine.startTechResearch(state, techId, now, isUnlockAll), {
          renderTech: true
        });
      });

      const slotHint = document.createElement('span');
      slotHint.className = 'tech-slot-hint';
      slotHint.textContent = 'Research slot busy';
      slotHint.hidden = !slotFull;

      refs.researchBtn = btn;
      refs.slotHint = slotHint;
      action.append(btn, slotHint);
    }

    if (!maxed) {
      techView.nodeRefs[techId] = refs;
    }

    node.append(info, action);
    return node;
  }

  function renderTechPanel() {
    if (techView.cleanupDrag) {
      techView.cleanupDrag();
      techView.cleanupDrag = null;
    }
    if (techView.resizeObserver) {
      techView.resizeObserver.disconnect();
      techView.resizeObserver = null;
    }
    if (techView.drawRaf !== null) {
      cancelAnimationFrame(techView.drawRaf);
      techView.drawRaf = null;
    }

    const prevViewport = dom.techPanelContent.querySelector('.tech-dag-viewport');
    if (prevViewport && prevViewport.clientWidth > 0) {
      techView.scrollState = { left: prevViewport.scrollLeft, top: prevViewport.scrollTop };
    }

    const hadFocusInside = dom.techPanelContent.contains(document.activeElement);
    const activeNode = hadFocusInside && document.activeElement && document.activeElement.closest
      ? document.activeElement.closest('.tech-node[data-tech-id]')
      : null;
    const focusedTechId = activeNode ? activeNode.dataset.techId : null;

    dom.techPanelContent.innerHTML = '';
    techView.nodeRefs = {};
    techView.labPill = null;
    techView.frame = null;
    techView.overdrive = null;

    const activeCount = Engine.getActiveResearchCount(state);
    const maxConcurrent = Engine.getMaxConcurrentResearch(state);
    const slotFull = activeCount >= maxConcurrent;

    const nodeStates = {};
    const visibleSet = new Set();
    for (const id of Engine.TECH_ORDER) {
      const ns = Engine.getTechNodeState(state, id, isUnlockAll);
      if (!ns) continue;
      nodeStates[id] = ns;
      if (ns.isVisible) visibleSet.add(id);
    }

    const header = document.createElement('div');
    header.className = 'tech-tree-header';
    const labPill = document.createElement('span');
    labPill.className = `tech-lab-pill${slotFull ? ' is-busy' : ''}`;
    labPill.textContent = `Research Lab • ${activeCount} / ${maxConcurrent} Active`;
    techView.labPill = labPill;

    if (visibleSet.size > 0) {
      const odWrap = document.createElement('div');
      odWrap.className = 'overdrive-meter tech-overdrive-meter';

      const odHeader = document.createElement('div');
      odHeader.className = 'overdrive-header';

      const odLabelGroup = document.createElement('div');
      odLabelGroup.className = 'overdrive-label-group';
      const odLabel = document.createElement('span');
      odLabel.className = 'overdrive-label';
      odLabel.textContent = 'Research Overdrive';

      const odHints = document.createElement('span');
      odHints.className = 'overdrive-hints';
      const hintDesktop = document.createElement('span');
      hintDesktop.className = 'overdrive-hint-desktop';
      const hintTouch = document.createElement('span');
      hintTouch.className = 'overdrive-hint-touch';
      odHints.append(hintDesktop, hintTouch);
      odLabelGroup.append(odLabel, odHints);

      const odValue = document.createElement('span');
      odValue.className = 'overdrive-value';
      odValue.textContent = '+0%';
      odHeader.append(odLabelGroup, odValue);

      const maxPct = Math.round(Engine.RESEARCH_OVERDRIVE_MAX * 100);
      const odTrack = document.createElement('div');
      odTrack.className = 'overdrive-track';
      odTrack.setAttribute('role', 'progressbar');
      odTrack.setAttribute('aria-label', 'Research overdrive');
      odTrack.setAttribute('aria-valuemin', '0');
      odTrack.setAttribute('aria-valuemax', String(maxPct));
      odTrack.setAttribute('aria-valuenow', '0');
      odTrack.setAttribute('aria-valuetext', `+0% research speed (max +${maxPct}%)`);

      const odFill = document.createElement('div');
      odFill.className = 'overdrive-fill';
      odTrack.appendChild(odFill);
      odWrap.append(odHeader, odTrack);

      const frame = document.createElement('div');
      frame.className = 'tech-dag-frame';
      const viewport = document.createElement('div');
      viewport.className = 'tech-dag-viewport';
      viewport.setAttribute('role', 'region');
      viewport.setAttribute('aria-label', 'Technology tree map');
      viewport.tabIndex = 0;

      const canvas = document.createElement('div');
      canvas.className = 'tech-dag-canvas';
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'tech-tree-svg');
      svg.setAttribute('aria-hidden', 'true');
      const layersWrap = document.createElement('div');
      layersWrap.className = 'tech-dag-layers';

      Engine.TECH_LAYERS.forEach((layerIds, depth) => {
        const visibleInLayer = layerIds.filter((id) => visibleSet.has(id));
        if (visibleInLayer.length === 0) return;
        const layerEl = document.createElement('div');
        layerEl.className = 'tech-dag-layer';
        layerEl.dataset.depth = String(depth);
        for (const techId of visibleInLayer) {
          layerEl.appendChild(createTechNodeCard(techId, nodeStates[techId], slotFull));
        }
        layersWrap.appendChild(layerEl);
      });

      const edgeHints = document.createElement('div');
      edgeHints.className = 'tech-dag-edge-hints';
      edgeHints.setAttribute('aria-hidden', 'true');

      canvas.append(svg, layersWrap);
      viewport.appendChild(canvas);
      frame.append(viewport, edgeHints);

      const recenterBtn = document.createElement('button');
      recenterBtn.type = 'button';
      recenterBtn.className = 'btn btn-secondary tech-recenter-btn interactive-scale';
      recenterBtn.textContent = 'Center Map';
      recenterBtn.addEventListener('click', () => centerTechMap(viewport, { smooth: true }));

      header.append(recenterBtn, labPill);
      dom.techPanelContent.append(header, odWrap, frame);

      techView.frame = frame;
      techView.overdrive = {
        wrap: odWrap,
        label: odLabel,
        hints: odHints,
        hintDesktop,
        hintTouch,
        value: odValue,
        track: odTrack,
        fill: odFill
      };

      bindTechMapInteractions(frame, viewport);

      if (window.ResizeObserver) {
        techView.resizeObserver = new ResizeObserver(() => scheduleTechTreeConnectors());
        techView.resizeObserver.observe(canvas);
        techView.resizeObserver.observe(viewport);
      }

      if (techView.drawRaf !== null) {
        cancelAnimationFrame(techView.drawRaf);
      }
      techView.drawRaf = requestAnimationFrame(() => {
        techView.drawRaf = null;
        drawTechTreeConnectors();
        if (viewport.clientWidth > 0) {
          if (techView.scrollState) {
            viewport.scrollLeft = techView.scrollState.left;
            viewport.scrollTop = techView.scrollState.top;
          } else {
            centerTechMap(viewport, { smooth: false });
          }
        }
        updateTechMapScrollAffordances(frame, viewport);
      });

      if (isTechTabActive() && frame.matches && frame.matches(':hover')) {
        hoveredDesktopTechMap = true;
      } else if (!techTouchHoldState) {
        hoveredDesktopTechMap = false;
      }
      syncResearchOverdrive(false);
      updateTechOverdriveMeter();
    } else {
      hoveredDesktopTechMap = false;
      syncResearchOverdrive(false);
      header.appendChild(labPill);
      dom.techPanelContent.appendChild(header);

      if (Engine.TECH_ROOTS.length > 0) {
        const firstDef = Engine.TECH_DEFS[Engine.TECH_ROOTS[0]];
        const hint = document.createElement('div');
        hint.className = 'tech-hint-box';
        const firstReq = Engine.getNormalizedBuildingPrereqs(firstDef)[0];
        if (firstReq) {
          const reqBuilding = Engine.BUILDING_DEFS[firstReq.id];
          const currentLv = Engine.getMaxBuildingLevel(state, firstReq.id);
          hint.textContent = `Upgrade ${reqBuilding.name} to Lv ${firstReq.level} (best: Lv ${currentLv}) to unlock the first technology.`;
        } else {
          hint.textContent = 'Fulfill prerequisites to unlock the first technology.';
        }
        dom.techPanelContent.appendChild(hint);
      }
    }

    syncPanelTabIndex();

    if (hadFocusInside) {
      const sameNodeBtn = focusedTechId
        ? dom.techPanelContent.querySelector(`.tech-node[data-tech-id="${focusedTechId}"] button:not([hidden]):not(:disabled)`)
        : null;
      const fallbackBtn = dom.techPanelContent.querySelector('button:not([hidden]):not(:disabled)');
      const target = sameNodeBtn || fallbackBtn || document.getElementById('panel-tech');
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
    }
  }

  function updateTechOverdriveMeter() {
    const odRefs = techView.overdrive;
    if (!odRefs) return;
    const od = Engine.getResearchOverdrive(state);
    const charging = Engine.isResearchOverdriveCharging(state);
    const hasActiveResearch = Engine.getActiveResearchCount(state) > 0;
    const baseMult = Engine.getResearchSpeedMult(state);
    const totalMult = Engine.getResearchSpeedMultiplier(state);
    const maxPct = Math.round(Engine.RESEARCH_OVERDRIVE_MAX * 100);
    const pctInt = Math.min(maxPct, Math.round(od * 100));
    const fillPct = Math.min(100, Math.max(0, (od / Engine.RESEARCH_OVERDRIVE_MAX) * 100));
    const isActive = od > 1e-6;
    const isMax = od >= Engine.RESEARCH_OVERDRIVE_MAX - 1e-6;

    odRefs.wrap.classList.toggle('is-overdriving', charging);
    odRefs.wrap.classList.toggle('is-overdrive-active', isActive);
    odRefs.wrap.classList.toggle('is-overdrive-max', isMax);
    if (techView.frame) {
      techView.frame.classList.toggle('is-overdriving', charging);
    }

    odRefs.fill.style.width = `${fillPct.toFixed(2)}%`;
    odRefs.track.setAttribute('aria-valuenow', String(pctInt));
    odRefs.track.setAttribute(
      'aria-valuetext',
      baseMult > 1 + 1e-6
        ? `+${pctInt}% overdrive (${totalMult.toFixed(2)}× total research speed)`
        : `+${pctInt}% research speed (max +${maxPct}%)`
    );
    odRefs.value.textContent = baseMult > 1 + 1e-6
      ? `+${pctInt}% (${totalMult.toFixed(2)}×)`
      : `+${pctInt}%`;
    odRefs.hintDesktop.textContent = hasActiveResearch
      ? 'Hover map to boost'
      : 'Start research, then hover map to boost';
    odRefs.hintTouch.textContent = hasActiveResearch
      ? 'Hold map to boost'
      : 'Start research, then hold map to boost';
    odRefs.hints.hidden = charging || isActive;
  }

  function syncPanelTabIndex() {
    const techPanel = document.getElementById('panel-tech');
    if (!techPanel) return;
    if (techPanel.hidden) {
      techPanel.removeAttribute('tabindex');
      return;
    }
    const hasFocusable = Boolean(techPanel.querySelector('button:not(:disabled), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'));
    if (hasFocusable) {
      techPanel.removeAttribute('tabindex');
    } else {
      techPanel.setAttribute('tabindex', '0');
    }
  }

  function updateTechPanelProgressOnly() {
    const techPanel = document.getElementById('panel-tech');
    if (!techPanel || techPanel.hidden) return;

    const activeTechs = state.activeTechBuilds || {};
    const activeCount = Engine.getActiveResearchCount(state);
    const maxConcurrent = Engine.getMaxConcurrentResearch(state);
    const slotFull = activeCount >= maxConcurrent;

    if (techView.labPill) {
      techView.labPill.textContent = `Research Lab • ${activeCount} / ${maxConcurrent} Active`;
      techView.labPill.classList.toggle('is-busy', slotFull);
    }

    updateTechOverdriveMeter();

    const activePlanet = Engine.getActivePlanet(state);
    const pool = activePlanet ? activePlanet.resources : {};
    for (const [techId, refs] of Object.entries(techView.nodeRefs)) {
      if (Engine.isTechMaxed(state, techId)) continue;
      const activeJob = activeTechs[techId] || null;
      if (activeJob && refs.progress) {
        updateTechNodeProgress(refs.progress, activeJob);
      } else if (refs.researchBtn) {
        refs.researchBtn.disabled = !Engine.canResearchTech(state, techId, isUnlockAll);
        if (refs.slotHint) {
          refs.slotHint.hidden = !slotFull;
        }
        const def = Engine.TECH_DEFS[techId];
        if (refs.costList && def && def.cost) {
          renderCostChips(refs.costList, def.cost, pool);
        }
      }
    }
  }

  function updateUI() {
    const orbitalDerived = Engine.getOrbitalDerivedRates(state);
    const ctx = getSelectedPlanetContext();
    if (ctx.isColonized && ctx.planet) {
      if (dom.planetColonizedView) dom.planetColonizedView.hidden = false;
      if (dom.planetUncolonizedView) dom.planetUncolonizedView.hidden = true;
      const derived = Engine.getDerivedRates(state, ctx.planet.id);
      updateStorageLine(ctx.planet, derived);
      updateBuildings(ctx.planet, derived, orbitalDerived);
    } else if (ctx.planetDef) {
      if (dom.planetColonizedView) dom.planetColonizedView.hidden = true;
      if (dom.planetUncolonizedView) dom.planetUncolonizedView.hidden = false;
      updateUncolonizedPanel(ctx.planetDef);
    }
    updateSolarTab(orbitalDerived);
    updateTechPanelProgressOnly();

    dom.statsSummary.textContent = `Play time: ${fmtDuration(state.stats.playTimeSeconds)}`;
  }

  function handleCompletions(result, opts = {}) {
    if (!result) return;
    const silent = Boolean(opts.silent);
    const toast = (msg) => {
      if (!silent) showToast(msg);
    };
    let shouldRenderTech = false;

    for (const b of result.completedBuildings) {
      const def = Engine.BUILDING_DEFS[b.id];
      const planet = Engine.getPlanetById(state, b.planetId);
      const prefix = state.planets.length > 1 && planet ? `${planet.name}: ` : '';
      if (b.id === 'space_elevator' && b.level === 1 && (!planet || planet.isStarter)) {
        const needsPower = !state.milestoneWon;
        toast(needsPower
          ? `${prefix}Space Elevator built — raise grid to 100% and enable ON!`
          : `${prefix}Space Elevator online — Solar Station unlocked!`);
        shouldRenderTech = true;
      } else if (b.id === 'space_elevator' && b.level === 1) {
        const elevatorCount = Engine.countPlanetsWithBuilding(state, 'space_elevator', 1);
        toast(elevatorCount >= 2 && Engine.getTechLevel(state, 'orbital_shipyard') < 1 && Engine.getTechLevel(state, 'orbital_drop_pods') >= 1
          ? `${prefix}2nd Space Elevator built — Orbital Shipyard research available!`
          : `${prefix}Space Elevator reached Lv 1!`);
        shouldRenderTech = true;
      } else if (b.id === 'ferrite_miner' && b.level === 3) {
        toast(`${prefix}New Technology Tree research available!`);
        shouldRenderTech = true;
      } else {
        toast(`${prefix}${def ? def.name : b.id} reached Lv ${b.level}!`);
        if (b.level === 3) shouldRenderTech = true;
      }
    }

    for (const sb of result.completedStationBuildings || []) {
      const def = Engine.STATION_BUILDING_DEFS[sb.id];
      if (sb.id === 'orbital_drop_pods' && sb.level === 1 && Engine.getStationPowerState(state).isBrownout) {
        toast('Orbital Drop Pods built — build Solar Satellites or pause drops to clear brownout!');
      } else if (sb.id === 'shipyard' && sb.level === 1) {
        toast(Engine.getStationPowerState(state).isBrownout
          ? 'Shipyard online (brownout) — build Solar Satellites or pause drops for full assembly speed!'
          : 'Shipyard online — Shipyard sub-tab unlocked!');
      } else {
        toast(`${def ? def.name : sb.id} reached Lv ${sb.level}!`);
      }
    }

    const completedShipsList = result.completedShips || [];
    if (completedShipsList.length === 1) {
      const s = completedShipsList[0];
      const def = Engine.SHIP_DEFS[s.id];
      toast(`${def ? def.name : s.id} #${s.count} docked in Orbital Fleet!`);
    } else if (completedShipsList.length > 1) {
      toast(`${summarizeCompletedShips(completedShipsList).join(', ')} docked in Orbital Fleet!`);
    }

    for (const t of result.completedTechs) {
      const def = Engine.TECH_DEFS[t.id];
      const name = def ? def.name : t.id;
      const suffix = def && def.maxLevel > 1 && t.level ? ` Lv ${t.level}` : '';
      toast(`Research complete: ${name}${suffix}!`);
      shouldRenderTech = true;
    }

    if (result.completedBuildings.length > 0) {
      renderPlanetHeader();
      syncOverdriveTarget(false);
    }

    const techPanel = document.getElementById('panel-tech');
    if (shouldRenderTech || (techPanel && !techPanel.hidden && result.completedBuildings.length > 0)) {
      renderTechPanel();
    }

    if (
      result.completedBuildings.length > 0 ||
      result.completedTechs.length > 0 ||
      (result.completedStationBuildings && result.completedStationBuildings.length > 0) ||
      (result.completedShips && result.completedShips.length > 0)
    ) {
      saveState();
    }
  }

  function maybeShowVictoryModal() {
    if (!state.milestoneWon || victoryModalShown) return;
    victoryModalShown = true;
    clearAllPointerOverdrive(true);
    if (!dom.victoryDialog.open) {
      dom.victoryDialog.showModal();
    }
  }

  function maybeShowOfflineModal(report) {
    if (!report || report.elapsedSec < 30) return;
    clearAllPointerOverdrive(true);
    dom.offlineElapsedText.textContent = report.capped
      ? 'Away for over 24 hours — simulated the maximum 24h offline catch-up up to your storage caps.'
      : `Your colony ran automatically for ${fmtDuration(report.elapsedSec)} while you were away.`;

    const lines = [`<div>Ferrite Metal: <strong>+${fmtPositiveAmount(report.gained.ferrite)}</strong></div>`];
    if (Engine.getTechLevel(state, 'silicate_extraction') >= 1 || isUnlockAll || report.gained.silicates > 0) {
      lines.push(`<div>Silicates: <strong>+${fmtPositiveAmount(report.gained.silicates)}</strong></div>`);
    }
    if (Engine.getTechLevel(state, 'volatiles') >= 1 || isUnlockAll || report.gained.volatiles > 0) {
      lines.push(`<div>Volatiles: <strong>+${fmtPositiveAmount(report.gained.volatiles)}</strong></div>`);
    }
    if (report.lifted && (report.lifted.ferrite > 0 || report.lifted.silicates > 0 || report.lifted.volatiles > 0)) {
      lines.push(`<div>Lifted to Orbit: <strong>+${fmtPositiveAmount(report.lifted.ferrite)} Fer, +${fmtPositiveAmount(report.lifted.silicates)} Sil, +${fmtPositiveAmount(report.lifted.volatiles)} Vol</strong></div>`);
    }
    if (report.dropped && (report.dropped.ferrite > 0 || report.dropped.silicates > 0 || report.dropped.volatiles > 0)) {
      lines.push(`<div>Dropped to Colonies: <strong>+${fmtPositiveAmount(report.dropped.ferrite)} Fer, +${fmtPositiveAmount(report.dropped.silicates)} Sil, +${fmtPositiveAmount(report.dropped.volatiles)} Vol</strong></div>`);
    }
    if (report.completedBuildings && report.completedBuildings.length > 0) {
      const names = report.completedBuildings.map((b) => {
        const def = Engine.BUILDING_DEFS[b.id];
        return `${def ? def.name : b.id} Lv ${b.level}`;
      });
      lines.push(`<div>Completed Builds: <strong>${names.join(', ')}</strong></div>`);
    }
    if (report.completedStationBuildings && report.completedStationBuildings.length > 0) {
      const names = report.completedStationBuildings.map((b) => {
        const def = Engine.STATION_BUILDING_DEFS[b.id];
        return `${def ? def.name : b.id} Lv ${b.level}`;
      });
      lines.push(`<div>Completed Station Builds: <strong>${names.join(', ')}</strong></div>`);
    }
    if (report.completedShips && report.completedShips.length > 0) {
      lines.push(`<div>Completed Ships: <strong>${summarizeCompletedShips(report.completedShips).join(', ')}</strong></div>`);
    }
    if (report.completedTechs && report.completedTechs.length > 0) {
      const names = report.completedTechs.map((t) => {
        const def = Engine.TECH_DEFS[t.id];
        const name = def ? def.name : t.id;
        return def && def.maxLevel > 1 && t.level ? `${name} Lv ${t.level}` : name;
      });
      lines.push(`<div>Completed Research: <strong>${names.join(', ')}</strong></div>`);
    }
    dom.offlineGainsBox.innerHTML = lines.join('');
    if (!dom.offlineDialog.open) {
      dom.offlineDialog.showModal();
    }
  }

  function selectSolarSubtab(subtab) {
    if (subtab !== 'logistics') {
      cancelActiveDropDrag(false);
    }
    activeSolarSubtab = subtab;
    const isStation = subtab === 'station';
    const isLogistics = subtab === 'logistics';
    const isShipyard = subtab === 'shipyard';
    const isFleet = subtab === 'fleet';

    dom.subtabStation.classList.toggle('is-active', isStation);
    dom.subtabStation.setAttribute('aria-pressed', isStation ? 'true' : 'false');
    dom.subtabLogistics.classList.toggle('is-active', isLogistics);
    dom.subtabLogistics.setAttribute('aria-pressed', isLogistics ? 'true' : 'false');
    if (dom.subtabShipyard) {
      dom.subtabShipyard.classList.toggle('is-active', isShipyard);
      dom.subtabShipyard.setAttribute('aria-pressed', isShipyard ? 'true' : 'false');
    }
    if (dom.subtabFleet) {
      dom.subtabFleet.classList.toggle('is-active', isFleet);
      dom.subtabFleet.setAttribute('aria-pressed', isFleet ? 'true' : 'false');
    }

    dom.solarSubpanelStation.hidden = !isStation;
    dom.solarSubpanelLogistics.hidden = !isLogistics;
    if (dom.solarSubpanelShipyard) dom.solarSubpanelShipyard.hidden = !isShipyard;
    if (dom.solarSubpanelFleet) dom.solarSubpanelFleet.hidden = !isFleet;
    requestAnimationFrame(() => solarMarquee.sync());
  }

  function selectTab(tab) {
    if (!tab || tab.hidden) return;
    if (tab.id !== 'tab-planet') {
      clearPlanetPointerOverdrive(true);
    }
    if (tab.id !== 'tab-tech') {
      clearResearchPointerOverdrive(true);
    }
    if (tab.id !== 'tab-solar') {
      cancelActiveDropDrag(false);
    }
    for (const t of dom.tabs) {
      const active = t === tab;
      t.setAttribute('aria-selected', active ? 'true' : 'false');
      t.tabIndex = active ? 0 : -1;
    }
    for (const panel of dom.panels) {
      panel.hidden = panel.getAttribute('aria-labelledby') !== tab.id;
    }
    if (tab.id === 'tab-tech') {
      renderTechPanel();
    } else if (tab.id === 'tab-solar') {
      syncPanelTabIndex();
      requestAnimationFrame(() => solarMarquee.sync());
    } else {
      syncPanelTabIndex();
      requestAnimationFrame(() => planetMarquee.sync());
    }
  }

  function bindTabs() {
    dom.tabs.forEach((tab) => {
      tab.tabIndex = tab.getAttribute('aria-selected') === 'true' ? 0 : -1;
      tab.addEventListener('click', () => selectTab(tab));
      tab.addEventListener('keydown', (e) => {
        const visibleTabs = dom.tabs.filter((t) => !t.hidden);
        const idx = visibleTabs.indexOf(tab);
        if (idx === -1) return;
        let next = null;
        if (e.key === 'ArrowRight') next = visibleTabs[(idx + 1) % visibleTabs.length];
        else if (e.key === 'ArrowLeft') next = visibleTabs[(idx - 1 + visibleTabs.length) % visibleTabs.length];
        else if (e.key === 'Home') next = visibleTabs[0];
        else if (e.key === 'End') next = visibleTabs[visibleTabs.length - 1];
        if (next) {
          e.preventDefault();
          selectTab(next);
          next.focus();
        }
      });
    });

    dom.subtabStation.addEventListener('click', () => selectSolarSubtab('station'));
    dom.subtabLogistics.addEventListener('click', () => selectSolarSubtab('logistics'));
    if (dom.subtabShipyard) {
      dom.subtabShipyard.addEventListener('click', () => {
        if (!dom.subtabShipyard.disabled) selectSolarSubtab('shipyard');
      });
    }
    if (dom.subtabFleet) {
      dom.subtabFleet.addEventListener('click', () => selectSolarSubtab('fleet'));
    }
  }

  function resetGame(customSeed) {
    saveWriteLocked = false;
    clearAllPointerOverdrive(false);
    cancelActiveDropDrag(false);
    state = checkpointId !== null
      ? Engine.createCheckpointGame(checkpointId, customSeed, Date.now())
      : Engine.createNewGame(customSeed, Date.now());
    lastFrameAt = state.lastTickAt;
    lastSavedTickCount = state.tickCount || 0;
    resetViewCaches();
    selectedPlanetId = state.activePlanetId;
    victoryModalShown = false;
    pendingVictoryAfterOffline = false;
    try {
      localStorage.removeItem(Engine.SAVE_KEY);
    } catch {
      // ignore
    }
    renderPlanetHeader();
    buildRowsOnce();
    buildStationRowsOnce();
    renderTechPanel();
    selectSolarSubtab('station');
    selectTab(document.getElementById('tab-planet'));
    updateUI();
    saveState();
    const activePlanet = Engine.getActivePlanet(state);
    const toastSuffix = checkpointId !== null ? ` — ${Engine.DEV_CHECKPOINTS[checkpointId].label}` : '';
    showToast(`Deployed to ${activePlanet ? activePlanet.name : state.seed} (${state.seed})${toastSuffix}`);
  }

  function flushPendingTick(now = Date.now()) {
    if (!state || saveWriteLocked) return { result: null, wonNow: false };
    const dtReal = Math.max(0, Math.min(Engine.MAX_OFFLINE_SECONDS, (now - lastFrameAt) / 1000));
    lastFrameAt = now;
    if (dtReal <= 0) return { result: null, wonNow: false };
    const wasWon = state.milestoneWon;
    const result = Engine.tick(state, dtReal * tickRate, now);
    handleCompletions(result);
    const wonNow = !wasWon && state.milestoneWon;
    if (wonNow) {
      renderPlanetHeader();
    }
    updateUI();
    handleMilestoneTransition(wasWon, { renderHeader: false, deferIfOfflineOpen: true });
    return { result, wonNow };
  }

  function runCatchUp(now, opts = {}) {
    if (!state || saveWriteLocked) return null;
    const wasWon = state.milestoneWon;
    const report = Engine.simulateOfflineProgress(state, now);
    if (report.elapsedSec <= 0) return report;
    const showOfflineModal = report.elapsedSec >= 30;
    handleCompletions(report, { silent: Boolean(opts.silentCompletionsOnModal && showOfflineModal) });
    const wonDuringCatchUp = !wasWon && state.milestoneWon;
    if (wonDuringCatchUp) renderPlanetHeader();
    updateUI();
    saveState();
    if (showOfflineModal) {
      pendingVictoryAfterOffline = wonDuringCatchUp;
      maybeShowOfflineModal(report);
    } else if (wonDuringCatchUp) {
      handleMilestoneTransition(wasWon, { renderHeader: false, save: false });
    }
    return report;
  }

  function bindEvents() {
    dom.copySeedBtn.addEventListener('click', () => {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(state.seed).then(() => {
          showToast(`Seed copied: ${state.seed}`);
        }).catch(() => {
          showToast(`Seed: ${state.seed}`);
        });
      } else {
        showToast(`Seed: ${state.seed}`);
      }
    });

    const openResetModal = () => {
      clearAllPointerOverdrive(!saveWriteLocked);
      dom.customSeedInput.value = '';
      dom.resetDialog.showModal();
    };
    dom.openResetBtn.addEventListener('click', openResetModal);

    if (dom.planetPrevBtn) {
      dom.planetPrevBtn.addEventListener('click', () => stepSelectedPlanet(-1));
    }
    if (dom.planetNextBtn) {
      dom.planetNextBtn.addEventListener('click', () => stepSelectedPlanet(1));
    }

    if (dom.uncolonizedHeroBtn) {
      dom.uncolonizedHeroBtn.addEventListener('click', () => {
        openArtPreview(ART_PATHS.colonize_shuttle, 'Colonization Shuttle');
      });
    }

    if (dom.colonizePlanetBtn) {
      dom.colonizePlanetBtn.addEventListener('click', () => {
        performAction((now) => {
          clearAllPointerOverdrive(false, now);
          cancelActiveDropDrag(false);
          const newPlanet = Engine.colonizePlanet(state, selectedPlanetId, now);
          if (!newPlanet) return false;
          selectedPlanetId = newPlanet.id;
          invalidatePostColonizeViews();
          return newPlanet;
        }, {
          renderHeader: true,
          renderTech: true,
          after: (newPlanet) => {
            requestAnimationFrame(() => planetMarquee.sync());
            if (state.planets.length === 2 && Engine.getTechLevel(state, 'orbital_drop_pods') < 1) {
              showToast(`Colonized ${newPlanet.name} — Orbital Drop Pods research available!`);
            } else {
              showToast(`Colonized ${newPlanet.name}!`);
            }
          }
        });
      });
    }

    dom.cancelResetBtn.addEventListener('click', () => {
      dom.resetDialog.close('cancel');
    });

    dom.resetDialog.addEventListener('close', () => {
      const action = dom.resetDialog.returnValue;
      dom.resetDialog.returnValue = '';
      if (action === 'confirm') {
        resetGame(dom.customSeedInput.value);
      } else {
        reopenSaveErrorDialogIfLocked();
      }
    });

    if (dom.saveErrorDialog) {
      dom.saveErrorDialog.addEventListener('cancel', (e) => {
        if (saveWriteLocked) {
          e.preventDefault();
        }
      });
      dom.saveErrorDialog.addEventListener('close', () => {
        const action = dom.saveErrorDialog.returnValue;
        dom.saveErrorDialog.returnValue = '';
        if (action === 'custom') {
          openResetModal();
        } else if (action === 'new') {
          resetGame('');
        } else {
          reopenSaveErrorDialogIfLocked();
        }
      });
    }

    dom.offlineDialog.addEventListener('close', () => {
      dom.offlineDialog.returnValue = '';
      if (pendingVictoryAfterOffline) {
        pendingVictoryAfterOffline = false;
        maybeShowVictoryModal();
      }
    });

    dom.victoryDialog.addEventListener('close', () => {
      const action = dom.victoryDialog.returnValue;
      dom.victoryDialog.returnValue = '';
      if (action === 'ok' && !dom.tabSolar.hidden) {
        selectTab(dom.tabSolar);
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        clearAllPointerOverdrive(false);
        if (state && !saveWriteLocked) {
          Engine.resetAllOverdrive(state);
          updateUI();
        }
        saveState();
      } else if (document.visibilityState === 'visible' && state && !saveWriteLocked) {
        const now = Date.now();
        const report = runCatchUp(now);
        if (report && report.elapsedSec > 0) {
          lastFrameAt = now;
        }
      }
    });

    window.addEventListener('blur', () => clearAllPointerOverdrive(true));
    const releaseWindowTouchHold = (e) => {
      if (touchHoldState && touchHoldState.pointerId === e.pointerId) {
        cancelTouchHold(touchHoldState.engaged);
      }
    };
    window.addEventListener('pointerup', releaseWindowTouchHold);
    window.addEventListener('pointercancel', releaseWindowTouchHold);

    for (const m of marquees) m.bind();

    if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
      reducedMotionQuery.addEventListener('change', () => {
        for (const m of marquees) {
          m.ensureReducedMotionSentinels();
          m.sync();
        }
      });
    }

    if (dom.artPreviewDialog) {
      dom.artPreviewDialog.addEventListener('click', (e) => {
        if (e.target === dom.artPreviewDialog) {
          dom.artPreviewDialog.close();
        }
      });
    }
    if (dom.artPreviewCloseBtn && dom.artPreviewDialog) {
      dom.artPreviewCloseBtn.addEventListener('click', () => {
        dom.artPreviewDialog.close();
      });
    }
    window.addEventListener('beforeunload', () => saveState());
  }

  function renderBuildCommit() {
    if (!dom.commitSha) return;
    const raw = dom.commitSha.textContent.trim();
    if (!raw || raw === '__COMMIT_SHA__') {
      dom.commitSha.textContent = '-------';
      dom.commitSha.title = 'Local development build';
    }
  }

  function init() {
    let loadedFromSave = false;
    let invalidSaveReason = null;

    if (checkpointId !== null) {
      saveWriteLocked = false;
      victoryModalShown = false;
      state = Engine.createCheckpointGame(checkpointId, '', Date.now());
    } else {
      const result = loadSaveResult();
      if (result.status === 'ok') {
        state = result.state;
        loadedFromSave = true;
        victoryModalShown = state.milestoneWon;
      } else if (result.status === 'invalid') {
        saveWriteLocked = true;
        invalidSaveReason = result.reason;
        state = Engine.createNewGame('', Date.now());
      } else {
        state = Engine.createNewGame('', Date.now());
      }
    }

    selectedPlanetId = state.activePlanetId;
    bindTabs();
    bindEvents();
    renderBuildCommit();
    renderPlanetHeader();
    buildRowsOnce();
    buildStationRowsOnce();
    renderTechPanel();
    selectSolarSubtab('station');

    if (invalidSaveReason && dom.saveErrorDialog) {
      updateUI();
      saveState();
      dom.saveErrorText.textContent = invalidSaveReason;
      dom.saveErrorDialog.showModal();
    } else if (loadedFromSave) {
      const report = runCatchUp(Date.now(), { silentCompletionsOnModal: true });
      if (!report || report.elapsedSec <= 0) {
        updateUI();
        saveState();
      }
    } else {
      updateUI();
      saveState();
    }

    lastFrameAt = Date.now();
    lastSavedTickCount = state.tickCount || 0;
    const intervalMs = Math.min(
      UI_TICK_INTERVAL_MS,
      Math.max(MIN_UI_TICK_INTERVAL_MS, Math.round(UI_TICK_INTERVAL_MS / tickRate))
    );
    document.documentElement.style.setProperty('--progress-transition', `${Math.round(intervalMs * 0.95)}ms`);
    setInterval(() => {
      if (saveWriteLocked) return;
      const { wonNow } = flushPendingTick(Date.now());
      if (!wonNow && (state.tickCount - lastSavedTickCount) >= SAVE_EVERY_TICKS) {
        saveState();
      }
    }, intervalMs);
  }

  init();
})();
