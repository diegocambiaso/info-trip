import {
  isCryptoAvailable,
  isEncryptedEnvelope,
  isPlainVaultPayload,
  MIN_PASSPHRASE_LENGTH,
} from './crypto.js';
import { cloneVaultData, EMPTY_VAULT_TEMPLATE } from './demo-data.js';
import {
  ARS_VARIANTS,
  computeEffectiveRates,
  convertCurrency,
  CURRENCY_META,
  CURRENCY_ORDER,
  formatCurrencyValue,
  formatUnitRate,
  formatUpdatedTimestamp,
  isCacheStale,
  loadCachedRates,
  loadRatesPreferences,
  parseAmountInput,
  refreshRates,
  saveRatesPreferences,
} from './rates.js';
import {
  changePassphrase,
  checkInactivityOnResume,
  createOrImportPlainVault,
  getPublicEmergency,
  getStoredEncryptedText,
  getUnlockedVaultCopy,
  hasStoredVault,
  importEncryptedEnvelope,
  isBackupDirty,
  isValuesMasked,
  isVaultUnlocked,
  lockVault,
  markBackupExported,
  saveEditedVault,
  setOnVaultLock,
  setValuesMasked,
  touchVaultActivity,
  unlockStoredVault,
  wipeDeviceVault,
} from './vault.js';

const VALID_TABS = ['divisas', 'emergencias', 'mis-datos'];

let currentTab = 'divisas';
let ratesCache = loadCachedRates();
const ratePrefs = loadRatesPreferences();
let baseCurrency = ratePrefs.baseCurrency;
let arsVariant = ratePrefs.arsVariant;
let isRefreshingRates = false;
let toastTimer = null;

// Modal state
let modalMode = null; // 'import-enc' | 'import-json' | 'create' | 'manage'
let pendingImportData = null;
let manageTab = 'emergencias'; // 'emergencias' | 'datos' | 'respaldo'
let editorDraft = null;
let confirmWipePending = false;

const $ = (id) => document.getElementById(id);

function showToast(message) {
  const toast = $('app-toast');
  if (!toast) return;
  toast.textContent = message;
  toast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.hidden = true;
  }, 2200);
}

async function copyToClipboard(text) {
  if (!text) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-9999px';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}

function attachCopyFeedback(btn, getText) {
  btn.addEventListener('click', async () => {
    const value = typeof getText === 'function' ? getText() : getText;
    if (!value) {
      showToast('No hay valor para copiar');
      return;
    }
    const ok = await copyToClipboard(value);
    if (!ok) {
      showToast('No se pudo copiar en este navegador');
      return;
    }
    touchVaultActivity();
    const label = btn.querySelector('.copy-label');
    if (label) {
      const orig = label.dataset.origLabel || label.textContent;
      label.dataset.origLabel = orig;
      label.textContent = 'Copiado';
      btn.classList.add('is-copied');
      setTimeout(() => {
        label.textContent = orig;
        btn.classList.remove('is-copied');
      }, 1500);
    }
    showToast('Copiado al portapapeles');
  });
}

function createCopyIconSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon', 'icon-sm');

  const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
  rect.setAttribute('x', '9');
  rect.setAttribute('y', '9');
  rect.setAttribute('width', '13');
  rect.setAttribute('height', '13');
  rect.setAttribute('rx', '2');

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1');

  svg.append(rect, path);
  return svg;
}

function createPhoneIconSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute(
    'd',
    'M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z'
  );
  svg.appendChild(path);
  return svg;
}

function createPersonIconSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2');
  const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  circle.setAttribute('cx', '12');
  circle.setAttribute('cy', '7');
  circle.setAttribute('r', '4');
  svg.append(path, circle);
  return svg;
}

function createChevronSvg() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon', 'accordion-chevron');

  const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
  poly.setAttribute('points', '6 9 12 15 18 9');
  svg.appendChild(poly);
  return svg;
}

function createEyeSvg(masked) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon', 'icon-lg');

  if (masked) {
    const p1 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p1.setAttribute('d', 'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94');
    const p2 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p2.setAttribute('d', 'M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19');
    const p3 = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    p3.setAttribute('d', 'M14.12 14.12a3 3 0 1 1-4.24-4.24');
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line');
    line.setAttribute('x1', '1');
    line.setAttribute('y1', '1');
    line.setAttribute('x2', '23');
    line.setAttribute('y2', '23');
    svg.append(p1, p2, p3, line);
  } else {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z');
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '12');
    circle.setAttribute('cy', '12');
    circle.setAttribute('r', '3');
    svg.append(path, circle);
  }
  return svg;
}

function sanitizeTelHref(phone) {
  const raw = String(phone || '').trim();
  if (!raw) return null;
  const cleaned = raw.replace(/[^\d+]/g, '');
  const digitCount = cleaned.replace(/\D/g, '').length;
  if (digitCount < 3) return null;
  return `tel:${cleaned}`;
}

function isPlaceholderText(val) {
  const v = String(val || '').trim().toLowerCase();
  return !v || v.startsWith('pendiente');
}

/* ===========================
   Navigation
=========================== */

function resolveTabFromHash() {
  const raw = window.location.hash.replace('#', '').trim();
  return VALID_TABS.includes(raw) ? raw : 'divisas';
}

function switchTab(nextTab, updateHash = true) {
  if (!VALID_TABS.includes(nextTab)) return;
  currentTab = nextTab;

  for (const tab of VALID_TABS) {
    const panel = $(`view-${tab}`);
    const navBtn = document.querySelector(`.nav-tab[data-tab="${tab}"]`);
    const active = tab === nextTab;
    if (panel) panel.hidden = !active;
    if (navBtn) {
      navBtn.classList.toggle('is-active', active);
      if (active) {
        navBtn.setAttribute('aria-current', 'page');
      } else {
        navBtn.removeAttribute('aria-current');
      }
    }
  }

  if (updateHash && window.location.hash !== `#${nextTab}`) {
    history.replaceState(null, '', `#${nextTab}`);
  }

  if (nextTab === 'emergencias') {
    renderEmergenciesView();
  } else if (nextTab === 'mis-datos') {
    checkInactivityOnResume();
    renderMisDatosView();
  }
}

/* ===========================
   Divisas (Currency Converter)
=========================== */

function renderConnectionBadge() {
  const badge = $('net-status-badge');
  const text = $('net-status-text');
  if (!badge || !text) return;

  const online = navigator.onLine;
  badge.classList.toggle('badge-success', online);
  badge.classList.toggle('badge-offline', !online);
  text.textContent = online ? 'En línea' : 'Sin conexión';
}

function renderRatesView() {
  renderConnectionBadge();

  const amountInput = $('amount-input');
  const baseSymbol = $('base-symbol');
  const updatedText = $('rates-updated-text');
  const staleBanner = $('rates-stale-banner');
  const sourceText = $('rates-source-text');

  if (!amountInput || !baseSymbol) return;

  const amount = parseAmountInput(amountInput.value);
  const effectiveRates = computeEffectiveRates(ratesCache, arsVariant);

  baseSymbol.textContent = CURRENCY_META[baseCurrency]?.symbol || '$';
  if (updatedText) {
    updatedText.textContent = formatUpdatedTimestamp(ratesCache);
  }
  if (staleBanner) {
    staleBanner.hidden = !isCacheStale(ratesCache);
  }
  if (sourceText) {
    const gSrc = ratesCache.globalSource || 'local';
    const aSrc = ratesCache.arsSource || 'local';
    sourceText.textContent = `Fuentes: ${gSrc} · ${aSrc}`;
  }

  document.querySelectorAll('.base-btn').forEach((btn) => {
    const code = btn.dataset.base;
    const active = code === baseCurrency;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  document.querySelectorAll('.ars-btn').forEach((btn) => {
    const variant = btn.dataset.arsVariant;
    const active = variant === arsVariant;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });

  document.querySelectorAll('[data-currency-card]').forEach((card) => {
    const code = card.dataset.currencyCard;
    if (code === baseCurrency) {
      card.hidden = true;
      return;
    }
    card.hidden = false;

    const converted = convertCurrency(amount, baseCurrency, code, effectiveRates);
    const valEl = card.querySelector('.rate-value');
    const unitEl = card.querySelector('.rate-unit');
    const variantBadge = card.querySelector('.ars-card-tag');

    if (valEl) {
      valEl.textContent = formatCurrencyValue(converted, code);
    }
    if (unitEl) {
      unitEl.textContent = formatUnitRate(baseCurrency, code, effectiveRates, arsVariant);
    }
    if (variantBadge && code === 'ARS') {
      variantBadge.textContent = `ARS · ${ARS_VARIANTS[arsVariant]?.shortLabel || 'MEP'}`;
    }
  });
}

async function triggerRatesRefresh(manual = false) {
  if (isRefreshingRates) return;
  if (!navigator.onLine) {
    if (manual) {
      showToast('Sin conexión: usando la última cotización guardada');
    }
    renderConnectionBadge();
    return;
  }

  isRefreshingRates = true;
  const refreshBtn = $('refresh-rates-btn');
  if (refreshBtn) {
    refreshBtn.classList.add('is-spinning');
    refreshBtn.disabled = true;
  }

  try {
    const res = await refreshRates(ratesCache);
    ratesCache = res.cache;
    renderRatesView();
    if (manual) {
      if (res.globalOk && res.arsOk) {
        showToast('Cotizaciones actualizadas');
      } else if (res.updatedAny) {
        showToast('Actualización parcial de cotizaciones');
      } else {
        showToast('No se pudieron actualizar; mostrando caché');
      }
    }
  } finally {
    isRefreshingRates = false;
    if (refreshBtn) {
      refreshBtn.classList.remove('is-spinning');
      refreshBtn.disabled = false;
    }
  }
}

/* ===========================
   Emergencias
=========================== */

function renderEmergenciesView() {
  const { isDemo, emergency } = getPublicEmergency();
  const demoBanner = $('emergency-demo-banner');
  if (demoBanner) {
    demoBanner.hidden = !isDemo;
  }

  const bloodPill = $('em-blood-pill');
  const fullNameEl = $('em-full-name');
  const bloodDetailEl = $('em-blood-detail');
  const allergiesEl = $('em-allergies');
  const notesRow = $('em-notes-row');
  const notesEl = $('em-notes');

  if (bloodPill) bloodPill.textContent = emergency.bloodType || '—';
  if (fullNameEl) fullNameEl.textContent = emergency.fullName || 'Pendiente por configurar';
  if (bloodDetailEl) {
    bloodDetailEl.textContent =
      emergency.bloodTypeDetail || emergency.bloodType || 'Pendiente por completar';
  }
  if (allergiesEl) {
    allergiesEl.textContent = emergency.allergies || 'Pendiente por completar';
  }
  if (notesRow && notesEl) {
    const notes = String(emergency.medicalNotes || '').trim();
    notesRow.hidden = !notes;
    notesEl.textContent = notes;
  }

  const ins = emergency.insurance || {};
  const insProvider = $('em-insurance-provider');
  const insStatus = $('em-insurance-status');
  const insPolicy = $('em-policy-number');
  const copyPolicyBtn = $('em-copy-policy-btn');

  if (insProvider) insProvider.textContent = ins.provider || 'Pendiente por configurar';
  if (insStatus) {
    const statusText = ins.status || 'Por configurar';
    insStatus.textContent = statusText;
    const isOk = statusText.toLowerCase().includes('activ');
    insStatus.className = `badge ${isOk ? 'badge-success' : 'badge-warning'}`;
  }
  if (insPolicy) insPolicy.textContent = ins.policyNumber || 'Pendiente';
  if (copyPolicyBtn) {
    const canCopy = !isPlaceholderText(ins.policyNumber);
    copyPolicyBtn.hidden = !canCopy;
    copyPolicyBtn.dataset.copyVal = ins.policyNumber || '';
  }

  const callList = $('em-call-list');
  if (!callList) return;
  callList.replaceChildren();

  // 1. Local Emergency Call
  const localEm = emergency.localEmergency || { label: 'Llamar a Emergencias (112)', phone: '112' };
  const localHref = sanitizeTelHref(localEm.phone);
  if (localHref) {
    const a = document.createElement('a');
    a.href = localHref;
    a.className = 'btn-action btn-destructive';
    const span = document.createElement('span');
    span.className = 'tabular-nums';
    span.textContent = localEm.label || `Llamar a Emergencias (${localEm.phone})`;
    a.append(createPhoneIconSvg(), span);
    callList.appendChild(a);
  }

  // 2. Insurance Assistance Call
  const insHref = sanitizeTelHref(ins.assistancePhone);
  if (insHref) {
    const a = document.createElement('a');
    a.href = insHref;
    a.className = 'btn-action btn-primary';
    const span = document.createElement('span');
    span.className = 'tabular-nums';
    const baseLabel = ins.assistanceLabel || 'Asistencia Seguro';
    span.textContent = `${baseLabel} (${ins.assistancePhone})`;
    a.append(createPhoneIconSvg(), span);
    callList.appendChild(a);
  } else {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn-action btn-secondary btn-disabled-link';
    const span = document.createElement('span');
    span.textContent = 'Asistencia Seguro — teléfono pendiente de configurar';
    btn.append(createPhoneIconSvg(), span);
    btn.addEventListener('click', () => openVaultShortcutFromEmergency());
    callList.appendChild(btn);
  }

  // 3. Emergency Contacts
  const contacts = Array.isArray(emergency.contacts) ? emergency.contacts : [];
  for (const contact of contacts) {
    if (!contact || !contact.name) continue;
    const href = sanitizeTelHref(contact.phone);
    const titleLabel = contact.relation ? `${contact.name} (${contact.relation})` : contact.name;

    if (href) {
      const a = document.createElement('a');
      a.href = href;
      a.className = 'btn-action btn-secondary btn-contact';

      const left = document.createElement('div');
      left.style.display = 'flex';
      left.style.alignItems = 'center';
      left.style.gap = '10px';
      left.style.minWidth = '0';

      const info = document.createElement('div');
      info.className = 'stack-xs';
      const t = document.createElement('span');
      t.className = 'value-title';
      t.textContent = titleLabel;
      const p = document.createElement('span');
      p.className = 'value-sub tabular-nums';
      p.textContent = contact.phone;
      info.append(t, p);

      left.append(createPersonIconSvg(), info);
      a.append(left, createPhoneIconSvg());
      callList.appendChild(a);
    } else {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn-action btn-secondary btn-contact btn-disabled-link';

      const left = document.createElement('div');
      left.style.display = 'flex';
      left.style.alignItems = 'center';
      left.style.gap = '10px';

      const info = document.createElement('div');
      info.className = 'stack-xs';
      const t = document.createElement('span');
      t.className = 'value-title';
      t.textContent = titleLabel;
      const p = document.createElement('span');
      p.className = 'value-sub';
      p.textContent = 'Teléfono pendiente (toca para completar)';
      info.append(t, p);

      left.append(createPersonIconSvg(), info);
      btn.appendChild(left);
      btn.addEventListener('click', () => openVaultShortcutFromEmergency());
      callList.appendChild(btn);
    }
  }
}

function openVaultShortcutFromEmergency() {
  if (isVaultUnlocked()) {
    openManageModal('emergencias');
    return;
  }
  switchTab('mis-datos');
  showToast(
    hasStoredVault()
      ? 'Desbloquea tu bóveda para editar Emergencias'
      : 'Importa o crea tu bóveda cifrada'
  );
}

/* ===========================
   Mis datos (Private Vault)
=========================== */

function renderMisDatosView() {
  const cryptoAlert = $('crypto-warning-banner');
  if (cryptoAlert) {
    cryptoAlert.hidden = isCryptoAvailable();
  }

  const stored = hasStoredVault();
  const unlocked = isVaultUnlocked();

  const emptyState = $('vault-empty-state');
  const lockScreen = $('vault-lock-screen');
  const unlockedSection = $('vault-unlocked-section');
  const privacyBtn = $('privacy-toggle');
  const lockBtn = $('lock-now-btn');
  const manageBtn = $('open-vault-modal-btn');

  if (emptyState) emptyState.hidden = stored;
  if (lockScreen) lockScreen.hidden = !stored || unlocked;
  if (unlockedSection) unlockedSection.hidden = !unlocked;

  if (privacyBtn) privacyBtn.hidden = !unlocked;
  if (lockBtn) lockBtn.hidden = !unlocked;
  if (manageBtn) manageBtn.hidden = !unlocked;

  const unlockError = $('unlock-error');
  if (unlockError && unlocked) {
    unlockError.hidden = true;
    unlockError.textContent = '';
  }

  if (!unlocked) return;

  const masked = isValuesMasked();
  if (privacyBtn) {
    privacyBtn.setAttribute('aria-pressed', String(masked));
    privacyBtn.setAttribute(
      'aria-label',
      masked ? 'Mostrar datos sensibles en pantalla' : 'Ocultar datos sensibles en pantalla'
    );
    privacyBtn.replaceChildren(createEyeSvg(masked));
  }

  const dirtyBanner = $('backup-dirty-banner');
  if (dirtyBanner) {
    dirtyBanner.hidden = !isBackupDirty();
  }

  const vaultData = getUnlockedVaultCopy();
  const accordions = $('mis-datos-accordions');
  if (!accordions || !vaultData) return;

  accordions.replaceChildren();
  const categories = Array.isArray(vaultData.categories) ? vaultData.categories : [];

  if (categories.length === 0) {
    const emptyMsg = document.createElement('p');
    emptyMsg.className = 'page-subtitle';
    emptyMsg.textContent = 'No hay categorías aún. Usa el botón de editar para añadir tus datos.';
    accordions.appendChild(emptyMsg);
    return;
  }

  for (const cat of categories) {
    const details = document.createElement('details');
    details.className = 'accordion-item';
    if (cat.defaultOpen !== false) {
      details.open = true;
    }

    const summary = document.createElement('summary');
    summary.className = 'accordion-summary';
    const titleSpan = document.createElement('span');
    titleSpan.className = 'card-title';
    titleSpan.textContent = cat.title || 'Categoría';
    summary.append(titleSpan, createChevronSvg());

    const body = document.createElement('div');
    body.className = 'accordion-body';

    const items = Array.isArray(cat.items) ? cat.items : [];
    if (items.length === 0) {
      const none = document.createElement('p');
      none.className = 'small-note';
      none.textContent = 'Sin campos registrados en esta categoría.';
      body.appendChild(none);
    } else {
      for (const item of items) {
        const row = document.createElement('div');
        row.className = 'data-row';

        const left = document.createElement('div');
        left.className = 'stack-xs';
        left.style.flex = '1';

        const lbl = document.createElement('span');
        lbl.className = 'field-label';
        lbl.textContent = item.label || 'Dato';

        const rawVal = String(item.value ?? '');
        const shouldMask = masked && item.sensitive !== false && rawVal.length > 0;
        const valEl = document.createElement('p');
        valEl.className = 'value-title tabular-nums';
        valEl.textContent = shouldMask ? '••••••••••••' : rawVal || 'Pendiente';

        left.append(lbl, valEl);

        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'btn-copy';
        const copyLabel = document.createElement('span');
        copyLabel.className = 'copy-label';
        copyLabel.textContent = 'Copiar';
        copyBtn.append(createCopyIconSvg(), copyLabel);

        attachCopyFeedback(copyBtn, () => rawVal);

        row.append(left, copyBtn);
        body.appendChild(row);
      }
    }

    details.append(summary, body);
    accordions.appendChild(details);
  }
}

/* ===========================
   Vault Import / Create / Export / Editor Modal
=========================== */

function openModal() {
  const modal = $('vault-modal');
  if (!modal) return;
  modal.hidden = false;
  document.body.style.overflow = 'hidden';
}

function closeModal() {
  const modal = $('vault-modal');
  if (!modal) return;
  modal.hidden = true;
  document.body.style.overflow = '';
  modalMode = null;
  pendingImportData = null;
  editorDraft = null;
  confirmWipePending = false;
}

function openImportFlow(parsedJson) {
  if (!isCryptoAvailable()) {
    showToast('Se requiere HTTPS o localhost para cifrar/descifrar');
    return;
  }
  pendingImportData = parsedJson;
  if (isEncryptedEnvelope(parsedJson)) {
    modalMode = 'import-enc';
    renderModal();
    openModal();
  } else if (isPlainVaultPayload(parsedJson)) {
    modalMode = 'import-json';
    renderModal();
    openModal();
  } else {
    showToast('El archivo no tiene un formato válido de Viaje Rápido');
  }
}

function openCreateFlow() {
  if (!isCryptoAvailable()) {
    showToast('Se requiere HTTPS o localhost para cifrar tu bóveda');
    return;
  }
  modalMode = 'create';
  pendingImportData = cloneVaultData(EMPTY_VAULT_TEMPLATE);
  renderModal();
  openModal();
}

function openManageModal(initialTab = 'emergencias') {
  if (!isVaultUnlocked()) {
    showToast('Desbloquea la bóveda primero');
    return;
  }
  modalMode = 'manage';
  manageTab = initialTab;
  editorDraft = getUnlockedVaultCopy();
  confirmWipePending = false;
  renderModal();
  openModal();
}

function downloadEncryptedVaultFile() {
  try {
    const jsonText = getStoredEncryptedText();
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `viaje-rapido-boveda-${dateStr}.enc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    markBackupExported();
    renderMisDatosView();
    if (modalMode === 'manage') {
      renderModal();
    }
    showToast('Respaldo cifrado (.enc) descargado');
  } catch (err) {
    showToast(err?.message || 'Error al exportar el archivo');
  }
}

function createFieldBlock(labelText, inputEl) {
  const wrap = document.createElement('label');
  wrap.className = 'stack-xs';
  const lbl = document.createElement('span');
  lbl.className = 'field-label-md';
  lbl.textContent = labelText;
  wrap.append(lbl, inputEl);
  return wrap;
}

function renderPassphraseModalBody(container, { title, description, confirmPassphrase, onSubmit }) {
  const titleEl = $('modal-title');
  const tabsEl = $('modal-tabs');
  if (titleEl) titleEl.textContent = title;
  if (tabsEl) tabsEl.hidden = true;

  const form = document.createElement('form');
  form.className = 'stack-md';

  const desc = document.createElement('p');
  desc.className = 'page-subtitle';
  desc.textContent = description;

  const p1 = document.createElement('input');
  p1.type = 'password';
  p1.required = true;
  p1.minLength = confirmPassphrase ? MIN_PASSPHRASE_LENGTH : 1;
  p1.autocomplete = confirmPassphrase ? 'new-password' : 'current-password';
  p1.className = 'text-input';
  p1.placeholder = confirmPassphrase
    ? `Mínimo ${MIN_PASSPHRASE_LENGTH} caracteres`
    : 'Ingresa tu clave o PIN';

  form.append(desc, createFieldBlock(confirmPassphrase ? 'Nueva clave o PIN' : 'Clave o PIN de la bóveda', p1));

  let p2 = null;
  if (confirmPassphrase) {
    p2 = document.createElement('input');
    p2.type = 'password';
    p2.required = true;
    p2.minLength = MIN_PASSPHRASE_LENGTH;
    p2.autocomplete = 'new-password';
    p2.className = 'text-input';
    p2.placeholder = 'Repite la clave o PIN';
    form.appendChild(createFieldBlock('Confirmar clave o PIN', p2));
  }

  const errEl = document.createElement('p');
  errEl.className = 'form-error';
  errEl.hidden = true;

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn-action btn-primary btn-compact';
  submitBtn.textContent = confirmPassphrase ? 'Cifrar y guardar en este dispositivo' : 'Descifrar e importar';

  form.append(errEl, submitBtn);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errEl.hidden = true;
    const val1 = p1.value;
    if (confirmPassphrase && val1 !== p2.value) {
      errEl.textContent = 'Las claves no coinciden.';
      errEl.hidden = false;
      return;
    }
    submitBtn.disabled = true;
    try {
      await onSubmit(val1);
    } catch (err) {
      errEl.textContent = err?.message || 'Ocurrió un error al procesar la bóveda.';
      errEl.hidden = false;
      submitBtn.disabled = false;
    }
  });

  container.appendChild(form);
  setTimeout(() => p1.focus(), 40);
}

function renderManageModal(container) {
  const titleEl = $('modal-title');
  const tabsEl = $('modal-tabs');
  if (titleEl) titleEl.textContent = 'Editar y respaldar bóveda';
  if (tabsEl) {
    tabsEl.hidden = false;
    tabsEl.querySelectorAll('.modal-tab-btn').forEach((btn) => {
      const active = btn.dataset.modalTab === manageTab;
      btn.classList.toggle('is-active', active);
    });
  }

  if (!editorDraft) editorDraft = getUnlockedVaultCopy();
  if (!editorDraft) return;

  if (manageTab === 'emergencias') {
    renderEmergencyEditor(container);
  } else if (manageTab === 'datos') {
    renderCategoriesEditor(container);
  } else {
    renderBackupTab(container);
  }
}

function renderEmergencyEditor(container) {
  const em = editorDraft.emergency;
  if (!em.insurance) em.insurance = {};
  if (!em.localEmergency) em.localEmergency = { label: 'Llamar a Emergencias (112)', phone: '112' };
  if (!Array.isArray(em.contacts)) em.contacts = [];

  const form = document.createElement('form');
  form.className = 'stack-md';

  // Ficha médica
  const medGroup = document.createElement('div');
  medGroup.className = 'editor-group';
  const medTitle = document.createElement('h3');
  medTitle.className = 'card-title';
  medTitle.textContent = 'Ficha médica crítica';

  const makeTextInput = (val, placeholder = '') => {
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'text-input';
    inp.value = val || '';
    inp.placeholder = placeholder;
    return inp;
  };

  const fullNameIn = makeTextInput(em.fullName, 'Tu nombre completo');
  const bloodPillIn = makeTextInput(em.bloodType, 'Ej. O+');
  const bloodDetailIn = makeTextInput(em.bloodTypeDetail, 'Ej. O+ (Positivo)');
  const allergiesIn = makeTextInput(em.allergies, 'Ej. Ninguna conocida / Penicilina');
  const notesIn = document.createElement('textarea');
  notesIn.className = 'textarea-input';
  notesIn.value = em.medicalNotes || '';
  notesIn.placeholder = 'Condiciones médicas, medicación o notas (opcional)';

  const row2 = document.createElement('div');
  row2.className = 'grid-2';
  row2.append(
    createFieldBlock('Grupo (badge)', bloodPillIn),
    createFieldBlock('Detalle sanguíneo', bloodDetailIn)
  );

  medGroup.append(
    medTitle,
    createFieldBlock('Nombre completo', fullNameIn),
    row2,
    createFieldBlock('Alergias', allergiesIn),
    createFieldBlock('Notas médicas (opcional)', notesIn)
  );

  // Seguro
  const insGroup = document.createElement('div');
  insGroup.className = 'editor-group';
  const insTitle = document.createElement('h3');
  insTitle.className = 'card-title';
  insTitle.textContent = 'Seguro de viaje / médico';

  const providerIn = makeTextInput(em.insurance.provider, 'Aseguradora');
  const statusIn = makeTextInput(em.insurance.status, 'Ej. Activa');
  const policyIn = makeTextInput(em.insurance.policyNumber, 'Número de póliza');
  const assistPhoneIn = makeTextInput(em.insurance.assistancePhone, 'Ej. +34 910 000 112');

  const insRow2 = document.createElement('div');
  insRow2.className = 'grid-2';
  insRow2.append(
    createFieldBlock('Estado', statusIn),
    createFieldBlock('Póliza', policyIn)
  );

  insGroup.append(
    insTitle,
    createFieldBlock('Aseguradora', providerIn),
    insRow2,
    createFieldBlock('Teléfono de asistencia 24/7', assistPhoneIn)
  );

  // Emergencia local + presets
  const localGroup = document.createElement('div');
  localGroup.className = 'editor-group';
  const localTitle = document.createElement('h3');
  localTitle.className = 'card-title';
  localTitle.textContent = 'Número local de emergencias';

  const localLabelIn = makeTextInput(em.localEmergency.label, 'Llamar a Emergencias (112)');
  const localPhoneIn = makeTextInput(em.localEmergency.phone, '112');

  const presets = document.createElement('div');
  presets.className = 'preset-row';
  const presetDefs = [
    { name: 'Italia / UE (112)', label: 'Llamar a Emergencias (112)', phone: '112' },
    { name: 'Colombia (123)', label: 'Llamar a Emergencias (123)', phone: '123' },
    { name: 'Argentina (911)', label: 'Llamar a Emergencias (911)', phone: '911' },
  ];
  for (const p of presetDefs) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'preset-chip';
    chip.textContent = p.name;
    chip.addEventListener('click', () => {
      localLabelIn.value = p.label;
      localPhoneIn.value = p.phone;
    });
    presets.appendChild(chip);
  }

  localGroup.append(
    localTitle,
    presets,
    createFieldBlock('Etiqueta del botón', localLabelIn),
    createFieldBlock('Número a marcar', localPhoneIn)
  );

  // Contactos
  const contactsGroup = document.createElement('div');
  contactsGroup.className = 'editor-group';
  const contactsHead = document.createElement('div');
  contactsHead.className = 'row-between';
  const contactsTitle = document.createElement('h3');
  contactsTitle.className = 'card-title';
  contactsTitle.textContent = 'Contactos de emergencia';
  const addContactBtn = document.createElement('button');
  addContactBtn.type = 'button';
  addContactBtn.className = 'preset-chip';
  addContactBtn.textContent = '+ Agregar contacto';
  contactsHead.append(contactsTitle, addContactBtn);

  const contactsListEl = document.createElement('div');
  contactsListEl.className = 'stack-sm';

  const syncEmergencyInputsToDraft = () => {
    em.fullName = fullNameIn.value.trim();
    em.bloodType = bloodPillIn.value.trim();
    em.bloodTypeDetail = bloodDetailIn.value.trim();
    em.allergies = allergiesIn.value.trim();
    em.medicalNotes = notesIn.value.trim();
    em.insurance.provider = providerIn.value.trim();
    em.insurance.status = statusIn.value.trim();
    em.insurance.policyNumber = policyIn.value.trim();
    em.insurance.assistancePhone = assistPhoneIn.value.trim();
    em.localEmergency.label = localLabelIn.value.trim() || `Llamar a Emergencias (${localPhoneIn.value.trim() || '112'})`;
    em.localEmergency.phone = localPhoneIn.value.trim();
  };

  const renderContactRows = () => {
    contactsListEl.replaceChildren();
    em.contacts.forEach((c, idx) => {
      const box = document.createElement('div');
      box.className = 'editor-item-row';

      const nameIn = makeTextInput(c.name, 'Nombre');
      const relIn = makeTextInput(c.relation, 'Parentesco (ej. Cónyuge)');
      const phoneIn = makeTextInput(c.phone, '+57 300 ...');

      nameIn.addEventListener('input', () => { c.name = nameIn.value; });
      relIn.addEventListener('input', () => { c.relation = relIn.value; });
      phoneIn.addEventListener('input', () => { c.phone = phoneIn.value; });

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'btn-action btn-danger-outline btn-compact';
      removeBtn.textContent = 'Quitar contacto';
      removeBtn.addEventListener('click', () => {
        em.contacts.splice(idx, 1);
        renderContactRows();
      });

      const r2 = document.createElement('div');
      r2.className = 'grid-2';
      r2.append(createFieldBlock('Nombre', nameIn), createFieldBlock('Relación', relIn));

      box.append(r2, createFieldBlock('Teléfono', phoneIn), removeBtn);
      contactsListEl.appendChild(box);
    });
  };

  addContactBtn.addEventListener('click', () => {
    em.contacts.push({ name: '', relation: '', phone: '' });
    renderContactRows();
  });

  renderContactRows();
  contactsGroup.append(contactsHead, contactsListEl);

  const saveBtn = document.createElement('button');
  saveBtn.type = 'submit';
  saveBtn.className = 'btn-action btn-primary btn-compact';
  saveBtn.textContent = 'Guardar cambios en bóveda';

  form.append(medGroup, insGroup, localGroup, contactsGroup, saveBtn);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    syncEmergencyInputsToDraft();
    em.contacts = em.contacts
      .map((c) => ({
        name: String(c.name || '').trim(),
        relation: String(c.relation || '').trim(),
        phone: String(c.phone || '').trim(),
      }))
      .filter((c) => c.name || c.phone);

    saveBtn.disabled = true;
    try {
      await saveEditedVault(editorDraft);
      renderEmergenciesView();
      renderMisDatosView();
      showToast('Emergencias actualizado y cifrado');
      closeModal();
    } catch (err) {
      showToast(err?.message || 'Error al guardar cambios');
      saveBtn.disabled = false;
    }
  });

  container.appendChild(form);
}

function renderCategoriesEditor(container) {
  const form = document.createElement('form');
  form.className = 'stack-md';

  const catsWrap = document.createElement('div');
  catsWrap.className = 'stack-md';

  const renderCats = () => {
    catsWrap.replaceChildren();
    editorDraft.categories.forEach((cat, catIdx) => {
      const box = document.createElement('div');
      box.className = 'editor-group';

      const head = document.createElement('div');
      head.className = 'row-between';

      const titleIn = document.createElement('input');
      titleIn.type = 'text';
      titleIn.className = 'text-input';
      titleIn.value = cat.title || '';
      titleIn.placeholder = 'Nombre de categoría';
      titleIn.addEventListener('input', () => { cat.title = titleIn.value; });

      const delCatBtn = document.createElement('button');
      delCatBtn.type = 'button';
      delCatBtn.className = 'btn-copy';
      delCatBtn.textContent = 'Eliminar';
      delCatBtn.addEventListener('click', () => {
        editorDraft.categories.splice(catIdx, 1);
        renderCats();
      });

      head.append(titleIn, delCatBtn);

      const openLabel = document.createElement('label');
      openLabel.style.display = 'flex';
      openLabel.style.alignItems = 'center';
      openLabel.style.gap = '8px';
      const openCb = document.createElement('input');
      openCb.type = 'checkbox';
      openCb.checked = cat.defaultOpen !== false;
      openCb.addEventListener('change', () => { cat.defaultOpen = openCb.checked; });
      const openSpan = document.createElement('span');
      openSpan.className = 'small-note';
      openSpan.textContent = 'Mostrar expandida por defecto';
      openLabel.append(openCb, openSpan);

      const itemsList = document.createElement('div');
      itemsList.className = 'stack-sm';

      cat.items.forEach((item, itemIdx) => {
        const itemBox = document.createElement('div');
        itemBox.className = 'editor-item-row';

        const lblIn = document.createElement('input');
        lblIn.type = 'text';
        lblIn.className = 'text-input';
        lblIn.value = item.label || '';
        lblIn.placeholder = 'Etiqueta (ej. Codice Fiscale)';
        lblIn.addEventListener('input', () => { item.label = lblIn.value; });

        const valIn = document.createElement('input');
        valIn.type = 'text';
        valIn.className = 'text-input';
        valIn.value = item.value || '';
        valIn.placeholder = 'Valor';
        valIn.addEventListener('input', () => { item.value = valIn.value; });

        const itemFoot = document.createElement('div');
        itemFoot.className = 'row-between';

        const sensLabel = document.createElement('label');
        sensLabel.style.display = 'flex';
        sensLabel.style.alignItems = 'center';
        sensLabel.style.gap = '6px';
        const sensCb = document.createElement('input');
        sensCb.type = 'checkbox';
        sensCb.checked = item.sensitive !== false;
        sensCb.addEventListener('change', () => { item.sensitive = sensCb.checked; });
        const sensTxt = document.createElement('span');
        sensTxt.className = 'small-note';
        sensTxt.textContent = 'Ocultar con ••••';
        sensLabel.append(sensCb, sensTxt);

        const delItemBtn = document.createElement('button');
        delItemBtn.type = 'button';
        delItemBtn.className = 'preset-chip';
        delItemBtn.textContent = 'Quitar';
        delItemBtn.addEventListener('click', () => {
          cat.items.splice(itemIdx, 1);
          renderCats();
        });

        itemFoot.append(sensLabel, delItemBtn);
        itemBox.append(lblIn, valIn, itemFoot);
        itemsList.appendChild(itemBox);
      });

      const addItemBtn = document.createElement('button');
      addItemBtn.type = 'button';
      addItemBtn.className = 'btn-action btn-ghost btn-compact';
      addItemBtn.textContent = '+ Agregar dato';
      addItemBtn.addEventListener('click', () => {
        cat.items.push({ label: '', value: '', sensitive: true });
        renderCats();
      });

      box.append(head, openLabel, itemsList, addItemBtn);
      catsWrap.appendChild(box);
    });
  };

  renderCats();

  const addCatBtn = document.createElement('button');
  addCatBtn.type = 'button';
  addCatBtn.className = 'btn-action btn-secondary btn-compact';
  addCatBtn.textContent = '+ Nueva categoría';
  addCatBtn.addEventListener('click', () => {
    editorDraft.categories.push({
      id: `cat-${Date.now()}`,
      title: 'Nueva categoría',
      defaultOpen: true,
      items: [{ label: '', value: '', sensitive: true }],
    });
    renderCats();
  });

  const saveBtn = document.createElement('button');
  saveBtn.type = 'submit';
  saveBtn.className = 'btn-action btn-primary btn-compact';
  saveBtn.textContent = 'Guardar cambios en bóveda';

  form.append(catsWrap, addCatBtn, saveBtn);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    editorDraft.categories = editorDraft.categories
      .map((cat) => ({
        id: cat.id || `cat-${Date.now()}`,
        title: String(cat.title || '').trim() || 'Categoría',
        defaultOpen: cat.defaultOpen !== false,
        items: (cat.items || [])
          .map((it) => ({
            label: String(it.label || '').trim(),
            value: String(it.value ?? '').trim(),
            sensitive: it.sensitive !== false,
          }))
          .filter((it) => it.label || it.value),
      }));

    saveBtn.disabled = true;
    try {
      await saveEditedVault(editorDraft);
      renderMisDatosView();
      showToast('Datos guardados y cifrados');
      closeModal();
    } catch (err) {
      showToast(err?.message || 'Error al guardar cambios');
      saveBtn.disabled = false;
    }
  });

  container.appendChild(form);
}

function renderBackupTab(container) {
  const wrap = document.createElement('div');
  wrap.className = 'stack-md';

  // Export card
  const exportBox = document.createElement('div');
  exportBox.className = 'editor-group';
  const expTitle = document.createElement('h3');
  expTitle.className = 'card-title';
  expTitle.textContent = 'Respaldo cifrado (.enc)';
  const expNote = document.createElement('p');
  expNote.className = 'small-note';
  expNote.textContent =
    'Descarga tu bóveda cifrada con AES-256-GCM para guardarla en Google Drive o pasarla a otro dispositivo. Si importaste un borrador JSON sin cifrar, bórralo de Drive después de descargar el .enc.';
  const expBtn = document.createElement('button');
  expBtn.type = 'button';
  expBtn.className = 'btn-action btn-primary btn-compact';
  expBtn.textContent = 'Descargar respaldo .enc';
  expBtn.addEventListener('click', downloadEncryptedVaultFile);

  const importBtn = document.createElement('button');
  importBtn.type = 'button';
  importBtn.className = 'btn-action btn-secondary btn-compact';
  importBtn.textContent = 'Importar otro archivo (.enc o .json)';
  importBtn.addEventListener('click', () => triggerVaultFilePicker());

  exportBox.append(expTitle, expNote, expBtn, importBtn);

  // Change passphrase form
  const passBox = document.createElement('form');
  passBox.className = 'editor-group';
  const passTitle = document.createElement('h3');
  passTitle.className = 'card-title';
  passTitle.textContent = 'Cambiar clave o PIN';

  const np1 = document.createElement('input');
  np1.type = 'password';
  np1.required = true;
  np1.minLength = MIN_PASSPHRASE_LENGTH;
  np1.className = 'text-input';
  np1.placeholder = `Nueva clave (mín. ${MIN_PASSPHRASE_LENGTH} caracteres)`;

  const np2 = document.createElement('input');
  np2.type = 'password';
  np2.required = true;
  np2.minLength = MIN_PASSPHRASE_LENGTH;
  np2.className = 'text-input';
  np2.placeholder = 'Confirmar nueva clave';

  const passErr = document.createElement('p');
  passErr.className = 'form-error';
  passErr.hidden = true;

  const passSubmit = document.createElement('button');
  passSubmit.type = 'submit';
  passSubmit.className = 'btn-action btn-ghost btn-compact';
  passSubmit.textContent = 'Actualizar clave';

  passBox.append(
    passTitle,
    createFieldBlock('Nueva clave o PIN', np1),
    createFieldBlock('Repetir nueva clave', np2),
    passErr,
    passSubmit
  );

  passBox.addEventListener('submit', async (e) => {
    e.preventDefault();
    passErr.hidden = true;
    if (np1.value !== np2.value) {
      passErr.textContent = 'Las claves no coinciden.';
      passErr.hidden = false;
      return;
    }
    passSubmit.disabled = true;
    try {
      await changePassphrase(np1.value);
      np1.value = '';
      np2.value = '';
      renderMisDatosView();
      showToast('Clave actualizada; recuerda descargar tu nuevo .enc');
    } catch (err) {
      passErr.textContent = err?.message || 'Error al actualizar la clave.';
      passErr.hidden = false;
    } finally {
      passSubmit.disabled = false;
    }
  });

  // Wipe device box
  const wipeBox = document.createElement('div');
  wipeBox.className = 'editor-group';
  const wipeTitle = document.createElement('h3');
  wipeTitle.className = 'card-title';
  wipeTitle.textContent = 'Eliminar datos de este dispositivo';
  const wipeNote = document.createElement('p');
  wipeNote.className = 'small-note';
  wipeNote.textContent =
    'Borra la bóveda cifrada y la ficha de emergencias guardadas en este navegador.';
  const wipeBtn = document.createElement('button');
  wipeBtn.type = 'button';
  wipeBtn.className = 'btn-action btn-danger-outline btn-compact';
  wipeBtn.textContent = confirmWipePending
    ? 'Confirmar: borrar bóveda del dispositivo'
    : 'Borrar bóveda de este dispositivo';

  wipeBtn.addEventListener('click', () => {
    if (!confirmWipePending) {
      confirmWipePending = true;
      wipeBtn.textContent = 'Confirmar: borrar bóveda del dispositivo';
      return;
    }
    wipeDeviceVault();
    closeModal();
    renderEmergenciesView();
    renderMisDatosView();
    showToast('Bóveda borrada de este dispositivo');
  });

  wipeBox.append(wipeTitle, wipeNote, wipeBtn);

  wrap.append(exportBox, passBox, wipeBox);
  container.appendChild(wrap);
}

function renderModal() {
  const body = $('modal-body');
  if (!body) return;
  body.replaceChildren();

  if (modalMode === 'import-enc') {
    renderPassphraseModalBody(body, {
      title: 'Importar bóveda cifrada (.enc)',
      description:
        'Ingresa la clave o PIN con la que cifraste este archivo. Tu información se guardará cifrada localmente para acceso 100% offline.',
      confirmPassphrase: false,
      onSubmit: async (pass) => {
        await importEncryptedEnvelope(pendingImportData, pass);
        closeModal();
        renderEmergenciesView();
        renderMisDatosView();
        switchTab('mis-datos');
        showToast('Bóveda importada y lista offline');
      },
    });
  } else if (modalMode === 'import-json') {
    renderPassphraseModalBody(body, {
      title: 'Cifrar borrador importado (.json)',
      description:
        'Elige una clave o PIN para cifrar tus datos con AES-256-GCM en este navegador. Luego descarga tu respaldo .enc y elimina el borrador JSON.',
      confirmPassphrase: true,
      onSubmit: async (pass) => {
        await createOrImportPlainVault(pendingImportData, pass);
        renderEmergenciesView();
        renderMisDatosView();
        switchTab('mis-datos');
        openManageModal('emergencias');
        showToast('Bóveda cifrada: completa Emergencias y descarga tu .enc');
      },
    });
  } else if (modalMode === 'create') {
    renderPassphraseModalBody(body, {
      title: 'Crear bóveda cifrada',
      description:
        'Define una clave o PIN para proteger tus datos personales en este dispositivo con cifrado AES-256-GCM.',
      confirmPassphrase: true,
      onSubmit: async (pass) => {
        await createOrImportPlainVault(pendingImportData, pass);
        renderEmergenciesView();
        renderMisDatosView();
        switchTab('mis-datos');
        openManageModal('emergencias');
        showToast('Bóveda creada: ya puedes llenar tus datos');
      },
    });
  } else if (modalMode === 'manage') {
    renderManageModal(body);
  }
}

function triggerVaultFilePicker() {
  const input = $('vault-file-input');
  if (!input) return;
  input.value = '';
  input.click();
}

/* ===========================
   Initialization & Events
=========================== */

function registerServiceWorker() {
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Ignore SW errors in restricted browsing contexts
      });
    });
  }
}

function setupEventListeners() {
  // Bottom navigation
  document.querySelectorAll('.nav-tab[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      switchTab(btn.dataset.tab);
    });
  });

  window.addEventListener('hashchange', () => {
    switchTab(resolveTabFromHash(), false);
  });

  // Currency converter controls
  const amountInput = $('amount-input');
  if (amountInput) {
    amountInput.value = ratePrefs.amount || '100';
    amountInput.addEventListener('input', () => {
      saveRatesPreferences({ amount: amountInput.value });
      renderRatesView();
    });
  }

  document.querySelectorAll('.base-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.base;
      if (!CURRENCY_META[next]) return;
      baseCurrency = next;
      saveRatesPreferences({ baseCurrency });
      renderRatesView();
    });
  });

  document.querySelectorAll('.ars-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.arsVariant;
      if (!ARS_VARIANTS[next]) return;
      arsVariant = next;
      saveRatesPreferences({ arsVariant });
      renderRatesView();
    });
  });

  $('refresh-rates-btn')?.addEventListener('click', () => {
    triggerRatesRefresh(true);
  });

  window.addEventListener('online', () => {
    renderConnectionBadge();
    triggerRatesRefresh(false);
  });
  window.addEventListener('offline', () => {
    renderConnectionBadge();
  });

  // Emergencies copy & setup
  const policyCopyBtn = $('em-copy-policy-btn');
  if (policyCopyBtn) {
    attachCopyFeedback(policyCopyBtn, () => policyCopyBtn.dataset.copyVal || '');
  }

  $('em-setup-vault-btn')?.addEventListener('click', () => {
    switchTab('mis-datos');
  });

  // Mis datos controls
  $('privacy-toggle')?.addEventListener('click', () => {
    if (!isVaultUnlocked()) return;
    setValuesMasked(!isValuesMasked());
    renderMisDatosView();
  });

  $('lock-now-btn')?.addEventListener('click', () => {
    lockVault('manual');
    showToast('Bóveda bloqueada');
  });

  $('open-vault-modal-btn')?.addEventListener('click', () => {
    openManageModal('datos');
  });

  $('export-banner-btn')?.addEventListener('click', downloadEncryptedVaultFile);

  // Empty state & lock screen actions
  $('import-vault-btn')?.addEventListener('click', triggerVaultFilePicker);
  $('lock-import-btn')?.addEventListener('click', triggerVaultFilePicker);
  $('create-vault-btn')?.addEventListener('click', openCreateFlow);

  let lockWipeConfirm = false;
  $('lock-wipe-btn')?.addEventListener('click', (e) => {
    const btn = e.currentTarget;
    if (!lockWipeConfirm) {
      lockWipeConfirm = true;
      btn.textContent = 'Toca de nuevo para confirmar borrado';
      setTimeout(() => {
        lockWipeConfirm = false;
        btn.textContent = 'Borrar bóveda de este dispositivo';
      }, 4000);
      return;
    }
    lockWipeConfirm = false;
    wipeDeviceVault();
    renderEmergenciesView();
    renderMisDatosView();
    showToast('Bóveda eliminada de este dispositivo');
  });

  $('vault-file-input')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      openImportFlow(parsed);
    } catch {
      showToast('No se pudo leer el archivo JSON/.enc');
    }
  });

  $('unlock-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = $('unlock-passphrase');
    const errEl = $('unlock-error');
    const btn = $('unlock-submit-btn');
    if (!input || !errEl || !btn) return;

    errEl.hidden = true;
    btn.disabled = true;
    try {
      await unlockStoredVault(input.value);
      input.value = '';
      renderEmergenciesView();
      renderMisDatosView();
      showToast('Bóveda desbloqueada (datos ocultos)');
    } catch (err) {
      errEl.textContent = err?.message || 'No se pudo desbloquear la bóveda.';
      errEl.hidden = false;
    } finally {
      btn.disabled = false;
    }
  });

  // Modal controls
  $('modal-close-btn')?.addEventListener('click', closeModal);
  $('vault-modal')?.addEventListener('click', (e) => {
    if (e.target === $('vault-modal')) {
      closeModal();
    }
  });

  document.querySelectorAll('.modal-tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      manageTab = btn.dataset.modalTab;
      confirmWipePending = false;
      renderModal();
    });
  });

  // Auto-lock listeners
  setOnVaultLock((reason) => {
    const passInput = $('unlock-passphrase');
    if (passInput) passInput.value = '';
    if (modalMode === 'manage') closeModal();
    renderMisDatosView();
    if (reason === 'inactivity') {
      showToast('Bóveda bloqueada por inactividad');
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      checkInactivityOnResume();
    }
  });

  ['pointerdown', 'keydown'].forEach((evt) => {
    document.addEventListener(evt, () => {
      if (isVaultUnlocked()) touchVaultActivity();
    }, { passive: true });
  });
}

function init() {
  // Ensure card order matches design
  const grid = $('rates-grid');
  if (grid) {
    CURRENCY_ORDER.forEach((code) => {
      const card = grid.querySelector(`[data-currency-card="${code}"]`);
      if (card) grid.appendChild(card);
    });
  }

  setupEventListeners();
  renderRatesView();
  renderEmergenciesView();
  switchTab(resolveTabFromHash(), false);
  registerServiceWorker();

  // Stale-While-Revalidate background refresh
  if (navigator.onLine) {
    triggerRatesRefresh(false);
  }
}

init();
