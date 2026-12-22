#!/usr/bin/env python3
"""Convert weixin.sgmodule (Surge) to Loon-adapted weixin.lpx.

Usage: convert-weixin.py <url-or-file> <out.lpx> [out.sgmodule]
Adaptation: self-hosted weixin.js, three feature switches
(unlock/mp/mini), new Loon Rewrite/Script syntax (3.5.1(978)+).
Aborts on anything it does not know how to convert.
"""
import re, sys, urllib.request

src_arg, out_path = sys.argv[1], sys.argv[2]
if src_arg.startswith('http'):
    req = urllib.request.Request(src_arg, headers={'User-Agent': 'Mozilla/5.0'})
    src = urllib.request.urlopen(req, timeout=30).read().decode('utf-8')
else:
    src = open(src_arg, encoding='utf-8').read()
if len(sys.argv) > 3:
    open(sys.argv[3], 'w', encoding='utf-8').write(src)

meta, section, rules, rewrites, scripts, hosts = [], None, [], [], [], ''
for raw in src.splitlines():
    line = raw.strip()
    if not line:
        continue
    if line.startswith('#!'):
        meta.append(line); continue
    m = re.match(r'^\[(.+)\]\s*(.*)$', line)
    if m:
        section = m.group(1)
        rest = m.group(2).strip()
        if not rest:
            continue
        line = rest
    if line.startswith('#'):
        m = re.match(r'# \[Body Rewrite[^\]]*\] http-response-jq (\S+) (.+)$', line)
        if m:
            pat, expr = m.group(1), m.group(2).strip()
            expr = expr.strip('\'"').replace('\\"', '"')
            expr = expr.replace(' |= map(select(.name != "充流量" and .name != "领话费券"))',
                                '|=map(select(.name|IN("充流量","领话费券")|not))')
            if 'IN(' in expr:
                expr = re.sub(r'\s+', '', expr)
            rewrites.append(('jq', pat, expr))
    elif section == 'Rule':
        parts = [p.strip() for p in line.split(',')]
        assert len(parts) % 3 == 0, parts
        for i in range(0, len(parts), 3):
            rules.append(parts[i:i + 3])
    elif section == 'Map Local':
        pat = line.split(' data-type=')[0].strip()
        assert 'data="{}"' in line, line
        rewrites.append(('dict', pat, None))
    elif section == 'Script':
        name, rest = line.split('=', 1)
        typ = re.search(r'type=([\w-]+)', rest).group(1)
        assert typ == 'http-response', line
        pat = re.search(r'pattern=(.+?),\s*script-path=', rest).group(1)
        scripts.append((name.strip(), pat))
    elif section == 'URL Rewrite':
        for item in line.split(', '):
            item = item.strip().rstrip(',')
            if not item:
                continue
            assert item.endswith(' - reject'), item
            rewrites.append(('reject', item[:-len(' - reject')], None))
    elif section == 'MITM':
        hosts = line.split('=', 1)[1].replace('%APPEND%', '').strip()
    else:
        raise SystemExit(f'unhandled [{section}] {line}')

def rx(pat):
    return '/' + pat.replace('(?i)', '') + '/i'

out = []
for line in meta:
    out.append(line)
    if line.startswith('#!category='):
        out.append('#!loon_version=3.5.1(978)')
out.append('#!tag=微信,去广告')
out.append('# Loon适配版：脚本自托管weixin.js（Loon API+守卫），Map Local({})->reject-dict，jq->response-body-json-jq')
out.append('[Rewrite]')
for typ, host, pol in rules:
    assert pol == 'REJECT', (typ, host, pol)
    sw = 'mp_enable' if 'wxs' in host else 'mini_enable'
    h = host.replace('.', r'\.')
    pat = rf'^https?:\/\/([^\/]*\.)?{h}(\/|$)' if typ == 'DOMAIN-SUFFIX' else rf'^https?:\/\/{h}(\/|$)'
    out.append(f'request if ${{{sw}}} == true && ${{url}} ~= /{pat}/i then reject(404)')
for kind, pat, expr in rewrites:
    if kind == 'jq':
        e = expr.replace('\\', '\\\\').replace('"', '\\"')
        out.append(f'response if ${{mini_enable}} == true && ${{url}} ~= {rx(pat)} then response.json.jq("{e}")')
    elif kind == 'dict':
        sw = 'mp_enable' if r'mp\.weixin\.qq\.com' in pat else 'mini_enable'
        out.append(f'request if ${{{sw}}} == true && ${{url}} ~= {rx(pat)} then reject_dict(200)')
    else:
        out.append(f'request if ${{mini_enable}} == true && ${{url}} ~= {rx(pat)} then reject(404)')
out.append('[Script]')
JS = 'https://raw.githubusercontent.com/suwu666/BiliBiliskin/main/chajian/loon/weixin.js'
for name, pat in scripts:
    if '外部链接解锁' in name:
        out.append(f'response if ${{url}} ~= {rx(pat)} then script("{JS}", {{${{useCache}}, ${{forceRedirect}}}}) '
                   f'with enable=${{unlock_enable}}, requires_body=true, timeout=15, tag="{name}"')
    else:
        out.append(f'response if ${{url}} ~= {rx(pat)} then script("{JS}") '
                   f'with enable=${{mini_enable}}, requires_body=true, timeout=10, tag="{name}"')
host_list = [h.strip() for h in hosts.split(',')]
host_list = [h for h in host_list if h not in
             ('capis*.didapinche.com', 'api.hongyibo.com.cn', 'res.hongyibo.com.cn')]
for h in ('*.wxs.qq.com', 'wxs.qq.com', 'ads-shopping.shouqianba.com', 'e.jparking.cn'):
    if h not in host_list:
        host_list.append(h)
out.append('[MitM]')
out.append('hostname = ' + ', '.join(host_list))
out.append('[Argument]')
out.append('unlock_enable=switch,true,tag=1.外部链接解锁,')
out.append('mp_enable=switch,true,tag=2.公众号去广告,')
out.append('mini_enable=switch,true,tag=3.小程序去广告,')
out.append('useCache=switch,false,tag=被封禁链接用快照显示,')
out.append('forceRedirect=switch,false,tag=外部链接强制跳转浏览器,')
open(out_path, 'w', encoding='utf-8').write('\n'.join(out) + '\n')
print(f'rules={len(rules)} rewrites={len(rewrites)} scripts={len(scripts)} hosts={len(host_list)}')
