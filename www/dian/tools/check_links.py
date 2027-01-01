#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
句址体检：译注、规则、英译、主站引文指到的章和句，必须真的存在，而且译注的章必须就是那一章。

起因（2027-01-01）：texts/ 重抓后章节重新编号，annotated/ 没跟着改。结果《博山篇》译好的四章一直没显示，
《协纪辨方书》卷十七的年表顶掉了序文和卷一至卷十一。provenance 只查 quote⊆orig，两件事都查不出来。
"""
import glob, json, os, re, sys

DIAN = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(DIAN, 'data')
T = str.maketrans('〈〉', '（）')
norm = lambda t: re.sub(r'[^\u3400-\u9fff]', '', (t or '').translate(T))
load = lambda p: json.load(open(p, encoding='utf-8'))


def main():
    errs, texts, annot = [], {}, {}
    for p in glob.glob(os.path.join(DATA, 'texts', '*.json')):
        d = load(p); texts[d['id']] = {c['id']: norm(''.join(f.get('text', '') for f in c.get('fragments', [])) + (c.get('content') or '')) for c in d['chapters']}
    for p in glob.glob(os.path.join(DATA, 'annotated', '*.json')):
        d = load(p); annot[d['id']] = {}
        for c in d['chapters']:
            live = [(s.get('i', n), s) for n, s in enumerate(c['sentences']) if s.get('orig') and s['orig'] != '【待补】']
            annot[d['id']][c['id']] = {i for i, _ in live}
            if c['id'] == 'intro' or not live or d['id'] not in texts:
                continue
            if c['id'] not in texts[d['id']]:
                errs.append(f"译注有、正文没有这一章（读者看不到）：{d['id']}/{c['id']} {c.get('label', '')}"); continue
            body = texts[d['id']][c['id']]
            grams = {body[k:k + 3] for k in range(len(body) - 2)}
            mine = [s['orig'] for _, s in live]; joined = norm(''.join(mine)); g = [joined[k:k + 3] for k in range(len(joined) - 2)]
            # 0.25：错章实测 0.01–0.16，同章仅繁简不同的最低 0.37
            if g and sum(x in grams for x in g) < 0.25 * len(g):
                errs.append(f"译注和正文不是同一章：{d['id']}/{c['id']} 只有 {100 * sum(x in grams for x in g) // len(g)}% 对得上")

    def need(where, b, ch, i):
        if b not in texts and b not in annot:
            errs.append(f'{where} → 没有这部书 {b}')
        elif ch is None:
            return
        elif ch != 'intro' and b in texts and ch not in texts[b]:
            errs.append(f'{where} → {b} 没有章 {ch}')
        elif b in annot and ch in annot[b] and i is not None and i >= 0 and i not in annot[b][ch]:
            errs.append(f'{where} → {b}/{ch} 没有第 {i} 句')

    n = 0
    for r in load(os.path.join(DATA, 'rules', 'rules.v1.json'))['rules']:
        s = r['src']; need(f"规则 {r['id']}", s['book'], s['ch'], s['i']); n += 1
    for p in glob.glob(os.path.join(DATA, 'translations', 'en', '*.json')):
        d = load(p)
        for s in d['sentences']:
            need(f"英译 {d['book']}", d['book'], s['ch'], s['i']); n += 1
    main_js = os.path.join(os.path.dirname(DIAN), 'js')
    for f in glob.glob(os.path.join(main_js, '*.js')):
        src = open(f, encoding='utf-8').read()
        for m in re.finditer(r'["\']?book["\']?\s*:\s*["\']([\w-]+)["\']\s*,\s*["\']?ch["\']?\s*:\s*["\']([\w-]+)["\'](?:\s*,\s*["\']?i["\']?\s*:\s*(-?\d+))?', src):
            need(os.path.basename(f), m[1], m[2], int(m[3]) if m[3] else None); n += 1
    print(f'句址体检：{n} 处引用，{len(annot)} 部译注，问题 {len(errs)}')
    for e in errs[:40]:
        print('  ✗', e)
    return 1 if errs else 0


if __name__ == '__main__':
    sys.exit(main())
