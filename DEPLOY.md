# 部署到 GitHub Pages

这个文件夹就是**仓库根目录**，直接上传即可。两种方式任选。

## 方式一：网页上传（不用装软件）

1. 打开 <https://github.com/new>，仓库名例如 `lingokid`，选 **Public**，不要勾选 README / .gitignore / license，点 Create。
2. 进入空仓库，点 **uploading an existing file**。
3. 把本文件夹里的**全部内容**（`index.html`、`css`、`js`、`data`、`assets`、`manifest.webmanifest`、`sw.js`、`404.html`、`.nojekyll`、`README.md`、`.github`）拖进去。
   - 注意：`.nojekyll` 和 `.github` 是隐藏项，Windows 资源管理器需开启“显示隐藏项目”才能看到。
4. 填提交信息，点 **Commit changes**。
5. 仓库 **Settings → Pages → Build and deployment → Source** 选 **GitHub Actions**。
   首次 push 后，仓库的 **Actions** 页会自动跑 `Deploy static site to Pages`，跑完即发布。
6. 地址：`https://<用户名>.github.io/<仓库名>/`

> 如果不想用 Actions：Settings → Pages → Source 选 **Deploy from a branch**，Branch 选 `main`、目录选 `/ (root)`，保存后等 1 分钟也能发布。

## 方式二：GitHub Desktop / 命令行

```bash
cd deploy
git init
git add -A
git commit -m "deploy lingokid"
git branch -M main
git remote add origin https://github.com/<用户名>/<仓库名>.git
git push -u origin main
```

然后在仓库 Settings → Pages 里按上面第 5 步设置。

## 部署后自检清单

- [ ] 首页能打开，底部三个 Tab 都正常
- [ ] 打开任意剧集，视频能播放、字幕跟着走
- [ ] 点单词能弹释义、能加入单词本
- [ ] 教材 → 人教版 → 任一单元，单词/课文/听写/练习/小测都能进
- [ ] 我的 → 错题本 / 学习报告 / 学习计划 / 家长端 都能打开
- [ ] 地址栏带 `#/...` 刷新页面不 404（本包已带 404.html 回退）
- [ ] Chrome/Edge 里能授权麦克风做跟读评分（HTTPS 才允许）

## 常见问题

**页面空白**：确认上传的是 `index.html` 所在层级，而不是多套了一层文件夹（Pages 地址打开应直接看到应用）。

**样式/JS 404**：确认 `css/`、`js/`、`data/`、`assets/` 四个文件夹都在仓库根目录。

**视频不播放**：`assets/video/` 里的 mp4 是否完整上传（共 16 个，约 24MB）。

**跟读评分不可用**：Safari 不支持 Web Speech Recognition，会自动降级成“听 + 录音回放”。

**离线缓存无效**：必须是 HTTPS（GitHub Pages 默认满足），且首次访问后才会注册 Service Worker。
