/* Node 单元测试：node test/core.test.js */
'use strict';
const MC = require('../js/core.js');
const { Frac, Mat, parseFrac, det, inverse, rank, lu, power, charpoly, eigen, orthonormalBasis, matMul, matSub, matScale, analyze, matTranspose } = MC;

let pass = 0, fail = 0;
const failures = [];
function ok(cond, name, extra) {
  if (cond) { pass++; return; }
  fail++; failures.push(name + (extra ? '  → ' + extra : ''));
}
function eq(a, b, name) {
  const A = String(a), B = String(b);
  ok(A === B, name, `得到 ${A}，期望 ${B}`);
}
function near(a, b, tol, name) {
  ok(Math.abs(a - b) <= tol, name, `得到 ${a}，期望 ≈ ${b}`);
}

/* ---------- 参考实现：余子式展开求行列式 ---------- */
function detRef(a) {
  const n = a.length;
  if (n === 1) return a[0][0];
  let s = 0;
  for (let j = 0; j < n; j++) {
    const minor = a.slice(1).map(row => row.filter((_, c) => c !== j));
    s += (j % 2 ? -1 : 1) * a[0][j] * detRef(minor);
  }
  return s;
}

/* ---------- 1. 有理数 ---------- */
eq(new Frac(2, 4), '1/2', '约分');
eq(new Frac(-6, -8), '3/4', '负号归一');
eq(new Frac(1, 3).add(new Frac(1, 6)), '1/2', '分数加法');
eq(new Frac(2, 3).mul(new Frac(3, 2)), '1', '分数乘法');
eq(new Frac(1, 3).sub(new Frac(1, 3)), '0', '分数减法归零');
eq(parseFrac('-3/4'), '-3/4', '解析负分数');
eq(parseFrac('0.25'), '1/4', '解析小数');
eq(parseFrac(''), '0', '空串当 0');

/* ---------- 2. 行列式 ---------- */
eq(det(Mat.fromNumbers([[1, 2], [3, 4]])), '-2', '2×2 行列式');
eq(det(Mat.fromNumbers([[1, 2, 3], [4, 5, 6], [7, 8, 10]])), '-3', '3×3 行列式');
eq(det(Mat.fromNumbers([[1, 2], [2, 4]])), '0', '奇异矩阵行列式为 0');
eq(det(Mat.fromStrings([['1/2', '1'], ['1', '3']])), '1/2', '含分数矩阵行列式 = 1/2');
eq(det(Mat.fromStrings([['1/2', '1/3'], ['1/4', '1/5']])), '1/60', '分数矩阵行列式精确值');

/* 随机整数矩阵：与余子式展开交叉验证 */
let rngState = 12345;
function rnd(n) { rngState = (rngState * 1103515245 + 12345) & 0x7fffffff; return rngState % n; }
for (let trial = 0; trial < 40; trial++) {
  const n = 2 + (trial % 3);
  const a = [];
  for (let i = 0; i < n; i++) { const row = []; for (let j = 0; j < n; j++) row.push(rnd(9) - 4); a.push(row); }
  const got = Number(det(Mat.fromNumbers(a)).toString());
  const want = detRef(a);
  ok(got === want, `随机 ${n}×${n} 行列式`, `${JSON.stringify(a)} 得到 ${got} 期望 ${want}`);
}

/* ---------- 3. 逆矩阵 ---------- */
{
  const A = Mat.fromNumbers([[1, 2, 3], [0, 1, 4], [5, 6, 0]]);
  const Ai = inverse(A);
  ok(MC.matEqual(matMul(A, Ai), Mat.identity(3)), 'A·A⁻¹ = I');
  eq(Ai.a[0][0], '-24', '逆矩阵元素 (1,1)');
  eq(Ai.a[0][1], '18', '逆矩阵元素 (1,2)');
  eq(Ai.a[2][2], '1', '逆矩阵元素 (3,3)');
}
{
  const A = Mat.fromStrings([['2', '1'], ['1', '1']]);
  const Ai = inverse(A);
  eq(Ai.a[0][0], '1', '2×2 逆 (1,1)');
  eq(Ai.a[0][1], '-1', '2×2 逆 (1,2)');
}
{
  let threw = false;
  try { inverse(Mat.fromNumbers([[1, 2], [2, 4]])); } catch (e) { threw = true; }
  ok(threw, '奇异矩阵求逆应报错');
}

/* ---------- 4. 秩 ---------- */
eq(rank(Mat.fromNumbers([[1, 2, 3], [2, 4, 6], [1, 1, 1]])), '2', '秩 = 2');
eq(rank(Mat.fromNumbers([[1, 2], [3, 4]])), '2', '满秩');
eq(rank(Mat.zeros(3, 3)), '0', '零矩阵秩为 0');

/* ---------- 5. LU ---------- */
{
  const A = Mat.fromNumbers([[2, 1, 1], [4, -6, 0], [-2, 7, 2]]);
  const { L, U, perm } = lu(A);
  const P = Mat.zeros(3, 3);
  for (let i = 0; i < 3; i++) P.a[i][perm[i]] = new Frac(1);
  ok(MC.matEqual(matMul(P, A), matMul(L, U)), 'P·A = L·U');
}

/* ---------- 6. 幂 ---------- */
{
  const A = Mat.fromNumbers([[1, 1], [0, 1]]);
  const A3 = power(A, 3);
  ok(MC.matEqual(A3, Mat.fromNumbers([[1, 3], [0, 1]])), 'A³');
  ok(MC.matEqual(power(A, 0), Mat.identity(2)), 'A⁰ = I');
  ok(MC.matEqual(power(A, -1), inverse(A)), 'A⁻¹');
}

/* ---------- 7. 特征多项式 ---------- */
{
  const A = Mat.fromNumbers([[1, 2], [3, 4]]);
  const p = charpoly(A);
  eq(p.map(String).join(' '), '1 -5 -2', '2×2 特征多项式 λ²-5λ-2');
}
{
  const A = Mat.fromNumbers([[2, 1, 1], [1, 2, 1], [1, 1, 2]]);
  const p = charpoly(A);
  eq(p.map(String).join(' '), '1 -6 9 -4', '3×3 特征多项式 λ³-6λ²+9λ-4');
}
{
  // 恒等式：p(λ) = det(λI − A)，取多个 λ 精确验证
  const A = Mat.fromNumbers([[3, -1, 2], [0, 5, 1], [2, 0, -1]]);
  const p = charpoly(A);
  const I = Mat.identity(3);
  let allOk = true;
  for (const t of [0, 1, -2, 7, 100]) {
    const lambda = new Frac(t);
    const lhs = det(matSub(matScale(I, lambda), A));
    const rhs = MC.polyEval(p, lambda);
    if (!lhs.eq(rhs)) allOk = false;
  }
  ok(allOk, '特征多项式与 det(λI−A) 逐点相等');
}

/* 辅助：验证 A·v = λ·v */
function checkEigen(A, lambdaFrac, v) {
  const Mv = matMul(A, MC.matFromVec(v));
  const Lv = MC.matFromVec(v.map(x => x.mul(lambdaFrac)));
  return MC.matEqual(Mv, Lv);
}

/* ---------- 8. 特征值与特征向量 ---------- */
{
  const A = Mat.fromNumbers([[1, 2], [2, 1]]);
  const r = eigen(A);
  const vals = r.items.map(i => i.value.toString()).sort();
  eq(vals.join(','), '-1,3', '对称 2×2 特征值 -1,3');
  for (const it of r.items) {
    ok(it.vectors.length > 0, '每个特征值至少有一个特征向量');
    for (const v of it.vectors) ok(checkEigen(A, it.value, v), 'A·ξ = λ·ξ (λ=' + it.value + ')');
  }
}
{
  const A = Mat.fromNumbers([[2, 1, 1], [1, 2, 1], [1, 1, 2]]);
  const r = eigen(A);
  const pairs = r.items.map(i => `${i.value}×${i.mult}`).sort();
  eq(pairs.join(','), '1×2,4×1', '3×3 对称：λ=1(二重)，λ=4');
  const one = r.items.find(i => i.value.toString() === '1');
  eq(one.geoMult, '2', 'λ=1 的几何重数 = 2');
  for (const it of r.items) for (const v of it.vectors) ok(checkEigen(A, it.value, v), '3×3 特征向量校验');
}
{
  const A = Mat.fromNumbers([[2, 0, 0], [0, 3, 0], [0, 0, 4]]);
  const r = eigen(A);
  eq(r.items.map(i => i.value.toString()).join(','), '2,3,4', '对角阵特征值');
}
{
  // 缺陷矩阵：λ=1 二重，但几何重数只有 1
  const A = Mat.fromNumbers([[1, 1], [0, 1]]);
  const r = eigen(A);
  eq(r.items.length, '1', '缺陷矩阵只有一个特征值');
  eq(r.items[0].mult, '2', '代数重数 2');
  eq(r.items[0].geoMult, '1', '几何重数 1（不可对角化）');
}
{
  // 旋转阵：无实特征值
  const A = Mat.fromNumbers([[0, -1], [1, 0]]);
  const r = eigen(A);
  ok(r.items.some(i => i.kind === 'complex'), '旋转阵应给出复特征值');
  ok(r.items.every(i => i.vectors.length === 0), '复特征值不产实特征向量');
}
{
  // 无理特征值：黄金比例
  const A = Mat.fromNumbers([[0, 1], [1, 1]]);
  const r = eigen(A);
  const s = r.items.filter(i => i.kind === 'surd');
  eq(s.length, '2', '应得两个无理特征值');
  const vals = s.map(i => i.approx);
  near(Math.min(...vals), -0.6180339887, 1e-6, '黄金比例共轭 (负)');
  near(Math.max(...vals), 1.6180339887, 1e-6, '黄金比例 (正)');
}
{
  // 三重特征值 + 分数元素
  const A = Mat.fromNumbers([[3, 0, 0], [1, 3, 0], [0, 1, 3]]);
  const r = eigen(A);
  eq(r.items.length, '1', '三重特征值合并为一组');
  eq(r.items[0].mult, '3', '代数重数 3');
}

/* ---------- 9. 实对称正交对角化 ---------- */
{
  const A = Mat.fromNumbers([[2, 1, 1], [1, 2, 1], [1, 1, 2]]);
  const { cols, values } = orthonormalBasis(A);
  eq(cols.length, '3', 'Q 有三列');
  // 正交性：任意两列内积为 0，自身为 1
  for (let i = 0; i < cols.length; i++) {
    for (let j = 0; j < cols.length; j++) {
      const s = cols[i].vec.reduce((acc, x, k) => acc.add(x.mul(cols[j].vec[k])), new Frac(0));
      // 内积 / (√n2i·√n2j) 应为 δij
      const denom = Math.sqrt(cols[i].n2.toNumber() * cols[j].n2.toNumber());
      const val = s.toNumber() / denom;
      near(val, i === j ? 1 : 0, 1e-10, `Q 第 ${i + 1},${j + 1} 列正交性`);
    }
  }
  // 数值验证 QᵀAQ = Λ
  const n = 3;
  const Q = [];
  for (let i = 0; i < n; i++) { Q.push([]); for (let j = 0; j < n; j++) Q[i].push(cols[j].vec[i].toNumber() / Math.sqrt(cols[j].n2.toNumber())); }
  const a = A.a.map(r => r.map(x => x.toNumber()));
  let okAll = true;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    let s = 0;
    for (let k = 0; k < n; k++) for (let l = 0; l < n; l++) s += Q[k][i] * a[k][l] * Q[l][j];
    const want = i === j ? values[i].toNumber() : 0;
    if (Math.abs(s - want) > 1e-9) okAll = false;
  }
  ok(okAll, 'QᵀAQ = Λ');
  eq(values.map(String).join(','), '1,1,4', '正交对角化的特征值顺序 1,1,4');
}

/* ---------- 10. 顶层分析 ---------- */
{
  const A = Mat.fromNumbers([[1, 2, 3], [4, 5, 6], [7, 8, 10]]);
  const r = analyze(A);
  eq(r.det, '-3', 'analyze 行列式');
  eq(r.trace, '16', 'analyze 迹');
  eq(r.rank, '3', 'analyze 秩');
  ok(r.eigen && r.eigen.items.length > 0, 'analyze 特征值');
  ok(!r.symmetric, 'analyze 对称性判定');
}
{
  const A = Mat.fromNumbers([[4, 2], [2, 1]]);
  const r = analyze(A);
  ok(r.symmetric, '对称性');
  eq(r.det, '0', '奇异对称阵行列式');
  ok(r.diag && r.diag.cols.length === 2, '奇异对称阵仍可正交对角化');
}

/* ---------- 11. 迹与行列式的特征值恒等式 ---------- */
{
  const A = Mat.fromNumbers([[1, 2, 3], [2, 0, 1], [3, 1, 5]]);
  const r = analyze(A);
  const sumL = r.eigen.items.reduce((acc, it) => {
    const num = it.kind === 'exact' ? it.value.toNumber() : it.approx;
    return acc + num * it.mult;
  }, 0);
  near(sumL, r.trace.toNumber(), 1e-9, 'Σλ = tr(A)');
}

/* ---------- 12. 伴随矩阵 ---------- */
{
  const A = Mat.fromNumbers([[1, 2], [3, 4]]);
  const Ad = MC.adjugate(A);
  ok(MC.matEqual(Ad, Mat.fromNumbers([[4, -2], [-3, 1]])), '2×2 伴随矩阵 [[4,-2],[-3,1]]');
  const prod = matMul(A, Ad);
  const d = det(A);
  ok(MC.matEqual(prod, matScale(Mat.identity(2), d)), 'A·A* = |A|·E (2×2)');
}
{
  const A = Mat.fromNumbers([[1, 2, 3], [0, 1, 4], [5, 6, 0]]);
  const Ad = MC.adjugate(A);
  const d = det(A);
  ok(MC.matEqual(matMul(A, Ad), matScale(Mat.identity(3), d)), 'A·A* = |A|·E (3×3)');
  ok(MC.matEqual(matMul(Ad, A), matScale(Mat.identity(3), d)), 'A*·A = |A|·E (3×3)');
  const Cof = new Mat(3, 3, A.a.map((_, i) => A.a[0].map((__, j) => MC.cofactor(A, i, j))));
  ok(MC.matEqual(Ad, matTranspose(Cof)), '伴随矩阵 = 余子式矩阵的转置');
}
{
  ok(MC.matEqual(MC.adjugate(Mat.fromNumbers([[7]])), Mat.fromNumbers([[1]])), '1×1 伴随矩阵为 [[1]]');
  let threw = false;
  try { MC.adjugate(Mat.fromNumbers([[1, 2, 3], [4, 5, 6]])); } catch (e) { threw = true; }
  ok(threw, '非方阵求伴随应报错');
}
{
  // 奇异矩阵的伴随：A·A* = 0
  const A = Mat.fromNumbers([[1, 2], [2, 4]]);
  const Ad = MC.adjugate(A);
  ok(MC.matEqual(matMul(A, Ad), Mat.zeros(2, 2)), '奇异矩阵 A·A* = 0');
}

/* ---------- 13. 解线性方程组 ---------- */
{
  const aug = Mat.fromNumbers([[1, 1, 3], [1, -1, 1]]);
  const r = MC.solveLinear(aug);
  eq(r.type, 'unique', '唯一解判定');
  eq(r.particular.map(String).join(','), '2,1', '唯一解 x=2,y=1');
  ok(r.rA === 2 && r.rAug === 2, '秩 r(A)=r(A|b)=2');
  ok(r.steps.length > 0, '记录到行变换步骤');
}
{
  const aug = Mat.fromNumbers([[1, 1, 1, 2], [2, 2, 2, 4]]);
  const r = MC.solveLinear(aug);
  eq(r.type, 'infinite', '无穷多解判定');
  eq(r.particular.map(String).join(','), '2,0,0', '特解取自由变量为 0');
  eq(r.basis.length, '2', '基础解系含 2 个向量');
  eq(r.basis[0].map(String).join(','), '-1,1,0', 'ξ₁ = (-1,1,0)');
  eq(r.basis[1].map(String).join(','), '-1,0,1', 'ξ₂ = (-1,0,1)');
}
{
  const aug = Mat.fromNumbers([[1, 1, 1], [2, 2, 3]]);
  const r = MC.solveLinear(aug);
  eq(r.type, 'none', '无解判定');
  ok(r.rA < r.rAug, 'r(A) < r(A|b)');
}
{
  // 唯一解带分数
  const aug = Mat.fromNumbers([[2, 1, 1], [1, 3, 2]]);
  const r = MC.solveLinear(aug);
  eq(r.type, 'unique', '分数解：类型');
  eq(r.particular.map(String).join(','), '1/5,3/5', '分数解 x=1/5, y=3/5');
}

/* ---------- 14. 相似对角化 ---------- */
{
  const A = Mat.fromNumbers([[1, 2], [2, 1]]);
  const d = MC.diagonalize(A);
  ok(d.ok, '可对角化判定');
  ok(d.check, 'P⁻¹AP = Λ');
  eq(d.L.a[0][0].toString(), '-1', 'Λ 对角元含 -1');
  eq(d.L.a[1][1].toString(), '3', 'Λ 对角元含 3');
  // P 的列应是特征向量
  const col0 = new Mat(2, 1, [[d.P.a[0][0]], [d.P.a[1][0]]]);
  ok(MC.matEqual(matMul(A, col0), matScale(col0, d.values[0])), 'P 第一列是特征向量');
}
{
  const A = Mat.fromNumbers([[1, 1], [0, 1]]);
  const d = MC.diagonalize(A);
  ok(!d.ok, '缺陷矩阵不可对角化');
}
{
  const A = Mat.fromNumbers([[2, 1, 1], [1, 2, 1], [1, 1, 2]]);
  const d = MC.diagonalize(A);
  ok(d.ok && d.check, '重特征值仍可对角化且 P⁻¹AP=Λ');
}

/* ---------- 15. 二次型 ---------- */
{
  const A = Mat.fromNumbers([[2, 1], [1, 2]]);
  const q = MC.quadraticForm(A);
  eq(q.verdict, 'positive', '正定判定');
  eq(q.minors.map(String).join(','), '2,3', '顺序主子式 Δ₁=2, Δ₂=3');
  ok(q.allNonZero, '主子式全非零');
}
{
  const A = Mat.fromNumbers([[-2, 1], [1, -2]]);
  const q = MC.quadraticForm(A);
  eq(q.verdict, 'negative', '负定判定');
  eq(q.minors.map(String).join(','), '-2,3', '负定：Δ₁<0, Δ₂>0');
}
{
  const A = Mat.fromNumbers([[1, 2], [2, 1]]);
  const q = MC.quadraticForm(A);
  eq(q.verdict, 'indefinite', '不定判定');
  ok(q.pos === 1 && q.neg === 1, '惯性指数 p=1, q=1');
}
{
  const A = Mat.fromNumbers([[1, 2, 3], [2, 4, 6], [3, 6, 9]]);
  const q = MC.quadraticForm(A);
  ok(q.pos === 1 && q.neg === 0, '半正定：正惯性指数 1，无负特征值');
}
{
  let threw = false;
  try { MC.quadraticForm(Mat.fromNumbers([[1, 2], [3, 4]])); } catch (e) { threw = true; }
  ok(threw, '非对称矩阵不能当二次型矩阵');
}

/* ---------- 汇总 ---------- */
console.log(`\n  通过 ${pass} / ${pass + fail}`);
if (fail) {
  console.log('\n  失败项：');
  for (const f of failures) console.log('   ✗ ' + f);
  process.exit(1);
} else {
  console.log('  全部通过 ✓\n');
}
