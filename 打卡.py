# -*- coding: utf-8 -*-
"""
群报数类表单「一键打卡」本地运行版（脱敏通用版）

所有个人信息与表单参数都通过环境变量提供，仓库里不含任何敏感数据。

环境变量：
  QUN_BASE        接口域名，默认 https://form.qun100.com
  QUN_APP_ID      小程序 appId
  QUN_FORM_ID     表单 ID
  QUN_CID_NAME    姓名题 cid
  QUN_CID_LOC     定位题 cid
  QUN_CID_PHONE   手机号题 cid
  QUN_CID_CLASS   班级题 cid
  QUN_TOKEN       登录 token（抓包 /v4/login 的 data.token）
  QUN_NAME        姓名
  QUN_PHONE       手机号
  QUN_CLASS       班级 / 填写内容
  QUN_LNG / QUN_LAT   经纬度

用法：
  python 打卡.py --dry-run      # 只打印 payload
  python 打卡.py                # 提交一次
  python 打卡.py --wait         # 等到发布人设置的窗口再提交
  python 打卡.py --loop 86400   # 每天一次
"""
import argparse
import json
import os
import time
import urllib.request
import urllib.error
from datetime import datetime


def env(key, default=''):
    return os.environ.get(key, default)


BASE = env('QUN_BASE', 'https://form.qun100.com')
APP_ID = env('QUN_APP_ID')
FORM_ID = env('QUN_FORM_ID')
TOKEN = env('QUN_TOKEN')
NAME = env('QUN_NAME')
PHONE = env('QUN_PHONE')
CLASS_NAME = env('QUN_CLASS')
CID_NAME = env('QUN_CID_NAME')
CID_LOC = env('QUN_CID_LOC')
CID_PHONE = env('QUN_CID_PHONE')
CID_CLASS = env('QUN_CID_CLASS')
LOC_LNG = env('QUN_LNG')
LOC_LAT = env('QUN_LAT')

HEADERS = {
    'Authorization': TOKEN,
    'xweb_xhr': '1',
    'ver': '3.82.0',
    'Content-Type': 'application/json',
    'Client-App-Id': APP_ID,
    'Client-Form-Id': FORM_ID,
    'Referer': f'https://servicewechat.com/{APP_ID}/357/page-frame.html',
    'Accept': '*/*',
    'Accept-Language': 'zh-CN,zh;q=0.9',
    'User-Agent': (
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
        'Chrome/150.0.0.0 Safari/537.36 MicroMessenger/7.0.20.1781 '
        'MiniProgramEnv/Windows'
    ),
}


def log(msg):
    print(f'[{datetime.now().strftime("%H:%M:%S")}] {msg}', flush=True)


def check_config():
    required = {
        'QUN_APP_ID': APP_ID, 'QUN_FORM_ID': FORM_ID, 'QUN_TOKEN': TOKEN,
        'QUN_NAME': NAME, 'QUN_PHONE': PHONE, 'QUN_CLASS': CLASS_NAME,
        'QUN_CID_NAME': CID_NAME, 'QUN_CID_LOC': CID_LOC,
        'QUN_CID_PHONE': CID_PHONE, 'QUN_CID_CLASS': CID_CLASS,
        'QUN_LNG': LOC_LNG, 'QUN_LAT': LOC_LAT,
    }
    missing = [k for k, v in required.items() if not v]
    if missing:
        raise RuntimeError('缺少环境变量: ' + ', '.join(missing) + '（见 README.md）')


def request(method, path, payload=None):
    data = json.dumps(payload, ensure_ascii=False).encode('utf-8') if payload is not None else None
    req = urllib.request.Request(BASE + path, data=data, headers=HEADERS, method=method)
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return resp.status, json.loads(resp.read().decode('utf-8', 'replace'))
    except urllib.error.HTTPError as e:
        raw = e.read().decode('utf-8', 'replace')
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {'message': raw}
    except Exception as e:
        return -1, {'message': repr(e)}


def get_form_info():
    code, res = request('GET', f'/v1/form/{FORM_ID}/profile')
    if code != 200 or res.get('code') != 0:
        raise RuntimeError(f'获取表单信息失败: {res}')
    data = res['data']
    return data.get('version', 1), data.get('config', {}).get('cycle', {}).get('effectiveTime', [])


def in_time_window(periods):
    cur = datetime.now().hour * 100 + datetime.now().minute
    if not periods:
        periods = [{'startTime': 0, 'endTime': 2359}]
    for p in periods:
        s, e = int(p.get('startTime', 0)), int(p.get('endTime', 2359))
        if s <= cur <= e:
            return True, f'{s:04d}-{e:04d}'
    return False, '由发布人设置'


def build_payload(ver, force_loc=None):
    lng, lat = force_loc if force_loc else (LOC_LNG, LOC_LAT)
    return {
        'fid': '',
        'subscribe': {},
        'formVersion': ver,
        'catalogs': [
            {'type': 'WORD', 'cid': CID_NAME, 'value': NAME},
            {
                'type': 'LOCATION',
                'cid': CID_LOC,
                'value': {
                    'address': env('QUN_LOC_ADDRESS'),
                    'title': env('QUN_SPECIFIED_ADDRESS'),
                    'location': {'coordinates': [float(lng), float(lat)]},
                    'specifiedAddress': env('QUN_SPECIFIED_ADDRESS'),
                },
            },
            {'type': 'TELEPHONE', 'cid': CID_PHONE, 'value': PHONE},
            {'type': 'WORD', 'cid': CID_CLASS, 'value': CLASS_NAME},
        ],
    }


def do_checkin(dry_run=False, force_loc=None):
    ver, periods = get_form_info()
    ok, window = in_time_window(periods)
    log(f'版本={ver} 窗口={window} 当前={"可打卡" if ok else "时段外"}')
    payload = build_payload(ver, force_loc)
    if dry_run:
        print(json.dumps(payload, ensure_ascii=False, indent=2))
        return True
    code, res = request('POST', f'/v1/{FORM_ID}/form_data', payload)
    if code == 200 and res.get('code') in (0, None):
        log('✅ 打卡成功')
        return True
    c = res.get('code')
    if c == 13439:
        log(f'⏰ 未到打卡时间: {res.get("message", "")}')
    elif c == 13552:
        log('🔑 token 失效，请更新 QUN_TOKEN')
    elif c == 13396:
        log('⚠️ 表单版本不匹配，重试一次')
        _, res2 = request('GET', f'/v1/form/{FORM_ID}/catalog')
        catver = res2.get('data', {}).get('version')
        if catver:
            payload['formVersion'] = catver
            code, res = request('POST', f'/v1/{FORM_ID}/form_data', payload)
            return code == 200
    else:
        log(f'❌ 提交失败 [{code}] {json.dumps(res, ensure_ascii=False)[:300]}')
    return False


def wait_and_checkin(max_wait=7200):
    end = time.time() + max_wait
    while time.time() < end:
        ver, periods = get_form_info()
        ok, window = in_time_window(periods)
        if ok:
            return do_checkin()
        log(f'等待中… 窗口 {window}')
        time.sleep(30)
    return False


def main():
    ap = argparse.ArgumentParser(description='一键打卡（脱敏通用版）')
    ap.add_argument('--wait', action='store_true')
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--loop', type=int, default=0)
    ap.add_argument('--lng', type=float)
    ap.add_argument('--lat', type=float)
    args = ap.parse_args()
    check_config()
    force_loc = (args.lng, args.lat) if args.lng and args.lat else None
    if args.wait:
        wait_and_checkin()
        return
    while True:
        do_checkin(args.dry_run, force_loc)
        if not args.loop:
            break
        time.sleep(args.loop)


if __name__ == '__main__':
    main()
