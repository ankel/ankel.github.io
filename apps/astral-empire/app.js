/**
 * Astral Empire — Client UI Controller.
 * Row-by-row Planet view, single storage line, parallel build/research progress bars,
 * progressive hiding of locked items, ?unlock_all, ?tick_rate, and ?checkpoint query params (see doc/DEV_MODE.md).
 */
(function () {
  'use strict';

  const Engine = window.AstralEngine;
  if (!Engine) return;

  const params = new URLSearchParams(window.location.search);

  // ?unlock_all=1 (or ?unlock_all) unlocks all buildings, resources, and tech nodes for preview
  const rawUnlockAll = params.get('unlock_all');
  const isUnlockAll = rawUnlockAll !== null && !['0', 'false', 'off'].includes(rawUnlockAll.toLowerCase());

  // ?tick_rate=N controls how many in-game seconds pass per real second (default 1)
  const rawTickRate = Number(params.get('tick_rate'));
  const tickRate = Number.isFinite(rawTickRate) && rawTickRate > 0
    ? Math.max(0.1, Math.min(1000, rawTickRate))
    : 1;

  // ?checkpoint=1 boots into a pre-configured dev checkpoint (overwrites local save)
  const checkpointId = Engine.parseCheckpointId(params.get('checkpoint'));

  const ART_PATHS = {
    solar: 'assets/art/solar.jpg',
    storage_depot: 'assets/art/storage_depot.jpg',
    ferrite_miner: 'assets/art/ferrite_miner.jpg',
    silicate_extractor: 'assets/art/silicate_extractor.jpg',
    volatile_harvester: 'assets/art/volatile_harvester.jpg',
    space_elevator: 'assets/art/space_elevator.jpg'
  };

  const RESOURCE_LABELS = {
    ferrite: 'Ferrite',
    silicates: 'Silicates',
    volatiles: 'Volatiles'
  };

  const dom = {
    planetName: document.getElementById('planetName'),
    planetClass: document.getElementById('planetClass'),
    seedValue: document.getElementById('seedValue'),
    copySeedBtn: document.getElementById('copySeedBtn'),
    devModePill: document.getElementById('devModePill'),
    openResetBtn: document.getElementById('openResetBtn'),
    victoryBanner: document.getElementById('victoryBanner'),
    victoryNewSeedBtn: document.getElementById('victoryNewSeedBtn'),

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

    saveStatus: document.getElementById('saveStatus'),
    statsSummary: document.getElementById('statsSummary'),
    commitSha: document.getElementById('commitSha'),
    toast: document.getElementById('toast'),
    artPreviewDialog: document.getElementById('artPreviewDialog'),
    artPreviewCloseBtn: document.getElementById('artPreviewCloseBtn'),
    artPreviewImg: document.getElementById('artPreviewImg'),
    artPreviewCaption: document.getElementById('artPreviewCaption'),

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

  let state = null;
  let lastFrameAt = Date.now();
  let lastSavedTickCount = 0;
  let toastTimeoutId = null;
  let victoryModalShown = false;
  let pendingVictoryAfterOffline = false;
  let buildingEls = {};

  const UI_TICK_INTERVAL_MS = 1000;
  const MIN_UI_TICK_INTERVAL_MS = 100;
  const SAVE_EVERY_TICKS = 20;
  let saveWriteLocked = false;
  let marqueeUserPaused = false;
  let lastMarqueeSig = '';
  let lastMarqueeDuration = 0;
  const reducedMotionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

  function openArtPreview(src, caption) {
    if (!dom.artPreviewDialog) return;
    dom.artPreviewImg.src = src;
    dom.artPreviewImg.alt = `${caption} full-size concept illustration`;
    dom.artPreviewCaption.textContent = caption;
    if (!dom.artPreviewDialog.open) {
      dom.artPreviewDialog.showModal();
    }
  }

  function fmt(num) {
    if (!Number.isFinite(num)) return '0';
    if (num >= 10000) return `${(num / 1000).toFixed(1)}k`;
    return Math.floor(num).toLocaleString();
  }

  function fmtRate(num) {
    if (num >= 100) return `${num.toFixed(0)}`;
    if (num >= 10) return `${num.toFixed(1)}`;
    return `${num.toFixed(2)}`;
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
      dom.saveStatus.textContent = 'Newer save version detected — autosave paused';
      return;
    }
    try {
      localStorage.setItem(Engine.SAVE_KEY, JSON.stringify(state));
      const savedAt = Date.now();
      lastSavedTickCount = state.tickCount || 0;
      dom.saveStatus.textContent = `Saved locally (${new Date(savedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })})`;
    } catch {
      lastSavedTickCount = state.tickCount || 0;
      dom.saveStatus.textContent = 'Save unavailable (storage full/blocked)';
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(Engine.SAVE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (Engine.isFutureSaveVersion(parsed)) {
        saveWriteLocked = true;
        return null;
      }
      return Engine.validateLoadedState(parsed, Date.now());
    } catch {
      return null;
    }
  }

  function setYieldBadge(el, mult) {
    const pct = Math.round(mult * 100);
    el.textContent = `${pct}% Yield`;
    el.classList.remove('is-high', 'is-low');
    if (pct >= 105) el.classList.add('is-high');
    else if (pct <= 95) el.classList.add('is-low');
  }

  function renderPlanetHeader() {
    dom.planetName.textContent = state.planet.name;
    dom.planetClass.textContent = state.planet.classification;
    dom.seedValue.textContent = state.seed;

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

  function updateProgressBar(refs, labelText, progress, duration) {
    const pct = duration > 0 ? Math.min(100, Math.max(0, (progress / duration) * 100)) : 100;
    refs.wrap.setAttribute('aria-valuemax', String(duration));
    refs.wrap.setAttribute('aria-valuenow', String(Math.floor(progress)));
    refs.wrap.setAttribute('aria-valuetext', `${Math.floor(progress)} of ${duration} seconds (${Math.round(pct)}%)`);
    refs.fill.style.width = `${pct.toFixed(2)}%`;
    refs.label.textContent = labelText;
  }

  function buildRowsOnce() {
    dom.buildingsList.innerHTML = '';
    buildingEls = {};

    for (const id of Engine.BUILDING_ORDER) {
      const def = Engine.BUILDING_DEFS[id];
      const row = document.createElement('article');
      row.className = 'building-row';
      row.dataset.buildingId = id;

      const thumb = document.createElement('button');
      thumb.type = 'button';
      thumb.className = 'building-thumb';
      thumb.setAttribute('aria-label', `View full-size ${def.name} artwork`);
      const img = document.createElement('img');
      img.src = ART_PATHS[id];
      img.alt = `${def.name} concept illustration`;
      img.loading = def.requiresTech ? 'lazy' : 'eager';
      thumb.appendChild(img);
      thumb.addEventListener('click', () => openArtPreview(ART_PATHS[id], def.name));

      const info = document.createElement('div');
      info.className = 'building-info';

      const titleRow = document.createElement('div');
      titleRow.className = 'building-title-row';
      const title = document.createElement('h2');
      title.className = 'building-name';
      title.textContent = def.name;
      const levelPill = document.createElement('span');
      levelPill.className = 'level-pill';
      levelPill.textContent = 'Lv 0';
      titleRow.append(title, levelPill);

      let yieldBadge = null;
      if (def.outputResource) {
        yieldBadge = document.createElement('span');
        yieldBadge.className = 'yield-badge';
        setYieldBadge(yieldBadge, state.planet.multipliers[def.outputResource]);
        titleRow.appendChild(yieldBadge);
      }

      const desc = document.createElement('p');
      desc.className = 'building-desc';
      desc.textContent = def.shortDesc;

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
      if (def.powerDrawPerLevel === 0) {
        powerWrap.hidden = true;
      }

      statsInline.append(primaryWrap, powerWrap);
      info.append(titleRow, desc, statsInline);

      const actionCol = document.createElement('div');
      actionCol.className = 'building-action-col';
      const costList = document.createElement('div');
      costList.className = 'cost-list';
      const actionBtn = document.createElement('button');
      actionBtn.type = 'button';
      actionBtn.className = 'btn btn-primary interactive-scale';
      actionBtn.addEventListener('click', () => {
        const now = Date.now();
        flushPendingTick(now);
        if (Engine.startBuildingUpgrade(state, id, now, isUnlockAll)) {
          updateUI();
          saveState();
        }
      });

      const progress = createProgressBar(`${def.name} construction progress`);

      actionCol.append(costList, actionBtn, progress.wrap);
      row.append(thumb, info, actionCol);
      dom.buildingsList.appendChild(row);

      buildingEls[id] = {
        row,
        levelPill,
        yieldBadge,
        primaryLabel,
        primaryValue,
        powerWrap,
        powerValue,
        costList,
        actionBtn,
        progress
      };
    }
  }

  function renderCostChips(container, cost) {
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
        const short = (state.resources[key] || 0) + 1e-9 < amount;
        chip.className = `cost-chip${short ? ' is-short' : ''}`;
        chip.textContent = `${fmt(amount)} ${RESOURCE_LABELS[key] || key}`;
        container.appendChild(chip);
      }
      return;
    }
    const chips = container.querySelectorAll('.cost-chip');
    entries.forEach(([key, amount], idx) => {
      if (!chips[idx]) return;
      const short = (state.resources[key] || 0) + 1e-9 < amount;
      chips[idx].classList.toggle('is-short', short);
    });
  }

  function syncStorageMarquee() {
    const viewport = dom.storageResourcesViewport;
    const primary = dom.storageResourcesPrimary;
    const clone = dom.storageResourcesClone;
    if (!viewport || !primary || !clone || viewport.clientWidth === 0) return;

    if (reducedMotionQuery && reducedMotionQuery.matches) {
      marqueeUserPaused = false;
      viewport.classList.remove('is-scrolling', 'is-paused');
      viewport.removeAttribute('tabindex');
      viewport.removeAttribute('role');
      viewport.removeAttribute('aria-label');
      viewport.style.removeProperty('--marquee-duration');
      clone.hidden = true;
      clone.innerHTML = '';
      lastMarqueeSig = '';
      lastMarqueeDuration = 0;
      return;
    }

    const isCurrentlyScrolling = viewport.classList.contains('is-scrolling');
    const rawContentWidth = isCurrentlyScrolling
      ? Math.max(0, primary.scrollWidth - 24)
      : primary.scrollWidth;
    const shouldScroll = rawContentWidth > viewport.clientWidth + 2;

    if (!shouldScroll) {
      marqueeUserPaused = false;
      viewport.classList.remove('is-scrolling', 'is-paused');
      viewport.removeAttribute('tabindex');
      viewport.removeAttribute('role');
      viewport.removeAttribute('aria-label');
      viewport.style.removeProperty('--marquee-duration');
      clone.hidden = true;
      clone.innerHTML = '';
      lastMarqueeSig = '';
      lastMarqueeDuration = 0;
      return;
    }

    const visibleItems = Array.from(primary.querySelectorAll('.storage-item')).filter((el) => !el.hidden);
    const sig = visibleItems.map((el) => el.textContent).join('|');
    if (sig !== lastMarqueeSig || clone.hidden) {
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
      lastMarqueeSig = sig;
    }

    viewport.classList.add('is-scrolling');
    viewport.tabIndex = 0;
    viewport.setAttribute('role', 'region');
    viewport.setAttribute('aria-label', 'Planetary resources — click or press Space to pause scrolling');
    viewport.classList.toggle('is-paused', marqueeUserPaused);
    const MARQUEE_SPEED_PX_PER_SEC = 32;
    const groupWidth = rawContentWidth + 24;
    const duration = Math.max(8.8, Math.round((groupWidth / MARQUEE_SPEED_PX_PER_SEC) * 10) / 10);
    if (Math.abs(duration - lastMarqueeDuration) >= 0.5) {
      viewport.style.setProperty('--marquee-duration', `${duration}s`);
      lastMarqueeDuration = duration;
    }
  }

  function updateStorageLine(derived) {
    const pctEff = Math.round(derived.gridEfficiency * 100);
    dom.powerDemand.textContent = derived.powerDemand.toFixed(1);
    dom.powerSupply.textContent = derived.powerSupply.toFixed(1);
    dom.powerStatus.textContent = derived.isBrownout ? `Brownout ${pctEff}%` : '100%';
    dom.powerStatus.classList.toggle('is-brownout', derived.isBrownout);
    dom.powerStatus.classList.toggle('is-stable', !derived.isBrownout);

    dom.resFerrite.textContent = fmt(state.resources.ferrite);
    dom.capFerrite.textContent = fmt(derived.caps.ferrite);
    dom.rateFerrite.textContent = `+${fmtRate(derived.ratesPerTick.ferrite)}/5s`;

    dom.silicatesItem.hidden = !(state.tech.silicates_and_storage || isUnlockAll);
    dom.resSilicates.textContent = fmt(state.resources.silicates);
    dom.capSilicates.textContent = fmt(derived.caps.silicates);
    dom.rateSilicates.textContent = `+${fmtRate(derived.ratesPerTick.silicates)}/5s`;

    dom.volatilesItem.hidden = !(state.tech.volatiles || isUnlockAll);
    dom.resVolatiles.textContent = fmt(state.resources.volatiles);
    dom.capVolatiles.textContent = fmt(derived.caps.volatiles);
    dom.rateVolatiles.textContent = `+${fmtRate(derived.ratesPerTick.volatiles)}/5s`;

    syncStorageMarquee();
  }

  function updateBuildings(derived) {
    const activeBuilds = (state.activeBuilds && state.activeBuilds.buildings) || {};

    for (const id of Engine.BUILDING_ORDER) {
      const def = Engine.BUILDING_DEFS[id];
      const refs = buildingEls[id];
      if (!refs) continue;

      const unlocked = Engine.isBuildingUnlocked(state, id, isUnlockAll);
      refs.row.hidden = !unlocked;
      if (!unlocked) continue;

      const level = state.buildings[id] || 0;
      const isMax = level >= def.maxLevel;
      const activeJob = activeBuilds[id] || null;

      const isSingleMax = isMax && def.maxLevel === 1;
      const isOnline = isSingleMax && !derived.isBrownout;
      const isLowPower = isSingleMax && derived.isBrownout;
      refs.row.classList.toggle('is-complete', isOnline);
      refs.levelPill.textContent = isOnline ? 'ONLINE' : (isLowPower ? 'LOW POWER' : `Lv ${level}`);
      refs.levelPill.classList.toggle('is-online', isOnline);
      refs.levelPill.classList.toggle('is-warning', isLowPower);

      if (id === 'solar') {
        const perLv = def.baseOutput * state.planet.multipliers.power;
        refs.primaryLabel.textContent = 'Output:';
        refs.primaryValue.textContent = `+${(level * perLv).toFixed(1)} MW (+${perLv.toFixed(1)}/Lv)`;
      } else if (id === 'storage_depot') {
        const nextCap = Engine.getUnifiedStorageCap(level + 1);
        refs.primaryLabel.textContent = 'Capacity:';
        refs.primaryValue.textContent = `${fmt(derived.cap)} each (next: ${fmt(nextCap)})`;
      } else if (id === 'space_elevator') {
        refs.primaryLabel.textContent = 'Status:';
        refs.primaryValue.textContent = level >= 1
          ? (derived.isBrownout ? 'Needs 100% Grid' : 'Operational')
          : 'Awaiting Construction';
      } else {
        const resKey = def.outputResource;
        const perLv = def.baseOutput * state.planet.multipliers[resKey] * derived.gridEfficiency;
        refs.primaryLabel.textContent = 'Output:';
        refs.primaryValue.textContent = `${fmtRate(level * perLv)}/5s (+${fmtRate(perLv)}/Lv)`;
      }

      if (def.powerDrawPerLevel > 0) {
        const wouldExceedPower = Engine.wouldUpgradeExceedPower(state, id, derived);
        refs.powerWrap.hidden = false;
        refs.powerWrap.classList.toggle('is-power-warning', wouldExceedPower);
        refs.powerWrap.title = wouldExceedPower ? 'Upgrading would push power consumption above grid capacity' : '';
        refs.powerValue.textContent = def.maxLevel === 1
          ? `${def.powerDrawPerLevel} MW`
          : `${level * def.powerDrawPerLevel} MW (+${def.powerDrawPerLevel}/Lv)`;
      } else {
        refs.powerWrap.hidden = true;
        refs.powerWrap.classList.remove('is-power-warning');
        refs.powerWrap.title = '';
      }

      if (activeJob) {
        refs.costList.hidden = true;
        refs.actionBtn.hidden = true;
        refs.progress.wrap.hidden = false;
        const label = `Lv ${activeJob.targetLevel} • ${fmtDuration(activeJob.progress)} / ${fmtDuration(activeJob.duration)}`;
        updateProgressBar(refs.progress, label, activeJob.progress, activeJob.duration);
      } else if (isMax) {
        refs.costList.hidden = true;
        refs.progress.wrap.hidden = true;
        refs.progress.fill.style.width = '0%';
        refs.actionBtn.hidden = false;
        refs.actionBtn.disabled = true;
        refs.actionBtn.textContent = 'Constructed';
      } else {
        const cost = Engine.getBuildingCost(state, id);
        const duration = Engine.getBuildingDuration(state, id);
        refs.progress.wrap.hidden = true;
        refs.progress.fill.style.width = '0%';
        refs.costList.hidden = false;
        refs.actionBtn.hidden = false;
        renderCostChips(refs.costList, cost);
        refs.actionBtn.disabled = !Engine.canAfford(state, cost);
        refs.actionBtn.textContent = `Upgrade to Lv. ${level + 1} (${fmtDuration(duration)})`;
      }
    }
  }

  function renderTechPanel() {
    const hadFocusInside = dom.techPanelContent.contains(document.activeElement);
    const activeNode = hadFocusInside && document.activeElement && document.activeElement.closest
      ? document.activeElement.closest('.tech-node[data-tech-id]')
      : null;
    const focusedTechId = activeNode ? activeNode.dataset.techId : null;

    dom.techPanelContent.innerHTML = '';

    const activeTechs = (state.activeBuilds && state.activeBuilds.tech) || {};
    const visibleTechs = Engine.TECH_ORDER.filter((techId) =>
      isUnlockAll || state.tech[techId] || activeTechs[techId] || Engine.isTechPrereqMet(state, techId, false)
    );

    const chain = document.createElement('div');
    chain.className = 'tech-chain';

    visibleTechs.forEach((techId, index) => {
      const def = Engine.TECH_DEFS[techId];
      const researched = Boolean(state.tech[techId]);
      const activeJob = activeTechs[techId] || null;
      const affordable = Engine.canResearchTech(state, techId, isUnlockAll);

      const node = document.createElement('article');
      node.className = `tech-node${researched ? ' is-researched' : ' is-available'}`;
      node.dataset.techId = techId;

      const info = document.createElement('div');
      info.className = 'tech-info';

      const titleRow = document.createElement('div');
      titleRow.className = 'tech-title-row';
      const title = document.createElement('h2');
      title.className = 'tech-title';
      title.textContent = def.name;
      const status = document.createElement('span');
      status.className = `tech-status ${researched ? 'researched' : 'ready'}`;
      status.textContent = researched ? 'Researched' : (activeJob ? 'Researching' : 'Available');
      titleRow.append(title, status);

      const desc = document.createElement('p');
      desc.className = 'tech-desc';
      desc.textContent = def.shortDesc;

      const reqBuilding = Engine.BUILDING_DEFS[def.requiresBuilding.id];
      const currentLv = state.buildings[def.requiresBuilding.id] || 0;
      const prereq = document.createElement('span');
      prereq.className = `tech-prereq${currentLv >= def.requiresBuilding.level ? ' is-met' : ''}`;
      prereq.textContent = `Requires: ${reqBuilding.name} Lv ${def.requiresBuilding.level} (current: Lv ${currentLv})`;

      info.append(titleRow, desc, prereq);

      const action = document.createElement('div');
      action.className = 'tech-action';
      if (researched) {
        const done = document.createElement('span');
        done.className = 'tech-prereq is-met';
        done.textContent = `Unlocked: ${def.unlocks.join(', ')}`;
        action.appendChild(done);
      } else {
        const hasCost = def.cost && Object.keys(def.cost).length > 0;
        let costList = null;
        if (hasCost) {
          costList = document.createElement('div');
          costList.className = 'cost-list';
          renderCostChips(costList, def.cost);
        }

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-primary interactive-scale';
        btn.disabled = !affordable;
        btn.textContent = `Research (${fmtDuration(def.duration)})`;
        btn.addEventListener('click', () => {
          const now = Date.now();
          flushPendingTick(now);
          if (Engine.startTechResearch(state, techId, now, isUnlockAll)) {
            renderTechPanel();
            updateUI();
            saveState();
          }
        });

        const progress = createProgressBar(`${def.name} research progress`);
        if (activeJob) {
          if (costList) costList.hidden = true;
          btn.hidden = true;
          progress.wrap.hidden = false;
          updateProgressBar(
            progress,
            `Researching • ${fmtDuration(activeJob.progress)} / ${fmtDuration(activeJob.duration)}`,
            activeJob.progress,
            activeJob.duration
          );
        }

        if (costList) {
          action.append(costList, btn, progress.wrap);
        } else {
          action.append(btn, progress.wrap);
        }
      }

      node.append(info, action);
      chain.appendChild(node);

      if (index < visibleTechs.length - 1) {
        const connector = document.createElement('div');
        connector.className = 'tech-connector';
        connector.setAttribute('aria-hidden', 'true');
        chain.appendChild(connector);
      }
    });

    if (visibleTechs.length > 0) {
      dom.techPanelContent.appendChild(chain);
    }

    const nextLocked = !isUnlockAll
      ? Engine.TECH_ORDER.find((techId) => !state.tech[techId] && !activeTechs[techId] && !Engine.isTechPrereqMet(state, techId, false))
      : null;

    if (nextLocked) {
      const def = Engine.TECH_DEFS[nextLocked];
      const techReqMet = !def.requiresTech || Boolean(state.tech[def.requiresTech]);
      const hint = document.createElement('div');
      hint.className = 'tech-hint-box';
      if (techReqMet) {
        const reqBuilding = Engine.BUILDING_DEFS[def.requiresBuilding.id];
        const currentLv = state.buildings[def.requiresBuilding.id] || 0;
        hint.textContent = `Upgrade ${reqBuilding.name} to Lv ${def.requiresBuilding.level} (current: Lv ${currentLv}) to unlock the next technology.`;
      } else {
        hint.textContent = 'Research the available technology above to unlock further research.';
      }
      dom.techPanelContent.appendChild(hint);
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
    if (techPanel.hidden) return;

    const activeTechs = (state.activeBuilds && state.activeBuilds.tech) || {};
    const nodes = techPanel.querySelectorAll('.tech-node[data-tech-id]');
    nodes.forEach((node) => {
      const techId = node.dataset.techId;
      if (!techId || state.tech[techId]) return;

      const activeJob = activeTechs[techId] || null;
      const costList = node.querySelector('.cost-list');
      const btn = node.querySelector('.tech-action button');
      const progressWrap = node.querySelector('.build-progress');
      const progressFill = node.querySelector('.build-progress-fill');
      const progressLabel = node.querySelector('.build-progress-label');

      if (activeJob && progressWrap && progressFill && progressLabel) {
        if (costList) costList.hidden = true;
        if (btn) btn.hidden = true;
        progressWrap.hidden = false;
        updateProgressBar(
          { wrap: progressWrap, fill: progressFill, label: progressLabel },
          `Researching • ${fmtDuration(activeJob.progress)} / ${fmtDuration(activeJob.duration)}`,
          activeJob.progress,
          activeJob.duration
        );
      } else if (btn) {
        btn.disabled = !Engine.canResearchTech(state, techId, isUnlockAll);
        const chips = node.querySelectorAll('.cost-chip');
        const costEntries = Object.entries(Engine.TECH_DEFS[techId].cost);
        chips.forEach((chip, idx) => {
          const [key, amount] = costEntries[idx] || [];
          if (!key) return;
          chip.classList.toggle('is-short', (state.resources[key] || 0) + 1e-9 < amount);
        });
      }
    });
  }

  function updateUI() {
    const derived = Engine.getDerivedRates(state);
    updateStorageLine(derived);
    updateBuildings(derived);
    updateTechPanelProgressOnly();

    dom.victoryBanner.hidden = !state.milestoneWon;
    dom.statsSummary.textContent = `Play time: ${fmtDuration(state.stats.playTimeSeconds)}`;
  }

  function handleCompletions(result) {
    if (!result) return;
    let shouldRenderTech = false;

    for (const b of result.completedBuildings) {
      const def = Engine.BUILDING_DEFS[b.id];
      if (b.id === 'space_elevator') {
        const needsPower = !state.milestoneWon && Engine.getDerivedRates(state).isBrownout;
        showToast(needsPower
          ? 'Space Elevator built — raise grid to 100% power!'
          : 'Space Elevator online!');
      } else if (b.id === 'ferrite_miner' && b.level === 3) {
        showToast('New Technology Tree research available!');
        shouldRenderTech = true;
      } else {
        showToast(`${def ? def.name : b.id} reached Lv ${b.level}!`);
        if (b.level === 3) shouldRenderTech = true;
      }
    }

    for (const t of result.completedTechs) {
      const def = Engine.TECH_DEFS[t.id];
      showToast(`Research complete: ${def ? def.name : t.id}!`);
      shouldRenderTech = true;
    }

    const techPanel = document.getElementById('panel-tech');
    if (shouldRenderTech || (techPanel && !techPanel.hidden && result.completedBuildings.length > 0)) {
      renderTechPanel();
    }

    if (result.completedBuildings.length > 0 || result.completedTechs.length > 0) {
      saveState();
    }
  }

  function maybeShowVictoryModal() {
    if (!state.milestoneWon || victoryModalShown) return;
    victoryModalShown = true;
    if (!dom.victoryDialog.open) {
      dom.victoryDialog.showModal();
    }
  }

  function maybeShowOfflineModal(report) {
    if (!report || report.elapsedSec < 30) return;
    dom.offlineElapsedText.textContent = report.capped
      ? `Away for over 24 hours — simulated the maximum 24h offline catch-up up to your Storage Depot cap.`
      : `Your colony ran automatically for ${fmtDuration(report.elapsedSec)} while you were away.`;

    const lines = [`<div>Ferrite Metal: <strong>+${fmt(report.gained.ferrite)}</strong></div>`];
    if (state.tech.silicates_and_storage || isUnlockAll || report.gained.silicates > 0) {
      lines.push(`<div>Silicates: <strong>+${fmt(report.gained.silicates)}</strong></div>`);
    }
    if (state.tech.volatiles || isUnlockAll || report.gained.volatiles > 0) {
      lines.push(`<div>Volatiles: <strong>+${fmt(report.gained.volatiles)}</strong></div>`);
    }
    if (report.completedBuildings && report.completedBuildings.length > 0) {
      const names = report.completedBuildings.map((b) => {
        const def = Engine.BUILDING_DEFS[b.id];
        return `${def ? def.name : b.id} Lv ${b.level}`;
      });
      lines.push(`<div>Completed Builds: <strong>${names.join(', ')}</strong></div>`);
    }
    if (report.completedTechs && report.completedTechs.length > 0) {
      const names = report.completedTechs.map((t) => {
        const def = Engine.TECH_DEFS[t.id];
        return def ? def.name : t.id;
      });
      lines.push(`<div>Completed Research: <strong>${names.join(', ')}</strong></div>`);
    }
    dom.offlineGainsBox.innerHTML = lines.join('');
    if (!dom.offlineDialog.open) {
      dom.offlineDialog.showModal();
    }
  }

  function selectTab(tab) {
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
    } else {
      syncPanelTabIndex();
      requestAnimationFrame(syncStorageMarquee);
    }
  }

  function bindTabs() {
    dom.tabs.forEach((tab, idx) => {
      tab.tabIndex = tab.getAttribute('aria-selected') === 'true' ? 0 : -1;
      tab.addEventListener('click', () => selectTab(tab));
      tab.addEventListener('keydown', (e) => {
        let next = null;
        if (e.key === 'ArrowRight') next = dom.tabs[(idx + 1) % dom.tabs.length];
        else if (e.key === 'ArrowLeft') next = dom.tabs[(idx - 1 + dom.tabs.length) % dom.tabs.length];
        else if (e.key === 'Home') next = dom.tabs[0];
        else if (e.key === 'End') next = dom.tabs[dom.tabs.length - 1];
        if (next) {
          e.preventDefault();
          selectTab(next);
          next.focus();
        }
      });
    });
  }

  function resetGame(customSeed) {
    saveWriteLocked = false;
    state = checkpointId !== null
      ? Engine.createCheckpointGame(checkpointId, customSeed, Date.now())
      : Engine.createNewGame(customSeed, Date.now());
    lastFrameAt = state.lastTickAt;
    lastSavedTickCount = state.tickCount || 0;
    victoryModalShown = false;
    pendingVictoryAfterOffline = false;
    try {
      localStorage.removeItem(Engine.SAVE_KEY);
    } catch {
      // ignore
    }
    renderPlanetHeader();
    buildRowsOnce();
    renderTechPanel();
    selectTab(document.getElementById('tab-planet'));
    updateUI();
    saveState();
    const toastSuffix = checkpointId !== null ? ` — ${Engine.DEV_CHECKPOINTS[checkpointId].label}` : '';
    showToast(`Deployed to ${state.planet.name} (${state.seed})${toastSuffix}`);
  }

  function flushPendingTick(now = Date.now()) {
    const dtReal = Math.max(0, Math.min(Engine.MAX_OFFLINE_SECONDS, (now - lastFrameAt) / 1000));
    lastFrameAt = now;
    if (dtReal <= 0) return { result: null, wonNow: false };
    const wasWon = state.milestoneWon;
    const result = Engine.tick(state, dtReal * tickRate, now);
    handleCompletions(result);
    const wonNow = !wasWon && state.milestoneWon;
    updateUI();
    if (wonNow) {
      saveState();
      if (!dom.offlineDialog.open) {
        maybeShowVictoryModal();
      } else {
        pendingVictoryAfterOffline = true;
      }
    }
    return { result, wonNow };
  }

  function runCatchUp(now) {
    const wasWon = state.milestoneWon;
    const report = Engine.simulateOfflineProgress(state, now);
    if (report.elapsedSec <= 0) return report;
    handleCompletions(report);
    updateUI();
    saveState();
    const wonDuringCatchUp = !wasWon && state.milestoneWon;
    if (report.elapsedSec >= 30) {
      pendingVictoryAfterOffline = wonDuringCatchUp;
      maybeShowOfflineModal(report);
    } else if (wonDuringCatchUp) {
      maybeShowVictoryModal();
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
      dom.customSeedInput.value = '';
      dom.resetDialog.showModal();
    };
    dom.openResetBtn.addEventListener('click', openResetModal);
    dom.victoryNewSeedBtn.addEventListener('click', openResetModal);

    dom.cancelResetBtn.addEventListener('click', () => {
      dom.resetDialog.close('cancel');
    });

    dom.resetDialog.addEventListener('close', () => {
      const action = dom.resetDialog.returnValue;
      dom.resetDialog.returnValue = '';
      if (action === 'confirm') {
        resetGame(dom.customSeedInput.value);
      }
    });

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
      if (action === 'ok') {
        openResetModal();
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        saveState();
      } else if (document.visibilityState === 'visible' && state) {
        const now = Date.now();
        const report = runCatchUp(now);
        if (report && report.elapsedSec > 0) {
          lastFrameAt = now;
        }
      }
    });

    let scrollSentinelsAdded = false;
    const ensureReducedMotionScrollSentinels = () => {
      if (
        scrollSentinelsAdded ||
        !dom.storageResourcesViewport ||
        !dom.storageResourcesPrimary ||
        !(reducedMotionQuery && reducedMotionQuery.matches) ||
        !(window.CSS && typeof CSS.supports === 'function' && !CSS.supports('animation-timeline', 'scroll()') && window.IntersectionObserver)
      ) {
        return;
      }
      scrollSentinelsAdded = true;
      const vp = dom.storageResourcesViewport;
      const [startSentinel, endSentinel] = [document.createElement('div'), document.createElement('div')];
      for (const s of [startSentinel, endSentinel]) {
        s.setAttribute('aria-hidden', 'true');
        s.style.cssText = 'min-inline-size: 1px; min-block-size: 1px; flex-shrink: 0;';
      }
      dom.storageResourcesPrimary.prepend(startSentinel);
      dom.storageResourcesPrimary.append(endSentinel);
      const io = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          vp.classList.toggle(entry.target === startSentinel ? 'more-start' : 'more-end', !entry.isIntersecting);
        }
      }, { root: vp, rootMargin: '1px' });
      io.observe(startSentinel);
      io.observe(endSentinel);
    };

    if (dom.storageResourcesViewport) {
      const vp = dom.storageResourcesViewport;
      const resumeMarquee = () => {
        if (!marqueeUserPaused) vp.classList.remove('is-paused');
      };
      const toggleMarqueePause = () => {
        if (!vp.classList.contains('is-scrolling')) return;
        marqueeUserPaused = !marqueeUserPaused;
        vp.classList.toggle('is-paused', marqueeUserPaused);
      };
      vp.addEventListener('pointerdown', () => {
        if (vp.classList.contains('is-scrolling')) vp.classList.add('is-paused');
      });
      vp.addEventListener('pointerup', resumeMarquee);
      vp.addEventListener('pointercancel', resumeMarquee);
      vp.addEventListener('pointerleave', resumeMarquee);
      vp.addEventListener('click', toggleMarqueePause);
      vp.addEventListener('keydown', (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          if (!vp.classList.contains('is-scrolling')) return;
          e.preventDefault();
          toggleMarqueePause();
        }
      });

      if (window.ResizeObserver) {
        const ro = new ResizeObserver(() => syncStorageMarquee());
        ro.observe(vp);
      } else {
        window.addEventListener('resize', syncStorageMarquee);
      }

      ensureReducedMotionScrollSentinels();
    }

    if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
      reducedMotionQuery.addEventListener('change', () => {
        ensureReducedMotionScrollSentinels();
        syncStorageMarquee();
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
    let offlineReport = null;
    let wonOffline = false;
    if (checkpointId !== null) {
      saveWriteLocked = false;
      victoryModalShown = false;
      state = Engine.createCheckpointGame(checkpointId, '', Date.now());
    } else {
      const loaded = loadState();
      if (loaded) {
        state = loaded;
        const wasWon = state.milestoneWon;
        offlineReport = Engine.simulateOfflineProgress(state, Date.now());
        wonOffline = !wasWon && state.milestoneWon;
        victoryModalShown = wasWon;
      } else {
        state = Engine.createNewGame('', Date.now());
      }
    }

    bindTabs();
    bindEvents();
    renderBuildCommit();
    renderPlanetHeader();
    buildRowsOnce();
    renderTechPanel();
    updateUI();
    saveState();

    if (offlineReport && offlineReport.elapsedSec >= 30) {
      pendingVictoryAfterOffline = wonOffline;
      maybeShowOfflineModal(offlineReport);
    } else if (wonOffline) {
      maybeShowVictoryModal();
    }

    lastFrameAt = Date.now();
    lastSavedTickCount = state.tickCount || 0;
    const intervalMs = Math.min(
      UI_TICK_INTERVAL_MS,
      Math.max(MIN_UI_TICK_INTERVAL_MS, Math.round(UI_TICK_INTERVAL_MS / tickRate))
    );
    document.documentElement.style.setProperty('--progress-transition', `${Math.round(intervalMs * 0.95)}ms`);
    setInterval(() => {
      const { wonNow } = flushPendingTick(Date.now());
      if (!wonNow && (state.tickCount - lastSavedTickCount) >= SAVE_EVERY_TICKS) {
        saveState();
      }
    }, intervalMs);
  }

  init();
})();
