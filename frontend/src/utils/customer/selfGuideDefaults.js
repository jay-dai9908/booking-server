import api from '../../api/axios';
import { DEFAULT_SELF_RULE_CONFIG } from '../../../../shared/selfService.js';
import lobbyPhotoUrl from '../../assets/self-guide/5f-step2-lobby.jpg';
import womenWcPhotoUrl from '../../assets/self-guide/5f-step3-women-wc.jpg';
import trashMenWcPhotoUrl from '../../assets/self-guide/5f-step4-trash-men-wc.jpg';

export const DEFAULT_DEPARTURE_CHECKLIST = Object.freeze([
  '1. 剩餘豆子已依色號倒回「拼豆牆」原本那一格',
  '2. 作品已連同底板放好，並於手機完成「選擇作品燙法」或「未完成存版」上傳',
  '3. 椅子靠好、垃圾已丟、加租的智能板已留置桌面歸位'
]);

export const DEFAULT_GUIDE_CONFIG = Object.freeze({
  wifi_ssid: '',
  wifi_password: '',
  iron_pickup_note: '店員到店熨燙完成並裝袋後，將透過官方 LINE 通知您取件；可於營業時間內至門市自取。',
  food_rule: '可攜帶味道不要太重的食物與飲料。',
  smart_board_guide_enabled: true,
  external_5f_guide_enabled: true,
  hidden_slots: [],
  departure_checklist: [...DEFAULT_DEPARTURE_CHECKLIST],
  ...DEFAULT_SELF_RULE_CONFIG
});

export const SELF_GUIDE_SLOTS = [
  {
    slot_key: 'IMG-01',
    group: 'in_store',
    priority: 'P0',
    priorityLabel: 'P0 必拍',
    title: '自助器材區位置與拿取品項',
    shortTitle: '步驟 1：自助拿傳統板與豆盤',
    where: '手機進店後輪播 / 免登入進店指南頁',
    ratio: '支援 1:1／直式／橫式實拍（建議長邊 1280px JPG/WebP）',
    shootTip: '正面或 45 度角拍向自助器材櫃，清楚看見「傳統拼豆板」「鑷子」「豆盤 / 助燙紙」實際擺放格位，讓客人走進來一眼認出櫃子。',
    customerCaption: '傳統拼豆板、鑷子與小豆盤皆在此自助拿取，用畢請放回原位。',
    defaultAsset: null
  },
  {
    slot_key: 'IMG-02',
    group: 'in_store',
    priority: 'P0',
    priorityLabel: 'P0 必拍',
    title: '拼豆牆取豆與倒回相同色號示範',
    shortTitle: '步驟 2：拼豆牆色豆取用與歸位',
    where: '手機進店後輪播 / 免登入進店指南頁',
    ratio: '支援 1:1／直式／橫式實拍（建議長邊 1280px JPG/WebP）',
    shootTip: '中近景拍「拼豆牆」格子與色號標籤，搭配手拿小勺或小豆盤把剩餘豆子倒回原格的動作，讓人一眼明白不要混色。',
    customerCaption: '「拼豆牆」每一格都有色號，剩餘豆子請務必倒回原本那一格。',
    defaultAsset: null
  },
  {
    slot_key: 'IMG-03',
    group: 'in_store',
    priority: 'P1',
    priorityLabel: 'P1 加分',
    title: '智能板桌面擺放與電源開關示意',
    shortTitle: '步驟 3：加租智能板怎麼用',
    where: '手機進店後輪播 / 免登入進店指南頁',
    ratio: '支援 1:1／直式／橫式實拍（建議長邊 1280px JPG/WebP）',
    shootTip: '拍放在座位桌上的「智能板」亮燈狀態、透明底板放法，以及板側 4 顆實體按鍵／小螢幕位置。',
    customerCaption: '加租的「智能板」已先擺在您的座位桌上，使用後請留置桌面即可。',
    defaultAsset: null
  },
  {
    slot_key: 'IMG-04',
    group: 'in_store',
    priority: 'P0',
    priorityLabel: 'P0 必拍',
    title: '燙豆區作品擺放方式（連同底板＋手機上傳燙法）',
    shortTitle: '步驟 4：燙豆區作品擺放方式',
    where: '手機進店後輪播 / 免登入進店指南頁',
    ratio: '支援 1:1／直式／橫式實拍（建議長邊 1280px JPG/WebP）',
    shootTip: '俯拍「燙豆區」檯面，清楚拍到「拼好未拆的底板作品」平放位置，提醒顧客放置後於手機完成燙法或存版上傳。',
    customerCaption: '作品請「連同底板」平放在燙豆區，並於手機完成「選擇作品燙法」或「未完成存版」上傳！',
    defaultAsset: null
  },
  {
    slot_key: 'IMG-05',
    group: 'in_store',
    priority: 'P0',
    priorityLabel: 'P0 必拍',
    title: '店內大門「開門按鈕」特寫位置',
    shortTitle: '步驟 5：中途外出按門內開門鈕',
    where: '手機進店後輪播 / 免登入進店指南頁',
    ratio: '支援 1:1／直式／橫式實拍（建議長邊 1280px JPG/WebP）',
    shootTip: '從店內往大門方向拍，讓客人同時看到大門門框與牆上的「開門按鈕（EXIT / 開門鈕）」，避免客人在門內直接硬推鎖住的電鎖門。',
    customerCaption: '半自助時段外出或離開時，請按大門旁的開門按鈕即可推門外出。',
    defaultAsset: null
  },
  {
    slot_key: 'IMG-06',
    group: 'entry',
    priority: 'P0',
    priorityLabel: 'P0 必拍',
    title: '門口報到機「掃碼口位置＋輸入手機鍵」實景',
    shortTitle: '門口報到機掃碼口指引',
    where: '進門前 QR 頁 / 免登入進店指南頁',
    ratio: '支援 1:1／直式／橫式實拍（建議長邊 1280px JPG/WebP）',
    shootTip: '拍門口壁掛報到機與下方／側邊掃碼口實景，讓客人在店門口 2 秒就找到要把手機放哪裡掃，以及同行友人要點的「輸入手機」鍵。',
    customerCaption: '手機亮度調高，把動態 QR 對準報到機下方掃碼口；同行友人點螢幕「輸入手機」。',
    defaultAsset: null
  },
  {
    slot_key: 'EXT-01',
    group: 'external_5f',
    priority: 'P1',
    priorityLabel: 'P1 已備預設圖',
    title: '5F 電梯廳全景導引',
    shortTitle: '1. 進玻璃門入電梯廳',
    where: '5F 外部洗手間／垃圾桶導覽（第 1 格全景）',
    ratio: '支援 1:1／直式／橫式實拍（未自訂時使用內建實拍圖）',
    shootTip: '由透明自動玻璃門拍進深色地磚電梯廳，帶出左側第 1 扇綠色 EXIT 門與後方電梯。',
    customerCaption: '出 505 大門左轉，從右手邊透明玻璃門進到深色地磚電梯廳。',
    defaultAsset: lobbyPhotoUrl
  },
  {
    slot_key: 'EXT-02',
    group: 'external_5f',
    priority: 'P1',
    priorityLabel: 'P1 已備預設圖',
    title: '5F 第 1 扇綠色 EXIT 門：女洗手間',
    shortTitle: '2. 第 1 扇 EXIT 門：女 WC',
    where: '5F 外部洗手間／垃圾桶導覽（第 2 格）',
    ratio: '支援 1:1／直式／橫式實拍（未自訂時使用內建實拍圖）',
    shootTip: '拍攝黑色立牌旁第 1 個綠色 EXIT 門入口。',
    customerCaption: '由黑色立式螢幕旁的綠色 EXIT 門推開進入短通道，直走到底就是女洗手間。',
    defaultAsset: womenWcPhotoUrl
  },
  {
    slot_key: 'EXT-03',
    group: 'external_5f',
    priority: 'P1',
    priorityLabel: 'P1 已備預設圖',
    title: '5F 第 2 扇綠色 EXIT 門：垃圾桶區與男洗手間',
    shortTitle: '3. 第 2 扇門：垃圾桶 & 男 WC',
    where: '5F 外部洗手間／垃圾桶導覽（第 3 格）',
    ratio: '支援 1:1／直式／橫式實拍（未自訂時使用內建實拍圖）',
    shootTip: '拍攝經過黃色電梯、底端大窗前第 2 扇綠色 EXIT 門內的垃圾桶區與走廊到底男洗手間。',
    customerCaption: '經過黃色電梯、靠近底端大窗前的綠色 EXIT 門進入：右手邊即為垃圾桶區，直走到底為男洗手間。',
    defaultAsset: trashMenWcPhotoUrl
  }
];

export const SELF_GUIDE_SLOT_MAP = Object.fromEntries(
  SELF_GUIDE_SLOTS.map((item) => [item.slot_key, item])
);

export const CAROUSEL_SLOT_KEYS = ['IMG-01', 'IMG-02', 'IMG-03', 'IMG-04', 'IMG-05'];
export const EXT_5F_SLOT_KEYS = ['EXT-01', 'EXT-02', 'EXT-03'];

export const PIXDOTDOT_GUIDE_STEPS = [
  {
    num: 1,
    title: '1. 下載 App（免費・不須註冊）',
    items: [
      '至 App Store／Google Play 搜尋下載「PixDotDot」（拼個豆豆）。來店使用「導入圖紙」與亮燈功能皆免費，不須註冊帳號。'
    ]
  },
  {
    num: 2,
    title: '2. 開機與藍牙連線',
    items: [
      '長按智能板「上鍵 2 秒」開機（短按可調 25%～100% 亮度）。',
      { text: '開啟手機藍牙（', strongRed: 'Android 手機務必同步開啟「定位」', after: '，否則會搜尋不到裝置）。' },
      '打開 App 並允許權限，點首頁右上角藍牙圖示選擇桌上機台連線（第一次連線後之後會自動連上）。'
    ]
  },
  {
    num: 3,
    title: '3. 匯入圖紙（3 種常用方式）',
    items: [
      '導入像素圖（有拼豆圖紙時最推薦）：選圖後檢查紅藍格線是否對齊（沒對齊點「位置／大小」微調）→ 裁切範圍 → 點「開始識別（推薦高精度）」並按右上角儲存。',
      '導入圖片（一般照片／插畫轉圖）：選圖、裁切並選擇對應「釘板尺寸」，一鍵自動生成圖紙。',
      '分享口令匯入：在「設置 → 識別分享口令」貼上別人分享的口令碼（30 天有效）。'
    ]
  },
  {
    num: 4,
    title: '4. 點色塊亮燈拼豆 ＋ 實體 4 鍵速查',
    items: [
      '進入圖紙後，點選下方任一色號色塊，智能板就會只亮起該顏色的位置；介面可調亮度、切換全亮／顯示色號／鏡像，或將圖案傳到板面小螢幕。',
      '實體 4 鍵：上鍵（長按開關機／短按調亮度）、下鍵（短按計時／雙擊 1–4H 倒數）、左・右鍵（單擊切換上／下張圖紙；長按左鍵進原圖模式後單擊切換色號，長按右鍵退出）。'
    ]
  },
  {
    num: 5,
    title: '5. 卡關排除與使用後收尾',
    items: [
      '搜不到藍牙：檢查板子是否已長按上鍵開機、Android 是否開啟定位，並留意勿連到鄰桌。',
      '沒亮燈：記得在 App 圖紙下方點選色號色塊，或短按上鍵提高亮度。',
      { text: '收尾防呆：長按上鍵關機，', strong: '智能板與電源線留置桌面即可（切勿拿到燙豆區）', after: '；只將透明底板連同作品放至「燙豆區」，並於手機完成「選擇作品燙法」或「未完成存版」上傳。' }
    ]
  }
];

export function resolveSelfGuideAssetUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  if (/^https?:\/\//i.test(rawUrl) || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) {
    return rawUrl;
  }
  const base = (api.defaults.baseURL || '/api').replace(/\/api\/?$/, '');
  return `${base}${rawUrl.startsWith('/') ? '' : '/'}${rawUrl}`;
}

export function buildEmptyPublicSelfGuide() {
  return {
    guide_config: { ...DEFAULT_GUIDE_CONFIG },
    assets: {},
    store: {
      address: '',
      phone: '',
      map_url: '',
      line_url: '',
      line_id: '',
      hours_text: ''
    },
    floor_map_url: null
  };
}

let cachedGuideData = null;
let cachedAtMs = 0;
let inFlightPromise = null;
const GUIDE_CACHE_TTL_MS = 30 * 1000;

export function invalidatePublicSelfGuideCache() {
  cachedGuideData = null;
  cachedAtMs = 0;
  inFlightPromise = null;
}

export async function fetchPublicSelfGuide({ force = false } = {}) {
  const now = Date.now();
  if (!force && cachedGuideData && now - cachedAtMs < GUIDE_CACHE_TTL_MS) {
    return cachedGuideData;
  }
  if (!force && inFlightPromise) {
    return inFlightPromise;
  }

  const reqPromise = api
    .get('/kiosk/public/self-guide')
    .then((res) => {
      const d = res?.data || {};
      const rawChecklist = Array.isArray(d.guide_config?.departure_checklist)
        ? d.guide_config.departure_checklist
            .filter((item) => typeof item === 'string' && item.trim())
            .map((item) => item.trim())
            .slice(0, 8)
        : [];
      const normalized = {
        guide_config: {
          ...DEFAULT_GUIDE_CONFIG,
          ...(d.guide_config && typeof d.guide_config === 'object' ? d.guide_config : {}),
          hidden_slots: Array.isArray(d.guide_config?.hidden_slots) ? d.guide_config.hidden_slots : [],
          departure_checklist: rawChecklist.length > 0 ? rawChecklist : [...DEFAULT_DEPARTURE_CHECKLIST]
        },
        assets: d.assets && typeof d.assets === 'object' ? d.assets : {},
        store: {
          ...buildEmptyPublicSelfGuide().store,
          ...(d.store && typeof d.store === 'object' ? d.store : {})
        },
        floor_map_url: d.floor_map_url || null
      };
      cachedGuideData = normalized;
      cachedAtMs = Date.now();
      return normalized;
    })
    .catch(() => {
      return cachedGuideData || buildEmptyPublicSelfGuide();
    })
    .finally(() => {
      if (inFlightPromise === reqPromise) {
        inFlightPromise = null;
      }
    });

  inFlightPromise = reqPromise;
  return reqPromise;
}
