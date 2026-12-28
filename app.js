import {
  ORB_MOODS,
  STARTER_PROMPTS,
  cloneDefaultTemplates,
  getMood,
  applyUserTemplate,
  sanitizeImportedTemplates
} from './templates.js';
import { LightballEngine } from './orb.js';
import { callGeminiChat, fetchAvailableModels } from './gemini.js';
import { renderMarkdown } from './markdown.js';

const STORAGE_KEYS = {
  templates: 'lumina.templates.v1',
  activeTemplateId: 'lumina.activeTemplateId.v1',
  settings: 'lumina.settings.v1',
  apiKeyLocal: 'lumina.geminiApiKey.v1',
  apiKeySession: 'lumina.geminiApiKey.session.v1',
  messages: 'lumina.messages.v1'
};

const DEFAULT_SETTINGS = {
  storageMode: 'local', // local | session | memory
  model: 'gemini-helium',
  customModel: '',
  stream: true,
  includeHistory: true,
  keepHistoryOnTemplateChange: true
};

const ORB_WHISPERS = [
  '光點微微亮了起來，我在聽。',
  '把心裡的疑問放進光芒裡吧。',
  '每一次提問，都會激起新的漣漪。',
  '需要整理思緒，還是想聊聊靈感？',
  '隨時可以更換提示詞範本，換種角度看問題。',
  '輕觸光球，或在右側開始對話。'
];

const STATUS_LABELS = {
  idle: '待機中',
  thinking: '思考中…',
  streaming: '光語回覆中…',
  error: '發生錯誤'
};

// 安全讀取 JSON
function readJson(storage, key, fallback) {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(storage, key, value) {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // 忽略儲存空間限制錯誤
  }
}

// 取得 DOM 元素
const $ = (id) => document.getElementById(id);

const els = {
  appShell: $('app-shell'),
  orbCanvas: $('orb-canvas'),
  orbHitbox: $('orb-hitbox'),
  orbStatusLabel: $('orb-status-label'),
  orbWhisper: $('orb-whisper'),
  orbModelTag: $('orb-model-tag'),
  activeTemplateName: $('active-template-name'),
  quickTemplateBtn: $('quick-template-btn'),
  apiStatusBtn: $('api-status-btn'),
  keyIndicator: $('key-indicator'),
  toggleChatBtn: $('toggle-chat-btn'),

  inlineTemplateSelect: $('inline-template-select'),
  editCurrentTemplateBtn: $('edit-current-template-btn'),
  exportChatBtn: $('export-chat-btn'),
  clearChatBtn: $('clear-chat-btn'),
  chatMessages: $('chat-messages'),
  apiBanner: $('api-banner'),
  bannerOpenApiBtn: $('banner-open-api-btn'),
  chatForm: $('chat-form'),
  chatInput: $('chat-input'),
  sendBtn: $('send-btn'),
  stopBtn: $('stop-btn'),
  wrapperHint: $('wrapper-hint'),

  drawerBackdrop: $('drawer-backdrop'),
  settingsDrawer: $('settings-drawer'),
  closeDrawerBtn: $('close-drawer-btn'),
  tabTemplates: $('tab-templates'),
  tabApi: $('tab-api'),
  panelTemplates: $('panel-templates'),
  panelApi: $('panel-api'),

  templateList: $('template-list'),
  newTemplateBtn: $('new-template-btn'),
  duplicateTemplateBtn: $('duplicate-template-btn'),
  exportTemplatesBtn: $('export-templates-btn'),
  importTemplatesBtn: $('import-templates-btn'),
  importTemplatesFile: $('import-templates-file'),
  templateEditorForm: $('template-editor-form'),
  tplNameInput: $('tpl-name-input'),
  tplDescInput: $('tpl-desc-input'),
  moodPicker: $('mood-picker'),
  tplSystemInput: $('tpl-system-input'),
  tplWrapperInput: $('tpl-wrapper-input'),
  templatePreviewText: $('template-preview-text'),
  tplTempInput: $('tpl-temp-input'),
  tplTempValue: $('tpl-temp-value'),
  deleteTemplateBtn: $('delete-template-btn'),
  resetTemplatesBtn: $('reset-templates-btn'),

  apiSettingsForm: $('api-settings-form'),
  apiKeyInput: $('api-key-input'),
  toggleKeyVisBtn: $('toggle-key-vis-btn'),
  keyStorageSelect: $('key-storage-select'),
  modelSelect: $('model-select'),
  customModelGroup: $('custom-model-group'),
  customModelInput: $('custom-model-input'),
  streamToggle: $('stream-toggle'),
  historyToggle: $('history-toggle'),
  saveHistoryToggle: $('save-history-toggle'),
  testApiBtn: $('test-api-btn'),
  apiTestStatus: $('api-test-status'),
  clearApiKeyBtn: $('clear-api-key-btn'),

  toastContainer: $('toast-container')
};

// 應用程式狀態
const state = {
  templates: [],
  activeTemplateId: '',
  editingTemplateId: '',
  editingMood: 'amber',
  settings: { ...DEFAULT_SETTINGS },
  apiKey: '',
  messages: [], // { id, role: 'user'|'model', rawText, sentText, error?, timestamp }
  isGenerating: false,
  abortController: null,
  whisperIndex: 0
};

const orb = new LightballEngine(els.orbCanvas, els.orbHitbox);

// Toast 提示
function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('fade-out');
    setTimeout(() => toast.remove(), 260);
  }, 2400);
}

// 取得目前啟用的範本與模型 ID
function getActiveTemplate() {
  return (
    state.templates.find((t) => t.id === state.activeTemplateId) ||
    state.templates[0] ||
    cloneDefaultTemplates()[0]
  );
}

function getEffectiveModel() {
  if (state.settings.model === '__custom__') {
    return (state.settings.customModel || '').trim();
  }
  return state.settings.model;
}

// 套用光球色系至 CSS 變數與畫布
function applyTheme(moodId) {
  const mood = getMood(moodId);
  const root = document.documentElement;
  root.style.setProperty('--accent', mood.accent);
  root.style.setProperty('--accent-strong', mood.accentStrong);
  root.style.setProperty('--accent-soft', mood.accentSoft);
  root.style.setProperty('--accent-ink', mood.accentInk);
  orb.setMood(mood.id);
}

function setOrbStatus(nextState) {
  orb.setState(nextState);
  els.orbStatusLabel.textContent = STATUS_LABELS[nextState] || '待機中';
  els.orbStatusLabel.classList.toggle('is-busy', nextState === 'thinking' || nextState === 'streaming');
  els.orbStatusLabel.classList.toggle('is-error', nextState === 'error');
}

// 載入初始狀態
function loadState() {
  const savedTemplates = readJson(localStorage, STORAGE_KEYS.templates, null);
  state.templates =
    Array.isArray(savedTemplates) && savedTemplates.length > 0
      ? savedTemplates
      : cloneDefaultTemplates();

  const savedActiveId = localStorage.getItem(STORAGE_KEYS.activeTemplateId);
  state.activeTemplateId = state.templates.some((t) => t.id === savedActiveId)
    ? savedActiveId
    : state.templates[0].id;
  state.editingTemplateId = state.activeTemplateId;

  const savedSettings = readJson(localStorage, STORAGE_KEYS.settings, {});
  state.settings = { ...DEFAULT_SETTINGS, ...savedSettings };

  if (state.settings.storageMode === 'local') {
    state.apiKey = localStorage.getItem(STORAGE_KEYS.apiKeyLocal) || '';
  } else if (state.settings.storageMode === 'session') {
    state.apiKey = sessionStorage.getItem(STORAGE_KEYS.apiKeySession) || '';
  } else {
    state.apiKey = '';
  }

  const savedMessages = readJson(localStorage, STORAGE_KEYS.messages, []);
  state.messages = Array.isArray(savedMessages) ? savedMessages : [];
}

function saveTemplates() {
  writeJson(localStorage, STORAGE_KEYS.templates, state.templates);
  localStorage.setItem(STORAGE_KEYS.activeTemplateId, state.activeTemplateId);
}

function saveSettings() {
  writeJson(localStorage, STORAGE_KEYS.settings, state.settings);
  localStorage.removeItem(STORAGE_KEYS.apiKeyLocal);
  sessionStorage.removeItem(STORAGE_KEYS.apiKeySession);

  if (state.apiKey) {
    if (state.settings.storageMode === 'local') {
      localStorage.setItem(STORAGE_KEYS.apiKeyLocal, state.apiKey);
    } else if (state.settings.storageMode === 'session') {
      sessionStorage.setItem(STORAGE_KEYS.apiKeySession, state.apiKey);
    }
  }
}

function saveMessages() {
  // 僅儲存最近 100 則避免佔滿空間
  writeJson(localStorage, STORAGE_KEYS.messages, state.messages.slice(-100));
}

// 更新連線狀態與提示 UI
function updateConnectionUI() {
  const hasKey = Boolean(state.apiKey.trim());
  const model = getEffectiveModel();
  els.keyIndicator.classList.toggle('connected', hasKey);
  els.apiBanner.hidden = hasKey;
  els.orbModelTag.textContent = hasKey
    ? `已連線 · ${model || '尚未選擇模型'}`
    : '尚未連接 Gemini API';
}

function updateTemplateUI() {
  const active = getActiveTemplate();
  applyTheme(active.mood);

  els.activeTemplateName.textContent = active.name;
  els.wrapperHint.textContent = `目前範本：${active.name}`;

  // 下拉快速切換
  els.inlineTemplateSelect.innerHTML = '';
  for (const tpl of state.templates) {
    const opt = document.createElement('option');
    opt.value = tpl.id;
    opt.textContent = tpl.name;
    opt.selected = tpl.id === active.id;
    els.inlineTemplateSelect.appendChild(opt);
  }
}

// 渲染抽屜內的範本清單
function renderTemplateList() {
  els.templateList.innerHTML = '';
  for (const tpl of state.templates) {
    const mood = getMood(tpl.mood);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `template-item${tpl.id === state.editingTemplateId ? ' active' : ''}`;
    btn.setAttribute('role', 'option');
    btn.setAttribute('aria-selected', String(tpl.id === state.editingTemplateId));

    const swatch = document.createElement('span');
    swatch.className = 'template-swatch';
    swatch.style.background = mood.accent;
    swatch.style.boxShadow = `0 0 8px ${mood.accent}`;

    const textWrap = document.createElement('span');
    textWrap.className = 'template-item-text';

    const nameEl = document.createElement('span');
    nameEl.className = 'template-item-name';
    nameEl.textContent = tpl.name;

    const descEl = document.createElement('span');
    descEl.className = 'template-item-desc';
    descEl.textContent = tpl.description || '自訂對話提示詞範本';

    textWrap.append(nameEl, descEl);
    btn.append(swatch, textWrap);

    if (tpl.id === state.activeTemplateId) {
      const badge = document.createElement('span');
      badge.className = 'template-badge';
      badge.textContent = '使用中';
      btn.appendChild(badge);
    }

    btn.addEventListener('click', () => {
      state.editingTemplateId = tpl.id;
      loadTemplateIntoEditor(tpl);
      renderTemplateList();
    });

    els.templateList.appendChild(btn);
  }
}

function renderMoodPicker() {
  els.moodPicker.innerHTML = '';
  for (const mood of Object.values(ORB_MOODS)) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `mood-btn${state.editingMood === mood.id ? ' selected' : ''}`;
    btn.setAttribute('role', 'radio');
    btn.setAttribute('aria-checked', String(state.editingMood === mood.id));

    const swatch = document.createElement('span');
    swatch.className = 'mood-swatch';
    swatch.style.background = mood.accent;

    const label = document.createElement('span');
    label.textContent = mood.label;

    btn.append(swatch, label);
    btn.addEventListener('click', () => {
      state.editingMood = mood.id;
      renderMoodPicker();
      orb.setMood(mood.id); // 即時預覽光球色系
    });

    els.moodPicker.appendChild(btn);
  }
}

function updateWrapperPreview() {
  const sample = '請幫我規劃今天的重點。';
  const result = applyUserTemplate(els.tplWrapperInput.value, sample);
  els.templatePreviewText.textContent = result;
}

function loadTemplateIntoEditor(tpl) {
  state.editingMood = ORB_MOODS[tpl.mood] ? tpl.mood : 'amber';
  els.tplNameInput.value = tpl.name || '';
  els.tplDescInput.value = tpl.description || '';
  els.tplSystemInput.value = tpl.systemInstruction || '';
  els.tplWrapperInput.value = tpl.userWrapper || '{{message}}';
  els.tplTempInput.value = String(tpl.temperature ?? 0.8);
  els.tplTempValue.textContent = Number(tpl.temperature ?? 0.8).toFixed(1);
  els.deleteTemplateBtn.disabled = state.templates.length <= 1;
  renderMoodPicker();
  updateWrapperPreview();
}

function loadSettingsIntoForm() {
  els.apiKeyInput.value = state.apiKey;
  els.keyStorageSelect.value = state.settings.storageMode;
  els.streamToggle.checked = Boolean(state.settings.stream);
  els.historyToggle.checked = Boolean(state.settings.includeHistory);
  els.saveHistoryToggle.checked = Boolean(state.settings.keepHistoryOnTemplateChange);

  const hasOption = Array.from(els.modelSelect.options).some(
    (opt) => opt.value === state.settings.model
  );
  if (hasOption) {
    els.modelSelect.value = state.settings.model;
  } else {
    els.modelSelect.value = '__custom__';
    els.customModelInput.value = state.settings.model;
  }
  if (state.settings.model === '__custom__') {
    els.customModelInput.value = state.settings.customModel;
  }
  els.customModelGroup.hidden = els.modelSelect.value !== '__custom__';
}

// 抽屜開關與分頁切換
function openDrawer(tab = 'templates') {
  els.drawerBackdrop.hidden = false;
  els.settingsDrawer.hidden = false;
  switchTab(tab);

  if (tab === 'templates') {
    state.editingTemplateId = state.activeTemplateId;
    loadTemplateIntoEditor(getActiveTemplate());
    renderTemplateList();
  } else {
    loadSettingsIntoForm();
    setTimeout(() => els.apiKeyInput.focus(), 60);
  }
}

function closeDrawer() {
  els.drawerBackdrop.hidden = true;
  els.settingsDrawer.hidden = true;
  // 還原光球至目前啟用範本色系（若剛才僅在編輯區預覽）
  orb.setMood(getActiveTemplate().mood);
}

function switchTab(tab) {
  const isTpl = tab === 'templates';
  els.tabTemplates.classList.toggle('active', isTpl);
  els.tabApi.classList.toggle('active', !isTpl);
  els.tabTemplates.setAttribute('aria-selected', String(isTpl));
  els.tabApi.setAttribute('aria-selected', String(!isTpl));
  els.panelTemplates.hidden = !isTpl;
  els.panelApi.hidden = isTpl;
  const drawerBody = els.settingsDrawer.querySelector('.drawer-body');
  if (drawerBody) drawerBody.scrollTop = 0;
}

// 切換目前啟用範本
function activateTemplate(id, { notify = true } = {}) {
  const target = state.templates.find((t) => t.id === id);
  if (!target) return;
  const changed = state.activeTemplateId !== target.id;
  state.activeTemplateId = target.id;
  state.editingTemplateId = target.id;
  saveTemplates();
  updateTemplateUI();
  orb.pulse(0.65);

  if (changed && !state.settings.keepHistoryOnTemplateChange && state.messages.length > 0) {
    state.messages = [];
    saveMessages();
    renderMessages();
    if (notify) showToast(`已切換為「${target.name}」並開啟新對話`);
  } else if (notify && changed) {
    showToast(`已切換範本：${target.name}`);
  }
}

// 訊息渲染
function formatTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function createWelcomeElement() {
  const active = getActiveTemplate();
  const wrap = document.createElement('div');
  wrap.className = 'welcome-state';

  const title = document.createElement('h2');
  title.className = 'welcome-title';
  title.textContent = '你好，我是浮光語';

  const desc = document.createElement('p');
  desc.className = 'welcome-desc';
  desc.textContent = `目前以「${active.name}」模式待機。輸入自己的 Gemini API 金鑰後即可開始對話，隨時也能點擊上方範本名稱編輯提示詞與光球色系。`;

  const grid = document.createElement('div');
  grid.className = 'starter-grid';

  for (const prompt of STARTER_PROMPTS) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'starter-chip';
    chip.textContent = prompt;
    chip.addEventListener('click', () => {
      els.chatInput.value = prompt;
      autoResizeTextarea();
      if (state.apiKey.trim()) {
        sendMessage(prompt);
      } else {
        els.chatInput.focus();
        openDrawer('api');
        showToast('請先設定 Gemini API 金鑰');
      }
    });
    grid.appendChild(chip);
  }

  wrap.append(title, desc, grid);
  return wrap;
}

function createMessageElement(msg, index) {
  const el = document.createElement('article');
  const isLast = index === state.messages.length - 1;
  el.className = `msg ${msg.role}${msg.error ? ' error' : ''}${isLast ? ' is-last' : ''}`;
  el.dataset.msgId = msg.id;

  const meta = document.createElement('div');
  meta.className = 'msg-meta';
  const sender = document.createElement('span');
  sender.textContent = msg.role === 'user' ? '你' : '浮光語';
  const time = document.createElement('span');
  time.textContent = formatTime(msg.timestamp);
  meta.append(sender, time);

  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';

  if (msg.role === 'model') {
    if (msg.pending && !msg.rawText) {
      bubble.innerHTML =
        '<div class="typing-indicator" aria-label="思考中">' +
        '<span class="typing-dot"></span><span class="typing-dot"></span><span class="typing-dot"></span>' +
        '</div>';
    } else if (msg.error) {
      bubble.textContent = msg.rawText;
    } else {
      bubble.classList.add('markdown-body');
      bubble.innerHTML = renderMarkdown(msg.rawText);
    }
  } else {
    bubble.textContent = msg.rawText;
  }

  const actions = document.createElement('div');
  actions.className = 'msg-actions';

  if (!msg.pending && msg.rawText) {
    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'msg-action-btn';
    copyBtn.textContent = '複製';
    copyBtn.addEventListener('click', () => copyText(msg.rawText, '已複製訊息內容'));
    actions.appendChild(copyBtn);
  }

  if (msg.role === 'model' && isLast && !msg.pending && !state.isGenerating) {
    const regenBtn = document.createElement('button');
    regenBtn.type = 'button';
    regenBtn.className = 'msg-action-btn';
    regenBtn.textContent = '重新產生';
    regenBtn.addEventListener('click', regenerateLastReply);
    actions.appendChild(regenBtn);
  }

  el.append(meta, bubble);
  if (actions.childElementCount > 0) el.appendChild(actions);
  return el;
}

function renderMessages() {
  els.chatMessages.innerHTML = '';
  if (state.messages.length === 0) {
    els.chatMessages.appendChild(createWelcomeElement());
    return;
  }
  state.messages.forEach((msg, idx) => {
    els.chatMessages.appendChild(createMessageElement(msg, idx));
  });
  scrollToBottom();
}

function scrollToBottom() {
  requestAnimationFrame(() => {
    els.chatMessages.scrollTop = els.chatMessages.scrollHeight;
  });
}

async function copyText(text, successMsg = '已複製') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
  } catch {
    showToast('複製失敗，請手動選取文字複製');
  }
}

// 程式碼區塊複製委派
els.chatMessages.addEventListener('click', (e) => {
  const btn = e.target.closest('.copy-code-btn');
  if (!btn) return;
  const codeEl = btn.closest('.code-block-wrap')?.querySelector('pre code');
  if (!codeEl) return;
  copyText(codeEl.textContent || '', '已複製程式碼');
  btn.textContent = '已複製';
  setTimeout(() => {
    btn.textContent = '複製';
  }, 1500);
});

// 建立 Gemini contents 陣列（排除錯誤與空白占位訊息）
function buildConversationContents(upToMessages) {
  const tpl = getActiveTemplate();
  const valid = upToMessages.filter((m) => !m.error && !m.pending && (m.rawText || m.sentText));

  if (!state.settings.includeHistory) {
    const lastUser = [...valid].reverse().find((m) => m.role === 'user');
    if (!lastUser) return [];
    const wrapped = lastUser.sentText || applyUserTemplate(tpl.userWrapper, lastUser.rawText);
    return [{ role: 'user', parts: [{ text: wrapped }] }];
  }

  return valid.map((m) => ({
    role: m.role === 'model' ? 'model' : 'user',
    parts: [
      {
        text:
          m.role === 'user'
            ? m.sentText || applyUserTemplate(tpl.userWrapper, m.rawText)
            : m.rawText
      }
    ]
  }));
}

function setGeneratingUI(busy) {
  state.isGenerating = busy;
  els.sendBtn.disabled = busy;
  els.stopBtn.hidden = !busy;
  els.sendBtn.hidden = busy;
}

// 發送訊息
async function sendMessage(rawText) {
  const text = (rawText ?? els.chatInput.value).trim();
  if (!text || state.isGenerating) return;

  if (!state.apiKey.trim()) {
    showToast('請先填入您的 Gemini API 金鑰');
    openDrawer('api');
    return;
  }

  const tpl = getActiveTemplate();
  const sentText = applyUserTemplate(tpl.userWrapper, text);

  els.chatInput.value = '';
  autoResizeTextarea();

  const userMsg = {
    id: `u-${Date.now()}`,
    role: 'user',
    rawText: text,
    sentText,
    timestamp: Date.now()
  };
  state.messages.push(userMsg);
  saveMessages();

  await runModelTurn(tpl);
}

async function runModelTurn(tpl) {
  const modelMsg = {
    id: `m-${Date.now()}`,
    role: 'model',
    rawText: '',
    pending: true,
    timestamp: Date.now()
  };
  const contents = buildConversationContents(state.messages);
  state.messages.push(modelMsg);
  renderMessages();

  setGeneratingUI(true);
  setOrbStatus('thinking');
  const controller = new AbortController();
  state.abortController = controller;

  let firstChunkArrived = false;
  const bubbleEl = els.chatMessages.querySelector(`[data-msg-id="${modelMsg.id}"] .msg-bubble`);

  try {
    const finalText = await callGeminiChat({
      apiKey: state.apiKey,
      model: getEffectiveModel(),
      contents,
      systemInstruction: tpl.systemInstruction,
      temperature: tpl.temperature,
      stream: state.settings.stream,
      signal: controller.signal,
      onChunk: (_delta, fullText) => {
        if (!firstChunkArrived) {
          firstChunkArrived = true;
          setOrbStatus('streaming');
          if (bubbleEl) bubbleEl.classList.add('markdown-body');
        }
        modelMsg.rawText = fullText;
        orb.impulseFromToken();
        if (bubbleEl) {
          bubbleEl.innerHTML = renderMarkdown(fullText);
        }
        scrollToBottom();
      }
    });

    modelMsg.rawText = finalText;
    modelMsg.pending = false;
    modelMsg.error = false;
    setOrbStatus('idle');
    orb.pulse(0.42);
    saveMessages();
    renderMessages();
  } catch (err) {
    modelMsg.pending = false;
    if (err?.name === 'AbortError') {
      if (modelMsg.rawText) {
        modelMsg.rawText += '\n\n*（已手動停止產生）*';
      } else {
        state.messages.pop();
      }
      setOrbStatus('idle');
      showToast('已停止回應');
    } else {
      modelMsg.error = true;
      modelMsg.rawText = err?.message || '無法連線至 Gemini API，請稍後再試。';
      setOrbStatus('error');
      setTimeout(() => {
        if (!state.isGenerating && orb.state === 'error') setOrbStatus('idle');
      }, 3200);
    }
    saveMessages();
    renderMessages();
  } finally {
    state.abortController = null;
    setGeneratingUI(false);
    els.chatInput.focus();
  }
}

async function regenerateLastReply() {
  if (state.isGenerating || state.messages.length === 0) return;
  if (!state.apiKey.trim()) {
    openDrawer('api');
    return;
  }
  const last = state.messages[state.messages.length - 1];
  if (last.role === 'model') {
    state.messages.pop();
  }
  if (!state.messages.some((m) => m.role === 'user')) {
    renderMessages();
    return;
  }
  await runModelTurn(getActiveTemplate());
}

// 自動調整輸入框高度
function autoResizeTextarea() {
  els.chatInput.style.height = 'auto';
  const nextHeight = Math.min(140, els.chatInput.scrollHeight);
  els.chatInput.style.height = `${nextHeight}px`;
  els.chatInput.style.overflowY = els.chatInput.scrollHeight > 140 ? 'auto' : 'hidden';
}

// 匯出對話為 Markdown
function exportConversation() {
  if (state.messages.length === 0) {
    showToast('目前沒有可匯出的對話紀錄');
    return;
  }
  const tpl = getActiveTemplate();
  const lines = [
    `# 浮光語對話紀錄`,
    `- 範本：${tpl.name}`,
    `- 匯出時間：${new Date().toLocaleString('zh-TW')}`,
    ''
  ];
  for (const m of state.messages) {
    if (m.error || m.pending) continue;
    lines.push(`## ${m.role === 'user' ? '你' : '浮光語'}（${formatTime(m.timestamp)}）`);
    lines.push('');
    lines.push(m.rawText);
    lines.push('');
  }
  downloadBlob(lines.join('\n'), `浮光語對話-${new Date().toISOString().slice(0, 10)}.md`, 'text/markdown;charset=utf-8');
  showToast('已匯出對話紀錄');
}

function downloadBlob(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 動態填充測試後取得的模型清單
function mergeFetchedModels(models) {
  const current = getEffectiveModel();
  const presetIds = new Set(Array.from(els.modelSelect.options).map((o) => o.value));

  for (const m of models) {
    if (presetIds.has(m.id)) continue;
    const opt = document.createElement('option');
    opt.value = m.id;
    opt.textContent = m.displayName && m.displayName !== m.id ? `${m.id}（${m.displayName}）` : m.id;
    // 插在「自訂模型名稱…」之前
    const customOpt = els.modelSelect.querySelector('option[value="__custom__"]');
    els.modelSelect.insertBefore(opt, customOpt);
    presetIds.add(m.id);
  }

  if (current && presetIds.has(current)) {
    els.modelSelect.value = current;
    els.customModelGroup.hidden = true;
  }
}

// 綁定所有事件
function bindEvents() {
  // 點擊光球互動
  els.orbHitbox.addEventListener('click', () => {
    orb.pulse(0.95);
    const whisper = ORB_WHISPERS[state.whisperIndex % ORB_WHISPERS.length];
    state.whisperIndex += 1;
    els.orbWhisper.style.opacity = '0';
    setTimeout(() => {
      els.orbWhisper.textContent = whisper;
      els.orbWhisper.style.opacity = '1';
    }, 180);
  });

  // 頂部按鈕
  els.quickTemplateBtn.addEventListener('click', () => openDrawer('templates'));
  els.editCurrentTemplateBtn.addEventListener('click', () => openDrawer('templates'));
  els.apiStatusBtn.addEventListener('click', () => openDrawer('api'));
  els.bannerOpenApiBtn.addEventListener('click', () => openDrawer('api'));

  els.toggleChatBtn.addEventListener('click', () => {
    const collapsed = els.appShell.classList.toggle('chat-collapsed');
    els.toggleChatBtn.setAttribute('aria-expanded', String(!collapsed));
    setTimeout(() => orb.handleResize(), 460);
  });

  // 抽屜控制
  els.closeDrawerBtn.addEventListener('click', closeDrawer);
  els.drawerBackdrop.addEventListener('click', closeDrawer);
  els.tabTemplates.addEventListener('click', () => {
    switchTab('templates');
    state.editingTemplateId = state.activeTemplateId;
    loadTemplateIntoEditor(getActiveTemplate());
    renderTemplateList();
  });
  els.tabApi.addEventListener('click', () => {
    switchTab('api');
    loadSettingsIntoForm();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.settingsDrawer.hidden) {
      closeDrawer();
    }
  });

  // 快速切換範本下拉
  els.inlineTemplateSelect.addEventListener('change', (e) => {
    activateTemplate(e.target.value);
    if (state.messages.length === 0) renderMessages();
  });

  // 對話輸入（完整相容繁體中文注音/倉頡 IME 組字 Enter）
  els.chatInput.addEventListener('input', autoResizeTextarea);
  els.chatInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      sendMessage();
    }
  });

  els.chatForm.addEventListener('submit', (e) => {
    e.preventDefault();
    sendMessage();
  });

  els.stopBtn.addEventListener('click', () => {
    state.abortController?.abort();
  });

  els.exportChatBtn.addEventListener('click', exportConversation);
  els.clearChatBtn.addEventListener('click', () => {
    if (state.isGenerating) state.abortController?.abort();
    if (state.messages.length === 0) {
      showToast('對話紀錄已經是空的');
      return;
    }
    state.messages = [];
    saveMessages();
    renderMessages();
    orb.pulse(0.4);
    showToast('已清除對話紀錄');
  });

  // 範本編輯器互動
  els.tplWrapperInput.addEventListener('input', updateWrapperPreview);
  els.tplTempInput.addEventListener('input', () => {
    els.tplTempValue.textContent = Number(els.tplTempInput.value).toFixed(1);
  });

  els.templateEditorForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = els.tplNameInput.value.trim();
    if (!name) {
      showToast('請輸入範本名稱');
      return;
    }
    const updated = {
      name,
      description: els.tplDescInput.value.trim(),
      mood: state.editingMood,
      systemInstruction: els.tplSystemInput.value.trim(),
      userWrapper: els.tplWrapperInput.value.trim() || '{{message}}',
      temperature: Math.min(2, Math.max(0, Number(els.tplTempInput.value)))
    };

    const target = state.templates.find((t) => t.id === state.editingTemplateId);
    if (target) {
      Object.assign(target, updated);
      state.activeTemplateId = target.id;
    } else {
      const created = {
        id: `tpl-${Date.now()}`,
        ...updated,
        builtin: false
      };
      state.templates.push(created);
      state.editingTemplateId = created.id;
      state.activeTemplateId = created.id;
    }

    saveTemplates();
    updateTemplateUI();
    renderTemplateList();
    if (state.messages.length === 0) renderMessages();
    orb.pulse(0.68);
    showToast(`已儲存並套用「${name}」`);
  });

  els.newTemplateBtn.addEventListener('click', () => {
    const created = {
      id: `tpl-${Date.now()}`,
      name: `自訂範本 ${state.templates.length + 1}`,
      description: '依照需求自由調整角色與回覆格式',
      mood: 'amber',
      systemInstruction:
        '請一律使用繁體中文（台灣用語）回答。語氣自然清楚，並依照使用者的提示重點提供實用回應。',
      userWrapper: '{{message}}',
      temperature: 0.7,
      builtin: false
    };
    state.templates.push(created);
    state.editingTemplateId = created.id;
    saveTemplates();
    updateTemplateUI();
    renderTemplateList();
    loadTemplateIntoEditor(created);
    els.tplNameInput.focus();
    els.tplNameInput.select();
    showToast('已建立新範本，編輯後記得儲存');
  });

  els.duplicateTemplateBtn.addEventListener('click', () => {
    const src = state.templates.find((t) => t.id === state.editingTemplateId) || getActiveTemplate();
    const copy = {
      ...src,
      id: `tpl-${Date.now()}`,
      name: `${src.name.slice(0, 34)}（複本）`,
      builtin: false
    };
    state.templates.push(copy);
    state.editingTemplateId = copy.id;
    saveTemplates();
    updateTemplateUI();
    renderTemplateList();
    loadTemplateIntoEditor(copy);
    showToast('已複製範本');
  });

  els.deleteTemplateBtn.addEventListener('click', () => {
    if (state.templates.length <= 1) return;
    const idx = state.templates.findIndex((t) => t.id === state.editingTemplateId);
    if (idx === -1) return;
    const removed = state.templates.splice(idx, 1)[0];
    if (!state.templates.some((t) => t.id === state.activeTemplateId)) {
      state.activeTemplateId = state.templates[0].id;
    }
    state.editingTemplateId = state.activeTemplateId;
    saveTemplates();
    updateTemplateUI();
    renderTemplateList();
    loadTemplateIntoEditor(getActiveTemplate());
    showToast(`已刪除「${removed.name}」`);
  });

  els.resetTemplatesBtn.addEventListener('click', () => {
    state.templates = cloneDefaultTemplates();
    state.activeTemplateId = state.templates[0].id;
    state.editingTemplateId = state.activeTemplateId;
    saveTemplates();
    updateTemplateUI();
    renderTemplateList();
    loadTemplateIntoEditor(getActiveTemplate());
    if (state.messages.length === 0) renderMessages();
    showToast('已重設為預設範本');
  });

  els.exportTemplatesBtn.addEventListener('click', () => {
    const payload = JSON.stringify(state.templates, null, 2);
    downloadBlob(payload, '浮光語-提示詞範本.json', 'application/json;charset=utf-8');
    showToast('已匯出提示詞範本 JSON');
  });

  els.importTemplatesBtn.addEventListener('click', () => {
    els.importTemplatesFile.value = '';
    els.importTemplatesFile.click();
  });

  els.importTemplatesFile.addEventListener('change', async () => {
    const file = els.importTemplatesFile.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const imported = sanitizeImportedTemplates(parsed);
      if (!imported) {
        showToast('檔案格式不符，請選擇有效的範本 JSON');
        return;
      }
      // 以新 ID 匯入並保留現有範本
      const merged = imported.map((t, idx) => ({ ...t, id: `imp-${Date.now()}-${idx}` }));
      state.templates.push(...merged);
      state.editingTemplateId = merged[0].id;
      saveTemplates();
      updateTemplateUI();
      renderTemplateList();
      loadTemplateIntoEditor(merged[0]);
      showToast(`成功匯入 ${merged.length} 個範本`);
    } catch {
      showToast('讀取範本檔案失敗，請確認是否為有效 JSON');
    }
  });

  // API 與模型設定互動
  els.toggleKeyVisBtn.addEventListener('click', () => {
    const hidden = els.apiKeyInput.type === 'password';
    els.apiKeyInput.type = hidden ? 'text' : 'password';
    els.toggleKeyVisBtn.textContent = hidden ? '隱藏' : '顯示';
  });

  els.modelSelect.addEventListener('change', () => {
    els.customModelGroup.hidden = els.modelSelect.value !== '__custom__';
  });

  els.apiSettingsForm.addEventListener('submit', (e) => {
    e.preventDefault();
    state.apiKey = els.apiKeyInput.value.trim();
    state.settings.storageMode = els.keyStorageSelect.value;
    state.settings.model = els.modelSelect.value;
    state.settings.customModel = els.customModelInput.value.trim();
    state.settings.stream = els.streamToggle.checked;
    state.settings.includeHistory = els.historyToggle.checked;
    state.settings.keepHistoryOnTemplateChange = els.saveHistoryToggle.checked;

    if (state.settings.model === '__custom__' && !state.settings.customModel) {
      showToast('請輸入自訂模型代碼');
      els.customModelInput.focus();
      return;
    }

    saveSettings();
    updateConnectionUI();
    orb.pulse(0.5);
    showToast('已儲存 API 與模型設定');
  });

  els.testApiBtn.addEventListener('click', async () => {
    const key = els.apiKeyInput.value.trim();
    els.apiTestStatus.hidden = false;
    els.apiTestStatus.className = 'api-test-status';
    els.apiTestStatus.textContent = '正在連線驗證並讀取可用模型清單…';
    els.testApiBtn.disabled = true;

    try {
      const models = await fetchAvailableModels(key);
      if (models.length === 0) {
        els.apiTestStatus.className = 'api-test-status err';
        els.apiTestStatus.textContent = '連線成功，但未找到支援 generateContent 的對話模型。';
      } else {
        mergeFetchedModels(models);
        els.apiTestStatus.className = 'api-test-status ok';
        els.apiTestStatus.textContent = `連線成功！已載入 ${models.length} 個可用模型，可直接於上方選單挑選。`;
        orb.pulse(0.75);
      }
    } catch (err) {
      els.apiTestStatus.className = 'api-test-status err';
      els.apiTestStatus.textContent = err?.message || '連線失敗，請檢查金鑰與網路狀態。';
      setOrbStatus('error');
      setTimeout(() => {
        if (!state.isGenerating && orb.state === 'error') setOrbStatus('idle');
      }, 2800);
    } finally {
      els.testApiBtn.disabled = false;
    }
  });

  els.clearApiKeyBtn.addEventListener('click', () => {
    state.apiKey = '';
    els.apiKeyInput.value = '';
    saveSettings();
    updateConnectionUI();
    els.apiTestStatus.hidden = true;
    showToast('已清除 API 金鑰');
  });
}

// 初始化
function init() {
  loadState();
  updateTemplateUI();
  updateConnectionUI();
  loadSettingsIntoForm();
  renderMessages();
  bindEvents();
}

init();
