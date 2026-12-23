"""Split one voice-over recording into a clip per line, with word timings.

    python tools/split_vo.py RECORDING KEY [KEY ...] [--words W.json] [--dry-run]

RECORDING holds the lines of KEY... in that order (as read from the English
block of locales/locales.json), separated by pauses. For each key this writes
assets/VO/en/<key>.webm and puts the clip and its word cues (ms from the
start of the clip, one per word as the Typer cuts the line) in the
"voiceOver" block of locales/locales.json, bumps its "rev" (so browsers
fetch the new clips) and rebuilds locales/locales.js.

Build-time only, fully offline: the words are heard by faster-whisper from a
model already in the local Hugging Face cache (nothing is downloaded), and
the audio is cut and encoded by ffmpeg. Run it with a Python that has
faster-whisper and numpy installed. --words caches the transcript (it is
reused if the file exists); --dry-run prints the cuts and writes nothing.
"""
import argparse, json, os, re, subprocess, sys
from difflib import SequenceMatcher

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOCALES = os.path.join(ROOT, 'locales', 'locales.json')
RATE = 48000
FRAME = 0.01            # s, loudness frame
SILENT_DB = -70.0       # quieter than this is silence (the TTS pauses are ~-86 dB)
LINE_GAP = 0.15         # s, shortest pause that can sit between two lines
PAUSE = 0.08            # s, shortest pause inside a line a word can start after
LEAD, TRAIL = 0.06, 0.14  # s, silence kept before / after each clip's speech

# ---- words -----------------------------------------------------------------
SYMBOLS = {'×': 'times', '+': 'plus', '=': 'equals', '−': 'minus'}
UNITS = {'cm': 'centimeters', 'centimetres': 'centimeters', 'centimetre': 'centimeter'}
ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen ' \
       'fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = {'twenty': 20, 'thirty': 30, 'forty': 40, 'fifty': 50, 'sixty': 60,
        'seventy': 70, 'eighty': 80, 'ninety': 90}
NUMBER = dict((w, str(i)) for i, w in enumerate(ONES))
NUMBER.update((w, str(v)) for w, v in TENS.items())


def spoken(word):
    """A written or heard word as the list of comparable words it is said as."""
    w = word.strip().lower().replace('’', "'")
    if w in SYMBOLS:
        return [SYMBOLS[w]]
    m = re.fullmatch(r'(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)-(\w+)', w)
    if m and m.group(2) in NUMBER:
        w = str(TENS[m.group(1)] + int(NUMBER[m.group(2)]))
    out = []
    for part in re.findall(r"[a-z0-9']+|[×+=−]", w):
        part = part.replace("'", '')
        if part in SYMBOLS:
            out.append(SYMBOLS[part]); continue
        part = UNITS.get(part, part)
        part = NUMBER.get(part, part)
        out.extend(re.findall(r'\d+|[a-z]+', part))   # "3a" -> "3", "a"
    return out


def tokens(text):
    """The words of a line as the Typer cuts it (js/typer.js wordCuts)."""
    return re.findall(r'\S+\s*', text.replace('\u00a0', ' '))


def similar(a, b):
    if a == b:
        return 3
    return 1 if SequenceMatcher(None, a, b).ratio() >= 0.7 else -2


def align(expected, heard):
    """Global alignment: for each expected word, the index of the heard word
    it was said as, or None."""
    n, m = len(expected), len(heard)
    score = np.zeros((n + 1, m + 1), dtype=np.int32)
    step = np.zeros((n + 1, m + 1), dtype=np.int8)     # 0 diag, 1 up, 2 left
    score[:, 0] = -np.arange(n + 1); step[1:, 0] = 1
    score[0, :] = -np.arange(m + 1); step[0, 1:] = 2
    cache = {}
    for i in range(1, n + 1):
        e = expected[i - 1]
        for j in range(1, m + 1):
            h = heard[j - 1]
            s = cache.get((e, h))
            if s is None:
                s = cache[(e, h)] = similar(e, h)
            d, u, l = score[i - 1, j - 1] + s, score[i - 1, j] - 1, score[i, j - 1] - 1
            if d >= u and d >= l:
                score[i, j], step[i, j] = d, 0
            elif u >= l:
                score[i, j], step[i, j] = u, 1
            else:
                score[i, j], step[i, j] = l, 2
    match = [None] * n
    i, j = n, m
    while i > 0 or j > 0:
        if step[i, j] == 0:
            if similar(expected[i - 1], heard[j - 1]) > 0:
                match[i - 1] = j - 1
            i, j = i - 1, j - 1
        elif step[i, j] == 1:
            i -= 1
        else:
            j -= 1
    return match


# ---- audio -----------------------------------------------------------------
def decode(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(RATE),
                          '-f', 'f32le', '-'], check=True, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def silences(x, shortest):
    f = int(RATE * FRAME)
    n = len(x) // f
    db = 20 * np.log10(np.sqrt((x[:n * f].reshape(n, f) ** 2).mean(1)) + 1e-9)
    quiet = np.concatenate([[False], db < SILENT_DB, [False]])
    edges = np.flatnonzero(np.diff(quiet.astype(np.int8)))
    runs = [(a * FRAME, b * FRAME) for a, b in zip(edges[::2], edges[1::2])]
    return [r for r in runs if r[1] - r[0] >= shortest]


def transcribe(path, model_name):
    os.environ['HF_HUB_OFFLINE'] = '1'
    from faster_whisper import WhisperModel
    model = WhisperModel(model_name, device='cpu', compute_type='int8', local_files_only=True)
    segs, _ = model.transcribe(path, language='en', word_timestamps=True, beam_size=5,
                               condition_on_previous_text=False)
    return [{'w': w.word, 's': w.start, 'e': w.end} for s in segs for w in s.words]


# ---- locales ---------------------------------------------------------------
def vo_block(vo):
    """The "voiceOver" block, written the way locales.json writes it."""
    out = ['  "voiceOver": {']
    langs = list(vo.items())
    for li, (lang, pack) in enumerate(langs):
        out.append('    %s: {' % json.dumps(lang))
        items = list(pack.items())
        for pi, (k, v) in enumerate(items):
            comma = ',' if pi < len(items) - 1 else ''
            if isinstance(v, dict):
                out.append('      %s: {' % json.dumps(k))
                rows = list(v.items())
                for ri, (rk, rv) in enumerate(rows):
                    val = '[' + ', '.join(str(c) for c in rv) + ']' if isinstance(rv, list) \
                        else json.dumps(rv, ensure_ascii=False)
                    out.append('        %s: %s%s' % (json.dumps(rk), val, ',' if ri < len(rows) - 1 else ''))
                out.append('      }' + comma)
            else:
                out.append('      %s: %s%s' % (json.dumps(k), json.dumps(v, ensure_ascii=False), comma))
        out.append('    }' + (',' if li < len(langs) - 1 else ''))
    out.append('  },')
    return '\n'.join(out) + '\n'


def place(table, key, value, order):
    """table with key set to value: in place if it is there, else after the
    nearest key before it in `order` that the table has."""
    if key in table:
        table[key] = value
        return table
    at = order.index(key) if key in order else len(order)
    before = [k for k in order[:at] if k in table]
    items = list(table.items())
    pos = next((i + 1 for i, (k, _) in enumerate(items) if before and k == before[-1]), 0)
    items.insert(pos, (key, value))
    return dict(items)


def save_locales(src, data, cuts):
    vo = data['voiceOver']
    pack = vo['en']
    order = list(data['en'].keys())
    for c in cuts:
        pack['files'] = place(pack['files'], c['key'], c['key'] + '.webm', order)
        pack['cues'] = place(pack['cues'], c['key'], c['cues'], order)
    if str(pack.get('rev', '')).isdigit():
        pack['rev'] = str(int(pack['rev']) + 1)
    start = src.index('  "voiceOver": {\n')
    end = src.index('\n  },\n', start) + len('\n  },\n')
    text = src[:start] + vo_block(vo) + src[end:]
    json.loads(text)                                   # still valid JSON
    with open(LOCALES, 'w', encoding='utf-8') as f:
        f.write(text)
    subprocess.run(['sh', os.path.join(ROOT, 'tools', 'build-locales.sh')], check=True)


# ---- the cut ---------------------------------------------------------------
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('recording')
    ap.add_argument('keys', nargs='+')
    ap.add_argument('--words', help='transcript cache (JSON), reused if it exists')
    ap.add_argument('--model', default='medium.en')
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--report', help='also write the cuts and cues to this JSON file')
    a = ap.parse_args()

    src = open(LOCALES, encoding='utf-8').read()
    data = json.loads(src)
    if vo_block(data['voiceOver']) not in src:
        sys.exit('locales.json: the voiceOver block is not laid out as expected')
    en = data['en']
    missing = [k for k in a.keys if k not in en]
    if missing:
        sys.exit('no English text for: ' + ', '.join(missing))

    if a.words and os.path.exists(a.words):
        heard = json.load(open(a.words))
        heard = heard.get('words', heard) if isinstance(heard, dict) else heard
    else:
        heard = transcribe(a.recording, a.model)
        if a.words:
            json.dump(heard, open(a.words, 'w'))
    hw, hi = [], []                                    # heard words, flattened
    for i, w in enumerate(heard):
        for s in spoken(w['w']):
            hw.append(s); hi.append(i)

    lines = []                                         # per key: its tokens and their words
    ew, eref = [], []
    for li, key in enumerate(a.keys):
        toks = tokens(en[key])
        lines.append({'key': key, 'text': en[key], 'toks': toks, 'words': []})
        for ti, t in enumerate(toks):
            for s in spoken(t):
                eref.append((li, ti)); ew.append(s)
    match = align(ew, hw)
    for (li, ti), m in zip(eref, match):
        lines[li]['words'].append((ti, None if m is None else heard[hi[m]]))

    x = decode(a.recording)
    total = len(x) / RATE
    gaps = silences(x, LINE_GAP)
    pauses = silences(x, PAUSE)
    problems = []
    for L in lines:
        got = [w for _, w in L['words'] if w]
        if not got:
            sys.exit('%s: none of its words were heard; is the recording in KEY order?' % L['key'])
        L['s'], L['e'] = got[0]['s'], got[-1]['e']
        L['s_end'], L['e_start'] = got[0]['e'], got[-1]['s']
        L['heard'] = len(got) / max(1, len(L['words']))
        if L['heard'] < 0.8:
            problems.append('%s: only %d%% of its words were heard' % (L['key'], 100 * L['heard']))

    # where each line's speech begins and ends: the pause between two lines
    # is the longest silence after the last word of one is heard to begin and
    # before the first word of the next is heard to end (the recogniser often
    # starts a word that follows a pause inside the pause)
    on = [None] * len(lines); off = [None] * len(lines)
    first = [g for g in gaps if (g[0] + g[1]) / 2 < lines[0]['s_end']]
    on[0] = first[-1][1] if first else max(0.0, lines[0]['s'])
    last = [g for g in gaps if (g[0] + g[1]) / 2 > lines[-1]['e_start']]
    off[-1] = last[0][0] if last else total
    for i in range(len(lines) - 1):
        lo, hi_ = lines[i]['e_start'], lines[i + 1]['s_end']
        near = [g for g in gaps if lo <= (g[0] + g[1]) / 2 <= hi_]
        if near:
            g = max(near, key=lambda g: g[1] - g[0])
            off[i], on[i + 1] = g
        else:
            mid = (lines[i]['e'] + lines[i + 1]['s']) / 2
            off[i] = on[i + 1] = mid
            problems.append('%s / %s: no pause between them; cut at %.2fs'
                            % (lines[i]['key'], lines[i + 1]['key'], mid))

    cuts = []
    for i, L in enumerate(lines):
        a0 = max(off[i - 1] if i else 0.0, on[i] - LEAD)
        b0 = min(on[i + 1] if i + 1 < len(lines) else total, off[i] + TRAIL)
        # each token's start: its first word as heard; the word after a pause
        # inside the line starts where the pause ends
        n = len(L['toks'])
        start = [None] * n; end = [None] * n
        for ti, w in L['words']:
            if w:
                if start[ti] is None:
                    start[ti] = w['s']
                end[ti] = w['e']
        start[0] = on[i]
        for p0, p1 in pauses:
            if on[i] < p1 < off[i]:
                # the first word heard to end after the pause is the one it begins
                after = next((ti for ti in range(1, n) if end[ti] is not None and end[ti] > p1 + 0.03), None)
                if after is not None and start[after] <= p1 + 0.3:
                    start[after] = p1
        # a token not said ("(") starts with the next one said; one at the
        # end of the line (").") where the one before it ended
        for ti in range(n - 1, -1, -1):
            if start[ti] is None:
                later = next((start[k] for k in range(ti + 1, n) if start[k] is not None), None)
                start[ti] = later if later is not None else \
                    next((end[k] for k in range(ti - 1, -1, -1) if end[k] is not None), start[ti - 1])
        cues, prev = [], 0
        for t in start:
            ms = max(prev, min(int(round((t - a0) * 1000)), int((b0 - a0) * 1000)))
            cues.append(ms); prev = ms
        cuts.append({'key': L['key'], 'from': a0, 'to': b0, 'cues': cues, 'heard': L['heard'],
                     'said': ' '.join(w['w'].strip() for w in heard
                                      if on[i] - 0.05 <= w['s'] < off[i] + 0.05)})

    for c in cuts:
        print('%-13s %7.2f-%7.2f  %4.2fs  heard %3d%%  %s' % (c['key'], c['from'], c['to'],
              c['to'] - c['from'], 100 * c['heard'], c['said']))
    for p in problems:
        print('!', p)
    if a.report:
        json.dump(cuts, open(a.report, 'w'), indent=1)
    if a.dry_run:
        return

    out_dir = os.path.join(ROOT, data['voiceOver']['en']['dir'])
    for c in cuts:
        clip = x[int(round(c['from'] * RATE)):int(round(c['to'] * RATE))].copy()
        fade = int(0.005 * RATE)
        clip[:fade] *= np.linspace(0, 1, fade, dtype=np.float32)
        clip[-4 * fade:] *= np.linspace(1, 0, 4 * fade, dtype=np.float32)
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(RATE), '-ac', '1',
                        '-i', '-', '-c:a', 'libopus', '-b:a', '48k',
                        os.path.join(out_dir, c['key'] + '.webm')],
                       input=clip.tobytes(), check=True)
    save_locales(src, data, cuts)
    print('%d clips written to %s; locales updated' % (len(cuts), data['voiceOver']['en']['dir']))


if __name__ == '__main__':
    main()
