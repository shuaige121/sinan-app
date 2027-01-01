#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
由 data/annotated/*.json 生成两样东西：
  · data/lookup.json        按「物象 / 方位」查原句的索引（来自 obj、dir 标签）
  · registry.json 的 baiPct  每部书有白话译文的字数占比；书架据此写「全文 / 部分白话」，不再有几句就标成有白话

  python3 tools/build_lookup.py          # 重建
  python3 tools/build_lookup.py --check  # 只比对，过期则退出码 1

索引只存句址，不存原文和译文，页面按需读 annotated，避免同一句话存两份而不一致。
"""
import glob, json, os, re, sys

DATA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data')
OBJ = '门 灶 床 井 厕 路 桥 树 水 池 山 坟 庙 塔 墙 屋 厅 卧房 楼 窗 天井 仓 碓磨 畜栏 明堂 水口 龙 穴 砂 向'.split()
DIR = ('乾 坎 艮 震 巽 离 坤 兑 壬 子 癸 丑 寅 甲 卯 乙 辰 巳 丙 午 丁 未 申 庚 酉 辛 戌 亥 '
       '东 南 西 北 东南 东北 西南 西北 中 左 右 前 后').split()


def cjk(t):
    return len(re.findall(r'[\u3400-\u9fff]', t or ''))


def coverage():
    """{book: 百分比}。今人按语和残字不是原书文字，不算进分母；译了一句以上但不足 1% 的记 0。"""
    out = {}
    for p in sorted(glob.glob(os.path.join(DATA, 'annotated', '*.json'))):
        j = json.load(open(p, encoding='utf-8')); tp = os.path.join(DATA, 'texts', j['id'] + '.json')
        if not os.path.exists(tp):
            continue
        ann = {c['id']: c for c in j['chapters']}; total = done = 0
        for c in json.load(open(tp, encoding='utf-8')).get('chapters', []):
            a = ann.get(c['id'])
            n = sum(cjk(f.get('text')) for f in c.get('fragments', []) if f.get('text') != '【待补】')
            if a:
                n -= sum(cjk(s['orig']) for s in a['sentences'] if s.get('kind') in ('按语', '残字', '标题'))
                done += sum(cjk(s['orig']) for s in a['sentences']
                            if s.get('bai') and s['orig'] != '【待补】' and not s.get('kind'))
            total += n
        out[j['id']] = min(100, 100 * done // total) if total > 0 else 0
    return out


def build():
    reg = {b['id']: b for b in json.load(open(os.path.join(DATA, 'registry.json'), encoding='utf-8'))['books']}
    obj, dr, books = {k: {} for k in OBJ}, {k: {} for k in DIR}, []
    for p in sorted(glob.glob(os.path.join(DATA, 'annotated', '*.json'))):
        j = json.load(open(p, encoding='utf-8')); n = 0
        for c in j['chapters']:
            for idx, s in enumerate(c['sentences']):
                if s.get('kind') in ('按语', '残字') or not s.get('bai'):
                    continue
                ref = f"{c['id']}/{s.get('i', idx)}"; hit = False
                for field, table in (('obj', obj), ('dir', dr)):
                    for t in s.get(field) or []:
                        if t not in table:
                            raise SystemExit(f'✗ {j["id"]}/{ref} 标签不在词表：{t}')
                        table[t].setdefault(j['id'], []).append(ref); hit = True
                n += hit
        if n:
            books.append({'id': j['id'], 'title': reg[j['id']]['title'], 'dynasty': reg[j['id']].get('dynasty', ''), 'n': n})
    books.sort(key=lambda b: -b['n'])
    clean = lambda t: {k: v for k, v in t.items() if v}
    return json.dumps({'books': books, 'obj': clean(obj), 'dir': clean(dr)}, ensure_ascii=False, separators=(',', ':')) + '\n'


def registry_text():
    raw = open(os.path.join(DATA, 'registry.json'), encoding='utf-8').read(); reg = json.loads(raw); cov = coverage()
    for b in reg['books']:
        b.pop('baiPct', None)
        if b['id'] in cov:
            b['baiPct'] = cov[b['id']]
    return json.dumps(reg, ensure_ascii=False, indent=2) + ('\n' if raw.endswith('\n') else '')


if __name__ == '__main__':
    want = {'lookup.json': build(), 'registry.json': registry_text()}
    bad = 0
    for name, out in want.items():
        path = os.path.join(DATA, name)
        same = os.path.exists(path) and open(path, encoding='utf-8').read() == out
        if '--check' in sys.argv:
            bad += not same
            print(f"  {'✓' if same else '✗'} {name}{'' if same else ' 过期，请跑 python3 tools/build_lookup.py'}")
        elif not same:
            open(path, 'w', encoding='utf-8').write(out)
    if '--check' in sys.argv:
        sys.exit(1 if bad else 0)
    d = json.loads(want['lookup.json'])
    print(f"lookup.json：{len(d['books'])} 部，{sum(b['n'] for b in d['books'])} 句，{len(want['lookup.json'].encode())//1024} KB")
    print('有白话的比例：', {k: v for k, v in sorted(coverage().items(), key=lambda x: -x[1])})
