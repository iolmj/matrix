# 部署：让它在没有电脑、没有 agent 的情况下也能用

现在这个页面跑在 `node serve.js` 上，**电脑一关就没了**。
解决办法是把它放到一个**永久免费的静态托管**上，然后用 iPhone 的「添加到主屏幕」变成一个真正的 App。

部署完成后：

- 不需要开电脑、不需要 agent
- 手机桌面有独立图标，点开全屏、没有地址栏
- **断网也能用**（Service Worker 已把全部文件缓存到本地）

---

## 方案 A：GitHub Pages（推荐，永久免费）

### 1. 建仓库

浏览器打开 <https://github.com/new>：

- Repository name：`matrix`（名字随意）
- 选 **Public**（Private 仓库用 Pages 需要付费）
- 不要勾选 README / .gitignore
- 点 **Create repository**

### 2. 上传文件

页面会给出一串命令。在 `E:\deepseek-harness\matrix-calc` 目录下执行（把 `<你的用户名>` 换成自己的）：

```
cd E:\deepseek-harness\matrix-calc
git init
git add index.html manifest.webmanifest sw.js css js icons README.md .nojekyll
git commit -m "矩阵计算器"
git branch -M main
git remote add origin https://github.com/<你的用户名>/matrix.git
git push -u origin main
```

> 没有装 git？去 <https://git-scm.com/download/win> 装一个，或者直接用 GitHub 网页的 **Add file → Upload files** 把 `index.html`、`manifest.webmanifest`、`sw.js`、`css/`、`js/`、`icons/` 拖进去。

### 3. 打开 Pages

仓库页 → **Settings** → 左侧 **Pages**：

- Source 选 **Deploy from a branch**
- Branch 选 **main**，目录选 **/ (root)**
- 点 **Save**

等 1–2 分钟，页面顶部会出现地址：

```
https://<你的用户名>.github.io/matrix/
```

**这个地址就是你的永久入口。**

---

## 方案 B：Netlify Drop（最快，拖拽即可）

1. 打开 <https://app.netlify.com/drop>
2. 把整个 `matrix-calc` 文件夹拖进去
3. 几秒后得到一个 `https://xxx.netlify.app` 地址
4. 右上角登录/注册即可把这个站点固定下来（不登录会过期）

适合只想立刻用、不想碰 git 的情况。

---

## 方案 C：Cloudflare Pages

<https://pages.cloudflare.com> → Create a project → Direct upload → 拖文件夹。
免费、国内访问通常比 GitHub Pages 稳一些。

---

## 装到 iPhone 桌面（关键一步）

**必须用 Safari**（Chrome 在 iOS 上「添加到主屏幕」不是独立窗口）。

1. Safari 打开你的部署地址（如 `https://xxx.github.io/matrix/`）
2. 点底部 **分享** 按钮（方框 + 向上箭头）
3. 往下滑，点 **添加到主屏幕**
4. 名称改成「矩阵」→ **添加**

桌面上就会出现图标（浅灰底 + 方括号 + 1234）。点开是**全屏无地址栏**的独立 App。

---

## 验证离线可用

第一次打开时，Service Worker 会把全部文件缓存下来（约 100 KB）。

1. 打开一次 App，停几秒
2. 手机开**飞行模式**
3. 从桌面图标重新点开

应该完全正常使用。如果不正常，说明第一次加载还没缓存完，联网再开一次即可。

---

## 以后要改代码怎么办

改完文件后重新上传/推送，然后：

- 打开 App → **下拉刷新两次**（Service Worker 是「联网优先」，第一次刷新更新缓存，第二次生效）

如果改的是 `sw.js`，把里面的 `matrix-calc-v4` 改成 `v5`，能强制所有旧缓存失效。

---

## 几个要知道的点

| 事项 | 说明 |
|---|---|
| 免费额度 | GitHub Pages 100 GB/月流量，个人用完全够 |
| 国内访问 | GitHub Pages 偶尔慢；介意的话用 Cloudflare Pages |
| iOS 缓存 | 长时间（约 7 天以上）完全不用，系统可能清掉缓存，届时联网打开一次即可 |
| 数据 | 矩阵内容存在手机本地 localStorage，换设备不同步 |
| 隐私 | 全部计算在手机本地完成，没有任何数据上传 |

---

## 本机预览（仅开发时用）

```
cd E:\deepseek-harness\matrix-calc
node serve.js
```

手机连同一个 Wi-Fi，访问打印出来的地址。
这个服务器只是给你在本机调试用的，**部署到上面的任意一个平台后就不再需要它了**。
