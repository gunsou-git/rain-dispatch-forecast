/**
 * 天気API（Open-Meteo）から23区ぶんの予報を取得する
 * APIキー不要・無料。https://open-meteo.com/
 */
const WeatherAPI = (() => {
  const ENDPOINT = 'https://api.open-meteo.com/v1/forecast';

  async function fetchForecast(wards) {
    const params = new URLSearchParams({
      latitude: wards.map(w => w.lat).join(','),
      longitude: wards.map(w => w.lon).join(','),
      hourly: 'precipitation,precipitation_probability,temperature_2m,weather_code,wind_speed_10m',
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max',
      timezone: 'Asia/Tokyo',
      forecast_days: '3',
      wind_speed_unit: 'ms',
    });
    const res = await fetch(`${ENDPOINT}?${params}`);
    if (!res.ok) throw new Error(`天気APIエラー: HTTP ${res.status}`);
    const json = await res.json();
    const list = Array.isArray(json) ? json : [json];
    return wards.map((w, i) => normalize(list[i]));
  }

  /** APIのレスポンスを日別の扱いやすい形に整える */
  function normalize(r) {
    const days = r.daily.time.map((date, d) => {
      const hours = [];
      r.hourly.time.forEach((t, i) => {
        if (t.startsWith(date)) {
          hours.push({
            h: Number(t.slice(11, 13)),
            mm: r.hourly.precipitation[i] ?? 0,
            prob: r.hourly.precipitation_probability[i] ?? null,
            temp: r.hourly.temperature_2m[i],
            code: r.hourly.weather_code[i],
            wind: r.hourly.wind_speed_10m[i],
          });
        }
      });
      return {
        date,
        code: r.daily.weather_code[d],
        tMax: r.daily.temperature_2m_max[d],
        tMin: r.daily.temperature_2m_min[d],
        rainSum: r.daily.precipitation_sum[d],
        probMax: r.daily.precipitation_probability_max[d],
        windMax: r.daily.wind_speed_10m_max[d],
        hours,
      };
    });
    return { days };
  }

  /** API に接続できないとき用のデモデータ（西から雨雲が近づく想定） */
  function demoForecast(wards) {
    const today = new Date();
    return wards.map(w => {
      const days = [0, 1, 2].map(d => {
        const dt = new Date(today.getTime() + d * 86400000);
        const date = dt.toISOString().slice(0, 10);
        const westness = (139.87 - w.lon) / 0.25; // 西ほど1に近い
        const hours = Array.from({ length: 24 }, (_, h) => {
          const rainy = d === 1 && h >= 15 + Math.round((1 - westness) * 3) && h <= 23;
          const mm = rainy ? +(2 + westness * 4 + Math.sin(h) ).toFixed(1) : 0;
          return { h, mm: Math.max(mm, 0), prob: rainy ? 80 : 10, temp: 8 + Math.sin((h - 6) / 24 * Math.PI) * 6, code: rainy ? 63 : 2, wind: 4 };
        });
        return {
          date, code: d === 1 ? 63 : 2, tMax: 14, tMin: 4,
          rainSum: +hours.reduce((s, x) => s + x.mm, 0).toFixed(1),
          probMax: d === 1 ? 80 : 10, windMax: 6, hours,
        };
      });
      return { days };
    });
  }

  /** WMO天気コード → 日本語ラベル */
  function codeLabel(code) {
    if (code === 0) return { icon: '☀️', text: '快晴' };
    if (code <= 2) return { icon: '🌤️', text: '晴れ' };
    if (code === 3) return { icon: '☁️', text: 'くもり' };
    if (code <= 48) return { icon: '🌫️', text: '霧' };
    if (code <= 57) return { icon: '🌦️', text: '霧雨' };
    if (code <= 65) return { icon: '🌧️', text: '雨' };
    if (code <= 67) return { icon: '🌧️', text: '冷たい雨' };
    if (code <= 77) return { icon: '🌨️', text: '雪' };
    if (code <= 82) return { icon: '🌧️', text: 'にわか雨' };
    if (code <= 86) return { icon: '🌨️', text: 'にわか雪' };
    return { icon: '⛈️', text: '雷雨' };
  }

  return { fetchForecast, demoForecast, codeLabel };
})();
