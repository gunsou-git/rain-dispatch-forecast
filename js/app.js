/**
 * 画面の制御
 */
(() => {
  const state = { forecasts: null, isDemo: false, dayIndex: 1, scenario: 'none', selected: null, results: [] };
  const $ = sel => document.querySelector(sel);

  async function init() {
    bindEvents();
    await load();
  }

  async function load() {
    setStatus('天気予報を取得しています…', 'info');
    try {
      state.forecasts = await WeatherAPI.fetchForecast(WARDS);
      state.isDemo = false;
      setStatus(`Open-Meteo から23区の予報を取得しました（${new Date().toLocaleString('ja-JP')}）`, 'ok');
    } catch (e) {
      console.warn(e);
      state.forecasts = WeatherAPI.demoForecast(WARDS);
      state.isDemo = true;
      setStatus('天気APIに接続できなかったため、デモデータで表示しています。ネット接続を確認して「再取得」を押してください。', 'warn');
    }
    render();
  }

  function bindEvents() {
    document.querySelectorAll('[data-day]').forEach(btn => btn.addEventListener('click', () => {
      state.dayIndex = Number(btn.dataset.day);
      document.querySelectorAll('[data-day]').forEach(b => b.classList.toggle('active', b === btn));
      render();
    }));
    const sel = $('#scenario');
    Object.entries(RAIN_SCENARIOS).forEach(([k, v]) => sel.add(new Option(v.label, k)));
    sel.addEventListener('change', () => { state.scenario = sel.value; render(); });
    $('#reload').addEventListener('click', load);
  }

  function render() {
    if (!state.forecasts) return;
    const mm = RAIN_SCENARIOS[state.scenario].mm;
    state.results = Predictor.predictAll(WARDS, state.forecasts, state.dayIndex, mm);
    if (!state.selected) state.selected = state.results[0].ward.id;
    renderSummary();
    renderMap();
    renderRanking();
    renderTimeline();
    renderDetail();
  }

  /* ---------- サマリー ---------- */
  function renderSummary() {
    const days = state.forecasts.map(f => f.days[state.dayIndex]);
    const avg = k => days.reduce((s, d) => s + (d[k] ?? 0), 0) / days.length;
    const rain = avg('rainSum'), prob = Math.max(...days.map(d => d.probMax ?? 0));
    const chiyoda = days[WARDS.findIndex(w => w.id === 'chiyoda')];
    const wx = WeatherAPI.codeLabel(chiyoda.code);
    const totalBase = state.results.reduce((s, r) => s + r.ward.base, 0);
    const totalPred = state.results.reduce((s, r) => s + r.predicted, 0);
    const totalUp = totalPred / totalBase - 1;
    const hot = state.results.filter(r => r.level.key === 'l2' || r.level.key === 'l3').length;
    const date = new Date(chiyoda.date + 'T00:00:00');
    const dateLabel = date.toLocaleDateString('ja-JP', { month: 'long', day: 'numeric', weekday: 'short' });
    const sim = state.scenario !== 'none' ? `<span class="badge sim">シミュレーション：${RAIN_SCENARIOS[state.scenario].label}</span>` : '';
    const demo = state.isDemo ? '<span class="badge demo">デモデータ</span>' : '';

    $('#summary').innerHTML = `
      <div class="card wx">
        <div class="wx-icon">${wx.icon}</div>
        <div>
          <div class="muted">${dateLabel}の東京23区 ${demo}${sim}</div>
          <div class="wx-main">${wx.text}　${fmt(chiyoda.tMax, 0)}° / ${fmt(chiyoda.tMin, 0)}°</div>
          <div class="muted">降水確率 最大 ${prob}%　平均降水量 ${rain.toFixed(1)}mm　最大風速 ${fmt(avg('windMax'), 1)}m/s</div>
        </div>
      </div>
      <div class="card kpi"><div class="muted">23区全体の配車見込み</div><div class="kpi-num ${totalUp >= 0.05 ? 'up' : ''}">${totalUp >= 0 ? '+' : ''}${(totalUp * 100).toFixed(1)}%</div><div class="muted">平常時比</div></div>
      <div class="card kpi"><div class="muted">配車が増える区（増加以上）</div><div class="kpi-num">${hot}<small> / 23区</small></div><div class="muted">1位：${state.results[0].ward.name}</div></div>
    `;
  }

  /* ---------- タイルマップ ---------- */
  function renderMap() {
    const maxInc = Math.max(...state.results.map(r => r.increase), 1);
    $('#map').innerHTML = state.results.map(r => {
      const w = r.ward;
      const day = state.forecasts[WARDS.indexOf(w)].days[state.dayIndex];
      const wx = WeatherAPI.codeLabel(day.code);
      const t = r.increase / maxInc;
      return `
        <button class="tile ${r.level.key} ${state.selected === w.id ? 'selected' : ''}"
          style="grid-column:${w.col + 1};grid-row:${w.row + 1};--heat:${t.toFixed(2)}" data-id="${w.id}"
          title="${w.name}：${r.level.label}（+${(r.uplift * 100).toFixed(0)}%）">
          <span class="tile-rank">${r.rank}</span>
          <span class="tile-name">${w.name.replace('区', '')}</span>
          <span class="tile-up">+${(r.uplift * 100).toFixed(0)}%</span>
          <span class="tile-wx">${wx.icon}</span>
        </button>`;
    }).join('');
    $('#map').querySelectorAll('.tile').forEach(el => el.addEventListener('click', () => select(el.dataset.id)));
  }

  /* ---------- ランキング ---------- */
  function renderRanking() {
    const maxInc = Math.max(...state.results.map(r => r.increase), 1);
    $('#ranking tbody').innerHTML = state.results.map(r => `
      <tr class="${state.selected === r.ward.id ? 'selected' : ''}" data-id="${r.ward.id}">
        <td class="num">${r.rank}</td>
        <td><b>${r.ward.name}</b><div class="muted small">${r.ward.type}</div></td>
        <td><span class="pill ${r.level.key}">${r.level.label}</span></td>
        <td class="num">+${(r.uplift * 100).toFixed(0)}%</td>
        <td class="bar-cell"><div class="bar"><span style="width:${(r.increase / maxInc * 100).toFixed(1)}%"></span></div><span class="small">+${r.increase.toFixed(1)}</span></td>
        <td>${r.peak ? r.peak.label : '—'}</td>
        <td class="small">${r.reasons.join('・') || '—'}</td>
      </tr>`).join('');
    $('#ranking tbody').querySelectorAll('tr').forEach(el => el.addEventListener('click', () => select(el.dataset.id)));
  }

  /* ---------- 時間帯別（23区合計） ---------- */
  function renderTimeline() {
    const hourly = Array.from({ length: 24 }, (_, h) => {
      let inc = 0, mm = 0;
      state.results.forEach(r => {
        const x = r.hours.find(o => o.h === h);
        if (x) { inc += r.ward.base * x.uplift * r.ward.sens; mm += x.mm; }
      });
      return { h, inc, mm: mm / state.results.length };
    });
    const max = Math.max(...hourly.map(x => x.inc), 1);
    $('#timeline').innerHTML = hourly.map(x => `
      <div class="tl-col" title="${x.h}時：降水 ${x.mm.toFixed(1)}mm / 増加指数 +${x.inc.toFixed(1)}">
        <div class="tl-bar" style="height:${(x.inc / max * 100).toFixed(1)}%"></div>
        <div class="tl-rain">${x.mm >= 0.1 ? '💧' : ''}</div>
        <div class="tl-h">${x.h}</div>
      </div>`).join('');
  }

  /* ---------- 区の詳細 ---------- */
  function renderDetail() {
    const r = state.results.find(o => o.ward.id === state.selected);
    if (!r) return;
    const day = state.forecasts[WARDS.indexOf(r.ward)].days[state.dayIndex];
    const maxMm = Math.max(...r.hours.map(x => x.mm), 5);
    $('#detail').innerHTML = `
      <h3>${r.ward.name} <span class="pill ${r.level.key}">${r.level.label}</span></h3>
      <p class="muted">${r.ward.type}　｜　平常時指数 ${r.ward.base} → 予測 ${r.predicted.toFixed(1)}（+${(r.uplift * 100).toFixed(0)}%）　｜　雨への感応度 ×${r.ward.sens}</p>
      <div class="bands">
        ${r.bands.map(b => `<div class="band"><div class="muted small">${b.label}</div><div class="band-up">+${(b.uplift * 100).toFixed(0)}%</div><div class="small">雨 ${b.mm.toFixed(1)}mm</div></div>`).join('')}
      </div>
      <div class="hourly">
        ${r.hours.map(x => `
          <div class="hr" title="${x.h}時 ${x.mm.toFixed(1)}mm 降水確率${x.prob ?? '-'}% 気温${fmt(x.temp, 1)}°">
            <div class="hr-rain" style="height:${(x.mm / maxMm * 100).toFixed(1)}%"></div>
            <div class="hr-prob">${x.prob ?? ''}</div>
            <div class="hr-h">${x.h}</div>
          </div>`).join('')}
      </div>
      <p class="muted small">棒：1時間ごとの降水量（mm）　数字：降水確率（%）　最高 ${fmt(day.tMax, 1)}° / 最低 ${fmt(day.tMin, 1)}°</p>
    `;
  }

  function select(id) { state.selected = id; renderMap(); renderRanking(); renderDetail(); }

  function setStatus(msg, kind) { const el = $('#status'); el.textContent = msg; el.className = `status ${kind}`; }
  function fmt(v, d) { return v == null ? '-' : Number(v).toFixed(d); }

  document.addEventListener('DOMContentLoaded', init);
})();
