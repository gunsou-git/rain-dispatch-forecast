# 雨の日 配車予測（東京23区）

天気API（Open-Meteo）から23区の天気予報を取得し、翌日どの区で配車が増えるかを予測するWebアプリです。

## 使い方
1. フォルダを解凍し、`index.html` をブラウザで開く（サーバー不要・APIキー不要）
2. 「今日／明日／明後日」を切り替え
3. 晴れの日は「雨シミュレーション」で雨を想定した予測も確認可能

## ファイル構成
- index.html … 画面
- css/style.css … デザイン
- js/config.js … 23区の座標・平常時配車指数・雨への感応度（★自社データに置き換え推奨）
- js/weather.js … 天気APIの取得（接続できない場合はデモデータ）
- js/predict.js … 配車増加の予測ロジック
- js/app.js … 画面の表示

天気データ: Open-Meteo (https://open-meteo.com/, CC BY 4.0)

---

## JSの解説

### 全体の流れ

index.html の最後で、4つのJSファイルを次の順に読み込みます。後のファイルが前のファイルの中身を使うので、順番が大事です。

| 順 | ファイル | 役割 | 外から使えるもの |
|---|---|---|---|
| 1 | js/config.js | 設定値を置く | `WARDS`（23区）、`TIME_BANDS`（時間帯と重み）、`RAIN_SCENARIOS`（雨シミュレーション） |
| 2 | js/weather.js | 天気APIから予報を取る | `WeatherAPI.fetchForecast()`、`WeatherAPI.demoForecast()`、`WeatherAPI.codeLabel()` |
| 3 | js/predict.js | 配車の増え方を計算する | `Predictor.predictAll()`、`Predictor.levelOf()` |
| 4 | js/app.js | 画面を描き、操作に反応する | （外には何も出さない） |

アプリが動く順番は次のとおりです。

1. HTMLの読み込みが終わると、app.js の `init()` が動く
2. `bindEvents()` で、日付ボタン・プルダウン・再取得ボタンが押されたときの処理を登録する
3. `load()` が `WeatherAPI.fetchForecast()` で23区の予報を1回の通信で取る（失敗したら `demoForecast()` のデモデータを使う）
4. `render()` が `Predictor.predictAll()` で予測し、サマリー・マップ・ランキング・時間帯グラフ・詳細を描く
5. ボタンを押すと `state`（今の状態）を書き換えて `render()` をやり直す

### ファイルごとの要点

**js/config.js（設定）**
- `WARDS`：23区それぞれの緯度・経度（天気を取る地点）、タイルマップ上の位置、平常時の配車指数 `base`（港区=100）、雨への感応度 `sens`
- `TIME_BANDS`：朝（重み1.5）・日中（1.0）・夕（1.4）・夜（1.1）・深夜（0.3）
- `RAIN_SCENARIOS`：晴れの日でも雨の日の予測を試すための雨量（1・5・15mm/h）
- `base` と `sens` は仮の値です。自社の実績に置き換えると精度が上がります

**js/weather.js（天気の取得）**
- `fetchForecast(wards)`：23区の緯度・経度をカンマでつなげて Open-Meteo に1回だけ問い合わせ、3日分の1時間ごと・1日ごとの予報を取る
- `normalize(r)`：APIは「時刻の配列」「降水量の配列」…と項目ごとに返すので、「日 → その日の24時間」の形に組み替える（内部用）
- `demoForecast(wards)`：通信できないとき用の架空データ（明日の午後、西から雨が来る想定）
- `codeLabel(code)`：天気コード（WMO）を絵文字と日本語に変える

**js/predict.js（予測の計算）**
- `rainWeight(mm)`：1時間の雨量から上振れ率の上限を決める（小雨10%・弱い雨20%・本降り35%・強い雨50%）
- `hourlyUplift(mm, prob)`：上限に降水確率を掛け、1時間ごとの上振れ率を出す
- `predictWard(ward, day, scenarioMm)`：1区1日分の予測。時間帯の重みで加重平均した値（6割）とピーク時間帯の値（4割）を合わせ、冷え込み・猛暑・強風を上乗せし、区の感応度を掛ける（上限80%）。増加量 = `base` × 増加率
- `levelOf(u)`：増加率を「平常／やや増／増加／大幅増」の4段階に分ける
- `predictAll(...)`：23区をまとめて予測し、増加量の大きい順に順位を付ける

**js/app.js（画面と操作）**
- `state`：表示中の日・シミュレーション・選択中の区・予測結果など、今の状態をまとめたもの
- `init()` → `load()` → `render()` の順に動く
- `renderSummary()`・`renderMap()`・`renderRanking()`・`renderTimeline()`・`renderDetail()`：画面の各パーツを、HTMLの文字列を組み立てて空の入れ物に入れる方法で描く
- `select(id)`：マップや表で区を選んだときに、関係する部分だけ描き直す

### 1行ずつの解説

同じ形のデータが続く行や、閉じかっこが続く行は、まとめて1つの解説にしています。空行は省いています。


#### js/config.js（設定（23区・時間帯・シミュレーション）・57行）

**1〜11行目**

```js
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
```

/** 〜 */ は複数行のコメント。動作には関係しない、人が読むためのメモ。このファイルで決めている値（base・sens・col/row）の意味と、仮説値であることを書いている。

**12行目**

```js
const WARDS = [
```

const WARDS = [ で、23区のデータを入れる配列を作る。const は「後から別の値に入れ替えない」変数。[ ] が配列（順番付きの並び）。

**13行目**

```js
  { id: 'nerima',    name: '練馬区',   lat: 35.7356, lon: 139.6517, col: 1, row: 0, base: 50,  sens: 1.30, type: '住宅地（駅から遠い）' },
```

練馬区のデータ1件。{ } はオブジェクト（「名前: 値」の組の集まり）。id=英字の識別名、name=表示名、lat/lon=緯度・経度（区役所付近。ここの天気を取る）、col/row=タイルマップ上の位置（col:1, row:0 は上段の左から2番目）、base=平常時の配車指数、sens=雨への感応度、type=区の特徴。

**14〜17行目**

```js
  { id: 'itabashi',  name: '板橋区',   lat: 35.7512, lon: 139.7093, col: 2, row: 0, base: 40,  sens: 1.20, type: '住宅地' },
  { id: 'kita',      name: '北区',     lat: 35.7528, lon: 139.7337, col: 3, row: 0, base: 35,  sens: 1.10, type: '住宅地' },
  { id: 'adachi',    name: '足立区',   lat: 35.7750, lon: 139.8044, col: 4, row: 0, base: 45,  sens: 1.30, type: '住宅地（駅から遠い）' },
  { id: 'katsushika',name: '葛飾区',   lat: 35.7434, lon: 139.8472, col: 5, row: 0, base: 35,  sens: 1.25, type: '住宅地（駅から遠い）' },
```

板橋・北・足立・葛飾。row:0 なのでマップの1段目（北側）。足立・葛飾は駅から遠い住宅地なので sens を高め（1.25〜1.30）にしている。

**19〜23行目**

```js
  { id: 'suginami',  name: '杉並区',   lat: 35.6995, lon: 139.6364, col: 0, row: 1, base: 50,  sens: 1.25, type: '住宅地' },
  { id: 'nakano',    name: '中野区',   lat: 35.7074, lon: 139.6638, col: 1, row: 1, base: 40,  sens: 1.10, type: '住宅地' },
  { id: 'toshima',   name: '豊島区',   lat: 35.7263, lon: 139.7166, col: 2, row: 1, base: 60,  sens: 1.10, type: '繁華街（池袋）' },
  { id: 'bunkyo',    name: '文京区',   lat: 35.7080, lon: 139.7524, col: 3, row: 1, base: 45,  sens: 1.05, type: '文教・住宅' },
  { id: 'arakawa',   name: '荒川区',   lat: 35.7361, lon: 139.7834, col: 4, row: 1, base: 25,  sens: 1.10, type: '住宅地' },
```

マップの2段目（row:1）の5区。池袋のある豊島区は base 60 と住宅地より高め。

**25〜31行目**

```js
  { id: 'setagaya',  name: '世田谷区', lat: 35.6464, lon: 139.6532, col: 0, row: 2, base: 70,  sens: 1.30, type: '住宅地（駅から遠い）' },
  { id: 'shibuya',   name: '渋谷区',   lat: 35.6640, lon: 139.6982, col: 1, row: 2, base: 85,  sens: 1.15, type: '繁華街・ビジネス' },
  { id: 'shinjuku',  name: '新宿区',   lat: 35.6938, lon: 139.7034, col: 2, row: 2, base: 90,  sens: 1.15, type: '繁華街・ビジネス' },
  { id: 'chiyoda',   name: '千代田区', lat: 35.6940, lon: 139.7536, col: 3, row: 2, base: 90,  sens: 1.20, type: 'ビジネス街' },
  { id: 'taito',     name: '台東区',   lat: 35.7126, lon: 139.7800, col: 4, row: 2, base: 50,  sens: 1.05, type: '観光（浅草・上野）' },
  { id: 'sumida',    name: '墨田区',   lat: 35.7107, lon: 139.8015, col: 5, row: 2, base: 40,  sens: 1.10, type: '住宅・観光' },
  { id: 'edogawa',   name: '江戸川区', lat: 35.7067, lon: 139.8683, col: 6, row: 2, base: 45,  sens: 1.30, type: '住宅地（駅から遠い）' },
```

3段目（row:2）の7区。港区=100 を基準に、新宿・千代田 90、渋谷 85 と都心のビジネス街・繁華街ほど base が高い。世田谷・江戸川は駅から遠い住宅地として sens 1.30。

**33〜36行目**

```js
  { id: 'meguro',    name: '目黒区',   lat: 35.6414, lon: 139.6982, col: 1, row: 3, base: 55,  sens: 1.15, type: '住宅地' },
  { id: 'minato',    name: '港区',     lat: 35.6581, lon: 139.7516, col: 2, row: 3, base: 100, sens: 1.20, type: 'ビジネス・高級住宅' },
  { id: 'chuo',      name: '中央区',   lat: 35.6706, lon: 139.7720, col: 3, row: 3, base: 85,  sens: 1.20, type: 'ビジネス・湾岸マンション' },
  { id: 'koto',      name: '江東区',   lat: 35.6728, lon: 139.8171, col: 4, row: 3, base: 65,  sens: 1.20, type: '湾岸マンション' },
```

4段目（row:3）。港・中央・江東は湾岸マンションやオフィスが多く、雨で歩くのを避ける人が多いと考え sens 1.20。

**38行目**

```js
  { id: 'ota',       name: '大田区',   lat: 35.5613, lon: 139.7160, col: 1, row: 4, base: 80,  sens: 0.90, type: '羽田空港（雨の影響小）' },
```

大田区。羽田空港への送迎は雨でも晴れでも需要があまり変わらないので、sens を 1 未満（0.90）にしている。

**39行目**

```js
  { id: 'shinagawa', name: '品川区',   lat: 35.6092, lon: 139.7302, col: 2, row: 4, base: 75,  sens: 1.10, type: 'ターミナル駅・ビジネス' },
```

品川区。ターミナル駅があるので base 75。

**40行目**

```js
];
```

配列の終わり。

**42行目**

```js
/** 時間帯ごとの重み（通勤・帰宅・終電後は雨の影響が大きい） */
```

コメント。次の TIME_BANDS の説明。

**43行目**

```js
const TIME_BANDS = [
```

時間帯の設定を入れる配列。

**44行目**

```js
  { key: 'morning', label: '朝 7-10時',    from: 7,  to: 10, weight: 1.5 },
```

朝の時間帯。key=プログラム内で使う名前、label=画面表示、from:7, to:10 は「7時以上10時未満」、weight=重み（1.5＝通勤時間は雨の影響を1.5倍重く見る）。

**45〜48行目**

```js
  { key: 'day',     label: '日中 10-17時', from: 10, to: 17, weight: 1.0 },
  { key: 'evening', label: '夕 17-21時',   from: 17, to: 21, weight: 1.4 },
  { key: 'late',    label: '夜 21-24時',   from: 21, to: 24, weight: 1.1 },
  { key: 'night',   label: '深夜 0-7時',   from: 0,  to: 7,  weight: 0.3 },
```

日中（重み1.0＝基準）、夕方の帰宅（1.4）、夜（1.1）、深夜（0.3＝人が少ないので軽く）。

**49行目**

```js
];
```

配列の終わり。

**51行目**

```js
/** 雨シミュレーション（晴れの日でも動きを確認するため） */
```

コメント。次の RAIN_SCENARIOS の説明。

**52行目**

```js
const RAIN_SCENARIOS = {
```

雨シミュレーションの選択肢。今度は配列ではなくオブジェクトで、none / light などのキーで値を取り出せる。

**53行目**

```js
  none:   { label: '予報どおり',          mm: 0 },
```

「予報どおり」。mm: 0 は雨量を上書きしないという意味。

**54〜56行目**

```js
  light:  { label: '小雨を想定（1mm/h）',  mm: 1 },
  normal: { label: '本降りを想定（5mm/h）', mm: 5 },
  heavy:  { label: '大雨を想定（15mm/h）', mm: 15 },
```

小雨 1mm/h、本降り 5mm/h、大雨 15mm/h。選ぶと、すべての時間の雨量を最低この値にして計算する（晴れの日でも雨の日の予測を試せる）。

**57行目**

```js
};
```

オブジェクトの終わり。


#### js/weather.js（天気APIからの取得・94行）

**1〜4行目**

```js
/**
 * 天気API（Open-Meteo）から23区ぶんの予報を取得する
 * APIキー不要・無料。https://open-meteo.com/
 */
```

ファイルの説明コメント。Open-Meteo は APIキー不要・無料の天気API。

**5行目**

```js
const WeatherAPI = (() => {
```

const WeatherAPI = (() => { … })(); という形（即時実行関数）の始まり。関数を作ってその場で実行し、93行目で返すものを WeatherAPI に入れる。中の変数を外から触れないよう閉じ込める「部品化」の書き方。

**6行目**

```js
  const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
```

天気APIの URL を定数にしておく。

**8行目**

```js
  async function fetchForecast(wards) {
```

async function：中で await（通信の完了を待つ）が使える関数。引数 wards は23区の配列。

**9行目**

```js
    const params = new URLSearchParams({
```

URLSearchParams：URL の「?a=1&b=2」の部分を、記号のエスケープも含めて安全に組み立てる仕組み。

**10行目**

```js
      latitude: wards.map(w => w.lat).join(','),
```

latitude（緯度）。wards.map(w => w.lat) で23区の緯度だけを取り出した配列を作り、join(',') でカンマ区切りの1つの文字列にする。Open-Meteo は地点をカンマ区切りで並べると一度に取得できるので、通信1回で23区ぶん取れる。

**11行目**

```js
      longitude: wards.map(w => w.lon).join(','),
```

longitude（経度）も同じ方法で作る。

**12行目**

```js
      hourly: 'precipitation,precipitation_probability,temperature_2m,weather_code,wind_speed_10m',
```

hourly：1時間ごとに欲しい項目。降水量、降水確率、気温（地上2m）、天気コード、風速（地上10m）。

**13行目**

```js
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max',
```

daily：1日ごとに欲しい項目。天気コード、最高・最低気温、降水量の合計、降水確率の最大、最大風速。

**14行目**

```js
      timezone: 'Asia/Tokyo',
```

タイムゾーンを日本時間に。返ってくる時刻が日本時間になる。

**15行目**

```js
      forecast_days: '3',
```

3日分（今日・明日・明後日）を取得。

**16行目**

```js
      wind_speed_unit: 'ms',
```

風速の単位を m/s にする（指定しないと km/h）。

**17行目**

```js
    });
```

パラメータの組み立て終わり。

**18行目**

```js
    const res = await fetch(`${ENDPOINT}?${params}`);
```

fetch で実際に通信する。`…${変数}…` はテンプレート文字列で、変数を文字列に埋め込める。await で応答が返るまで待つ。

**19行目**

```js
    if (!res.ok) throw new Error(`天気APIエラー: HTTP ${res.status}`);
```

res.ok が false（404 や 500 などの失敗）ならエラーを投げる（throw）。投げたエラーは app.js の catch で受け止める。

**20行目**

```js
    const json = await res.json();
```

応答の本文を JSON として読み、JS のオブジェクトにする。これも時間がかかるので await。

**21行目**

```js
    const list = Array.isArray(json) ? json : [json];
```

地点が複数なら配列、1地点なら単体で返ってくるので、どちらでも配列にそろえる。「条件 ? A : B」は三項演算子（条件が真なら A、偽なら B）。

**22行目**

```js
    return wards.map((w, i) => normalize(list[i]));
```

区ごとに normalize() で形を整えた結果の配列を返す。i は何番目の区か。list[i] がその区のデータ。

**23行目**

```js
  }
```

fetchForecast の終わり。

**25行目**

```js
  /** APIのレスポンスを日別の扱いやすい形に整える */
```

コメント。次の normalize の説明。

**26行目**

```js
  function normalize(r) {
```

normalize(r)：r は1地点ぶんの API の応答。API は「時刻の配列」「降水量の配列」…と項目ごとに縦割りで返すので、「日 → その日の24時間」という使いやすい形に組み替える。

**27行目**

```js
    const days = r.daily.time.map((date, d) => {
```

r.daily.time（3日分の日付の配列）を map で1日ずつ処理する。date は '2026-12-07' のような文字列、d は 0・1・2 の番号。

**28行目**

```js
      const hours = [];
```

その日の24時間分を入れる空の配列。

**29行目**

```js
      r.hourly.time.forEach((t, i) => {
```

r.hourly.time（72時間分の時刻）を forEach で1つずつ見る。t は '2026-12-07T09:00' のような文字列、i は番号。

**30行目**

```js
        if (t.startsWith(date)) {
```

t がその日付で始まるもの（＝その日の時刻）だけを選ぶ。

**31行目**

```js
          hours.push({
```

hours の最後に1時間分のデータを追加（push）する。

**32行目**

```js
            h: Number(t.slice(11, 13)),
```

h（時）。'2026-12-07T09:00' の12〜13文字目（slice(11, 13) は0から数えて11番目〜12番目）が '09' なので、それを Number で数値の 9 にする。

**33行目**

```js
            mm: r.hourly.precipitation[i] ?? 0,
```

降水量。?? は「左が null や undefined（値がない）なら右を使う」。データが欠けていたら 0 とみなす。

**34行目**

```js
            prob: r.hourly.precipitation_probability[i] ?? null,
```

降水確率。欠けていたら null（不明）のままにしておく。

**35〜37行目**

```js
            temp: r.hourly.temperature_2m[i],
            code: r.hourly.weather_code[i],
            wind: r.hourly.wind_speed_10m[i],
```

気温・天気コード・風速。どれも同じ番号 i で取り出すことで、縦割りの配列を「1時間分のデータ」として横につなげている。

**38行目**

```js
          });
```

1時間分のオブジェクトと push の閉じ。

**39行目**

```js
        }
```

if の閉じ。

**40行目**

```js
      });
```

forEach の閉じ。

**41行目**

```js
      return {
```

その日のまとめを返す。

**42行目**

```js
        date,
```

date。「date: date」と同じ意味の省略した書き方。

**43〜48行目**

```js
        code: r.daily.weather_code[d],
        tMax: r.daily.temperature_2m_max[d],
        tMin: r.daily.temperature_2m_min[d],
        rainSum: r.daily.precipitation_sum[d],
        probMax: r.daily.precipitation_probability_max[d],
        windMax: r.daily.wind_speed_10m_max[d],
```

1日単位の値（天気コード、最高・最低気温、降水量合計、降水確率最大、最大風速）を番号 d で取り出す。

**49行目**

```js
        hours,
```

さっき作った24時間分のデータ。

**50〜51行目**

```js
      };
    });
```

オブジェクトと map の閉じ。

**52行目**

```js
    return { days };
```

{ days } を返す（{ days: days } の省略形）。

**53行目**

```js
  }
```

normalize の終わり。

**55行目**

```js
  /** API に接続できないとき用のデモデータ（西から雨雲が近づく想定） */
```

コメント。通信できないとき用のデモデータの説明。

**56行目**

```js
  function demoForecast(wards) {
```

demoForecast：API につながらないときに使う、架空の予報データを作る関数。

**57行目**

```js
    const today = new Date();
```

今の日時を取得。

**58行目**

```js
    return wards.map(w => {
```

区ごとに処理する。

**59行目**

```js
      const days = [0, 1, 2].map(d => {
```

0・1・2日後のそれぞれについて処理する。

**60行目**

```js
        const dt = new Date(today.getTime() + d * 86400000);
```

今日に d 日を足した日時。getTime() はミリ秒の数値で、1日 = 86,400,000 ミリ秒。

**61行目**

```js
        const date = dt.toISOString().slice(0, 10);
```

'YYYY-MM-DD' 形式の日付文字列を作る。toISOString() は世界標準時（UTC）基準なので、日本時間の朝9時より前だと前日の日付になる点に注意（デモ用なので許容している）。

**62行目**

```js
        const westness = (139.87 - w.lon) / 0.25; // 西ほど1に近い
```

westness（西寄り度）。経度が小さい（西にある）区ほど大きい値になる。「西から雨雲が来る」演出に使う。

**63行目**

```js
        const hours = Array.from({ length: 24 }, (_, h) => {
```

Array.from({ length: 24 }, …) で 0〜23時の24個の要素を作る。_ は使わない引数を表す慣習的な名前。

**64行目**

```js
          const rainy = d === 1 && h >= 15 + Math.round((1 - westness) * 3) && h <= 23;
```

rainy（雨かどうか）。明日（d === 1）で、15時＋（東の区ほど最大3時間遅れる）以降、23時までを雨にする。&& は「かつ」。

**65行目**

```js
          const mm = rainy ? +(2 + westness * 4 + Math.sin(h) ).toFixed(1) : 0;
```

雨なら 2 ＋ 西寄り度×4 ＋ sin(h) で少し揺らぎのある雨量にする。toFixed(1) は小数1桁の文字列になるので、先頭の + で数値に戻す。雨でなければ 0。

**66行目**

```js
          return { h, mm: Math.max(mm, 0), prob: rainy ? 80 : 10, temp: 8 + Math.sin((h - 6) / 24 * Math.PI) * 6, code: rainy ? 63 : 2, wind: 4 };
```

1時間分のデータを返す。Math.max で雨量がマイナスにならないようにする。気温は sin を使って日中に高くなる形。code 63 = 雨、2 = 晴れ時々くもり。

**67行目**

```js
        });
```

24時間分を作る処理の終わり。

**68行目**

```js
        return {
```

その日のまとめを返す。

**69行目**

```js
          date, code: d === 1 ? 63 : 2, tMax: 14, tMin: 4,
```

明日だけ雨の天気コード。最高14℃、最低4℃。

**70行目**

```js
          rainSum: +hours.reduce((s, x) => s + x.mm, 0).toFixed(1),
```

rainSum：reduce で24時間の雨量を合計する。reduce((合計, 要素) => 合計 + 要素.mm, 0) の 0 は合計の初期値。

**71行目**

```js
          probMax: d === 1 ? 80 : 10, windMax: 6, hours,
```

明日だけ降水確率80%、最大風速6m/s、24時間分のデータ。

**72〜73行目**

```js
        };
      });
```

オブジェクトと map の閉じ。

**74行目**

```js
      return { days };
```

{ days } を返す。

**75行目**

```js
    });
```

区ごとの処理の閉じ。

**76行目**

```js
  }
```

demoForecast の終わり。

**78行目**

```js
  /** WMO天気コード → 日本語ラベル */
```

コメント。天気コードの変換の説明。

**79行目**

```js
  function codeLabel(code) {
```

codeLabel：WMO（世界気象機関）の天気コード（数字）を、絵文字と日本語に変換する関数。

**80行目**

```js
    if (code === 0) return { icon: '☀️', text: '快晴' };
```

0 は快晴。=== は型まで含めて完全に一致するかを調べる。

**81行目**

```js
    if (code <= 2) return { icon: '🌤️', text: '晴れ' };
```

1・2 は晴れ。上から順に調べて当てはまったら return で関数を抜けるので、「≦ 2」と書くだけで「1〜2」の範囲を表せる。

**82〜89行目**

```js
    if (code === 3) return { icon: '☁️', text: 'くもり' };
    if (code <= 48) return { icon: '🌫️', text: '霧' };
    if (code <= 57) return { icon: '🌦️', text: '霧雨' };
    if (code <= 65) return { icon: '🌧️', text: '雨' };
    if (code <= 67) return { icon: '🌧️', text: '冷たい雨' };
    if (code <= 77) return { icon: '🌨️', text: '雪' };
    if (code <= 82) return { icon: '🌧️', text: 'にわか雨' };
    if (code <= 86) return { icon: '🌨️', text: 'にわか雪' };
```

3＝くもり、〜48＝霧、〜57＝霧雨、〜65＝雨、〜67＝冷たい雨（着氷性）、〜77＝雪、〜82＝にわか雨、〜86＝にわか雪。

**90行目**

```js
    return { icon: '⛈️', text: '雷雨' };
```

それ以外（95〜99）は雷雨。

**91行目**

```js
  }
```

codeLabel の終わり。

**93行目**

```js
  return { fetchForecast, demoForecast, codeLabel };
```

外から使える3つの関数だけを返す（公開する）。normalize は内部専用なので返さない＝外からは呼べない。

**94行目**

```js
})();
```

関数を閉じて、最後の () でその場で実行する。


#### js/predict.js（配車増加の計算・96行）

**1〜9行目**

```js
/**
 * 配車増加の予測ロジック
 * ------------------------------------------------------------
 * 1. 1時間ごとの降水量・降水確率から「雨による需要の上振れ率」を出す
 * 2. 時間帯の重み（通勤・帰宅時間は大きく）で1日分を加重平均
 * 3. 気温（寒い・暑い）、強風で少し上乗せ
 * 4. 区ごとの雨への感応度を掛ける
 * 5. 増加量 = 平常時の配車指数 × 上振れ率  → これでランキング
 */
```

ファイルの説明コメント。予測の5つの手順を書いている。

**10行目**

```js
const Predictor = (() => {
```

weather.js と同じ即時実行関数の形で、予測用の部品 Predictor を作る。

**12行目**

```js
  /** 降水量(mm/h)ごとの上振れ率の上限 */
```

コメント。

**13行目**

```js
  function rainWeight(mm) {
```

rainWeight(mm)：1時間の雨量（mm）から、配車の上振れ率の上限を決める関数。

**14行目**

```js
    if (mm < 0.1) return 0;
```

0.1mm 未満は雨とみなさず 0。

**15〜17行目**

```js
    if (mm < 1)   return 0.10; // 小雨
    if (mm < 3)   return 0.20; // 弱い雨
    if (mm < 10)  return 0.35; // 本降り
```

1mm 未満（小雨）なら 10%、3mm 未満（弱い雨）なら 20%、10mm 未満（本降り）なら 35%。

**18行目**

```js
    return 0.50;               // 強い雨
```

10mm 以上（強い雨）は 50%。

**19行目**

```js
  }
```

関数の終わり。

**21行目**

```js
  function hourWeight(h) {
```

hourWeight(h)：その時刻（h時）の重みを返す関数。

**22行目**

```js
    const band = TIME_BANDS.find(b => h >= b.from && h < b.to);
```

TIME_BANDS.find(…) で、h が from 以上 to 未満になっている時間帯を探す。find は条件に合う最初の1つを返す。

**23行目**

```js
    return band ? band.weight : 1;
```

見つかればその時間帯の重み、見つからなければ 1。「条件 ? A : B」の三項演算子。

**24行目**

```js
  }
```

関数の終わり。

**26行目**

```js
  /** 1時間あたりの上振れ率 */
```

コメント。

**27行目**

```js
  function hourlyUplift(mm, probPct) {
```

hourlyUplift(mm, probPct)：1時間の雨量と降水確率（%）から、その1時間の上振れ率を出す関数。

**28行目**

```js
    const prob = (probPct ?? (mm > 0 ? 60 : 0)) / 100;
```

降水確率を 0〜1 に直す。確率のデータがない（null）ときは、雨量があれば 60%、なければ 0% とみなす。

**29行目**

```js
    if (mm >= 0.1) return rainWeight(mm) * (0.4 + 0.6 * prob);
```

雨が降る（0.1mm 以上）なら「上限 ×（0.4 ＋ 0.6 × 確率）」。確率100%なら上限そのまま、確率が低くても上限の4割は見込む。

**30行目**

```js
    return 0.05 * prob; // 降る可能性があるだけでも少し上振れ（傘を持たない人の利用）
```

降らない予報でも「確率 × 5%」だけ上振れさせる（傘を持たずに出た人の利用を想定）。

**31行目**

```js
  }
```

関数の終わり。

**33行目**

```js
  function predictWard(ward, day, scenarioMm) {
```

predictWard(ward, day, scenarioMm)：1つの区・1日分の予測をする中心の関数。scenarioMm はシミュレーションの雨量（0 なら予報どおり）。

**34行目**

```js
    const hours = day.hours.map(x => {
```

その日の24時間それぞれを加工した、新しい配列 hours を作る。

**35行目**

```js
      const mm = Math.max(x.mm, scenarioMm);
```

雨量は「予報」と「シミュレーション雨量」の大きいほうを採用する。

**36行目**

```js
      const prob = scenarioMm > 0 ? Math.max(x.prob ?? 0, 80) : x.prob;
```

シミュレーション中は降水確率を最低80%にする。そうでなければ予報の確率のまま。

**37行目**

```js
      return { ...x, mm, prob, uplift: hourlyUplift(mm, prob) };
```

...x はスプレッド構文で、元の1時間分の項目を全部コピーしたうえで、mm と prob を上書きし、uplift（上振れ率）を追加する。

**38行目**

```js
    });
```

map の閉じ。

**40行目**

```js
    let wSum = 0, uSum = 0;
```

加重平均を計算するための合計用の変数。let は後から値を変えられる変数。

**41行目**

```js
    hours.forEach(x => { const w = hourWeight(x.h); wSum += w; uSum += w * x.uplift; });
```

24時間それぞれで、重み w を wSum に足し、「重み × 上振れ率」を uSum に足す。

**42行目**

```js
    const avgUplift = wSum ? uSum / wSum : 0;
```

加重平均 = uSum ÷ wSum。wSum が 0 なら 0（0で割るエラーを防ぐ）。

**43行目**

```js
    // 1日平均だけだと「朝だけ大雨」が薄まるため、最も増える時間帯（深夜除く）も加味する
```

コメント。1日平均だけだと「朝だけ大雨」が薄まってしまうので、ピーク時間帯も加味するという説明。

**44行目**

```js
    const peakRaw = Math.max(0, ...TIME_BANDS.filter(b => b.key !== 'night').map(b => {
```

深夜以外の時間帯ごとに平均上振れ率を計算し、Math.max でいちばん大きい値を取る。... で配列をばらして Math.max に渡している。先頭の 0 は「最低でも0」にするため。

**45行目**

```js
      const hs = hours.filter(x => x.h >= b.from && x.h < b.to);
```

その時間帯に含まれる時間だけを filter で取り出す。

**46行目**

```js
      return hs.length ? hs.reduce((s, x) => s + x.uplift, 0) / hs.length : 0;
```

その時間帯の上振れ率の平均。reduce で合計して個数で割る。

**47行目**

```js
    }));
```

閉じ。

**48行目**

```js
    const rainUplift = 0.6 * avgUplift + 0.4 * peakRaw;
```

雨による上振れ率 = 1日の加重平均 × 0.6 ＋ ピーク時間帯 × 0.4。

**50行目**

```js
    // 気温・風による上乗せ
```

コメント。気温・風による上乗せ。

**51行目**

```js
    let extra = 0;
```

上乗せ分の変数。

**52行目**

```js
    const reasons = [];
```

増加の要因（「冷え込み」など）を入れる配列。ランキング表の「要因」列に出る。

**53行目**

```js
    if (day.tMin != null && day.tMin <= 3)  { extra += 0.05; reasons.push('冷え込み'); }
```

最低気温が3℃以下なら +5% して「冷え込み」を記録。!= null は「値があるときだけ」調べるため。{ } の中に2つの処理をまとめて書いている。

**54行目**

```js
    if (day.tMax != null && day.tMax >= 30) { extra += 0.05; reasons.push('猛暑'); }
```

最高気温が30℃以上なら +5%「猛暑」。

**55行目**

```js
    if (day.windMax != null && day.windMax >= 10) { extra += 0.05; reasons.push('強風'); }
```

最大風速が10m/s以上なら +5%「強風」。

**57行目**

```js
    const uplift = Math.min((rainUplift + extra) * ward.sens, 0.8);
```

（雨 ＋ 上乗せ）× 区の感応度 で増加率を決める。Math.min(…, 0.8) で上限を80%に抑える。

**58行目**

```js
    const increase = ward.base * uplift;
```

増加量 = 平常時の配車指数 × 増加率。ランキングはこの値で並べる。

**60行目**

```js
    // 時間帯ごとの上振れ（どの時間帯に増えるか）
```

コメント。時間帯ごとの上振れ。

**61行目**

```js
    const bands = TIME_BANDS.map(b => {
```

時間帯（朝・日中・夕・夜・深夜）ごとの結果の配列を作る。

**62行目**

```js
      const hs = hours.filter(x => x.h >= b.from && x.h < b.to);
```

その時間帯に含まれる時間だけ取り出す。

**63行目**

```js
      const u = hs.length ? hs.reduce((s, x) => s + x.uplift, 0) / hs.length : 0;
```

その時間帯の上振れ率の平均（時間がなければ 0）。

**64行目**

```js
      const mm = hs.reduce((s, x) => s + x.mm, 0);
```

その時間帯の雨量の合計。

**65行目**

```js
      return { ...b, uplift: u * ward.sens, mm };
```

元の時間帯の情報 ＋ 上振れ率（感応度込み）＋ 雨量 をまとめる。

**66行目**

```js
    });
```

map の閉じ。

**67行目**

```js
    const peak = bands.filter(b => b.key !== 'night').sort((a, b) => b.uplift * b.weight - a.uplift * a.weight)[0];
```

深夜を除き、「上振れ率 × 重み」の大きい順に sort で並べ、先頭 [0] をピーク時間帯とする。sort((a, b) => b − a) の形は大きい順（降順）。

**69行目**

```js
    const rainMm = hours.reduce((s, x) => s + x.mm, 0);
```

その日の雨量の合計。

**70行目**

```js
    if (rainMm >= 0.1) reasons.unshift(`雨 ${rainMm.toFixed(1)}mm`);
```

雨が降るなら、要因の先頭（unshift）に「雨 ○mm」を入れる。

**72行目**

```js
    return {
```

予測結果をオブジェクトにまとめて返す。

**73行目**

```js
      ward, uplift, increase,
```

区のデータ、増加率、増加量（「uplift: uplift」などの省略形）。

**74行目**

```js
      predicted: ward.base * (1 + uplift),
```

予測の配車指数 = 平常時 ×（1 ＋ 増加率）。

**75行目**

```js
      level: levelOf(uplift),
```

増加率から「平常／やや増／増加／大幅増」を判定する。

**76行目**

```js
      peak: peak && peak.uplift > 0.02 ? peak : null,
```

ピーク時間帯の上振れが2%を超えていればその時間帯、そうでなければ null（表では「—」表示）。&& は「両方とも真なら」。

**77行目**

```js
      bands, hours, rainMm, reasons,
```

時間帯別・時間別のデータ、雨量合計、要因。

**78行目**

```js
    };
```

return のオブジェクトの閉じ。

**79行目**

```js
  }
```

predictWard の終わり。

**81行目**

```js
  function levelOf(u) {
```

levelOf(u)：増加率 u を4段階に分ける関数。key は CSS のクラス名（色）、label は画面の文字。

**82〜85行目**

```js
    if (u < 0.05) return { key: 'l0', label: '平常' };
    if (u < 0.15) return { key: 'l1', label: 'やや増' };
    if (u < 0.30) return { key: 'l2', label: '増加' };
    return { key: 'l3', label: '大幅増' };
```

5%未満=平常、15%未満=やや増、30%未満=増加、それ以上=大幅増。

**86行目**

```js
  }
```

関数の終わり。

**88行目**

```js
  function predictAll(wards, forecasts, dayIndex, scenarioMm) {
```

predictAll：23区まとめて予測し、順位を付ける関数。app.js から呼ばれる。

**89行目**

```js
    return wards
```

wards（23区の配列）に対して、次の3つの処理を順につなげて行う（メソッドチェーン）。

**90行目**

```js
      .map((w, i) => predictWard(w, forecasts[i].days[dayIndex], scenarioMm))
```

map で各区を予測する。forecasts[i].days[dayIndex] は「i番目の区の、指定した日の予報」。

**91行目**

```js
      .sort((a, b) => b.increase - a.increase)
```

増加量の大きい順に並べ替える。

**92行目**

```js
      .map((r, i) => ({ ...r, rank: i + 1 }));
```

並んだ順に rank（1, 2, 3…）を付け足す。

**93行目**

```js
  }
```

関数の終わり。

**95行目**

```js
  return { predictAll, levelOf };
```

外から使う2つの関数だけを公開する。

**96行目**

```js
})();
```

即時実行関数の終わり。


#### js/app.js（画面の表示と操作・168行）

**1〜3行目**

```js
/**
 * 画面の制御
 */
```

ファイルの説明コメント。

**4行目**

```js
(() => {
```

(() => { … })(); の即時実行関数の始まり。こちらは何も返さない。画面制御用の変数や関数を外に漏らさないよう包むためだけに使っている。

**5行目**

```js
  const state = { forecasts: null, isDemo: false, dayIndex: 1, scenario: 'none', selected: null, results: [] };
```

state：アプリの「今の状態」を1か所にまとめたオブジェクト。forecasts=予報データ、isDemo=デモ表示中か、dayIndex=何日後か（1=明日）、scenario=雨シミュレーション、selected=選択中の区、results=予測結果。画面はこの state をもとに毎回描き直す。

**6行目**

```js
  const $ = sel => document.querySelector(sel);
```

$ という短い名前の関数を作る。'#map' のような CSS の書き方で要素を1つ探す document.querySelector を短く書くため。

**8行目**

```js
  async function init() {
```

init：アプリの起動処理。

**9行目**

```js
    bindEvents();
```

ボタンやプルダウンに、操作されたときの処理を登録する。

**10行目**

```js
    await load();
```

天気データを読み込む。await で終わるまで待つ。

**11行目**

```js
  }
```

init の終わり。

**13行目**

```js
  async function load() {
```

load：予報を取得して画面を描く関数。再取得ボタンからも呼ばれる。

**14行目**

```js
    setStatus('天気予報を取得しています…', 'info');
```

「取得しています…」と表示する。

**15行目**

```js
    try {
```

try：エラーが起きるかもしれない処理を囲む。

**16行目**

```js
      state.forecasts = await WeatherAPI.fetchForecast(WARDS);
```

天気APIから23区ぶんの予報を取得し、state に保存。

**17行目**

```js
      state.isDemo = false;
```

本物のデータなのでデモではない。

**18行目**

```js
      setStatus(`Open-Meteo から23区の予報を取得しました（${new Date().toLocaleString('ja-JP')}）`, 'ok');
```

成功メッセージ。toLocaleString('ja-JP') で日時を日本式の表記にする。

**19行目**

```js
    } catch (e) {
```

catch (e)：try の中でエラー（通信失敗や throw）が起きたらここに来る。e にエラーの内容が入る。

**20行目**

```js
      console.warn(e);
```

ブラウザの開発者ツールのコンソールに警告を出す（画面には出ない。原因調査用）。

**21行目**

```js
      state.forecasts = WeatherAPI.demoForecast(WARDS);
```

デモデータに切り替える。

**22行目**

```js
      state.isDemo = true;
```

デモ表示中の印。

**23行目**

```js
      setStatus('天気APIに接続できなかったため、デモデータで表示しています。ネット接続を確認して「再取得」を押してください。', 'warn');
```

「デモデータで表示しています」と黄色で表示。

**24行目**

```js
    }
```

try / catch の終わり。

**25行目**

```js
    render();
```

成功しても失敗しても、最後に画面を描く。

**26行目**

```js
  }
```

load の終わり。

**28行目**

```js
  function bindEvents() {
```

bindEvents：操作に反応する処理（イベント）を登録する関数。

**29行目**

```js
    document.querySelectorAll('[data-day]').forEach(btn => btn.addEventListener('click', () => {
```

data-day 属性を持つボタン3つを querySelectorAll で全部取り、それぞれにクリックされたときの処理を addEventListener で登録する。

**30行目**

```js
      state.dayIndex = Number(btn.dataset.day);
```

押されたボタンの data-day を数値にして state に保存する。HTML の data-day は JS では dataset.day で読める。

**31行目**

```js
      document.querySelectorAll('[data-day]').forEach(b => b.classList.toggle('active', b === btn));
```

3つのボタンのうち、押されたボタンにだけ active クラスを付け、ほかは外す。classList.toggle(名前, 条件) は条件が真なら付け、偽なら外す。

**32行目**

```js
      render();
```

画面を描き直す。

**33行目**

```js
    }));
```

登録処理の閉じ。

**34行目**

```js
    const sel = $('#scenario');
```

雨シミュレーションのプルダウンを取得。

**35行目**

```js
    Object.entries(RAIN_SCENARIOS).forEach(([k, v]) => sel.add(new Option(v.label, k)));
```

Object.entries で RAIN_SCENARIOS の [キー, 値] の組を順に取り出し、new Option(表示名, 値) で選択肢を追加する。

**36行目**

```js
    sel.addEventListener('change', () => { state.scenario = sel.value; render(); });
```

選択が変わったら（change）、state.scenario を更新して描き直す。

**37行目**

```js
    $('#reload').addEventListener('click', load);
```

再取得ボタンがクリックされたら load を実行する。関数名だけを渡すのがポイント（load() と書くとその場で実行されてしまう）。

**38行目**

```js
  }
```

bindEvents の終わり。

**40行目**

```js
  function render() {
```

render：画面全体を描く関数。

**41行目**

```js
    if (!state.forecasts) return;
```

予報データがまだなければ何もしないで終わる。! は「否定」。

**42行目**

```js
    const mm = RAIN_SCENARIOS[state.scenario].mm;
```

選択中のシミュレーションの雨量（予報どおりなら 0）。

**43行目**

```js
    state.results = Predictor.predictAll(WARDS, state.forecasts, state.dayIndex, mm);
```

predict.js で23区の予測を計算し、state に保存。

**44行目**

```js
    if (!state.selected) state.selected = state.results[0].ward.id;
```

まだ区が選ばれていなければ、1位の区を選択状態にする。

**45〜49行目**

```js
    renderSummary();
    renderMap();
    renderRanking();
    renderTimeline();
    renderDetail();
```

サマリー・マップ・ランキング・時間帯グラフ・詳細を順に描く。

**50行目**

```js
  }
```

render の終わり。

**52行目**

```js
  /* ---------- サマリー ---------- */
```

区切りのコメント。

**53行目**

```js
  function renderSummary() {
```

renderSummary：画面上部のサマリー（天気・全体の増加率・増える区の数）を描く。

**54行目**

```js
    const days = state.forecasts.map(f => f.days[state.dayIndex]);
```

23区それぞれの「選択した日」のデータを配列にする。

**55行目**

```js
    const avg = k => days.reduce((s, d) => s + (d[k] ?? 0), 0) / days.length;
```

avg：項目名 k を渡すと、23区の平均を返す小さな関数。

**56行目**

```js
    const rain = avg('rainSum'), prob = Math.max(...days.map(d => d.probMax ?? 0));
```

平均降水量と、23区で最大の降水確率。カンマ区切りで2つの定数を一度に作っている。... は配列をばらして Math.max に渡す書き方。

**57行目**

```js
    const chiyoda = days[WARDS.findIndex(w => w.id === 'chiyoda')];
```

代表地点として千代田区のデータを取り出す。findIndex で WARDS の中の位置を探す。

**58行目**

```js
    const wx = WeatherAPI.codeLabel(chiyoda.code);
```

その天気コードを絵文字と言葉に変換。

**59行目**

```js
    const totalBase = state.results.reduce((s, r) => s + r.ward.base, 0);
```

23区の平常時指数の合計。

**60行目**

```js
    const totalPred = state.results.reduce((s, r) => s + r.predicted, 0);
```

23区の予測指数の合計。

**61行目**

```js
    const totalUp = totalPred / totalBase - 1;
```

全体の増加率 = 予測 ÷ 平常 − 1。

**62行目**

```js
    const hot = state.results.filter(r => r.level.key === 'l2' || r.level.key === 'l3').length;
```

「増加」か「大幅増」の区の数。|| は「または」、.length は配列の個数。

**63行目**

```js
    const date = new Date(chiyoda.date + 'T00:00:00');
```

日付の文字列から Date を作る。'T00:00:00' を付けると日本時間として扱われる（日付だけだと世界標準時になりずれることがある）。

**64行目**

```js
    const dateLabel = date.toLocaleDateString('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' });
```

「12月7日(月)」の形式の文字に変換。

**65行目**

```js
    const sim = state.scenario !== 'none' ? `<span class="badge sim">シミュレーション：${RAIN_SCENARIOS[state.scenario].label}</span>` : '';
```

シミュレーション中なら紫のバッジの HTML、そうでなければ空の文字。

**66行目**

```js
    const demo = state.isDemo ? '<span class="badge demo">デモデータ</span>' : '';
```

デモデータなら黄色のバッジ。

**68行目**

```js
    $('#summary').innerHTML = `
```

#summary の中身（innerHTML）を、ここで組み立てた HTML に置き換える。` から ` までが1つの長い文字列（テンプレート文字列）。

**69行目**

```js
      <div class="card wx">
```

天気カードの開始。

**70行目**

```js
        <div class="wx-icon">${wx.icon}</div>
```

天気の絵文字。${ } の中に変数を書くと値が埋め込まれる。

**71行目**

```js
        <div>
```

右側の文字の箱。

**72行目**

```js
          <div class="muted">${dateLabel}の東京23区 ${demo}${sim}</div>
```

日付と、必要ならバッジ。

**73行目**

```js
          <div class="wx-main">${wx.text}　${fmt(chiyoda.tMax, 0)}° / ${fmt(chiyoda.tMin, 0)}°</div>
```

天気と最高／最低気温。fmt で小数0桁に。

**74行目**

```js
          <div class="muted">降水確率 最大 ${prob}%　平均降水量 ${rain.toFixed(1)}mm　最大風速 ${fmt(avg('windMax'), 1)}m/s</div>
```

最大降水確率・平均降水量・平均の最大風速。

**75〜76行目**

```js
        </div>
      </div>
```

箱の閉じ。

**77行目**

```js
      <div class="card kpi"><div class="muted">23区全体の配車見込み</div><div class="kpi-num ${totalUp >= 0.05 ? 'up' : ''}">${totalUp >= 0 ? '+' : ''}${(totalUp * 100).toFixed(1)}%</div><div class="muted">平常時比</div></div>
```

全体の増加率のカード。5%以上なら up クラスで濃い色にし、プラスなら「+」を付け、×100 してパーセント表示。

**78行目**

```js
      <div class="card kpi"><div class="muted">配車が増える区（増加以上）</div><div class="kpi-num">${hot}<small> / 23区</small></div><div class="muted">1位：${state.results[0].ward.name}</div></div>
```

増える区の数と、1位の区。

**79行目**

```js
    `;
```

テンプレート文字列の終わり。

**80行目**

```js
  }
```

renderSummary の終わり。

**82行目**

```js
  /* ---------- タイルマップ ---------- */
```

区切りのコメント。

**83行目**

```js
  function renderMap() {
```

renderMap：23区のタイルマップを描く。

**84行目**

```js
    const maxInc = Math.max(...state.results.map(r => r.increase), 1);
```

増加量の最大値（色の濃さの基準）。最低 1 にして0で割るのを防ぐ。

**85行目**

```js
    $('#map').innerHTML = state.results.map(r => {
```

予測結果1件ごとにタイルの HTML を作り、まとめてマップに入れる。

**86行目**

```js
      const w = r.ward;
```

区のデータを短い名前 w にしておく。

**87行目**

```js
      const day = state.forecasts[WARDS.indexOf(w)].days[state.dayIndex];
```

その区の予報を取り出す。results は順位順に並び替わっているので、WARDS.indexOf(w) で元の並び順の番号を探している。

**88行目**

```js
      const wx = WeatherAPI.codeLabel(day.code);
```

天気の絵文字。

**89行目**

```js
      const t = r.increase / maxInc;
```

最大を1とした相対値。--heat という CSS 変数に入れているが、今の CSS では使っていない（色はレベルで決めている）。

**90行目**

```js
      return `
```

タイルの HTML を返す。

**91行目**

```js
        <button class="tile ${r.level.key} ${state.selected === w.id ? 'selected' : ''}"
```

button 要素。class にレベル（l0〜l3）と、選択中なら selected を付ける。

**92行目**

```js
          style="grid-column:${w.col + 1};grid-row:${w.row + 1};--heat:${t.toFixed(2)}" data-id="${w.id}"
```

style で CSS Grid 上の位置を指定。col/row は 0 始まり、Grid は 1 始まりなので +1。data-id に区の id を入れておき、クリック時に使う。

**93行目**

```js
          title="${w.name}：${r.level.label}（+${(r.uplift * 100).toFixed(0)}%）">
```

title：マウスを乗せると出る説明。

**94行目**

```js
          <span class="tile-rank">${r.rank}</span>
```

順位。

**95行目**

```js
          <span class="tile-name">${w.name.replace('区', '')}</span>
```

区名から「区」を取って短くする。

**96行目**

```js
          <span class="tile-up">+${(r.uplift * 100).toFixed(0)}%</span>
```

増加率（%）。toFixed(0) で整数に。

**97行目**

```js
          <span class="tile-wx">${wx.icon}</span>
```

天気の絵文字。

**98行目**

```js
        </button>`;
```

button の終わり。

**99行目**

```js
    }).join('');
```

join('') で23個の HTML をつなげて1つの文字列にする。

**100行目**

```js
    $('#map').querySelectorAll('.tile').forEach(el => el.addEventListener('click', () => select(el.dataset.id)));
```

作ったタイル全部に、クリックされたらその区を選ぶ（select）処理を登録。

**101行目**

```js
  }
```

renderMap の終わり。

**103行目**

```js
  /* ---------- ランキング ---------- */
```

区切りのコメント。

**104行目**

```js
  function renderRanking() {
```

renderRanking：ランキング表を描く。

**105行目**

```js
    const maxInc = Math.max(...state.results.map(r => r.increase), 1);
```

増加量の最大値（棒グラフの長さの基準）。

**106行目**

```js
    $('#ranking tbody').innerHTML = state.results.map(r => `
```

表の tbody の中身を23行分の HTML で置き換える。

**107行目**

```js
      <tr class="${state.selected === r.ward.id ? 'selected' : ''}" data-id="${r.ward.id}">
```

tr（1行）。選択中の区ならオレンジの背景。data-id に区の id。

**108行目**

```js
        <td class="num">${r.rank}</td>
```

順位のセル。

**109行目**

```js
        <td><b>${r.ward.name}</b><div class="muted small">${r.ward.type}</div></td>
```

区名（太字）と区の特徴。

**110行目**

```js
        <td><span class="pill ${r.level.key}">${r.level.label}</span></td>
```

レベル（平常〜大幅増）の丸いラベル。

**111行目**

```js
        <td class="num">+${(r.uplift * 100).toFixed(0)}%</td>
```

増加率。

**112行目**

```js
        <td class="bar-cell"><div class="bar"><span style="width:${(r.increase / maxInc * 100).toFixed(1)}%"></span></div><span class="small">+${r.increase.toFixed(1)}</span></td>
```

棒グラフ：最大を100%とした幅の span と、その横に増加量の数値。

**113行目**

```js
        <td>${r.peak ? r.peak.label : '—'}</td>
```

ピーク時間帯。なければ「—」。

**114行目**

```js
        <td class="small">${r.reasons.join('・') || '—'}</td>
```

要因を「・」でつなぐ。何もなければ空文字になり、空文字は偽として扱われるので || の右の「—」が出る。

**115行目**

```js
      </tr>`).join('');
```

行の終わりと join。

**116行目**

```js
    $('#ranking tbody').querySelectorAll('tr').forEach(el => el.addEventListener('click', () => select(el.dataset.id)));
```

各行に、クリックされたらその区を選ぶ処理を登録。

**117行目**

```js
  }
```

renderRanking の終わり。

**119行目**

```js
  /* ---------- 時間帯別（23区合計） ---------- */
```

区切りのコメント。

**120行目**

```js
  function renderTimeline() {
```

renderTimeline：時間帯別（23区合計）の棒グラフを描く。

**121行目**

```js
    const hourly = Array.from({ length: 24 }, (_, h) => {
```

0〜23時の24個の要素を作る。

**122行目**

```js
      let inc = 0, mm = 0;
```

その時間の増加量の合計と雨量の合計。

**123行目**

```js
      state.results.forEach(r => {
```

23区それぞれについて、

**124行目**

```js
        const x = r.hours.find(o => o.h === h);
```

その区の、その時刻のデータを find で探す。

**125行目**

```js
        if (x) { inc += r.ward.base * x.uplift * r.ward.sens; mm += x.mm; }
```

見つかれば「平常時指数 × 上振れ率 × 感応度」を増加量に足し、雨量も足す。

**126行目**

```js
      });
```

forEach の閉じ。

**127行目**

```js
      return { h, inc, mm: mm / state.results.length };
```

時刻・増加量の合計・平均雨量を返す。

**128行目**

```js
    });
```

24時間分の作成の終わり。

**129行目**

```js
    const max = Math.max(...hourly.map(x => x.inc), 1);
```

増加量の最大値（棒の高さの基準）。

**130行目**

```js
    $('#timeline').innerHTML = hourly.map(x => `
```

24本の棒の HTML をグラフ欄に入れる。

**131行目**

```js
      <div class="tl-col" title="${x.h}時：降水 ${x.mm.toFixed(1)}mm / 増加指数 +${x.inc.toFixed(1)}">
```

1本分の箱。title に詳細（マウスを乗せると出る）。

**132行目**

```js
        <div class="tl-bar" style="height:${(x.inc / max * 100).toFixed(1)}%"></div>
```

棒そのもの。高さを最大値に対する%で指定。

**133行目**

```js
        <div class="tl-rain">${x.mm >= 0.1 ? '💧' : ''}</div>
```

雨が0.1mm以上なら 💧 を表示。

**134行目**

```js
        <div class="tl-h">${x.h}</div>
```

時刻のラベル。

**135行目**

```js
      </div>`).join('');
```

箱の終わりと join。

**136行目**

```js
  }
```

renderTimeline の終わり。

**138行目**

```js
  /* ---------- 区の詳細 ---------- */
```

区切りのコメント。

**139行目**

```js
  function renderDetail() {
```

renderDetail：選んだ区の詳細を描く。

**140行目**

```js
    const r = state.results.find(o => o.ward.id === state.selected);
```

選択中の区の予測結果を探す。

**141行目**

```js
    if (!r) return;
```

見つからなければ何もせず終わる。

**142行目**

```js
    const day = state.forecasts[WARDS.indexOf(r.ward)].days[state.dayIndex];
```

その区の予報（最高・最低気温の表示用）。

**143行目**

```js
    const maxMm = Math.max(...r.hours.map(x => x.mm), 5);
```

雨量の棒の高さの基準。最低5mmにして、小雨のときに棒が大げさにならないようにする。

**144行目**

```js
    $('#detail').innerHTML = `
```

#detail に HTML を書き込む。

**145行目**

```js
      <h3>${r.ward.name} <span class="pill ${r.level.key}">${r.level.label}</span></h3>
```

区名とレベルのラベル。

**146行目**

```js
      <p class="muted">${r.ward.type}　｜　平常時指数 ${r.ward.base} → 予測 ${r.predicted.toFixed(1)}（+${(r.uplift * 100).toFixed(0)}%）　｜　雨への感応度 ×${r.ward.sens}</p>
```

区の特徴、平常時指数 → 予測指数（増加率）、雨への感応度。

**147行目**

```js
      <div class="bands">
```

時間帯カードを並べる箱。

**148行目**

```js
        ${r.bands.map(b => `<div class="band"><div class="muted small">${b.label}</div><div class="band-up">+${(b.uplift * 100).toFixed(0)}%</div><div class="small">雨 ${b.mm.toFixed(1)}mm</div></div>`).join('')}
```

5つの時間帯それぞれのカード（時間帯名・上振れ率・雨量）。テンプレート文字列の中にさらにテンプレート文字列を入れている。

**149行目**

```js
      </div>
```

箱の終わり。

**150行目**

```js
      <div class="hourly">
```

24時間の雨量グラフの箱。

**151行目**

```js
        ${r.hours.map(x => `
```

24時間それぞれについて、

**152行目**

```js
          <div class="hr" title="${x.h}時 ${x.mm.toFixed(1)}mm 降水確率${x.prob ?? '-'}% 気温${fmt(x.temp, 1)}°">
```

1時間分の箱。title に雨量・降水確率・気温。確率がなければ ?? で '-'。

**153行目**

```js
            <div class="hr-rain" style="height:${(x.mm / maxMm * 100).toFixed(1)}%"></div>
```

雨量の棒。

**154行目**

```js
            <div class="hr-prob">${x.prob ?? ''}</div>
```

降水確率の数字。

**155行目**

```js
            <div class="hr-h">${x.h}</div>
```

時刻。

**156行目**

```js
          </div>`).join('')}
```

箱の終わりと join。

**157行目**

```js
      </div>
```

グラフの箱の終わり。

**158行目**

```js
      <p class="muted small">棒：1時間ごとの降水量（mm）　数字：降水確率（%）　最高 ${fmt(day.tMax, 1)}° / 最低 ${fmt(day.tMin, 1)}°</p>
```

グラフの見方と、最高／最低気温。

**159行目**

```js
    `;
```

テンプレート文字列の終わり。

**160行目**

```js
  }
```

renderDetail の終わり。

**162行目**

```js
  function select(id) { state.selected = id; renderMap(); renderRanking(); renderDetail(); }
```

select(id)：区を選ぶ関数。state を変え、関係する3か所だけ描き直す（予測の再計算は要らないので軽い）。

**164行目**

```js
  function setStatus(msg, kind) { const el = $('#status'); el.textContent = msg; el.className = `status ${kind}`; }
```

setStatus：メッセージ欄に文字を入れ、class で色（info=青、ok=緑、warn=黄）を変える。textContent は文字を HTML として解釈しないので安全。

**165行目**

```js
  function fmt(v, d) { return v == null ? '-' : Number(v).toFixed(d); }
```

fmt：数値を小数 d 桁の文字にする。値がない（null か undefined）なら '-'。== null はこの2つをまとめて判定できる書き方。

**167行目**

```js
  document.addEventListener('DOMContentLoaded', init);
```

HTML の読み込みが終わったら（DOMContentLoaded）init を実行する。ここがアプリのスタート地点。

**168行目**

```js
})();
```

即時実行関数の終わりと実行。
