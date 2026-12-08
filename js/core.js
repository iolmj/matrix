/*!
 * core.js — 考研矩阵计算器 · 精确有理数运算内核
 *
 * 设计目标：
 *  1. 全程精确有理数（BigInt 分子/分母），不给 0.3333 这种答案；
 *  2. 特征值优先用「精确特征多项式 + 有理根定理」求解，浮点只作兜底；
 *  3. 可脱离浏览器在 Node 下单元测试（UMD 包装）。
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else if (root) root.MC = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const B0 = 0n, B1 = 1n;

  class MCError extends Error {}

  /* ---------------- BigInt 工具 ---------------- */

  function babs(a) { return a < B0 ? -a : a; }

  function bgcd(a, b) {
    a = babs(a); b = babs(b);
    while (b !== B0) { const t = a % b; a = b; b = t; }
    return a;
  }

  function blcm(a, b) {
    if (a === B0 || b === B0) return B0;
    return babs(a / bgcd(a, b) * b);
  }

  function bpow(base, exp) {
    let r = B1;
    while (exp > B0) {
      if (exp & B1) r *= base;
      base *= base;
      exp >>= B1;
    }
    return r;
  }

  function toBig(x) {
    if (typeof x === 'bigint') return x;
    if (typeof x === 'number') {
      if (!Number.isFinite(x) || !Number.isInteger(x)) throw new MCError('需要一个整数');
      return BigInt(x);
    }
    if (typeof x === 'string') {
      const s = x.trim().replace(/^\+/, '');
      if (!/^-?\d+$/.test(s)) throw new MCError('无法解析为整数：' + x);
      return BigInt(s);
    }
    throw new MCError('无法解析为整数');
  }

  /* ---------------- 有理数 ---------------- */

  class Frac {
    constructor(n, d) {
      n = toBig(n);
      d = d === undefined ? B1 : toBig(d);
      if (d === B0) throw new MCError('分母不能为 0');
      if (d < B0) { n = -n; d = -d; }
      if (n === B0) { this.n = B0; this.d = B1; return; }
      const g = bgcd(n, d);
      this.n = n / g;
      this.d = d / g;
    }
    static of(x) { return x instanceof Frac ? x : new Frac(x); }
    static zero() { return new Frac(B0); }
    static one() { return new Frac(B1); }
    add(o) { o = Frac.of(o); return new Frac(this.n * o.d + o.n * this.d, this.d * o.d); }
    sub(o) { o = Frac.of(o); return new Frac(this.n * o.d - o.n * this.d, this.d * o.d); }
    mul(o) { o = Frac.of(o); return new Frac(this.n * o.n, this.d * o.d); }
    div(o) { o = Frac.of(o); return new Frac(this.n * o.d, this.d * o.n); }
    neg() { return new Frac(-this.n, this.d); }
    abs() { return this.n < B0 ? this.neg() : this; }
    inv() { return new Frac(this.d, this.n); }
    isZero() { return this.n === B0; }
    isOne() { return this.n === B1 && this.d === B1; }
    isInt() { return this.d === B1; }
    isNeg() { return this.n < B0; }
    sign() { return this.n === B0 ? 0 : (this.n < B0 ? -1 : 1); }
    eq(o) { o = Frac.of(o); return this.n === o.n && this.d === o.d; }
    cmp(o) { o = Frac.of(o); const l = this.n * o.d, r = o.n * this.d; return l < r ? -1 : (l > r ? 1 : 0); }
    toNumber() { return Number(this.n) / Number(this.d); }
    toString() { return this.d === B1 ? String(this.n) : this.n + '/' + this.d; }
  }

  /* ---------------- 元素表达式解析 ----------------
   * 支持：整数、小数、分数、括号、+ − × ÷、^ 乘方、√ 开方
   * 例：3、-2/5、0.75、√2、√2/2、2^3、2^-2、2^(1/2)、(1+2)*3、2√3
   * 能整除/开尽时保持精确有理数；含无理数时退化为 1e-9 精度的有理近似（approx = true）
   */

  const APPROX_DEN = 1000000000n;

  function fromNumber(x) {
    if (!isFinite(x)) throw new MCError('数值无效');
    return new Frac(BigInt(Math.round(x * 1e9)), APPROX_DEN);
  }

  function approxV(x) {
    if (!isFinite(x)) throw new MCError('数值无效');
    return { frac: fromNumber(x), approx: true };
  }

  function exactSqrt(f) {
    if (f.sign() < 0) return null;
    const n = isqrtBig(f.n);
    if (n === null) return null;
    const d = isqrtBig(f.d);
    if (d === null) return null;
    return new Frac(n, d);
  }

  function decimalToFrac(t) {
    if (t.indexOf('.') < 0) return new Frac(BigInt(t));
    const seg = t.split('.');
    const ip = seg[0] || '0';
    const fp = seg[1] || '';
    return new Frac(BigInt((ip || '0') + (fp || '0')), bpow(10n, BigInt(fp.length)));
  }

  function addV(a, b) {
    if (a.approx || b.approx) return approxV(a.frac.toNumber() + b.frac.toNumber());
    return { frac: a.frac.add(b.frac), approx: false };
  }
  function subV(a, b) {
    if (a.approx || b.approx) return approxV(a.frac.toNumber() - b.frac.toNumber());
    return { frac: a.frac.sub(b.frac), approx: false };
  }
  function mulV(a, b) {
    if (a.approx || b.approx) return approxV(a.frac.toNumber() * b.frac.toNumber());
    return { frac: a.frac.mul(b.frac), approx: false };
  }
  function divV(a, b) {
    if (b.frac.isZero()) throw new MCError('分母不能为 0');
    if (a.approx || b.approx) return approxV(a.frac.toNumber() / b.frac.toNumber());
    return { frac: a.frac.div(b.frac), approx: false };
  }
  function sqrtV(v) {
    if (!v.approx) {
      const r = exactSqrt(v.frac);
      if (r) return { frac: r, approx: false };
    }
    const x = v.frac.toNumber();
    if (x < 0) throw new MCError('负数不能开平方');
    return approxV(Math.sqrt(x));
  }
  function powV(base, e) {
    if (e.approx) return approxV(Math.pow(base.frac.toNumber(), e.frac.toNumber()));
    const ex = e.frac;
    if (ex.isInt()) {
      const k = Number(ex.n);
      if (k === 0) return { frac: new Frac(B1), approx: false };
      if (Math.abs(k) > 64) return approxV(Math.pow(base.frac.toNumber(), k));
      let b = base.frac;
      if (k < 0) {
        if (b.isZero()) throw new MCError('0 不能取负次幂');
        b = b.inv();
      }
      let r = new Frac(B1);
      for (let i = 0; i < Math.abs(k); i++) r = r.mul(b);
      return { frac: r, approx: base.approx };
    }
    // 非整数指数：分母为 2 时先试精确开方
    if (ex.d === 2n) {
      const root = exactSqrt(base.frac);
      if (root) return powV({ frac: root, approx: base.approx }, { frac: new Frac(ex.n), approx: false });
    }
    const y = Math.pow(base.frac.toNumber(), ex.toNumber());
    if (!isFinite(y)) throw new MCError('幂运算结果无效');
    return approxV(y);
  }

  class ValueParser {
    constructor(s) { this.s = s; this.i = 0; }
    fail(msg) { throw new MCError(msg || ('无法解析：' + this.s)); }
    skip() { while (this.i < this.s.length && this.s[this.i] === ' ') this.i++; }
    cur() { this.skip(); return this.s[this.i]; }
    parse() {
      const v = this.expr();
      this.skip();
      if (this.i < this.s.length) this.fail();
      return v;
    }
    expr() {
      let v = this.term();
      for (;;) {
        const ch = this.cur();
        if (ch === '+' || ch === '-' || ch === '\u2212') {
          this.i++;
          const r = this.term();
          v = ch === '+' ? addV(v, r) : subV(v, r);
        } else break;
      }
      return v;
    }
    term() {
      let v = this.unary();
      for (;;) {
        const ch = this.cur();
        if (ch === '*' || ch === '/' || ch === '\u00d7' || ch === '\u00f7') {
          this.i++;
          const r = this.unary();
          v = (ch === '/' || ch === '\u00f7') ? divV(v, r) : mulV(v, r);
        } else if (ch === '(' || ch === '\u221a') {
          v = mulV(v, this.unary());
        } else break;
      }
      return v;
    }
    unary() {
      const ch = this.cur();
      if (ch === '-' || ch === '\u2212') { this.i++; const v = this.unary(); return { frac: v.frac.neg(), approx: v.approx }; }
      if (ch === '+') { this.i++; return this.unary(); }
      return this.power();
    }
    power() {
      const base = this.atom();
      if (this.cur() === '^') {
        this.i++;
        return powV(base, this.unary());
      }
      return base;
    }
    atom() {
      const ch = this.cur();
      if (ch === undefined) this.fail('表达式不完整');
      if (ch === '(') {
        this.i++;
        const v = this.expr();
        if (this.cur() !== ')') this.fail('括号不匹配');
        this.i++;
        return v;
      }
      if (ch === '\u221a') {
        this.i++;
        return sqrtV(this.atom());
      }
      const m = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(this.s.slice(this.i));
      if (!m) this.fail();
      this.i += m[0].length;
      return { frac: decimalToFrac(m[0]), approx: false };
    }
  }

  /** 解析元素，返回 { frac, approx } */
  function parseValue(input) {
    if (input === null || input === undefined) return { frac: new Frac(B0), approx: false };
    const s = String(input).trim()
      .replace(/[\u2212\u2013\u2014]/g, '-')
      .replace(/\s+/g, '');
    if (s === '' || s === '-' || s === '+' || s === '/' || s === '^') return { frac: new Frac(B0), approx: false };
    return new ValueParser(s).parse();
  }

  /** 解析成有理数（无理数取 1e-9 近似） */
  function parseFrac(input) { return parseValue(input).frac; }

  /* ---------------- 矩阵 ---------------- */

  class Mat {
    constructor(r, c, a) { this.r = r; this.c = c; this.a = a; }
    static zeros(r, c) {
      const a = [];
      for (let i = 0; i < r; i++) {
        const row = [];
        for (let j = 0; j < c; j++) row.push(new Frac(B0));
        a.push(row);
      }
      return new Mat(r, c, a);
    }
    static identity(n) {
      const m = Mat.zeros(n, n);
      for (let i = 0; i < n; i++) m.a[i][i] = new Frac(B1);
      return m;
    }
    static fromNumbers(arr) {
      const r = arr.length, c = arr[0].length;
      return new Mat(r, c, arr.map(row => row.map(v => new Frac(v))));
    }
    static fromStrings(arr) {
      const r = arr.length, c = arr[0].length;
      return new Mat(r, c, arr.map(row => row.map(v => parseFrac(v))));
    }
    clone() { return new Mat(this.r, this.c, this.a.map(row => row.slice())); }
    get(i, j) { return this.a[i][j]; }
    set(i, j, v) { this.a[i][j] = Frac.of(v); }
    isSquare() { return this.r === this.c; }
    isSymmetric() {
      if (!this.isSquare()) return false;
      for (let i = 0; i < this.r; i++)
        for (let j = i + 1; j < this.c; j++)
          if (!this.a[i][j].eq(this.a[j][i])) return false;
      return true;
    }
  }

  function shapeError(A, B) {
    return new MCError(`维度不匹配：左边 ${A.r}×${A.c}，右边 ${B.r}×${B.c}`);
  }

  function matAdd(A, B) {
    if (A.r !== B.r || A.c !== B.c) throw shapeError(A, B);
    const out = Mat.zeros(A.r, A.c);
    for (let i = 0; i < A.r; i++) for (let j = 0; j < A.c; j++) out.a[i][j] = A.a[i][j].add(B.a[i][j]);
    return out;
  }

  function matSub(A, B) {
    if (A.r !== B.r || A.c !== B.c) throw shapeError(A, B);
    const out = Mat.zeros(A.r, A.c);
    for (let i = 0; i < A.r; i++) for (let j = 0; j < A.c; j++) out.a[i][j] = A.a[i][j].sub(B.a[i][j]);
    return out;
  }

  function matMul(A, B) {
    if (A.c !== B.r) throw shapeError(A, B);
    const out = Mat.zeros(A.r, B.c);
    for (let i = 0; i < A.r; i++) {
      for (let k = 0; k < A.c; k++) {
        const aik = A.a[i][k];
        if (aik.isZero()) continue;
        for (let j = 0; j < B.c; j++) out.a[i][j] = out.a[i][j].add(aik.mul(B.a[k][j]));
      }
    }
    return out;
  }

  function matScale(A, f) {
    f = Frac.of(f);
    const out = Mat.zeros(A.r, A.c);
    for (let i = 0; i < A.r; i++) for (let j = 0; j < A.c; j++) out.a[i][j] = A.a[i][j].mul(f);
    return out;
  }

  function matTranspose(A) {
    const out = Mat.zeros(A.c, A.r);
    for (let i = 0; i < A.r; i++) for (let j = 0; j < A.c; j++) out.a[j][i] = A.a[i][j];
    return out;
  }

  function matEqual(A, B) {
    if (A.r !== B.r || A.c !== B.c) return false;
    for (let i = 0; i < A.r; i++) for (let j = 0; j < A.c; j++) if (!A.a[i][j].eq(B.a[i][j])) return false;
    return true;
  }

  function trace(A) {
    if (!A.isSquare()) throw new MCError('迹只对方阵定义');
    let t = new Frac(B0);
    for (let i = 0; i < A.r; i++) t = t.add(A.a[i][i]);
    return t;
  }

  /* ---------------- 消元 / 行列式 / 逆 / 秩 ---------------- */

  /** 全选主元化行最简形（精确有理数） */
  function rref(m) {
    const A = m.a.map(row => row.slice());
    const rows = m.r, cols = m.c;
    const pivots = [];
    let r = 0;
    for (let c = 0; c < cols && r < rows; c++) {
      let p = -1;
      for (let i = r; i < rows; i++) if (!A[i][c].isZero()) { p = i; break; }
      if (p < 0) continue;
      if (p !== r) { const t = A[p]; A[p] = A[r]; A[r] = t; }
      const pv = A[r][c];
      for (let j = 0; j < cols; j++) A[r][j] = A[r][j].div(pv);
      for (let i = 0; i < rows; i++) {
        if (i === r) continue;
        const f = A[i][c];
        if (f.isZero()) continue;
        for (let j = 0; j < cols; j++) A[i][j] = A[i][j].sub(f.mul(A[r][j]));
      }
      pivots.push(c);
      r++;
    }
    return { a: A, pivots, rank: r };
  }

  function rank(A) { return rref(A).rank; }

  /** Bareiss 无分数消元（整数矩阵），保证全程整除 */
  function bareissInt(B) {
    const n = B.length;
    if (n === 0) return B1;
    if (n === 1) return B[0][0];
    if (n === 2) return B[0][0] * B[1][1] - B[0][1] * B[1][0];
    const A = B.map(row => row.slice());
    let sign = B1;
    let prev = B1;
    for (let k = 0; k < n - 1; k++) {
      if (A[k][k] === B0) {
        let p = -1;
        for (let i = k + 1; i < n; i++) if (A[i][k] !== B0) { p = i; break; }
        if (p < 0) return B0;
        const t = A[k]; A[k] = A[p]; A[p] = t;
        sign = -sign;
      }
      for (let i = k + 1; i < n; i++) {
        for (let j = k + 1; j < n; j++) {
          const num = A[i][j] * A[k][k] - A[i][k] * A[k][j];
          if (num % prev !== B0) throw new MCError('内部错误：Bareiss 整除失败');
          A[i][j] = num / prev;
        }
        A[i][k] = B0;
      }
      prev = A[k][k];
    }
    return sign * A[n - 1][n - 1];
  }

  function det(A) {
    if (!A.isSquare()) throw new MCError('行列式只对方阵定义');
    const n = A.r;
    if (n === 1) return A.a[0][0];
    let scale = B1;
    const B = A.a.map(row => {
      let L = B1;
      for (const f of row) L = blcm(L, f.d);
      scale *= L;
      return row.map(f => f.n * (L / f.d));
    });
    return new Frac(bareissInt(B), scale);
  }

  /** 逆矩阵：增广矩阵 [A | I] 高斯-约当 */
  function inverse(A) {
    if (!A.isSquare()) throw new MCError('只有方阵可求逆');
    const n = A.r;
    const aug = new Mat(n, 2 * n, A.a.map((row, i) => row.concat(
      Array.from({ length: n }, (_, j) => new Frac(i === j ? B1 : B0))
    )));
    const { a, pivots } = rref(aug);
    if (pivots.some(p => p >= n) || pivots.length < n) throw new MCError('矩阵不可逆（行列式为 0）');
    const out = Mat.zeros(n, n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) out.a[i][j] = a[i][n + j];
    return out;
  }

  /** 余子式矩阵的 (i,j) 元素 */
  function cofactor(A, i, j) {
    const rows = [];
    for (let r = 0; r < A.r; r++) {
      if (r === i) continue;
      const row = [];
      for (let c = 0; c < A.c; c++) if (c !== j) row.push(A.a[r][c]);
      rows.push(row);
    }
    const d = det(new Mat(A.r - 1, A.c - 1, rows));
    return (i + j) % 2 === 0 ? d : d.neg();
  }

  /**
   * 伴随矩阵 A*：先求代数余子式矩阵 C，再转置（A* = Cᵀ）
   * 满足 A·A* = |A|·E
   */
  function adjugate(A) {
    if (!A.isSquare()) throw new MCError('伴随矩阵只对方阵定义');
    const n = A.r;
    if (n === 1) return Mat.fromNumbers([[1]]);
    const C = Mat.zeros(n, n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) C.a[i][j] = cofactor(A, i, j);
    return matTranspose(C);
  }

  /** LU 分解（部分主元），满足 P·A = L·U */
  function lu(A) {
    if (!A.isSquare()) throw new MCError('LU 分解需要方阵');
    const n = A.r;
    const U = A.clone();
    const L = Mat.zeros(n, n);
    const perm = Array.from({ length: n }, (_, i) => i);
    for (let k = 0; k < n; k++) {
      let p = k;
      for (let i = k + 1; i < n; i++) {
        if (U.a[i][k].abs().cmp(U.a[p][k].abs()) > 0) p = i;
      }
      if (U.a[p][k].isZero()) throw new MCError(`第 ${k + 1} 列主元为 0，矩阵奇异`);
      if (p !== k) {
        let t = U.a[k]; U.a[k] = U.a[p]; U.a[p] = t;
        const tmp = perm[k]; perm[k] = perm[p]; perm[p] = tmp;
        for (let j = 0; j < k; j++) { const x = L.a[k][j]; L.a[k][j] = L.a[p][j]; L.a[p][j] = x; }
      }
      L.a[k][k] = new Frac(B1);
      for (let i = k + 1; i < n; i++) {
        const f = U.a[i][k].div(U.a[k][k]);
        L.a[i][k] = f;
        for (let j = k; j < n; j++) U.a[i][j] = U.a[i][j].sub(f.mul(U.a[k][j]));
      }
    }
    return { L, U, perm };
  }

  /** 整数幂；负幂先求逆 */
  function power(A, k) {
    if (!A.isSquare()) throw new MCError('只有方阵可求幂');
    k = toBig(k);
    if (k < B0) { A = inverse(A); k = -k; }
    let result = Mat.identity(A.r);
    let base = A.clone();
    while (k > B0) {
      if (k & B1) result = matMul(result, base);
      base = matMul(base, base);
      k >>= B1;
    }
    return result;
  }

  /* ---------------- 多项式（系数从高次到低次） ---------------- */

  function polyEval(p, x) {
    x = Frac.of(x);
    let acc = new Frac(B0);
    for (let i = 0; i < p.length; i++) acc = acc.mul(x).add(p[i]);
    return acc;
  }

  function polyDeg(p) { return p.length - 1; }

  /** 由根 r 整除 (x - r)，返回商 */
  function polyDeflate(p, r) {
    const q = [p[0]];
    for (let i = 1; i < p.length - 1; i++) q.push(p[i].add(q[i - 1].mul(r)));
    return q;
  }

  /** Faddeev–LeVerrier：返回 [1, c1, ..., cn]，即 |λI − A| = λⁿ + c1λⁿ⁻¹ + … + cn */
  function charpoly(A) {
    if (!A.isSquare()) throw new MCError('特征多项式只对方阵定义');
    const n = A.r;
    if (n === 1) return [new Frac(B1), A.a[0][0].neg()];
    const I = Mat.identity(n);
    let M = Mat.zeros(n, n);
    const c = [new Frac(B1)];
    for (let k = 1; k <= n; k++) {
      M = matAdd(matMul(A, M), matScale(I, c[k - 1]));
      const tr = trace(matMul(A, M));
      c.push(tr.neg().div(new Frac(k)));
    }
    return c;
  }

  /** 把有理系数多项式化为本原整系数多项式 */
  function toIntegerPoly(p) {
    let L = B1;
    for (const c of p) L = blcm(L, c.d);
    let ints = p.map(c => c.n * (L / c.d));
    let g = B0;
    for (const v of ints) g = bgcd(g, v);
    if (g === B0) g = B1;
    return { coeffs: ints.map(v => v / g) };
  }

  /** 正因数枚举（上限 1e12，超限放弃） */
  function divisors(n) {
    n = babs(n);
    if (n === B0) return [B1];
    if (n > 1000000000000n) return null;
    const out = [];
    for (let d = B1; d * d <= n; d++) {
      if (n % d === B0) {
        out.push(d);
        if (d * d !== n) out.push(n / d);
      }
    }
    return out;
  }

  /** 找一个有理根，找不到返回 null */
  function findRationalRoot(p) {
    if (polyDeg(p) <= 0) return null;
    // 常数项为 0 → 根 0
    if (p[p.length - 1].isZero()) return new Frac(B0);
    // 先试小整数（考研题九成命中，且能最先拿到漂亮答案）
    for (let k = 1n; k <= 40n; k++) {
      for (const s of [1n, -1n]) {
        const x = new Frac(s * k);
        if (polyEval(p, x).isZero()) return x;
      }
    }
    // 有理根定理：±p/q
    const { coeffs } = toIntegerPoly(p);
    const a0 = coeffs[coeffs.length - 1];
    const an = coeffs[0];
    const ps = divisors(a0);
    const qs = divisors(an);
    if (!ps || !qs) return null;
    const cands = [];
    for (const q of qs) {
      for (const pn of ps) {
        const f = new Frac(pn, q);
        cands.push(f);
        cands.push(f.neg());
      }
    }
    cands.sort((x, y) => x.abs().cmp(y.abs()));
    for (const x of cands) if (polyEval(p, x).isZero()) return x;
    return null;
  }

  /** 整数平方根；完全平方返回根，否则返回 null */
  function isqrtBig(n) {
    if (n < B0) return null;
    if (n === B0) return B0;
    if (n < 2n) return n;
    const bits = n.toString(2).length;
    let x = B1 << BigInt((bits >> 1) + 1);
    for (;;) {
      const y = (x + n / x) >> B1;
      if (y >= x) break;
      x = y;
    }
    return x * x === n ? x : null;
  }

  /** 化简 √f = k√m（m 无平方因子），k 为有理数 */
  function sqrtSimplify(f) {
    f = Frac.of(f);
    if (f.sign() < 0) throw new MCError('负数不能开平方');
    if (f.isZero()) return { k: new Frac(B0), m: B1 };
    // √(n/d) = √(n·d)/d
    const N = f.n * f.d;
    let k = B1, m = N;
    for (let d = 2n; d * d <= m; d++) {
      while (m % (d * d) === B0) { m /= d * d; k *= d; }
      if (d > 100000n) break;
    }
    const sq = isqrtBig(m);
    if (sq !== null && sq > B1) { k *= sq; m = B1; }
    return { k: new Frac(k, f.d), m };
  }

  /* ---------------- 数值兜底：Durand–Kerner ---------------- */

  function polyRootsNumeric(cs) {
    const n = cs.length - 1;
    if (n <= 0) return [];
    if (n === 1) return [{ re: -cs[1] / cs[0], im: 0 }];
    const a = cs.map(c => Number(c));
    const lead = a[0];
    for (let i = 0; i < a.length; i++) a[i] /= lead;
    let radius = 0;
    for (let i = 1; i < a.length; i++) radius = Math.max(radius, Math.abs(a[i]));
    radius = 1 + radius;
    let roots = [];
    for (let k = 0; k < n; k++) {
      const ang = 2 * Math.PI * k / n + 0.35;
      roots.push({ re: radius * Math.cos(ang), im: radius * Math.sin(ang) });
    }
    const evalP = (z) => {
      let re = 0, im = 0;
      for (let i = 0; i < a.length; i++) {
        const nre = re * z.re - im * z.im + a[i];
        const nim = re * z.im + im * z.re;
        re = nre; im = nim;
      }
      return { re, im };
    };
    for (let iter = 0; iter < 400; iter++) {
      let maxd = 0;
      const next = roots.map((z, i) => {
        const pz = evalP(z);
        let dre = 1, dim = 0;
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          const dzre = z.re - roots[j].re, dzim = z.im - roots[j].im;
          const nre = dre * dzre - dim * dzim;
          const nim = dre * dzim + dim * dzre;
          dre = nre; dim = nim;
        }
        const den = dre * dre + dim * dim;
        if (den < 1e-300) return z;
        const qre = (pz.re * dre + pz.im * dim) / den;
        const qim = (pz.im * dre - pz.re * dim) / den;
        maxd = Math.max(maxd, Math.hypot(qre, qim));
        return { re: z.re - qre, im: z.im - qim };
      });
      roots = next;
      if (maxd < 1e-13) break;
    }
    return roots;
  }

  /* ---------------- 特征值与特征向量 ---------------- */

  /** 精确 λ 的零空间基（列向量，Frac 的数组） */
  function nullspaceExact(m) {
    const { a, pivots } = rref(m);
    const cols = m.c;
    const isPivot = new Array(cols).fill(false);
    for (const p of pivots) isPivot[p] = true;
    const basis = [];
    for (let f = 0; f < cols; f++) {
      if (isPivot[f]) continue;
      const v = new Array(cols).fill(null).map(() => new Frac(B0));
      v[f] = new Frac(B1);
      for (let i = 0; i < pivots.length; i++) v[pivots[i]] = a[i][f].neg();
      basis.push(v);
    }
    return basis;
  }

  /** (λI − A) 的数值形式，供数值零空间使用 */
  function shiftedDouble(M, lam) {
    const n = M.r;
    const out = [];
    for (let i = 0; i < n; i++) {
      const row = [];
      for (let j = 0; j < n; j++) row.push((i === j ? lam : 0) - M.a[i][j].toNumber());
      out.push(row);
    }
    return out;
  }

  /** 数值零空间（输入 double 矩阵，返回单位化后的向量） */
  function nullspaceNumeric(Anum) {
    const rows = Anum.length, cols = Anum[0].length;
    const A = Anum.map(r => r.map(v => (v && typeof v.toNumber === 'function') ? v.toNumber() : Number(v)));
    let scale = 0;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) scale = Math.max(scale, Math.abs(A[i][j]));
    if (scale === 0) scale = 1;
    const tol = 1e-7 * scale;
    const pivots = [];
    let r = 0;
    for (let c = 0; c < cols && r < rows; c++) {
      let p = r;
      for (let i = r; i < rows; i++) if (Math.abs(A[i][c]) > Math.abs(A[p][c])) p = i;
      if (Math.abs(A[p][c]) <= tol) continue;
      if (p !== r) { const t = A[p]; A[p] = A[r]; A[r] = t; }
      const pv = A[r][c];
      for (let j = 0; j < cols; j++) A[r][j] /= pv;
      for (let i = 0; i < rows; i++) {
        if (i === r) continue;
        const f = A[i][c];
        if (Math.abs(f) <= tol) continue;
        for (let j = 0; j < cols; j++) A[i][j] -= f * A[r][j];
      }
      pivots.push(c);
      r++;
    }
    const isPivot = new Array(cols).fill(false);
    for (const p of pivots) isPivot[p] = true;
    const basis = [];
    for (let f = 0; f < cols; f++) {
      if (isPivot[f]) continue;
      const v = new Array(cols).fill(0);
      v[f] = 1;
      for (let i = 0; i < pivots.length; i++) v[pivots[i]] = -A[i][f];
      let norm = 0;
      for (const x of v) norm += x * x;
      norm = Math.sqrt(norm) || 1;
      basis.push(v.map(x => x / norm));
    }
    return basis;
  }

  /** 把有理向量化为「整数、互素、首非零元为正」的漂亮形式 */
  function prettifyVector(v) {
    let L = B1;
    for (const f of v) L = blcm(L, f.d);
    let ints = v.map(f => f.n * (L / f.d));
    let g = B0;
    for (const x of ints) g = bgcd(g, x);
    if (g === B0) g = B1;
    ints = ints.map(x => x / g);
    const first = ints.find(x => x !== B0);
    if (first !== undefined && first < B0) ints = ints.map(x => -x);
    return ints.map(x => new Frac(x));
  }

  function matFromVec(v) {
    return new Mat(v.length, 1, v.map(x => [Frac.of(x)]));
  }

  /**
   * 特征值与特征向量
   * 返回：
   *  items: [{ kind:'exact'|'surd'|'numeric'|'complex', ... , mult, geoMult, vectors }]
   */
  function eigen(M) {
    if (!M.isSquare()) throw new MCError('特征值只对方阵定义');
    const n = M.r;
    const cp = charpoly(M);
    const I = Mat.identity(n);

    // 1. 精确有理根
    let rest = cp.slice();
    const exactRoots = [];
    while (polyDeg(rest) >= 1) {
      const r = findRationalRoot(rest);
      if (r === null) break;
      exactRoots.push(r);
      rest = polyDeflate(rest, r);
    }

    // 合并重根
    const groups = [];
    for (const r of exactRoots) {
      const g = groups.find(g => g.value.eq(r));
      if (g) g.mult++;
      else groups.push({ value: r, mult: 1 });
    }

    const items = groups.map(g => {
      const lambda = g.value;
      const shift = matSub(matScale(I, lambda), M);
      const basis = nullspaceExact(shift);
      return {
        kind: 'exact',
        value: lambda,
        mult: g.mult,
        vectors: basis.map(prettifyVector),
        geoMult: basis.length
      };
    });

    // 2. 剩余因式
    const deg = polyDeg(rest);
    if (deg >= 1) {
      if (deg === 1) {
        const root = rest[1].neg().div(rest[0]);
        const basis = nullspaceExact(matSub(matScale(I, root), M));
        items.push({ kind: 'exact', value: root, mult: 1, vectors: basis.map(prettifyVector), geoMult: basis.length });
      } else if (deg === 2) {
        const a = rest[0], b = rest[1], c = rest[2];
        const twoA = new Frac(2).mul(a);
        const D = b.mul(b).sub(new Frac(4).mul(a).mul(c));
        if (D.sign() < 0) {
          const re = b.neg().toNumber() / twoA.toNumber();
          const im = Math.sqrt(-D.toNumber()) / Math.abs(twoA.toNumber());
          items.push({ kind: 'complex', re, im, mult: 2, vectors: [], geoMult: 0 });
        } else if (D.isZero()) {
          const root = b.neg().div(twoA);
          const basis = nullspaceExact(matSub(matScale(I, root), M));
          items.push({ kind: 'exact', value: root, mult: 2, vectors: basis.map(prettifyVector), geoMult: basis.length });
        } else {
          const sd = sqrtSimplify(D);
          if (sd.m === B1) {
            // 判别式为完全平方 → 两个精确有理根
            for (const s of [1, -1]) {
              const root = b.neg().add(s > 0 ? sd.k : sd.k.neg()).div(twoA);
              const basis = nullspaceExact(matSub(matScale(I, root), M));
              items.push({ kind: 'exact', value: root, mult: 1, vectors: basis.map(prettifyVector), geoMult: basis.length });
            }
          } else {
            // 无理根：λ = −b/(2a) ± (k/(2a))√m
            for (const s of [1, -1]) {
              const coefB = b.neg().div(twoA);
              const coefS = sd.k.div(twoA).mul(new Frac(s));
              const approx = coefB.toNumber() + coefS.toNumber() * Math.sqrt(Number(sd.m));
              const basis = nullspaceNumeric(shiftedDouble(M, approx));
              items.push({
                kind: 'surd',
                coefB, coefS, m: sd.m, approx,
                mult: 1, vectors: basis, geoMult: basis.length
              });
            }
          }
        }
      } else {
        // ≥3 次：数值求解
        const roots = polyRootsNumeric(rest);
        const tol = 1e-7;
        const merged = [];
        for (const z of roots) {
          const isReal = Math.abs(z.im) <= tol * (1 + Math.abs(z.re));
          const key = isReal ? { re: z.re, im: 0 } : z;
          const hit = merged.find(o => Math.abs(o.re - key.re) < 1e-6 && Math.abs(o.im - key.im) < 1e-6);
          if (hit) hit.mult++;
          else merged.push({ re: key.re, im: key.im, mult: 1 });
        }
        for (const z of merged) {
          if (Math.abs(z.im) > tol * (1 + Math.abs(z.re))) {
            items.push({ kind: 'complex', re: z.re, im: z.im, mult: z.mult, vectors: [], geoMult: 0 });
            continue;
          }
          const basis = nullspaceNumeric(shiftedDouble(M, z.re));
          items.push({ kind: 'numeric', approx: z.re, mult: z.mult, vectors: basis, geoMult: basis.length });
        }
      }
    }

    // 排序：按数值升序（近似）
    const numericOf = (it) => {
      if (it.kind === 'exact') return it.value.toNumber();
      if (it.kind === 'surd' || it.kind === 'numeric') return it.approx;
      return it.re;
    };
    items.sort((x, y) => numericOf(x) - numericOf(y));

    return { poly: cp, items, rest: polyDeg(rest) >= 1 ? rest : null };
  }

  /* ---------------- 实对称矩阵正交对角化 ---------------- */

  /**
   * 返回 { cols: [{ vec: Frac[], n2: Frac }], values: [{...}] }
   * 正交矩阵 Q 的第 j 列为 vec / √n2
   */
  function orthonormalBasis(M) {
    if (!M.isSquare() || !M.isSymmetric()) throw new MCError('正交对角化只适用于实对称矩阵');
    const n = M.r;
    const I = Mat.identity(n);
    const cp = charpoly(M);
    let rest = cp.slice();
    const roots = [];
    while (polyDeg(rest) >= 1) {
      const r = findRationalRoot(rest);
      if (r === null) break;
      roots.push(r);
      rest = polyDeflate(rest, r);
    }
    if (polyDeg(rest) >= 1) throw new MCError('该矩阵特征值含无理数，暂不支持精确正交对角化');

    // 去重
    const groups = [];
    for (const r of roots) {
      const g = groups.find(g => g.value.eq(r));
      if (g) g.mult++;
      else groups.push({ value: r, mult: 1 });
    }
    groups.sort((x, y) => x.value.cmp(y.value));

    const cols = [];
    const values = [];
    for (const g of groups) {
      const shift = matSub(matScale(I, g.value), M);
      const basis = nullspaceExact(shift).map(prettifyVector);
      // 组内 Schmidt 正交化
      const ortho = [];
      for (const v of basis) { ortho.push(schmidt(ortho, v)); }
      for (const v of ortho) {
        let n2 = new Frac(B0);
        for (const x of v) n2 = n2.add(x.mul(x));
        cols.push({ vec: v, n2 });
        values.push(g.value);
      }
    }
    return { cols, values };
  }

  function dotFrac(u, v) {
    let s = new Frac(B0);
    for (let i = 0; i < u.length; i++) s = s.add(u[i].mul(v[i]));
    return s;
  }

  function schmidt(prev, v) {
    let w = v.slice();
    for (const u of prev) {
      const n2 = dotFrac(u, u);
      if (n2.isZero()) continue;
      const f = dotFrac(w, u).div(n2);
      w = w.map((x, i) => x.sub(f.mul(u[i])));
    }
    return prettifyVector(w);
  }

  /* ---------------- 带过程的行最简形 ---------------- */

  const SUB_DIGITS = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];

  function subNum(n) {
    return String(n).split('').map((c) => SUB_DIGITS[+c] || c).join('');
  }

  /** 行变换里系数的写法：正数直接写，负数/分数加括号 */
  function coefText(f) {
    if (f.isInt() && f.sign() > 0) return f.toString();
    return '(' + f.toString() + ')';
  }

  /** 高斯-约当消元，逐步记录行变换与中间矩阵 */
  function rrefSteps(m) {
    const A = m.a.map((r) => r.slice());
    const rows = m.r, cols = m.c;
    const steps = [];
    const snap = (desc) => steps.push({ desc, mat: new Mat(rows, cols, A.map((r) => r.slice())) });
    const pivots = [];
    let r = 0;
    for (let c = 0; c < cols && r < rows; c++) {
      let p = -1;
      for (let i = r; i < rows; i++) if (!A[i][c].isZero()) { p = i; break; }
      if (p < 0) continue;
      if (p !== r) {
        const t = A[p]; A[p] = A[r]; A[r] = t;
        snap('r' + subNum(r + 1) + ' ↔ r' + subNum(p + 1));
      }
      const pv = A[r][c];
      if (!pv.isOne()) {
        for (let j = 0; j < cols; j++) A[r][j] = A[r][j].div(pv);
        snap('r' + subNum(r + 1) + ' × ' + coefText(new Frac(B1).div(pv)));
      }
      for (let i = 0; i < rows; i++) {
        if (i === r) continue;
        const f = A[i][c];
        if (f.isZero()) continue;
        for (let j = 0; j < cols; j++) A[i][j] = A[i][j].sub(f.mul(A[r][j]));
        const cAbs = f.abs();
        snap('r' + subNum(i + 1) + (f.sign() < 0 ? ' + ' : ' − ')
          + (cAbs.isOne() ? '' : coefText(cAbs)) + 'r' + subNum(r + 1));
      }
      pivots.push(c);
      r++;
    }
    return { steps, mat: new Mat(rows, cols, A), pivots, rank: r };
  }

  /* ---------------- 解线性方程组 ---------------- */

  /**
   * 增广矩阵 [A|b] → 通解
   * type: 'unique' | 'infinite' | 'none'
   */
  function solveLinear(aug) {
    if (aug.c < 2) throw new MCError('请把方程写成增广矩阵 [A|b]，至少 2 列');
    const m = aug.r, n = aug.c - 1;
    const A = new Mat(m, n, aug.a.map((r) => r.slice(0, n)));
    const res = rrefSteps(aug);
    const R = res.mat;
    const rA = rank(A);
    const rAug = res.rank;
    const out = { m, n, rA, rAug, rref: R, steps: res.steps, pivots: res.pivots };

    if (rA < rAug) { out.type = 'none'; return out; }

    const isPivot = new Array(n).fill(false);
    for (const p of res.pivots) if (p < n) isPivot[p] = true;
    const freeVars = [];
    for (let j = 0; j < n; j++) if (!isPivot[j]) freeVars.push(j);

    const particular = new Array(n).fill(null).map(() => new Frac(B0));
    for (let i = 0; i < res.pivots.length; i++) {
      if (res.pivots[i] < n) particular[res.pivots[i]] = R.a[i][n];
    }
    out.particular = particular;
    out.freeVars = freeVars;

    if (freeVars.length === 0) {
      out.type = 'unique';
    } else {
      out.type = 'infinite';
      out.basis = freeVars.map((f) => {
        const v = new Array(n).fill(null).map(() => new Frac(B0));
        v[f] = new Frac(B1);
        for (let i = 0; i < res.pivots.length; i++) {
          if (res.pivots[i] < n) v[res.pivots[i]] = R.a[i][f].neg();
        }
        return v;
      });
    }
    return out;
  }

  /* ---------------- 相似对角化 ---------------- */

  function diagonalize(M) {
    if (!M.isSquare()) throw new MCError('只有方阵才谈得上相似对角化');
    const n = M.r;
    const eig = eigen(M);
    if (!eig.items.every((it) => it.kind === 'exact')) {
      return { ok: false, reason: '特征值含无理数或复数，本工具只给出有理特征值情形的精确 P', eigen: eig };
    }
    const cols = [];
    const vals = [];
    for (const it of eig.items) {
      if (it.geoMult < it.mult) {
        return {
          ok: false,
          reason: `λ = ${it.value} 的几何重数 ${it.geoMult} < 代数重数 ${it.mult}，矩阵不可对角化`,
          eigen: eig
        };
      }
      for (const v of it.vectors) { cols.push(v); vals.push(it.value); }
    }
    if (cols.length !== n) return { ok: false, reason: '线性无关的特征向量不足 n 个', eigen: eig };

    const P = Mat.zeros(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) P.a[i][j] = cols[j][i];
    const L = Mat.zeros(n, n);
    for (let i = 0; i < n; i++) L.a[i][i] = vals[i];

    let check = false;
    try {
      check = matEqual(matMul(matMul(inverse(P), M), P), L);
    } catch (e) { check = false; }
    return { ok: true, P, L, values: vals, vectors: cols, check, eigen: eig };
  }

  /* ---------------- 二次型 ---------------- */

  function quadraticForm(M) {
    if (!M.isSquare()) throw new MCError('二次型的矩阵必须是方阵');
    if (!M.isSymmetric()) throw new MCError('二次型的矩阵必须是对称矩阵');
    const n = M.r;
    const minors = [];
    for (let k = 1; k <= n; k++) {
      const sub = new Mat(k, k, M.a.slice(0, k).map((r) => r.slice(0, k)));
      minors.push(det(sub));
    }
    const eig = eigen(M);
    let pos = 0, neg = 0, zero = 0;
    for (const it of eig.items) {
      if (it.kind === 'complex') continue;
      const v = it.kind === 'exact' ? it.value.toNumber() : it.approx;
      if (v > 1e-9) pos += it.mult;
      else if (v < -1e-9) neg += it.mult;
      else zero += it.mult;
    }

    const allNonZero = minors.every((d) => !d.isZero());
    let byMinors = null;
    if (allNonZero) {
      if (minors.every((d) => d.sign() > 0)) byMinors = 'positive';
      else if (minors.every((d, i) => d.sign() === (i % 2 === 0 ? -1 : 1))) byMinors = 'negative';
      else byMinors = 'indefinite';
    }

    let verdict = byMinors;
    if (!verdict) {
      if (pos === n) verdict = 'positive';
      else if (neg === n) verdict = 'negative';
      else if (neg === 0 && zero > 0) verdict = 'semipositive';
      else if (pos === 0 && zero > 0) verdict = 'seminegative';
      else verdict = 'indefinite';
    }
    return { minors, allNonZero, byMinors, verdict, pos, neg, zero, rank: pos + neg, eigen: eig };
  }

  /* ---------------- 顶层分析入口 ---------------- */

  function analyze(M) {
    const out = {
      n: M.r,
      square: M.isSquare(),
      symmetric: M.isSquare() && M.isSymmetric(),
      det: null, trace: null, rank: rank(M)
    };
    if (out.square) {
      out.det = det(M);
      out.trace = trace(M);
      out.charpoly = charpoly(M);
      try {
        out.eigen = eigen(M);
      } catch (e) {
        out.eigenError = e.message;
      }
      if (out.symmetric) {
        try {
          out.diag = orthonormalBasis(M);
        } catch (e) {
          out.diagError = e.message;
        }
      }
    }
    return out;
  }

  return {
    MCError, Frac, Mat, parseFrac, parseValue,
    matAdd, matSub, matMul, matScale, matTranspose, matEqual, matFromVec,
    det, rank, inverse, lu, power, trace, rref,
    cofactor, adjugate,
    rrefSteps, solveLinear, diagonalize, quadraticForm,
    charpoly, polyEval, polyDeg, polyDeflate, findRationalRoot,
    eigen, orthonormalBasis, analyze, prettifyVector,
    sqrtSimplify, isqrtBig, polyRootsNumeric
  };
});
