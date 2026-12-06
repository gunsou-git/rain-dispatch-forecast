/**
 * 配車増加の予測ロジック
 * ------------------------------------------------------------
 * 1. 1時間ごとの降水量・降水確率から「雨による需要の上振れ率」を出す
 * 2. 時間帯の重み（通勤・帰宅時間は大きく）で1日分を加重平均
 * 3. 気温（寒い・暑い）、強風で少し上乗せ
 * 4. 区ごとの雨への感応度を掛ける
 * 5. 増加量 = 平常時の配車指数 × 上振れ率  → これでランキング
 */
const Predictor = (() => {

  /** 降水量(mm/h)ごとの上振れ率の上限 */
  function rainWeight(mm) {
    if (mm < 0.1) return 0;
    if (mm < 1)   return 0.10; // 小雨
    if (mm < 3)   return 0.20; // 弱い雨
    if (mm < 10)  return 0.35; // 本降り
    return 0.50;               // 強い雨
  }

  function hourWeight(h) {
    const band = TIME_BANDS.find(b => h >= b.from && h < b.to);
    return band ? band.weight : 1;
  }

  /** 1時間あたりの上振れ率 */
  function hourlyUplift(mm, probPct) {
    const prob = (probPct ?? (mm > 0 ? 60 : 0)) / 100;
    if (mm >= 0.1) return rainWeight(mm) * (0.4 + 0.6 * prob);
    return 0.05 * prob; // 降る可能性があるだけでも少し上振れ（傘を持たない人の利用）
  }

  function predictWard(ward, day, scenarioMm) {
    const hours = day.hours.map(x => {
      const mm = Math.max(x.mm, scenarioMm);
      const prob = scenarioMm > 0 ? Math.max(x.prob ?? 0, 80) : x.prob;
      return { ...x, mm, prob, uplift: hourlyUplift(mm, prob) };
    });

    let wSum = 0, uSum = 0;
    hours.forEach(x => { const w = hourWeight(x.h); wSum += w; uSum += w * x.uplift; });
    const avgUplift = wSum ? uSum / wSum : 0;
    // 1日平均だけだと「朝だけ大雨」が薄まるため、最も増える時間帯（深夜除く）も加味する
    const peakRaw = Math.max(0, ...TIME_BANDS.filter(b => b.key !== 'night').map(b => {
      const hs = hours.filter(x => x.h >= b.from && x.h < b.to);
      return hs.length ? hs.reduce((s, x) => s + x.uplift, 0) / hs.length : 0;
    }));
    const rainUplift = 0.6 * avgUplift + 0.4 * peakRaw;

    // 気温・風による上乗せ
    let extra = 0;
    const reasons = [];
    if (day.tMin != null && day.tMin <= 3)  { extra += 0.05; reasons.push('冷え込み'); }
    if (day.tMax != null && day.tMax >= 30) { extra += 0.05; reasons.push('猛暑'); }
    if (day.windMax != null && day.windMax >= 10) { extra += 0.05; reasons.push('強風'); }

    const uplift = Math.min((rainUplift + extra) * ward.sens, 0.8);
    const increase = ward.base * uplift;

    // 時間帯ごとの上振れ（どの時間帯に増えるか）
    const bands = TIME_BANDS.map(b => {
      const hs = hours.filter(x => x.h >= b.from && x.h < b.to);
      const u = hs.length ? hs.reduce((s, x) => s + x.uplift, 0) / hs.length : 0;
      const mm = hs.reduce((s, x) => s + x.mm, 0);
      return { ...b, uplift: u * ward.sens, mm };
    });
    const peak = bands.filter(b => b.key !== 'night').sort((a, b) => b.uplift * b.weight - a.uplift * a.weight)[0];

    const rainMm = hours.reduce((s, x) => s + x.mm, 0);
    if (rainMm >= 0.1) reasons.unshift(`雨 ${rainMm.toFixed(1)}mm`);

    return {
      ward, uplift, increase,
      predicted: ward.base * (1 + uplift),
      level: levelOf(uplift),
      peak: peak && peak.uplift > 0.02 ? peak : null,
      bands, hours, rainMm, reasons,
    };
  }

  function levelOf(u) {
    if (u < 0.05) return { key: 'l0', label: '平常' };
    if (u < 0.15) return { key: 'l1', label: 'やや増' };
    if (u < 0.30) return { key: 'l2', label: '増加' };
    return { key: 'l3', label: '大幅増' };
  }

  function predictAll(wards, forecasts, dayIndex, scenarioMm) {
    return wards
      .map((w, i) => predictWard(w, forecasts[i].days[dayIndex], scenarioMm))
      .sort((a, b) => b.increase - a.increase)
      .map((r, i) => ({ ...r, rank: i + 1 }));
  }

  return { predictAll, levelOf };
})();
