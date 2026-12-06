/**
 * 設定ファイル
 * ------------------------------------------------------------
 * base  : 平常時の配車ボリューム指数（港区=100 とした相対値）
 * sens  : 雨への感応度（1.0=標準。駅から遠い住宅地・ビジネス街は高め、
 *          空港送迎が中心の区は雨の影響を受けにくいので低め）
 * col/row : 画面のタイルマップ上の位置
 *
 * ※ base と sens は仮説値です。自社の実績データ（区別の平常時配車数、
 *    雨の日の増加率）に置き換えると予測精度が上がります。
 */
const WARDS = [
  { id: 'nerima',    name: '練馬区',   lat: 35.7356, lon: 139.6517, col: 1, row: 0, base: 50,  sens: 1.30, type: '住宅地（駅から遠い）' },
  { id: 'itabashi',  name: '板橋区',   lat: 35.7512, lon: 139.7093, col: 2, row: 0, base: 40,  sens: 1.20, type: '住宅地' },
  { id: 'kita',      name: '北区',     lat: 35.7528, lon: 139.7337, col: 3, row: 0, base: 35,  sens: 1.10, type: '住宅地' },
  { id: 'adachi',    name: '足立区',   lat: 35.7750, lon: 139.8044, col: 4, row: 0, base: 45,  sens: 1.30, type: '住宅地（駅から遠い）' },
  { id: 'katsushika',name: '葛飾区',   lat: 35.7434, lon: 139.8472, col: 5, row: 0, base: 35,  sens: 1.25, type: '住宅地（駅から遠い）' },

  { id: 'suginami',  name: '杉並区',   lat: 35.6995, lon: 139.6364, col: 0, row: 1, base: 50,  sens: 1.25, type: '住宅地' },
  { id: 'nakano',    name: '中野区',   lat: 35.7074, lon: 139.6638, col: 1, row: 1, base: 40,  sens: 1.10, type: '住宅地' },
  { id: 'toshima',   name: '豊島区',   lat: 35.7263, lon: 139.7166, col: 2, row: 1, base: 60,  sens: 1.10, type: '繁華街（池袋）' },
  { id: 'bunkyo',    name: '文京区',   lat: 35.7080, lon: 139.7524, col: 3, row: 1, base: 45,  sens: 1.05, type: '文教・住宅' },
  { id: 'arakawa',   name: '荒川区',   lat: 35.7361, lon: 139.7834, col: 4, row: 1, base: 25,  sens: 1.10, type: '住宅地' },

  { id: 'setagaya',  name: '世田谷区', lat: 35.6464, lon: 139.6532, col: 0, row: 2, base: 70,  sens: 1.30, type: '住宅地（駅から遠い）' },
  { id: 'shibuya',   name: '渋谷区',   lat: 35.6640, lon: 139.6982, col: 1, row: 2, base: 85,  sens: 1.15, type: '繁華街・ビジネス' },
  { id: 'shinjuku',  name: '新宿区',   lat: 35.6938, lon: 139.7034, col: 2, row: 2, base: 90,  sens: 1.15, type: '繁華街・ビジネス' },
  { id: 'chiyoda',   name: '千代田区', lat: 35.6940, lon: 139.7536, col: 3, row: 2, base: 90,  sens: 1.20, type: 'ビジネス街' },
  { id: 'taito',     name: '台東区',   lat: 35.7126, lon: 139.7800, col: 4, row: 2, base: 50,  sens: 1.05, type: '観光（浅草・上野）' },
  { id: 'sumida',    name: '墨田区',   lat: 35.7107, lon: 139.8015, col: 5, row: 2, base: 40,  sens: 1.10, type: '住宅・観光' },
  { id: 'edogawa',   name: '江戸川区', lat: 35.7067, lon: 139.8683, col: 6, row: 2, base: 45,  sens: 1.30, type: '住宅地（駅から遠い）' },

  { id: 'meguro',    name: '目黒区',   lat: 35.6414, lon: 139.6982, col: 1, row: 3, base: 55,  sens: 1.15, type: '住宅地' },
  { id: 'minato',    name: '港区',     lat: 35.6581, lon: 139.7516, col: 2, row: 3, base: 100, sens: 1.20, type: 'ビジネス・高級住宅' },
  { id: 'chuo',      name: '中央区',   lat: 35.6706, lon: 139.7720, col: 3, row: 3, base: 85,  sens: 1.20, type: 'ビジネス・湾岸マンション' },
  { id: 'koto',      name: '江東区',   lat: 35.6728, lon: 139.8171, col: 4, row: 3, base: 65,  sens: 1.20, type: '湾岸マンション' },

  { id: 'ota',       name: '大田区',   lat: 35.5613, lon: 139.7160, col: 1, row: 4, base: 80,  sens: 0.90, type: '羽田空港（雨の影響小）' },
  { id: 'shinagawa', name: '品川区',   lat: 35.6092, lon: 139.7302, col: 2, row: 4, base: 75,  sens: 1.10, type: 'ターミナル駅・ビジネス' },
];

/** 時間帯ごとの重み（通勤・帰宅・終電後は雨の影響が大きい） */
const TIME_BANDS = [
  { key: 'morning', label: '朝 7-10時',    from: 7,  to: 10, weight: 1.5 },
  { key: 'day',     label: '日中 10-17時', from: 10, to: 17, weight: 1.0 },
  { key: 'evening', label: '夕 17-21時',   from: 17, to: 21, weight: 1.4 },
  { key: 'late',    label: '夜 21-24時',   from: 21, to: 24, weight: 1.1 },
  { key: 'night',   label: '深夜 0-7時',   from: 0,  to: 7,  weight: 0.3 },
];

/** 雨シミュレーション（晴れの日でも動きを確認するため） */
const RAIN_SCENARIOS = {
  none:   { label: '予報どおり',          mm: 0 },
  light:  { label: '小雨を想定（1mm/h）',  mm: 1 },
  normal: { label: '本降りを想定（5mm/h）', mm: 5 },
  heavy:  { label: '大雨を想定（15mm/h）', mm: 15 },
};
