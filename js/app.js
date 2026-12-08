/* app.js —— 界面与交互 */
(function () {
  'use strict';

  const { Frac, Mat, parseFrac, parseValue, matSub, matScale } = MC;

  /* ---------------- DOM ---------------- */
  const $ = (id) => document.getElementById(id);
  const calcEl = $('calc');
  const panelArea = $('panelArea');
  const keypadEl = $('keypad');
  const dimInfo = $('dimInfo');

  /* ---------------- 常量 ---------------- */
  const MAXN = 8;
  const SUB = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
  const SUPMAP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹', '-': '⁻' };
  const MINUS = '\u2212';
  const OP_CHAR = { '+': '+', '-': MINUS, '*': '×', '/': '÷', '=': '=' };

  /* ---------------- 状态 ----------------
   * 表达式链：nodes[0] op[0] nodes[1] op[1] … nodes[n-1]
   * active 指向正在编辑的那个节点（通常是最后一个，左乘时是第一个）。
   */
  const state = {
    nodes: [],
    ops: [],
    active: 0,
    rows: 0,
    cols: 0,
    cells: [],
    sel: { r: 0, c: 0 },
    exp: null,
    detView: false,
    label: null,
    mark: null,
    lu: null,
    panel: null,
    decomp: null,
    steps: false,
    adj: null,
    undo: []
  };

  /* ---------------- 小工具 ---------------- */
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function displayText(t) { return String(t).replace(/-/g, MINUS); }
  function fmt(x) {
    if (!isFinite(x)) return '—';
    if (Math.abs(x) < 1e-11) return '0';
    return String(parseFloat(x.toPrecision(7)));
  }
  function supText(s) {
    return String(s).split('').map((c) => SUPMAP[c] || c).join('');
  }
  function isZeroMat(m) {
    for (let i = 0; i < m.r; i++) for (let j = 0; j < m.c; j++) if (!m.a[i][j].isZero()) return false;
    return true;
  }
  function cloneMat(m) { return new Mat(m.r, m.c, m.a.map((r) => r.slice())); }

  /** 单元格是否「空/零」 */
  function isZeroCell(raw) {
    if (raw === '' || raw === '0' || raw === '-0') return true;
    try { return parseValue(raw).frac.isZero(); } catch (e) { return false; }
  }

  /** 大分母（近似值）显示成小数，并把接近整数的吸附过去 */
  function niceNum(f) {
    const v = f.toNumber();
    if (!isFinite(v)) return '—';
    const r = Math.round(v);
    if (Math.abs(v - r) < 1e-6) return String(r);
    return String(parseFloat(v.toPrecision(9)));
  }

  function fracToText(f) {
    return f.d <= 100000n ? f.toString() : niceNum(f);
  }

  let toastTimer = null;
  function toast(msg, ms) {
    let t = document.querySelector('.toast');
    if (!t) { t = el('div', 'toast'); document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms || 2100);
  }

  /* ---------------- 数学排版 ---------------- */
  function fracNode(f, compact) {
    if (f.d === 1n) return el('span', null, String(f.n).replace(/-/g, MINUS));
    if (f.d > 100000n) return el('span', null, niceNum(f).replace(/-/g, MINUS));
    if (compact) return el('span', null, f.toString().replace(/-/g, MINUS));
    const w = el('span', 'frac');
    w.appendChild(el('span', 'n', String(f.n).replace(/-/g, MINUS)));
    w.appendChild(el('span', 'd', String(f.d)));
    return w;
  }

  function numNode(x) {
    if (Math.abs(x) < 1e-11) return el('span', null, '0');
    if (Math.abs(x - Math.round(x)) < 1e-11) return el('span', null, String(Math.round(x)).replace(/-/g, MINUS));
    return el('span', null, fmt(x).replace(/-/g, MINUS));
  }

  function matNode(rowsArr, cols, small) {
    const wrap = el('div', 'mat' + (small ? ' sm' : ''));
    if (!small && cols >= 5) {
      wrap.style.setProperty('--cw', cols >= 7 ? '27px' : '33px');
      wrap.style.setProperty('--ch', '28px');
      wrap.style.setProperty('--fs', '13px');
    }
    const grid = el('div', 'mat-grid');
    // 小矩阵按内容排布，避免 √2/2 这类文字挤在一起；大矩阵等宽
    grid.style.gridTemplateColumns = small
      ? `repeat(${cols}, max-content)`
      : `repeat(${cols}, minmax(0, 1fr))`;
    for (let i = 0; i < rowsArr.length; i++) {
      for (let j = 0; j < cols; j++) {
        const c = el('div', 'mcell');
        c.appendChild(rowsArr[i][j]);
        grid.appendChild(c);
      }
    }
    wrap.appendChild(grid);
    return wrap;
  }

  function matOfFracs(M, small, compact) {
    const rows = [];
    for (let i = 0; i < M.r; i++) {
      const r = [];
      for (let j = 0; j < M.c; j++) r.push(fracNode(M.a[i][j], compact));
      rows.push(r);
    }
    return matNode(rows, M.c, small);
  }

  function vecNode(v, isNumeric) {
    const rows = [];
    for (let i = 0; i < v.length; i++) {
      rows.push([isNumeric ? numNode(v[i]) : fracNode(v[i])]);
    }
    const node = matNode(rows, 1);
    node.classList.add('vec');
    return node;
  }

  function exprNode(frag) {
    const w = el('span', 'expr');
    w.appendChild(frag);
    return w;
  }

  function eigenLabel(it) {
    const frag = document.createDocumentFragment();
    if (it.kind === 'exact') {
      frag.appendChild(fracNode(it.value));
    } else if (it.kind === 'numeric') {
      frag.appendChild(el('span', 'vec-label', '≈ '));
      frag.appendChild(numNode(it.approx));
    } else if (it.kind === 'surd') {
      if (!it.coefB.isZero()) {
        frag.appendChild(fracNode(it.coefB));
        frag.appendChild(el('span', 'binop', it.coefS.sign() < 0 ? MINUS : '+'));
      } else if (it.coefS.sign() < 0) {
        frag.appendChild(el('span', 'binop', MINUS));
      }
      const c = it.coefS.abs();
      if (!c.isOne()) frag.appendChild(fracNode(c));
      frag.appendChild(el('span', null, '√' + it.m));
    } else if (it.kind === 'complex') {
      frag.appendChild(numNode(it.re));
      frag.appendChild(el('span', 'binop', it.im < 0 ? MINUS : '+'));
      frag.appendChild(el('span', null, fmt(Math.abs(it.im)) + 'i'));
    }
    return frag;
  }

  function polyNode(coeffs) {
    const n = coeffs.length - 1;
    const frag = document.createDocumentFragment();
    let first = true;
    for (let i = 0; i < coeffs.length; i++) {
      const c = coeffs[i];
      if (c.isZero()) continue;
      const deg = n - i;
      const sign = c.sign();
      if (first) {
        if (sign < 0) frag.appendChild(el('span', 'binop', MINUS));
        first = false;
      } else {
        frag.appendChild(el('span', 'binop', sign < 0 ? MINUS : '+'));
      }
      const a = c.abs();
      if (deg === 0) {
        frag.appendChild(fracNode(a));
      } else {
        if (!a.isOne()) frag.appendChild(fracNode(a));
        frag.appendChild(el('span', 'lam', 'λ'));
        if (deg > 1) frag.appendChild(el('sup', null, String(deg)));
      }
    }
    if (first) frag.appendChild(el('span', null, '0'));
    return frag;
  }

  function factoredNode(items) {
    const parts = items.filter((i) => i.kind === 'exact');
    if (!parts.length) return null;
    const frag = document.createDocumentFragment();
    for (const it of parts) {
      frag.appendChild(el('span', 'paren', '('));
      frag.appendChild(el('span', 'lam', 'λ'));
      if (!it.value.isZero()) {
        frag.appendChild(el('span', 'binop', it.value.sign() < 0 ? '+' : MINUS));
        frag.appendChild(fracNode(it.value.abs()));
      }
      frag.appendChild(el('span', 'paren', ')'));
      if (it.mult > 1) frag.appendChild(el('sup', null, String(it.mult)));
    }
    return frag;
  }

  /* ---------------- 卡片 ---------------- */
  function cardEl(title) {
    const c = el('div', 'card');
    if (title) c.appendChild(el('div', 'card-title', title));
    return c;
  }

  /* ---------------- 网格 <-> 节点 ---------------- */
  function loadGridFromNode(i) {
    const m = state.nodes[i];
    state.rows = m.r;
    state.cols = m.c;
    state.cells = m.a.map((r) => r.map((f) => fracToText(f)));
    state.sel = { r: 0, c: 0 };
  }

  function readMatrix(silent) {
    if (state.rows === 0) return null;
    const a = [];
    for (let i = 0; i < state.rows; i++) {
      const row = [];
      for (let j = 0; j < state.cols; j++) {
        try {
          row.push(parseFrac(state.cells[i][j]));
        } catch (e) {
          if (!silent) toast(`第 ${i + 1} 行第 ${j + 1} 列：${e.message}`);
          return null;
        }
      }
      a.push(row);
    }
    return new Mat(state.rows, state.cols, a);
  }

  function syncActive() {
    if (!state.nodes.length) return;
    const m = readMatrix(true);
    if (m) state.nodes[state.active] = m;
  }

  function ensureNode() {
    if (state.nodes.length) return;
    state.nodes = [Mat.zeros(1, 1)];
    state.ops = [];
    state.active = 0;
    state.rows = 1;
    state.cols = 1;
    state.cells = [['0']];
    state.sel = { r: 0, c: 0 };
  }

  /** 求值整条链 */
  function applyOp(op, A, B) {
    if (op === '+') return MC.matAdd(A, B);
    if (op === '-') return MC.matSub(A, B);
    if (op === '*') return MC.matMul(A, B);
    if (op === '/') {
      if (!B.isSquare()) throw new Error('除数必须是方阵');
      return MC.matMul(A, MC.inverse(B));
    }
    throw new Error('未知运算');
  }

  function evalChain() {
    let acc = state.nodes[0];
    for (let i = 0; i < state.ops.length; i++) acc = applyOp(state.ops[i], acc, state.nodes[i + 1]);
    return acc;
  }

  /** 新增矩阵的默认尺寸：取满足运算的最小尺寸 */
  function sizeFor(op, prev) {
    if (op === '*') return { r: prev.c, c: 1 };
    if (op === '/') return { r: prev.c, c: prev.c };
    return { r: prev.r, c: prev.c };
  }

  /* ---------------- 渲染 ---------------- */
  function renderAll() {
    renderCalc();
    renderPanel();
    dimInfo.textContent = state.rows ? `${state.rows} × ${state.cols}` : '';
    save();
  }

  function prefixNode(label) {
    const s = el('span', 'prefix');
    s.appendChild(document.createTextNode(label.text));
    if (label.sup) s.appendChild(el('sup', null, label.sup));
    return s;
  }

  function opNode(op) {
    return el('span', 'expr-op' + (op === '=' ? ' eq' : ''), OP_CHAR[op]);
  }

  function cellNode(i, j, compact) {
    const c = el('div', 'cell');
    const raw = state.cells[i][j];
    const isSel = i === state.sel.r && j === state.sel.c;
    if (isSel) c.classList.add('sel');
    if (raw === '') {
      c.classList.add('empty');
    } else if (isSel || !/^-?\d+(?:\/-?\d+)?$/.test(raw)) {
      // 正在编辑，或本身是 √2 之类的表达式 → 原样显示文本
      c.textContent = displayText(raw);
    } else {
      let f = null;
      try { f = parseValue(raw).frac; } catch (e) { f = null; }
      if (f && f.d !== 1n) c.appendChild(fracNode(f, compact));
      else c.textContent = displayText(raw);
      if (!f) c.classList.add('bad');
    }
    c.dataset.r = i;
    c.dataset.c = j;
    return c;
  }

  function buildMatrix() {
    const n = Math.max(state.cols, state.rows);
    const dim = n <= 3 ? 0 : n <= 4 ? 1 : n <= 5 ? 2 : n <= 6 ? 3 : 4;
    const S = [[54, 46, 21], [46, 40, 18], [38, 34, 16], [32, 30, 14], [27, 25, 12]][dim];

    const wrap = el('div', 'mat');
    wrap.style.setProperty('--cw', S[0] + 'px');
    wrap.style.setProperty('--ch', S[1] + 'px');
    wrap.style.setProperty('--fs', S[2] + 'px');

    const grid = el('div', 'mat-grid');
    grid.style.gridTemplateColumns = `repeat(${state.cols}, minmax(0, 1fr))`;
    for (let i = 0; i < state.rows; i++) {
      for (let j = 0; j < state.cols; j++) grid.appendChild(cellNode(i, j, dim >= 2));
    }
    wrap.appendChild(grid);
    return wrap;
  }

  function expBadge() {
    const b = el('span', 'exp-badge' + (state.exp.active ? ' active' : ''));
    b.textContent = state.exp.text === '' ? '0' : state.exp.text;
    return b;
  }

  function luNode() {
    const wrap = el('div', 'lu-wrap');
    wrap.appendChild(el('div', 'lu-title', 'P · A = L · U'));
    const body = el('div', 'lu-body');
    for (const pair of [['P', state.lu.P], ['L', state.lu.L], ['U', state.lu.U]]) {
      const item = el('div', 'lu-item');
      item.appendChild(el('span', 'lu-k', pair[0]));
      item.appendChild(matOfFracs(pair[1], true));
      body.appendChild(item);
    }
    wrap.appendChild(body);
    return wrap;
  }

  function canFlip() {
    if (state.nodes.length < 2) return false;
    if (state.active === 0) return isZeroMat(state.nodes[0]);
    if (state.active !== state.nodes.length - 1) return false;
    if (state.ops[state.ops.length - 1] === '=') return false;
    return isZeroMat(state.nodes[state.nodes.length - 1]);
  }

  function leftToggle() {
    if (!canFlip()) return null;
    const b = el('button', 'op-toggle', state.active === 0 ? '⇄ 右乘' : '⇄ 左乘');
    b.addEventListener('click', flipDirection);
    return b;
  }

  function renderCalc() {
    calcEl.textContent = '';
    if (!state.nodes.length) return;
    if (state.decomp) { renderDecomp(); return; }
    syncActive();

    const scroll = el('div', 'expr-scroll');
    const line = el('div', 'expr-line');
    if (state.label) line.appendChild(prefixNode(state.label));

    for (let i = 0; i < state.nodes.length; i++) {
      if (i > 0) line.appendChild(opNode(state.ops[i - 1]));
      if (i === state.active) {
        const m = buildMatrix();
        if (state.detView) m.classList.add('det');
        if (state.exp || state.mark) {
          const host = el('div', 'mat-host');
          host.appendChild(m);
          if (state.exp) host.appendChild(expBadge());
          else host.appendChild(el('span', 'exp-badge', state.mark));
          line.appendChild(host);
        } else {
          line.appendChild(m);
        }
      } else {
        line.appendChild(matOfFracs(state.nodes[i], true));
      }
    }

    if (state.detView && state.nodes.length === 1) {
      let txt = '—';
      try {
        const M = readMatrix(true);
        if (M && M.isSquare()) txt = displayText(MC.det(M).toString());
      } catch (e) { txt = '—'; }
      line.appendChild(el('span', 'det-value', '= ' + txt));
    }

    const tg = leftToggle();
    if (tg) line.appendChild(tg);

    scroll.appendChild(line);
    calcEl.appendChild(scroll);
    if (state.lu) calcEl.appendChild(luNode());
  }

  /* ---------------- 进阶功能：内联显示在计算区 ---------------- */

  function eqCap(base, sup) {
    const s = el('div', 'eq-cap');
    s.appendChild(document.createTextNode(base));
    if (sup) s.appendChild(el('sup', null, sup));
    return s;
  }

  function eqItem(matEl, base, sup) {
    const it = el('div', 'eq-item');
    matEl.classList.add('xs');
    it.appendChild(matEl);
    it.appendChild(eqCap(base, sup));
    return it;
  }

  function vecTextFrag(v) {
    const frag = document.createDocumentFragment();
    frag.appendChild(el('span', null, '('));
    v.forEach((x, i) => {
      if (i) frag.appendChild(el('span', null, '，'));
      frag.appendChild(fracNode(x));
    });
    frag.appendChild(el('span', null, ')'));
    frag.appendChild(el('sup', null, 'T'));
    return frag;
  }

  function noteRow(label, frag) {
    const r = el('div', 'decomp-note');
    if (label) r.appendChild(el('span', 'nk', label));
    if (frag) r.appendChild(frag);
    return r;
  }

  /** 二次型多项式 f(x₁,…,xₙ) = Σ aᵢⱼxᵢxⱼ */
  function quadPolyNode(M) {
    const box = el('div', 'quad-poly');
    box.appendChild(el('span', 'q-head', 'f('));
    for (let i = 0; i < M.c; i++) {
      if (i) box.appendChild(el('span', null, '，'));
      box.appendChild(el('span', null, 'x' + SUB[i + 1]));
    }
    box.appendChild(el('span', 'q-head', ')'));
    box.appendChild(el('span', 'binop', '='));

    let first = true;
    for (let i = 0; i < M.r; i++) {
      for (let j = i; j < M.c; j++) {
        const c = i === j ? M.a[i][j] : M.a[i][j].mul(new Frac(2n));
        if (c.isZero()) continue;
        if (first) {
          if (c.sign() < 0) box.appendChild(el('span', 'binop', MINUS));
          first = false;
        } else {
          box.appendChild(el('span', 'binop', c.sign() < 0 ? MINUS : '+'));
        }
        const a = c.abs();
        if (!a.isOne()) box.appendChild(fracNode(a));
        box.appendChild(el('span', null, 'x' + SUB[i + 1]));
        if (i === j) box.appendChild(el('sup', null, '2'));
        else box.appendChild(el('span', null, 'x' + SUB[j + 1]));
      }
    }
    if (first) box.appendChild(el('span', null, '0'));
    return box;
  }

  function renderDecomp() {
    const d = state.decomp;
    if (!d) return;
    const wrap = el('div', 'decomp');
    const main = el('div', 'decomp-main');
    const notes = el('div', 'decomp-notes');

    if (d.kind === 'diag') {
      const row = el('div', 'eq-row');
      row.appendChild(eqItem(matOfFracs(d.data.M, true, true), 'A'));
      row.appendChild(el('span', 'eq-op', '='));
      row.appendChild(eqItem(matOfFracs(d.data.P, true, true), 'P'));
      row.appendChild(eqItem(matOfFracs(d.data.L, true, true), 'Λ'));
      row.appendChild(eqItem(matOfFracs(d.data.Pinv, true, true), 'P', '−1'));
      const scroll = el('div', 'eq-scroll');
      scroll.appendChild(row);
      main.appendChild(scroll);

      const lv = el('div', 'decomp-note');
      d.data.values.forEach((v, i) => {
        if (i) lv.appendChild(el('span', null, '　'));
        lv.appendChild(el('span', 'nk', 'λ' + SUB[i + 1] + ' ='));
        lv.appendChild(fracNode(v));
      });
      notes.appendChild(lv);
      d.data.vectors.forEach((v, i) => {
        notes.appendChild(noteRow('ξ' + SUB[i + 1] + ' =', vecTextFrag(v)));
      });
      notes.appendChild(el('div', 'decomp-note', `P⁻¹AP = Λ ${d.data.check ? '✓' : '✗'}`));
      notes.appendChild(el('div', 'decomp-note',
        `A = PΛP⁻¹ ${MC.matEqual(d.data.prod, d.data.M) ? '✓' : '✗'}`));
    } else if (d.kind === 'orth') {
      const { cols, values } = d.data;
      const n = values.length;
      const qRows = [], qtRows = [], lRows = [];
      for (let i = 0; i < n; i++) {
        const qr = [], qtr = [], lr = [];
        for (let j = 0; j < n; j++) {
          qr.push(qEntryNode(cols[j], i, true));
          qtr.push(qEntryNode(cols[i], j, true));
          lr.push(fracNode(i === j ? values[i] : new Frac(0n), true));
        }
        qRows.push(qr); qtRows.push(qtr); lRows.push(lr);
      }
      const row = el('div', 'eq-row');
      row.appendChild(eqItem(matOfFracs(d.data.M, true, true), 'A'));
      row.appendChild(el('span', 'eq-op', '='));
      row.appendChild(eqItem(matNode(qRows, n, true), 'Q'));
      row.appendChild(eqItem(matNode(lRows, n, true), 'Λ'));
      row.appendChild(eqItem(matNode(qtRows, n, true), 'Q', 'T'));
      const scroll = el('div', 'eq-scroll');
      scroll.appendChild(row);
      main.appendChild(scroll);

      const lv = el('div', 'decomp-note');
      let first = true;
      for (let i = 0; i < values.length; i++) {
        if (i > 0 && values[i].eq(values[i - 1])) continue;
        if (!first) lv.appendChild(el('span', null, '　'));
        first = false;
        lv.appendChild(el('span', 'nk', 'λ'));
        lv.appendChild(fracNode(values[i]));
        let mult = 1;
        for (let k = i + 1; k < values.length && values[k].eq(values[i]); k++) mult++;
        if (mult > 1) lv.appendChild(el('span', 'vec-label', `（${mult} 重）`));
      }
      notes.appendChild(lv);
      const chk = verifyDiag({ diag: { cols, values } }, d.data.M);
      notes.appendChild(el('div', 'decomp-note', `QᵀAQ = Λ ${chk.e1 < 1e-9 ? '✓' : '✗'}`));
      notes.appendChild(el('div', 'decomp-note', `QᵀQ = E ${chk.e2 < 1e-9 ? '✓' : '✗'}`));
    } else if (d.kind === 'quad') {
      main.appendChild(quadPolyNode(d.data.M));
      const q = d.data.q;
      q.minors.forEach((v, i) => {
        const r = el('div', 'decomp-note');
        r.appendChild(el('span', 'nk', 'Δ' + SUB[i + 1] + ' ='));
        r.appendChild(fracNode(v));
        notes.appendChild(r);
      });
      const names = {
        positive: '正定', negative: '负定',
        semipositive: '半正定', seminegative: '半负定',
        indefinite: '不定', zero: '零矩阵'
      };
      notes.appendChild(el('div', 'decomp-note s', `结论：${names[q.verdict] || q.verdict}`));
      notes.appendChild(el('div', 'decomp-note',
        `惯性指数 p = ${q.pos}，q = ${q.neg}，秩 = ${q.rank}`));
    }

    wrap.appendChild(main);
    wrap.appendChild(notes);
    calcEl.appendChild(wrap);
  }

  function renderPanel() {
    panelArea.textContent = '';
    const btns = document.querySelectorAll('.chips button');
    const activeKind = state.panel ? state.panel.kind : (state.decomp ? state.decomp.kind : null);
    btns.forEach((b) => b.classList.toggle('on', b.dataset.fn === activeKind));
    if (state.panel) panelArea.appendChild(state.panel.node);
  }

  /* ---------------- 持久化 ---------------- */
  let saveTimer = null;
  function save() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        localStorage.setItem('mc.state.v3', JSON.stringify({
          rows: state.rows, cols: state.cols, cells: state.cells, detView: state.detView, steps: state.steps
        }));
      } catch (e) { /* 忽略 */ }
    }, 200);
  }

  function load() {
    try {
      const raw = localStorage.getItem('mc.state.v3');
      if (!raw) return;
      const s = JSON.parse(raw);
      if (!s || !Array.isArray(s.cells) || !s.cells.length || !Array.isArray(s.cells[0])) return;
      if (s.rows < 1 || s.rows > MAXN || s.cols < 1 || s.cols > MAXN) return;
      if (s.cells.length !== s.rows || s.cells[0].length !== s.cols) return;
      state.rows = s.rows;
      state.cols = s.cols;
      state.cells = s.cells.map((r) => r.map(String));
      state.detView = !!s.detView;
      state.steps = !!s.steps;
      state.nodes = [readMatrix(true) || Mat.zeros(1, 1)];
      state.ops = [];
      state.active = 0;
      state.sel = { r: 0, c: 0 };
    } catch (e) { /* 忽略 */ }
  }

  /* ---------------- 撤销 ---------------- */
  function pushUndo() {
    state.undo.push({
      nodes: state.nodes.map(cloneMat),
      ops: state.ops.slice(),
      active: state.active,
      rows: state.rows,
      cols: state.cols,
      cells: state.cells.map((r) => r.slice()),
      detView: state.detView
    });
    if (state.undo.length > 40) state.undo.shift();
  }

  function doUndo() {
    const s = state.undo.pop();
    if (!s) { toast('没有可撤销的操作'); return; }
    state.nodes = s.nodes.map(cloneMat);
    state.ops = s.ops.slice();
    state.active = s.active;
    state.rows = s.rows;
    state.cols = s.cols;
    state.cells = s.cells.map((r) => r.slice());
    state.detView = s.detView;
    state.sel = { r: 0, c: 0 };
    state.exp = null;
    state.label = null;
    state.mark = null;
    state.lu = null;
    state.panel = null;
    renderAll();
  }

  /* ---------------- 输入 ---------------- */
  function clearDecor() {
    state.label = null;
    state.lu = null;
    state.panel = null;
    state.mark = null;
    state.decomp = null;
  }

  /** 单元格被改动：清掉结果面板；已求值的式子作废，只留当前矩阵 */
  function onCellEdit() {
    state.panel = null;
    state.lu = null;
    state.mark = null;
    state.decomp = null;
    if (state.ops.indexOf('=') >= 0) {
      const lastMat = state.nodes[state.nodes.length - 1];
      state.nodes = [lastMat];
      state.ops = [];
      state.active = 0;
      state.label = null;
    }
  }

  function cellText() { return state.cells[state.sel.r][state.sel.c]; }
  function setCellText(t) { state.cells[state.sel.r][state.sel.c] = t; }

  function typeDigit(d) {
    if (!state.nodes.length) ensureNode();
    onCellEdit();
    const cur = cellText();
    let next;
    if (cur === '' || cur === '0') next = d;
    else if (cur === '-' || cur === '-0') next = '-' + d;
    else next = cur + d;
    if (next.length > 24) return;
    setCellText(next);
    renderAll();
  }

  /** 输入表达式字符：√ ^ ( ) . */
  function typeChar(ch) {
    if (!state.nodes.length) ensureNode();
    onCellEdit();
    const cur = cellText();
    const isDefault = cur === '' || cur === '0' || cur === '-0';
    let next;
    if (isDefault) next = ch === '.' ? '0.' : ch;
    else if (ch === '.' && cur.indexOf('.') >= 0) return;
    else next = cur + ch;
    if (next.length > 24) return;
    setCellText(next);
    renderAll();
  }

  function typeSlash() {
    if (!state.nodes.length) return;
    onCellEdit();
    const cur = cellText();
    if (cur.indexOf('/') >= 0) return;
    setCellText((cur === '' ? '0' : cur) + '/');
    renderAll();
  }

  function toggleSign() {
    if (!state.nodes.length) return;
    onCellEdit();
    const cur = cellText();
    setCellText(cur.startsWith('-') ? cur.slice(1) : (cur === '' ? '-' : '-' + cur));
    renderAll();
  }

  function colAllZero(c) {
    for (let i = 0; i < state.rows; i++) if (!isZeroCell(state.cells[i][c])) return false;
    return true;
  }

  function rowAllZero(r) {
    for (let j = 0; j < state.cols; j++) if (!isZeroCell(state.cells[r][j])) return false;
    return true;
  }

  function removeColumn(c) {
    for (let i = 0; i < state.rows; i++) state.cells[i].splice(c, 1);
    state.cols--;
    state.sel.c = Math.min(state.sel.c, state.cols - 1);
  }

  function removeRow(r) {
    state.cells.splice(r, 1);
    state.rows--;
    // 删行后光标落到「上一行的最后一列」
    state.sel = { r: Math.max(0, r - 1), c: state.cols - 1 };
  }

  function backspace() {
    if (!state.nodes.length) return;
    const { r, c } = state.sel;
    const raw = state.cells[r][c];

    // 1) 本格有内容 → 删掉最后一个字符；删空时先归零（再按一次才清空）
    if (!isZeroCell(raw)) {
      onCellEdit();
      const next = raw.slice(0, -1);
      state.cells[r][c] = (next === '' || next === '-') ? '0' : next;
      renderAll();
      return;
    }

    // 2) 整列都是 0 → 削掉这一列
    if (state.cols > 1 && colAllZero(c)) {
      pushUndo();
      onCellEdit();
      removeColumn(c);
      renderAll();
      return;
    }

    // 3) 整行都是 0 → 削掉这一行
    if (state.rows > 1 && rowAllZero(r)) {
      pushUndo();
      onCellEdit();
      removeRow(r);
      renderAll();
      return;
    }

    // 4) 清空本格（变成真正的空位），光标左移
    pushUndo();
    onCellEdit();
    state.cells[r][c] = '';
    if (c > 0) state.sel.c = c - 1;
    renderAll();
  }

  function commitSel() {
    if (!state.nodes.length) return;
    const { r, c } = state.sel;
    if (r >= state.rows || c >= state.cols) return;
    const raw = state.cells[r][c];
    if (raw === '') return;                 // 空位保持空
    if (raw === '-') { state.cells[r][c] = '0'; return; }
    try {
      const v = parseValue(raw);
      // 精确值规范化成最简分数；含无理数则保留原表达式（如 √2）
      state.cells[r][c] = v.approx ? raw : v.frac.toString();
    } catch (e) { /* 保留原样，等用户修 */ }
  }

  function addColumn() {
    if (state.cols >= MAXN) return false;
    for (let i = 0; i < state.rows; i++) state.cells[i].push('0');
    state.cols++;
    return true;
  }

  function addRow() {
    if (state.rows >= MAXN) return false;
    state.cells.push(new Array(state.cols).fill('0'));
    state.rows++;
    return true;
  }

  function arrowRight() {
    if (!state.nodes.length) ensureNode();
    commitSel();
    let grew = false;
    if (state.sel.c >= state.cols - 1) grew = addColumn();
    if (grew) onCellEdit();
    state.sel = { r: state.sel.r, c: Math.min(state.sel.c + 1, state.cols - 1) };
    renderAll();
  }

  function arrowDown() {
    if (!state.nodes.length) ensureNode();
    commitSel();
    let grew = false;
    if (state.sel.r >= state.rows - 1) grew = addRow();
    if (grew) onCellEdit();
    state.sel = { r: Math.min(state.sel.r + 1, state.rows - 1), c: 0 };
    renderAll();
  }

  /* ---------------- 表达式 ---------------- */
  function collapseAfterEq() {
    if (state.ops.indexOf('=') < 0) return false;
    const lastMat = state.nodes[state.nodes.length - 1];
    state.nodes = [lastMat];
    state.ops = [];
    state.active = 0;
    return true;
  }

  function pressOp(op) {
    if (!state.nodes.length) return;
    syncActive();
    if (state.active !== state.nodes.length - 1) return; // 左乘状态：忽略二元运算符

    if (collapseAfterEq()) {
      loadGridFromNode(0);
    }

    const last = state.nodes[state.nodes.length - 1];
    const lastOp = state.ops[state.ops.length - 1];

    // 尾部还是零矩阵时，再按同一个运算符 → 连同矩阵一起撤销
    if (lastOp === op && isZeroMat(last)) {
      state.ops.pop();
      state.nodes.pop();
      state.active = state.nodes.length - 1;
      loadGridFromNode(state.active);
      clearDecor();
      renderAll();
      return;
    }

    const sz = sizeFor(op, last);
    state.ops.push(op);
    state.nodes.push(Mat.zeros(sz.r, sz.c));
    state.active = state.nodes.length - 1;
    loadGridFromNode(state.active);
    clearDecor();
    renderAll();
  }

  function flipDirection() {
    if (!canFlip()) return;
    syncActive();
    pushUndo();
    if (state.active === 0) {
      // 左乘 → 右乘：把头部零矩阵挪到末尾
      state.nodes.shift();
      const op = state.ops.shift();
      const prev = state.nodes[state.nodes.length - 1];
      const sz = sizeFor(op, prev);
      state.nodes.push(Mat.zeros(sz.r, sz.c));
      state.ops.push(op);
      state.active = state.nodes.length - 1;
    } else {
      // 右乘 → 左乘：把尾部零矩阵挪到头部，默认 1 行
      state.ops.pop();
      state.nodes.pop();
      const op = state.ops.length ? state.ops[0] : '*';
      const head = state.nodes[0];
      let r = 1, c = head.r;
      if (op === '/') { r = 1; c = head.c; }
      else if (op === '+' || op === '-') { r = head.r; c = head.c; }
      state.nodes.unshift(Mat.zeros(r, c));
      state.ops.unshift(op);
      state.active = 0;
    }
    loadGridFromNode(state.active);
    renderAll();
  }

  function evaluate() {
    if (state.exp) { computePow(); return; }
    if (state.ops.indexOf('=') >= 0) return;
    if (state.nodes.length < 2) { commitSel(); renderAll(); return; }
    syncActive();
    commitSel();
    syncActive();
    let acc;
    try { acc = evalChain(); } catch (e) { toast(e.message); return; }
    pushUndo();
    state.nodes.push(acc);
    state.ops.push('=');
    state.active = state.nodes.length - 1;
    loadGridFromNode(state.active);
    state.label = null;
    state.mark = null;
    state.detView = false;
    state.panel = null;
    renderAll();
  }

  /* ---------------- 单矩阵运算 ---------------- */
  function replaceWithSingle(M, label, mark) {
    state.nodes = [M];
    state.ops = [];
    state.active = 0;
    state.label = label || null;
    state.mark = mark || null;
    state.exp = null;
    state.detView = false;
    state.lu = null;
    state.panel = null;
    loadGridFromNode(0);
  }

  function toggleDet() {
    if (!state.nodes.length) return;
    commitSel();
    if (state.detView) {
      state.detView = false;
      renderAll();
      return;
    }
    const M = readMatrix();
    if (!M) return;
    if (state.nodes.length > 1) {
      let acc;
      try { acc = evalChain(); } catch (e) { toast(e.message); return; }
      pushUndo();
      replaceWithSingle(acc, null);
    }
    state.detView = true;
    state.label = null;
    state.mark = null;
    state.lu = null;
    state.panel = null;
    renderAll();
  }

  function opInv() {
    const M = readMatrix();
    if (!M) return;
    if (!M.isSquare()) { toast('只有方阵可求逆'); return; }
    let R;
    try { R = MC.inverse(M); } catch (e) { toast(e.message); return; }
    pushUndo();
    replaceWithSingle(R, null);
    renderAll();
  }

  function opTranspose() {
    const M = readMatrix();
    if (!M) return;
    pushUndo();
    replaceWithSingle(MC.matTranspose(M), null);
    renderAll();
  }

  function opAdjugate() {
    if (!state.nodes.length) return;
    const M = readMatrix();
    if (!M) return;

    // 再点一次：回到原矩阵（不再求「伴随的伴随」）
    if (state.adj && MC.matEqual(M, state.adj.result)) {
      pushUndo();
      replaceWithSingle(cloneMat(state.adj.orig), null, null);
      state.adj = null;
      renderAll();
      return;
    }

    if (!M.isSquare()) { toast('伴随矩阵只对方阵定义'); return; }
    let R;
    try { R = MC.adjugate(M); } catch (e) { toast(e.message); return; }
    pushUndo();
    replaceWithSingle(R, null, 'T');
    state.adj = { orig: cloneMat(M), result: cloneMat(R) };
    renderAll();
  }

  function startPow() {
    if (!state.nodes.length) return;
    commitSel();
    if (state.exp) { state.exp = null; renderAll(); return; }
    const M = readMatrix();
    if (!M) return;
    if (!M.isSquare()) { toast('只有方阵可求幂'); return; }
    state.exp = { text: '0', active: true };
    state.label = null;
    state.mark = null;
    state.lu = null;
    state.panel = null;
    state.detView = false;
    renderAll();
  }

  function computePow() {
    const M = readMatrix();
    if (!M) return;
    const n = parseInt(state.exp.text === '' ? '0' : state.exp.text, 10);
    if (!Number.isFinite(n)) { toast('指数必须是整数'); return; }
    let R;
    try { R = MC.power(M, BigInt(n)); } catch (e) { toast(e.message); return; }
    pushUndo();
    replaceWithSingle(R, { text: 'A', sup: supText(String(n)) });
    renderAll();
  }

  function opLU() {
    if (!state.nodes.length) return;
    commitSel();
    if (state.lu) { state.lu = null; renderAll(); return; }
    const M = readMatrix();
    if (!M) return;
    if (!M.isSquare()) { toast('LU 分解需要方阵'); return; }
    let r;
    try { r = MC.lu(M); } catch (e) { toast(e.message); return; }
    const P = Mat.zeros(M.r, M.c);
    for (let i = 0; i < M.r; i++) P.a[i][r.perm[i]] = new Frac(1n);
    state.lu = { P, L: r.L, U: r.U };
    state.label = null;
    state.mark = null;
    state.panel = null;
    state.detView = false;
    renderAll();
  }

  /* ---------------- 分析面板 ---------------- */
  function signature() {
    return JSON.stringify([state.rows, state.cols, state.cells, state.steps]);
  }

  function runChip(kind) {
    if (!state.nodes.length) { toast('先输入矩阵'); return; }
    commitSel();

    if (kind === 'adj') { opAdjugate(); return; }

    const sig = signature();

    // 进阶功能：直接画在计算区，再点一次还原成原矩阵
    if (kind === 'diag' || kind === 'orth' || kind === 'quad') {
      if (state.decomp && state.decomp.kind === kind && state.decomp.sig === sig) {
        state.decomp = null;
        renderAll();
        return;
      }
      const M = readMatrix();
      if (!M) return;
      if (!M.isSquare()) { toast('该功能只对方阵有定义'); return; }
      if ((kind === 'orth' || kind === 'quad') && !M.isSymmetric()) {
        toast(kind === 'quad' ? '二次型的矩阵必须是对称矩阵' : '该矩阵不是实对称矩阵');
        return;
      }
      let data = null;
      try {
        if (kind === 'diag') {
          const d = MC.diagonalize(M);
          if (!d.ok) { toast(d.reason); return; }
          data = { M: cloneMat(M), P: d.P, L: d.L, Pinv: MC.inverse(d.P), values: d.values, vectors: d.vectors, check: d.check };
          data.prod = MC.matMul(MC.matMul(d.P, d.L), data.Pinv);
        } else if (kind === 'orth') {
          const o = MC.orthonormalBasis(M);
          data = { M: cloneMat(M), cols: o.cols, values: o.values };
        } else {
          const q = MC.quadraticForm(M);
          data = { M: cloneMat(M), q };
        }
      } catch (e) { toast(e.message); return; }
      state.panel = null;
      state.decomp = { kind, sig, data };
      renderAll();
      try { panelArea.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* 忽略 */ }
      return;
    }

    // 基础功能：面板
    if (state.decomp) { state.decomp = null; }
    if (state.panel && state.panel.kind === kind && state.panel.sig === sig) {
      state.panel = null;
      renderPanel();
      return;
    }

    const M = readMatrix();
    if (!M) return;

    const squareNeeded = ['charpoly', 'eig'];
    if (squareNeeded.indexOf(kind) >= 0 && !M.isSquare()) {
      toast('该功能只对方阵有定义');
      return;
    }
    if (kind === 'solve' && M.c < 2) { toast('请把方程写成增广矩阵 [A|b]（至少 2 列）'); return; }

    let res;
    try { res = MC.analyze(M); } catch (e) { toast(e.message); return; }

    let node;
    try {
      if (kind === 'charpoly') node = cardCharpoly(res, M);
      else if (kind === 'eig') node = cardEigen(res, M);
      else if (kind === 'solve') node = cardSolve(M);
      else if (kind === 'rank') node = cardRank(res, M);
      else if (kind === 'trace') node = cardTrace(res, M);
    } catch (e) { toast('计算出错：' + e.message); return; }
    if (!node) return;

    state.panel = { kind, sig, node };
    renderPanel();
    // 面板打开时把它滚到可视区顶部，让结果/过程占满屏幕
    try { panelArea.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { /* 忽略 */ }
  }

  function cardCharpoly(res, M) {
    const card = cardEl('特征多项式');
    const line = el('div', 'line');
    line.appendChild(el('span', 'k', '|λE−A|'));
    line.appendChild(exprNode(polyNode(res.charpoly)));
    card.appendChild(line);

    const e = res.eigen;
    if (e && e.items && e.items.every((i) => i.kind === 'exact')) {
      const f = factoredNode(e.items);
      if (f) {
        const f2 = el('div', 'line');
        f2.appendChild(el('span', 'k', '因式分解'));
        const inner = el('span', 'expr');
        inner.appendChild(f);
        inner.appendChild(el('span', 'binop', '='));
        inner.appendChild(el('span', null, '0'));
        f2.appendChild(inner);
        card.appendChild(f2);
      }
      const f3 = el('div', 'line');
      f3.appendChild(el('span', 'k', '特征值'));
      const parts = [];
      for (const it of e.items) for (let k = 0; k < it.mult; k++) parts.push(it.value.toString());
      f3.appendChild(el('span', null, parts.map((s) => s.replace(/-/g, MINUS)).join('，')));
      card.appendChild(f3);
    } else if (e) {
      card.appendChild(el('div', 'note', '含无理根或复根，无法在有理数范围内完全分解。'));
    }
    return card;
  }

  function cardEigen(res, M) {
    const e = res.eigen;
    if (!e) {
      const c = cardEl('特征值与特征向量');
      c.appendChild(el('div', 'note warn', res.eigenError || '无法计算'));
      return c;
    }
    const card = cardEl('特征值与特征向量');
    let idx = 0;
    let vecIdx = 0;
    let allReal = true;
    let defect = false;

    for (const it of e.items) {
      idx++;
      if (it.kind === 'complex') { allReal = false; continue; }
      if (it.geoMult < it.mult) defect = true;

      const head = el('div', 'line');
      head.appendChild(el('span', 'k', 'λ' + SUB[idx]));
      head.appendChild(eigenLabel(it));
      const tag = [];
      if (it.mult > 1) tag.push(`代数重数 ${it.mult}`);
      if (it.geoMult !== it.mult) tag.push(`几何重数 ${it.geoMult}`);
      if (tag.length) head.appendChild(el('span', 'vec-label', `（${tag.join('，')}）`));
      card.appendChild(head);

      const isNum = it.kind === 'numeric' || it.kind === 'surd';
      it.vectors.forEach((v) => {
        vecIdx++;
        const vr = el('div', 'line');
        vr.appendChild(el('span', 'k', ''));
        vr.appendChild(el('span', 'vec-label', `ξ${SUB[vecIdx]} =`));
        vr.appendChild(vecNode(v, isNum));
        card.appendChild(vr);
      });

      if (state.steps && it.kind === 'exact') {
        const shift = matSub(matScale(Mat.identity(M.r), it.value), M);
        const rr = MC.rrefSteps(shift);
        card.appendChild(el('div', 'step-title', `λ = ${it.value}：解 (λE − A)x = 0`));
        card.appendChild(matOfFracs(shift, true));
        card.appendChild(stepsBlock(rr.steps));
        card.appendChild(el('div', 'step-title', '行最简形（自由未知量取 1 即得基础解系）'));
        card.appendChild(matOfFracs(rr.mat, true));
      }
    }

    if (!allReal) {
      const cx = e.items.filter((i) => i.kind === 'complex');
      const t = el('div', 'note');
      t.appendChild(el('span', null, '存在复特征值（考研不要求）：'));
      for (const c of cx) t.appendChild(eigenLabel(c));
      card.appendChild(t);
    }
    if (defect) {
      card.appendChild(el('div', 'note warn', '几何重数小于代数重数，该矩阵不可对角化。'));
    } else if (allReal) {
      card.appendChild(el('div', 'note', `有 ${M.r} 个线性无关的特征向量，可相似对角化。`));
    }

    const sum = lambdaSum(e.items);
    const prod = lambdaProd(e.items);
    const okTr = res.trace && Math.abs(sum - res.trace.toNumber()) < 1e-8;
    const okDet = res.det && Math.abs(prod - res.det.toNumber()) < Math.max(1e-8, Math.abs(res.det.toNumber()) * 1e-8);
    const v = el('div', 'note');
    v.textContent = `验算：Σλ = ${fmt(sum)}（tr A = ${fmt(res.trace.toNumber())}）${okTr ? ' ✓' : ' ✗'}\u3000\u3000Πλ = ${fmt(prod)}（|A| = ${fmt(res.det.toNumber())}）${okDet ? ' ✓' : ' ✗'}`;
    card.appendChild(v);
    return card;
  }

  function lambdaSum(items) {
    let s = 0;
    for (const it of items) {
      if (it.kind === 'exact') s += it.value.toNumber() * it.mult;
      else if (it.kind === 'surd' || it.kind === 'numeric') s += it.approx * it.mult;
      else s += it.re * it.mult;
    }
    return s;
  }

  function lambdaProd(items) {
    let p = 1;
    for (const it of items) {
      const x = it.kind === 'exact' ? it.value.toNumber() : (it.approx !== undefined ? it.approx : it.re);
      p *= Math.pow(x, it.mult);
    }
    return p;
  }

  /* ---------- 过程块 ---------- */
  function stepsBlock(steps, title) {
    const box = el('div', 'steps');
    if (title) box.appendChild(el('div', 'step-title', title));
    const CAP = 10;
    const list = steps.slice(0, CAP);
    list.forEach((s, i) => {
      const row = el('div', 'step-row');
      row.appendChild(el('span', 'step-no', String(i + 1)));
      row.appendChild(el('span', 'step-desc', displayText(s.desc)));
      box.appendChild(row);
      box.appendChild(matOfFracs(s.mat, true));
    });
    if (steps.length > CAP) box.appendChild(el('div', 'step-more', `…… 另有 ${steps.length - CAP} 步`));
    return box;
  }

  function vecCol(v) {
    return matNode(v.map((x) => [fracNode(x)]), 1, true);
  }

  function subMat(M, k) {
    return new Mat(k, k, M.a.slice(0, k).map((r) => r.slice(0, k)));
  }

  /* ---------- 解方程组 ---------- */
  function cardSolve(M) {
    const card = cardEl('解线性方程组 Ax = b');
    let r;
    try {
      r = MC.solveLinear(M);
    } catch (e) {
      card.appendChild(el('div', 'note warn', e.message));
      return card;
    }

    const l1 = el('div', 'line');
    l1.appendChild(el('span', 'k', '增广矩阵'));
    l1.appendChild(matOfFracs(M, true));
    card.appendChild(l1);

    card.appendChild(el('div', 'note',
      `未知数 n = ${r.n}，r(A) = ${r.rA}，r(A|b) = ${r.rAug}`));

    if (state.steps) card.appendChild(stepsBlock(r.steps, '行变换过程'));

    const l3 = el('div', 'line');
    l3.appendChild(el('span', 'k', '行最简形'));
    l3.appendChild(matOfFracs(r.rref, true));
    card.appendChild(l3);

    if (r.type === 'none') {
      card.appendChild(el('div', 'note warn', 'r(A) < r(A|b)，方程组无解。'));
      return card;
    }

    if (r.type === 'unique') {
      const l = el('div', 'line');
      l.appendChild(el('span', 'k', '唯一解'));
      l.appendChild(vecCol(r.particular));
      card.appendChild(l);
      card.appendChild(el('div', 'note', 'r(A) = r(A|b) = n，方程组有唯一解。'));
    } else {
      const l = el('div', 'line');
      l.appendChild(el('span', 'k', '特解 η'));
      l.appendChild(vecCol(r.particular));
      card.appendChild(l);
      r.basis.forEach((v, i) => {
        const li = el('div', 'line');
        li.appendChild(el('span', 'k', `ξ${SUB[i + 1]}`));
        li.appendChild(vecCol(v));
        card.appendChild(li);
      });
      const lt = el('div', 'line');
      lt.appendChild(el('span', 'k', '通解'));
      const parts = ['x = η'];
      r.basis.forEach((_, i) => parts.push(`c${SUB[i + 1]}ξ${SUB[i + 1]}`));
      lt.appendChild(el('span', null, parts.join(' + ')));
      card.appendChild(lt);
      card.appendChild(el('div', 'note',
        `r(A) = r(A|b) = ${r.rA} < n = ${r.n}，方程组有无穷多解，基础解系含 ${r.basis.length} 个向量。`));
    }
    return card;
  }

  /* ---------- 相似对角化 ---------- */
  function cardDiag(M) {
    const card = cardEl('相似对角化');
    let d;
    try {
      d = MC.diagonalize(M);
    } catch (e) {
      card.appendChild(el('div', 'note warn', e.message));
      return card;
    }

    if (!d.ok) {
      card.appendChild(el('div', 'note warn', d.reason));
      if (d.eigen && d.eigen.items) {
        const lv = el('div', 'line');
        lv.appendChild(el('span', 'k', '特征值'));
        let first = true;
        for (const it of d.eigen.items) {
          if (!first) lv.appendChild(el('span', null, '，'));
          first = false;
          lv.appendChild(eigenLabel(it));
          if (it.mult > 1) lv.appendChild(el('span', 'vec-label', `（${it.mult} 重，几何重数 ${it.geoMult}）`));
        }
        card.appendChild(lv);
      }
      return card;
    }

    const lv = el('div', 'line');
    lv.appendChild(el('span', 'k', '特征值'));
    d.values.forEach((v, i) => {
      if (i) lv.appendChild(el('span', null, '，'));
      lv.appendChild(fracNode(v));
    });
    card.appendChild(lv);

    d.vectors.forEach((v, i) => {
      const row = el('div', 'line');
      row.appendChild(el('span', 'k', `ξ${SUB[i + 1]}`));
      row.appendChild(vecCol(v));
      card.appendChild(row);
    });

    if (state.steps) {
      for (const it of d.eigen.items) {
        if (it.kind !== 'exact') continue;
        const shift = matSub(matScale(Mat.identity(M.r), it.value), M);
        const rr = MC.rrefSteps(shift);
        card.appendChild(el('div', 'step-title', `λ = ${it.value}：解 (λE − A)x = 0`));
        card.appendChild(matOfFracs(shift, true));
        card.appendChild(stepsBlock(rr.steps));
        card.appendChild(el('div', 'step-title', '行最简形（自由未知量取 1 即得基础解系）'));
        card.appendChild(matOfFracs(rr.mat, true));
      }
    }

    const lp = el('div', 'line');
    lp.appendChild(el('span', 'k', 'P'));
    lp.appendChild(matOfFracs(d.P, true));
    card.appendChild(lp);

    const ll = el('div', 'line');
    ll.appendChild(el('span', 'k', 'Λ'));
    ll.appendChild(matOfFracs(d.L, true));
    card.appendChild(ll);

    // P⁻¹ 与实际分解 A = P Λ P⁻¹
    let Pinv = null;
    try { Pinv = MC.inverse(d.P); } catch (e) { Pinv = null; }
    if (Pinv) {
      const li = el('div', 'line');
      li.appendChild(el('span', 'k', 'P⁻¹'));
      li.appendChild(matOfFracs(Pinv, true));
      card.appendChild(li);

      const prod = MC.matMul(MC.matMul(d.P, d.L), Pinv);
      const le = el('div', 'line');
      le.appendChild(el('span', 'k', 'A ='));
      le.appendChild(matOfFracs(prod, true));
      card.appendChild(le);

      const okEq = MC.matEqual(prod, M);
      card.appendChild(el('div', 'note',
        `分解式：A = P Λ P⁻¹　${okEq ? '✓ 与原矩阵一致' : '✗ 与矩阵不一致'}`));
    }

    card.appendChild(el('div', 'note', `验算：P⁻¹AP = Λ ${d.check ? '✓' : '✗'}`));
    return card;
  }

  /* ---------- 二次型 ---------- */
  function cardQuad(M) {
    const card = cardEl('二次型');
    let q;
    try {
      q = MC.quadraticForm(M);
    } catch (e) {
      card.appendChild(el('div', 'note warn', e.message));
      return card;
    }

    for (let k = 1; k <= M.r; k++) {
      const row = el('div', 'line');
      row.appendChild(el('span', 'k', `Δ${SUB[k]}`));
      if (state.steps) row.appendChild(matOfFracs(subMat(M, k), true));
      const v = el('span', 'mid');
      v.appendChild(fracNode(q.minors[k - 1]));
      row.appendChild(v);
      card.appendChild(row);
    }

    const names = {
      positive: '正定', negative: '负定',
      semipositive: '半正定', seminegative: '半负定',
      indefinite: '不定', zero: '零矩阵'
    };
    card.appendChild(el('div', 'note', `结论：${names[q.verdict] || q.verdict}`));

    if (state.steps) {
      card.appendChild(el('div', 'note', q.allNonZero
        ? '各阶顺序主子式均不为 0，用顺序主子式判别法：全正 → 正定；符号 - + - … → 负定；否则不定。'
        : '存在为 0 的顺序主子式，判别法失效，改用特征值符号判定。'));
    }

    card.appendChild(el('div', 'note',
      `特征值符号：正 ${q.pos} 个、负 ${q.neg} 个、零 ${q.zero} 个　惯性指数 p = ${q.pos}，q = ${q.neg}，秩 = ${q.rank}`));
    return card;
  }

  function cardRank(res, M) {
    const card = cardEl('秩');
    const line = el('div', 'line');
    line.appendChild(el('span', 'k', 'r(A)'));
    line.appendChild(el('span', 'big', String(res.rank)));
    card.appendChild(line);
    card.appendChild(el('div', 'note', `矩阵为 ${state.rows}×${state.cols}，${
      res.rank === Math.min(state.rows, state.cols) ? '行（列）满秩' : '不满秩，行（列）向量组线性相关'
    }。`));
    return card;
  }

  function cardTrace(res) {
    const card = cardEl('迹');
    const line = el('div', 'line');
    line.appendChild(el('span', 'k', 'tr(A)'));
    const v = el('span', 'big');
    v.appendChild(fracNode(res.trace));
    line.appendChild(v);
    card.appendChild(line);
    card.appendChild(el('div', 'note', 'tr(A) 等于全部特征值之和（含重数）。'));
    return card;
  }

  function cardOrth(res, M) {
    if (!res.diag) {
      const c = cardEl('正交对角化');
      c.appendChild(el('div', 'note warn', res.diagError || '无法计算'));
      return c;
    }
    const { cols, values } = res.diag;
    const n = M.r;
    const card = cardEl('实对称矩阵正交对角化');

    const l1 = el('div', 'line');
    l1.appendChild(el('span', 'k', '特征值'));
    let i = 0;
    while (i < values.length) {
      let j = i;
      while (j < values.length && values[j].eq(values[i])) j++;
      const mult = j - i;
      if (i > 0) l1.appendChild(el('span', null, '，'));
      l1.appendChild(fracNode(values[i]));
      if (mult > 1) l1.appendChild(el('span', 'vec-label', `（${mult} 重）`));
      i = j;
    }
    card.appendChild(l1);

    const qRows = [];
    for (let a = 0; a < n; a++) {
      const row = [];
      for (let b = 0; b < n; b++) row.push(qEntryNode(cols[b], a));
      qRows.push(row);
    }
    const l2 = el('div', 'line');
    l2.appendChild(el('span', 'k', 'Q'));
    l2.appendChild(matNode(qRows, n));
    card.appendChild(l2);

    const diagRows = [];
    for (let a = 0; a < n; a++) {
      const row = [];
      for (let b = 0; b < n; b++) row.push(fracNode(a === b ? values[a] : new Frac(0n)));
      diagRows.push(row);
    }
    const l3 = el('div', 'line');
    l3.appendChild(el('span', 'k', 'Λ'));
    l3.appendChild(matNode(diagRows, n));
    card.appendChild(l3);

    const chk = verifyDiag(res, M);
    const t = el('div', 'note');
    t.textContent = `验算：QᵀAQ = Λ ${chk.e1 < 1e-9 ? '✓' : '✗'}\u3000\u3000QᵀQ = E ${chk.e2 < 1e-9 ? '✓' : '✗'}（Q 的列向量两两正交且为单位向量）`;
    card.appendChild(t);
    return card;
  }

  function qEntryNode(col, i, compact) {
    const sd = MC.sqrtSimplify(col.n2);
    const v = col.vec[i];
    if (v.isZero()) return el('span', null, '0');
    if (sd.m === 1n) return fracNode(v.div(sd.k), compact);

    const den = sd.k.mul(new Frac(sd.m));
    if (den.d !== 1n) return numNode(v.toNumber() / Math.sqrt(col.n2.toNumber()));

    let num = v.n;
    let d = den.n;
    const g = bigGcd(num < 0n ? -num : num, d);
    if (g > 1n) { num /= g; d /= g; }

    if (compact) {
      let s = '';
      if (num < 0n) s += MINUS;
      const absNum = num < 0n ? -num : num;
      if (absNum !== 1n) s += String(absNum);
      s += '√' + sd.m;
      if (d !== 1n) s += '/' + d;
      return el('span', null, s);
    }

    const w = el('span', 'frac');
    const top = el('span', 'n');
    if (num < 0n) top.appendChild(el('span', null, MINUS));
    const absNum = num < 0n ? -num : num;
    if (absNum !== 1n) top.appendChild(el('span', null, String(absNum)));
    top.appendChild(el('span', null, '√' + sd.m));
    w.appendChild(top);
    if (d !== 1n) w.appendChild(el('span', 'd', String(d)));
    return w;
  }

  function bigGcd(a, b) {
    while (b) { const t = a % b; a = b; b = t; }
    return a;
  }

  function verifyDiag(res, M) {
    const n = M.r;
    const Q = [];
    for (let i = 0; i < n; i++) {
      Q.push([]);
      for (let j = 0; j < n; j++) {
        Q[i].push(res.diag.cols[j].vec[i].toNumber() / Math.sqrt(res.diag.cols[j].n2.toNumber()));
      }
    }
    const A = M.a.map((r) => r.map((f) => f.toNumber()));
    let e1 = 0, e2 = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        let s = 0;
        for (let k1 = 0; k1 < n; k1++) for (let l = 0; l < n; l++) s += Q[k1][i] * A[k1][l] * Q[l][j];
        const want = i === j ? res.diag.values[i].toNumber() : 0;
        e1 = Math.max(e1, Math.abs(s - want));
      }
    }
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        let s = 0;
        for (let k1 = 0; k1 < n; k1++) s += Q[k1][i] * Q[k1][j];
        e2 = Math.max(e2, Math.abs(s - (i === j ? 1 : 0)));
      }
    }
    return { e1, e2 };
  }

  /* ---------------- 键盘 ---------------- */
  function handleExpKey(k) {
    if (/^[0-9]$/.test(k)) {
      if (state.exp.text === '0') state.exp.text = k;
      else if (state.exp.text.length < 3) state.exp.text += k;
      state.exp.active = true;
      renderCalc();
      return true;
    }
    if (k === 'neg') {
      state.exp.text = state.exp.text.startsWith('-') ? state.exp.text.slice(1) : '-' + state.exp.text;
      renderCalc();
      return true;
    }
    if (k === 'del') {
      state.exp.text = state.exp.text.slice(0, -1) || '0';
      renderCalc();
      return true;
    }
    if (k === 'eq') { computePow(); return true; }
    if (k === 'pow') { state.exp = null; renderAll(); return true; }
    return true;
  }

  function handleKey(k) {
    if (state.exp) { handleExpKey(k); return; }

    switch (k) {
      case '0': case '1': case '2': case '3': case '4':
      case '5': case '6': case '7': case '8': case '9':
        typeDigit(k); break;
      case 'slash': typeSlash(); break;
      case 'sqrt': typeChar('\u221a'); break;
      case 'car': typeChar('^'); break;
      case 'lp': typeChar('('); break;
      case 'rp': typeChar(')'); break;
      case 'dot': typeChar('.'); break;
      case 'neg': toggleSign(); break;
      case 'del': backspace(); break;
      case 'next': arrowRight(); break;
      case 'enter': arrowDown(); break;
      case 'det': toggleDet(); break;
      case 'inv': opInv(); break;
      case 'pow': startPow(); break;
      case 'tr': opTranspose(); break;
      case 'lu': opLU(); break;
      case 'add': pressOp('+'); break;
      case 'sub': pressOp('-'); break;
      case 'mul': pressOp('*'); break;
      case 'div': pressOp('/'); break;
      case 'eq': evaluate(); break;
      default: break;
    }
  }

  keypadEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.key');
    if (!btn) return;
    handleKey(btn.dataset.k);
  });

  calcEl.addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    const r = Number(cell.dataset.r);
    const c = Number(cell.dataset.c);
    if (r === state.sel.r && c === state.sel.c && !state.exp) return;
    commitSel();
    state.exp = null;
    state.sel = { r, c };
    renderAll();
  });

  document.querySelectorAll('.chips').forEach((nav) => {
    nav.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      runChip(btn.dataset.fn);
    });
  });

  const btnSteps = $('btnSteps');
  btnSteps.classList.toggle('on', state.steps);
  btnSteps.addEventListener('click', () => {
    state.steps = !state.steps;
    btnSteps.classList.toggle('on', state.steps);
    state.panel = null;
    renderPanel();
    save();
  });

  $('btnUndo').addEventListener('click', doUndo);
  $('btnClear').addEventListener('click', () => {
    if (!state.nodes.length) return;
    pushUndo();
    state.nodes = [];
    state.ops = [];
    state.active = 0;
    state.rows = 0;
    state.cols = 0;
    state.cells = [];
    state.sel = { r: 0, c: 0 };
    state.exp = null;
    state.detView = false;
    clearDecor();
    renderAll();
  });

  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const map = {
      '+': 'add', '-': 'sub', '*': 'mul', 'x': 'mul', 'X': 'mul', '/': 'slash',
      '^': 'car', '(': 'lp', ')': 'rp', '.': 'dot', '\u221a': 'sqrt',
      '=': 'eq', 'Enter': 'eq', 'Backspace': 'del', 'ArrowRight': 'next', 'ArrowDown': 'enter'
    };
    if (/^[0-9]$/.test(e.key)) { handleKey(e.key); e.preventDefault(); return; }
    if (map[e.key] !== undefined) { handleKey(map[e.key]); e.preventDefault(); }
  });

  /* ---------------- 启动 ---------------- */
  load();
  renderAll();

  /* 注册 Service Worker：加到主屏幕后可离线使用 */
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    });
  }

  window.__app = {
    state, handleKey, runChip, renderAll, readMatrix,
    setGrid: function (cells) {
      const rows = cells.length, cols = cells[0].length;
      state.rows = rows;
      state.cols = cols;
      state.cells = cells.map((r) => r.map(String));
      state.sel = { r: 0, c: 0 };
      state.exp = null;
      state.detView = false;
      state.label = null;
      state.mark = null;
      state.lu = null;
      state.panel = null;
      state.nodes = [readMatrix(true) || Mat.zeros(1, 1)];
      state.ops = [];
      state.active = 0;
      renderAll();
    },
    select: function (r, c) { state.sel = { r, c }; renderAll(); },
    dump: function () {
      return {
        cells: state.cells,
        nodes: state.nodes.map((m) => m.a.map((r) => r.map(String))),
        ops: state.ops.slice(),
        active: state.active,
        label: state.label,
        exp: state.exp
      };
    }
  };
})();
