# 一键打卡 · Cloudflare Workers 通用版

一个部署在 Cloudflare Workers 的「一键打卡」小应用：手机浏览器打开链接，填一次个人信息，点按钮即可提交。Worker 在服务端代理请求，绕开浏览器跨域限制。

> 本仓库为脱敏通用版：**不含任何姓名、手机号、token、表单 ID 或抓包数据**。所有个人信息由使用者在自己的部署环境 / 手机浏览器里填写。

## 目录

- `worker.js` — 单文件 Worker：手机页面 + 提交 API 一体
- `wrangler.toml` — Wrangler 部署配置
- `打卡.py` — 本地命令行版（环境变量配置）
- `.gitignore` — 排除本地抓包 / 密钥文件

## 部署到 Cloudflare

### 方式 A：Dashboard（最快）

1. https://dash.cloudflare.com → **Workers & Pages** → **Create** → **Create Worker**
2. 起个名字 → Deploy → **Edit code**，粘贴 `worker.js` → Deploy
3. 在 Worker 的 **Settings → Variables & Secrets** 添加表单参数（见下表）
4. 打开 `https://<名字>.<子域>.workers.dev`

### 方式 B：Wrangler CLI

```bash
npm i -g wrangler && wrangler login
wrangler deploy
# 表单参数作为 secret 注入，不要写进代码：
wrangler secret put APP_ID
wrangler secret put FORM_ID
wrangler secret put CID_NAME
wrangler secret put CID_LOC
wrangler secret put CID_PHONE
wrangler secret put CID_CLASS
wrangler secret put LOC_LNG
wrangler secret put LOC_LAT
# 可选：全局默认 token（否则每个用户在页面填自己的）
wrangler secret put QUN_TOKEN
wrangler secret put SPECIFIED_ADDRESS
wrangler secret put LOC_ADDRESS
```

## 配置参数

| 变量 | 说明 | 必填 |
|---|---|---|
| `APP_ID` | 小程序 appId | 是 |
| `FORM_ID` | 表单 ID | 是 |
| `CID_NAME` / `CID_LOC` / `CID_PHONE` / `CID_CLASS` | 四个题目的 cid | 是 |
| `LOC_LNG` / `LOC_LAT` | 指定位置经纬度 | 是 |
| `SPECIFIED_ADDRESS` / `LOC_ADDRESS` | 位置文案（可选） | 否 |
| `BASE` | 接口域名，默认 `https://form.qun100.com` | 否 |
| `QUN_TOKEN` | 默认登录 token（可选，页面填写优先） | 否 |

姓名、手机号、班级、token 均由使用者在手机页面「高级设置」里填写并保存到本机浏览器（`localStorage`），不会上传到仓库。

## 手机使用

1. 打开部署后的网址，展开「高级设置」
2. 填 token、姓名、手机号、班级、经纬度，点「保存到本机」
3. 点「立即打卡」，结果显示在页面上

## 如何取得表单参数（使用者自己抓包）

1. 用抓包工具（Reqable / Charles / Fiddler）抓取小程序打开表单的请求
2. 从 `GET /v1/form/{formId}/catalog` 响应里取各题 cid 和 `SPECIFIED_LOCATION` 经纬度
3. 从 `POST /v4/login` 响应里取 `data.token`
4. 填到部署环境变量 / 手机页面即可

## 本地命令行版

```bash
export QUN_APP_ID=... QUN_FORM_ID=... QUN_TOKEN=...
export QUN_NAME=... QUN_PHONE=... QUN_CLASS=...
export QUN_CID_NAME=... QUN_CID_LOC=... QUN_CID_PHONE=... QUN_CID_CLASS=...
export QUN_LNG=... QUN_LAT=...
python 打卡.py --dry-run    # 预览
python 打卡.py              # 提交
```

## 免责说明

本项目为通用的表单提交代理示例。使用者应对自己的账号、数据和部署负责；不要收集或存储他人个人信息。
