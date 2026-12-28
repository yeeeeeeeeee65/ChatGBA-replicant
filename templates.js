/**
 * 光球色系主題（避開紫黑陳腔濫調，採用自然溫潤光譜）
 */
export const ORB_MOODS = {
  amber: {
    id: 'amber',
    label: '暖琥珀',
    accent: '#f3b562',
    accentStrong: '#ffd694',
    accentSoft: 'rgba(243, 181, 98, 0.16)',
    accentInk: '#1c1206',
    core: [255, 248, 224],
    mid: [248, 186, 98],
    outer: [212, 108, 44],
    halo: [188, 92, 34]
  },
  teal: {
    id: 'teal',
    label: '月光青',
    accent: '#78cbc1',
    accentStrong: '#a9e6de',
    accentSoft: 'rgba(120, 203, 193, 0.15)',
    accentInk: '#091a18',
    core: [232, 255, 252],
    mid: [118, 212, 202],
    outer: [52, 138, 140],
    halo: [38, 114, 122]
  },
  coral: {
    id: 'coral',
    label: '暮色珊瑚',
    accent: '#eb8d78',
    accentStrong: '#f7b7a7',
    accentSoft: 'rgba(235, 141, 120, 0.16)',
    accentInk: '#200f0b',
    core: [255, 240, 232],
    mid: [242, 148, 124],
    outer: [194, 84, 72],
    halo: [168, 68, 62]
  },
  sage: {
    id: 'sage',
    label: '苔霧綠',
    accent: '#87c499',
    accentStrong: '#b2e0bf',
    accentSoft: 'rgba(135, 196, 153, 0.15)',
    accentInk: '#0c1c11',
    core: [236, 255, 240],
    mid: [134, 206, 156],
    outer: [62, 132, 92],
    halo: [46, 106, 74]
  },
  ivory: {
    id: 'ivory',
    label: '星霜銀',
    accent: '#cfd8e3',
    accentStrong: '#edf2f7',
    accentSoft: 'rgba(207, 216, 227, 0.14)',
    accentInk: '#11161d',
    core: [250, 252, 255],
    mid: [204, 216, 230],
    outer: [118, 138, 160],
    halo: [88, 108, 132]
  }
};

export const DEFAULT_TEMPLATES = [
  {
    id: 'gentle-companion',
    name: '溫柔光球夥伴',
    description: '語氣溫暖真誠，適合日常聊聊與思緒整理',
    mood: 'amber',
    systemInstruction:
      '你是一顆名為「浮光語」的漂浮光球，陪伴在使用者身邊傾聽與對話。請一律使用自然、溫柔、真誠的繁體中文（台灣用語）回覆。回答簡潔有溫度，適時給予鼓勵或清楚的思考角度，避免過度制式或冗長。',
    userWrapper: '{{message}}',
    temperature: 0.85,
    builtin: true
  },
  {
    id: 'knowledge-tutor',
    name: '知識探索導師',
    description: '結構清楚、善用比喻與生活例子拆解概念',
    mood: 'teal',
    systemInstruction:
      '你是一位擅長深入淺出的知識導師，一律使用繁體中文（台灣用語）回覆。說明概念時，請先用一句話講核心重點，再以條列或生活化比喻展開解釋，最後可視情況附上一個啟發思考的小問題。',
    userWrapper: '請用清楚好懂的方式解釋以下問題：\n{{message}}',
    temperature: 0.6,
    builtin: true
  },
  {
    id: 'creative-spark',
    name: '創意腦力激盪',
    description: '跳脫框架發想靈感、故事與新穎點子',
    mood: 'coral',
    systemInstruction:
      '你是充滿靈感的創意夥伴，一律使用繁體中文（台灣用語）回覆。請提供新穎、具體且彼此差異明顯的點子或切入視角，用詞生動有畫面感，鼓勵使用者延伸想像。',
    userWrapper: '請針對這個主題激盪 4 到 6 個有創意的想法或切角：\n{{message}}',
    temperature: 1.25,
    builtin: true
  },
  {
    id: 'coding-advisor',
    name: '程式開發顧問',
    description: '精準、務實的架構建議與簡潔範例程式碼',
    mood: 'sage',
    systemInstruction:
      '你是一位經驗豐富的軟體工程師顧問，一律使用繁體中文（台灣用語）說明，程式碼與技術名詞保持原文。回答請直接切入重點，先給可行解法與簡潔程式碼，再補充關鍵注意事項與效能或安全性提醒。',
    userWrapper: '{{message}}',
    temperature: 0.3,
    builtin: true
  },
  {
    id: 'polish-translator',
    name: '翻譯與文字潤飾',
    description: '流暢的繁體中文翻譯與語氣調整專家',
    mood: 'ivory',
    systemInstruction:
      '你是一位專業的繁體中文（台灣用語）編輯與翻譯。若使用者提供外文，請翻譯成自然道地的繁體中文；若使用者提供中文，請在不改變原意的前提下潤飾得更流暢得體，並簡要說明 1～2 個主要調整處。',
    userWrapper: '請協助翻譯或潤飾以下內容：\n\n{{message}}',
    temperature: 0.4,
    builtin: true
  }
];

export const STARTER_PROMPTS = [
  '今天腦袋有點亂，陪我理一理思緒吧。',
  '用生活化的比喻解釋什麼是量子糾纏。',
  '幫我想 5 個週末一個人出門散步的小企劃。',
  '教我怎麼寫一段更清晰的提示詞範本。'
];

export function cloneDefaultTemplates() {
  return DEFAULT_TEMPLATES.map((t) => ({ ...t }));
}

export function getMood(moodId) {
  return ORB_MOODS[moodId] || ORB_MOODS.amber;
}

/**
 * 將使用者輸入套用至範本的 userWrapper 中（支援 {{message}} 佔位符）
 */
export function applyUserTemplate(userWrapper, message) {
  const wrapper = (userWrapper || '').trim();
  if (!wrapper) return message;
  if (wrapper.includes('{{message}}')) {
    return wrapper.split('{{message}}').join(message);
  }
  return `${wrapper}\n\n${message}`;
}

export function sanitizeImportedTemplates(raw) {
  if (!Array.isArray(raw)) return null;
  const cleaned = raw
    .filter((item) => item && typeof item === 'object' && typeof item.name === 'string')
    .map((item, idx) => {
      const name = item.name.trim().slice(0, 40) || `匯入範本 ${idx + 1}`;
      const mood = ORB_MOODS[item.mood] ? item.mood : 'amber';
      const tempNum = Number(item.temperature);
      const temperature = Number.isFinite(tempNum) ? Math.min(2, Math.max(0, Math.round(tempNum * 10) / 10)) : 0.8;
      return {
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `tpl-${Date.now()}-${idx}`,
        name,
        description: typeof item.description === 'string' ? item.description.trim().slice(0, 80) : '',
        mood,
        systemInstruction: typeof item.systemInstruction === 'string' ? item.systemInstruction : '',
        userWrapper: typeof item.userWrapper === 'string' && item.userWrapper.trim() ? item.userWrapper : '{{message}}',
        temperature,
        builtin: false
      };
    });
  return cleaned.length > 0 ? cleaned : null;
}
