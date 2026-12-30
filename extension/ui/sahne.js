// Altyazı görünümünün örneği: çizilmiş bir video karesi üstünde, oynatıcıdakiyle aynı ölçülerde Türkçe altyazı.
import { h, svg } from './parca.js';
import { m } from './metin.js';

const BOY = { kucuk: 0.75, normal: 1, buyuk: 1.35, cokbuyuk: 1.75 }; // yt-ui.js ile aynı katsayılar

export function altyaziOrnegi({ subSize, subBg, subColor, subY, subOrig }) {
  const yazi = h(
    'div',
    { class: 'sahne-yazi' + (subBg === 'golge' ? ' golge' : '') + (subColor === 'sari' ? ' sarirenk' : '') },
    subOrig && h('div', { class: 'asil', lang: 'en' }, h('span', null, m('s_onizlemeAsil'))),
    h('div', { class: 'tr', lang: 'tr' }, h('span', null, m('s_onizleme'))),
  );
  yazi.style.setProperty('--boy', BOY[subSize] || 1);
  if (typeof subY === 'number') yazi.style.bottom = `${Math.max(3, Math.min(75, subY * 100))}%`;
  return h('div', { class: 'sahne' }, kare(), yazi);
}

function kare() {
  const y = (d, ek) => svg('path', { d, ...ek });
  const cizgi = (d, stroke, w) => y(d, { stroke, 'stroke-width': w, fill: 'none', 'stroke-linecap': 'round' });
  return svg(
    'svg',
    { 'aria-hidden': 'true', viewBox: '0 0 1136 639', preserveAspectRatio: 'xMidYMid slice' },
    y('M0 520h1136v119H0z', { fill: '#2C3942' }),
    svg('rect', { x: 96, y: 70, width: 540, height: 330, rx: 3, fill: '#E6ECEE' }),
    y('M136 130h180', { stroke: '#8FA0AB', 'stroke-width': 12 }),
    cizgi('M136 270c18-62 38-62 56 0s38 62 56 0 38-62 56 0 38 62 56 0 38-62 56 0 38 62 56 0 38-62 56 0 38 62 56 0', '#3C5566', 5),
    y('M642 639c4-150 50-224 124-246l38 16 38-16c80 20 128 96 134 246z', { fill: '#34424E' }),
    y('M778 340h52v52l-26 26-26-26z', { fill: '#AE7E5F' }),
    y('M764 392l40 74 40-74-14-12-26 32-26-32z', { fill: '#E6EAEB' }),
    svg('ellipse', { cx: 804, cy: 284, rx: 46, ry: 58, fill: '#C08E6D' }),
    y('M755 288c-10-62 12-88 50-88s60 28 48 88c-6-26-14-42-30-46-26 8-52 4-60 14-4 8-6 18-8 32z', { fill: '#2B2421' }),
  );
}
