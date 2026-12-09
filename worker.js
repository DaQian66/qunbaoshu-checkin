/**
 * 群报数类表单「一键打卡」通用 Cloudflare Worker
 * 单文件：手机端页面 + 提交 API 一体（服务端代理，绕开浏览器跨域）
 *
 * 使用前必读 README.md：
 *   - 表单 ID / 题目 CID / 指定位置在 Cloudflare 环境变量里配置（或在下方 CFG 填写）
 *   - 姓名 / 手机号 / 班级 / token 在手机页面「高级设置」里填写并保存到本机
 *   - 本仓库不含任何个人信息、token 或抓包数据
 */

// 表单参数：优先读 Cloudflare 环境变量（env.XXX），其次读这里，默认留空
const CFG = {
  APP_ID: '',        // 小程序 appId，例如 env.APP_ID
  FORM_ID: '',       // 表单 ID，例如 env.FORM_ID
  BASE: 'https://form.qun100.com',

  CID_NAME: '',      // 姓名题 cid
  CID_LOC: '',       // 定位题 cid
  CID_PHONE: '',     // 手机号题 cid
  CID_CLASS: '',     // 班级题 cid

  // 指定位置（可选，留空则由页面填写经纬度）
  SPECIFIED_ADDRESS: '',
  LOC_ADDRESS: '',
  LOC_LNG: '',
  LOC_LAT: '',

  DEFAULT_TOKEN: '', // 可选：默认 token；留空则必须页面填写或设 env.QUN_TOKEN
};

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/150.0.0.0 Safari/537.36 MicroMessenger/7.0.20.1781(0x6700143B) NetType/WIFI ' +
  'MiniProgramEnv/Windows WindowsWechat/WMPF UnifiedPCWindowsWechat(0xf2542035) XWEB/26514';

function val(env, key) {
  return (env && env[key]) ? env[key] : CFG[key];
}

function apiHeaders(env, token) {
  const appId = val(env, 'APP_ID');
  return {
    'Content-Type': 'application/json',
    'Authorization': token || '',
    'xweb_xhr': '1',
    'ver': '3.82.0',
    'Client-App-Id': appId,
    'Client-Form-Id': val(env, 'FORM_ID'),
    'Referer': 'https://servicewechat.com/' + appId + '/357/page-frame.html',
    'Accept': '*/*',
    'Accept-Language': 'zh-CN,zh;q=0.9',
    'User-Agent': UA,
  };
}

function json(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/** 拉取表单当前版本，发布人改表单后自动适配；失败返回 0 表示未知 */
async function getFormVersion(env, token) {
  const base = val(env, 'BASE');
  const formId = val(env, 'FORM_ID');
  if (!base || !formId) return 0;
  try {
    const r = await fetch(base + '/v1/form/' + formId + '/profile', {
      headers: apiHeaders(env, token),
    });
    const j = await r.json();
    if (j && j.data && j.data.version) return j.data.version;
  } catch (_) {}
  return 0;
}

async function handleCheckin(request, env) {
  let input = {};
  try { input = await request.json(); } catch (_) {}

  const token = input.token || (env && env.QUN_TOKEN) || CFG.DEFAULT_TOKEN;
  const name = input.name || '';
  const phone = input.phone || '';
  const className = input.cls || '';
  const lng = Number(input.lng || val(env, 'LOC_LNG') || 0);
  const lat = Number(input.lat || val(env, 'LOC_LAT') || 0);
  const specifiedAddress = val(env, 'SPECIFIED_ADDRESS') || '';
  const locAddress = val(env, 'LOC_ADDRESS') || '';

  const base = val(env, 'BASE');
  const formId = val(env, 'FORM_ID');
  const cids = {
    name: val(env, 'CID_NAME'),
    loc: val(env, 'CID_LOC'),
    phone: val(env, 'CID_PHONE'),
    cls: val(env, 'CID_CLASS'),
  };

  const missing = [];
  if (!base) missing.push('BASE');
  if (!formId) missing.push('FORM_ID');
  if (!token) missing.push('TOKEN');
  if (!name) missing.push('姓名');
  if (!phone) missing.push('手机号');
  if (!className) missing.push('班级');
  Object.keys(cids).forEach(k => { if (!cids[k]) missing.push('CID_' + k.toUpperCase()); });
  if (!lng || !lat) missing.push('经纬度');
  if (missing.length) {
    return json({ code: -2, message: '缺少配置：' + missing.join('、') + '（见 README）' });
  }

  const version = await getFormVersion(env, token);
  const payload = {
    fid: '',
    subscribe: {},
    formVersion: version || 1,
    catalogs: [
      { type: 'WORD', cid: cids.name, value: name },
      {
        type: 'LOCATION',
        cid: cids.loc,
        value: {
          address: locAddress,
          title: specifiedAddress,
          location: { coordinates: [lng, lat] },
          specifiedAddress: specifiedAddress,
        },
      },
      { type: 'TELEPHONE', cid: cids.phone, value: phone },
      { type: 'WORD', cid: cids.cls, value: className },
    ],
  };

  try {
    const resp = await fetch(base + '/v1/' + formId + '/form_data', {
      method: 'POST',
      headers: apiHeaders(env, token),
      body: JSON.stringify(payload),
    });
    const text = await resp.text();
    let data;
    try { data = JSON.parse(text); } catch (_) { data = { raw: text }; }
    return json(Object.assign({ version }, data, { httpStatus: resp.status }));
  } catch (e) {
    return json({ code: -1, message: String(e), version });
  }
}

function pageHtml() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>一键打卡</title>
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
body{margin:0;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;background:#f2f4f8;color:#1a1a1a;padding:24px 18px 60px}
.card{background:#fff;border-radius:18px;padding:22px;box-shadow:0 8px 30px rgba(0,0,0,.06);margin-bottom:16px}
h1{font-size:22px;margin:0 0 6px}
.sub{color:#888;font-size:13px;line-height:1.6}
.status{display:flex;align-items:center;gap:10px;margin:16px 0;font-size:15px}
.dot{width:10px;height:10px;border-radius:50%;background:#22c55e;flex:none}
.dot.off{background:#f59e0b}
.clock{font-variant-numeric:tabular-nums;font-weight:600}
#go{width:100%;border:0;border-radius:14px;padding:18px;font-size:18px;font-weight:700;color:#fff;background:linear-gradient(135deg,#4f7cff,#2f5fe0);box-shadow:0 8px 20px rgba(47,95,224,.3);cursor:pointer}
#go:active{transform:scale(.985)}
#go:disabled{opacity:.6}
#result{margin-top:16px;padding:14px;border-radius:12px;background:#f7f9fc;font-size:14px;line-height:1.7;white-space:pre-wrap;display:none}
details{margin-top:18px}
summary{cursor:pointer;color:#4f7cff;font-size:14px}
.field{margin-top:12px}
label{display:block;font-size:12px;color:#888;margin-bottom:4px}
input{width:100%;padding:10px 12px;border:1px solid #e2e6ee;border-radius:10px;font-size:15px}
.mini{margin-top:12px;width:100%;padding:10px;border:1px solid #d9e0ee;border-radius:10px;background:#fff;color:#4f7cff;font-size:14px;cursor:pointer}
</style>
</head>
<body>
<div class="card">
  <h1>一键打卡</h1>
  <div class="sub" id="title">请在下方「高级设置」填写个人信息后使用</div>
  <div class="status"><span class="dot" id="dot"></span><span>北京时间 <span class="clock" id="clock"></span></span></div>
  <button id="go">立即打卡</button>
  <div id="result"></div>
  <details>
    <summary>高级设置（token / 姓名 / 手机 / 班级 / 位置）</summary>
    <div class="field"><label>登录 token</label><input id="token" placeholder="必填：抓包 /v4/login 获得的 token"></div>
    <div class="field"><label>姓名</label><input id="name" placeholder="必填"></div>
    <div class="field"><label>手机号</label><input id="phone" placeholder="必填"></div>
    <div class="field"><label>班级 / 填写内容</label><input id="cls" placeholder="必填"></div>
    <div class="field"><label>经度</label><input id="lng" placeholder="必填，如 120.000000"></div>
    <div class="field"><label>纬度</label><input id="lat" placeholder="必填，如 36.000000"></div>
    <button class="mini" id="save">保存到本机</button>
  </details>
</div>
<script>
(function(){
  var keys=['token','name','phone','cls','lng','lat'];
  keys.forEach(function(k){var v=localStorage.getItem('qbs_'+k);if(v!==null)document.getElementById(k).value=v;});
  function refreshTitle(){
    var n=document.getElementById('name').value.trim();
    document.getElementById('title').textContent=n?(n+' · 一键打卡'):'请在下方「高级设置」填写个人信息后使用';
  }
  keys.forEach(function(k){document.getElementById(k).addEventListener('input',function(){if(k==='name')refreshTitle();});});
  refreshTitle();
  function tick(){
    var d=new Date(Date.now()+8*3600*1000);
    var s=d.toISOString().substring(0,19).replace('T',' ');
    document.getElementById('clock').textContent=s;
  }
  tick();setInterval(tick,1000);
  document.getElementById('save').onclick=function(){
    keys.forEach(function(k){localStorage.setItem('qbs_'+k,document.getElementById(k).value.trim());});
    refreshTitle();alert('已保存到本机浏览器');
  };
  document.getElementById('go').onclick=function(){
    var btn=this,res=document.getElementById('result');
    btn.disabled=true;btn.textContent='提交中…';res.style.display='block';res.textContent='正在提交…';
    var body={};
    keys.forEach(function(k){var v=document.getElementById(k).value.trim();if(v)body[k]=v;});
    fetch('/api/checkin',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
      .then(function(r){return r.json();})
      .then(function(j){
        var msg;
        if(j.code===-2) msg='⚙️ '+j.message;
        else if(j.code===13439) msg='⏰ '+(j.message||'未到打卡时间');
        else if(j.code===13552) msg='🔑 token 已失效，请更新。';
        else if(j.code===13396) msg='⚠️ 表单版本不匹配，请稍后重试。';
        else if(j.httpStatus>=200&&j.httpStatus<300) msg='✅ 打卡成功！（版本 '+j.version+'）';
        else msg='结果：'+JSON.stringify(j);
        res.textContent=msg;
      })
      .catch(function(e){res.textContent='❌ 请求失败：'+e;})
      .finally(function(){btn.disabled=false;btn.textContent='立即打卡';});
  };
})();
</script>
</body>
</html>`;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/api/checkin' && request.method === 'POST') {
      return handleCheckin(request, env);
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return new Response(pageHtml(), {
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' },
      });
    }
    if (url.pathname === '/health') {
      return json({ ok: true, configured: !!(env && env.FORM_ID) });
    }
    return new Response('Not Found', { status: 404 });
  },
};
