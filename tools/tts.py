"""用 Azure 語音產生音檔：python -X utf8 tools/tts.py <含 AZURE_SPEECH_KEY 的 .env>
已存在的音檔會跳過；要重做某個音，先刪掉 public/audio 裡的檔案。"""
import concurrent.futures as f, json, os, subprocess, sys, urllib.request
env = dict(l.strip().split('=', 1) for l in open(sys.argv[1], encoding='utf8') if '=' in l and not l.startswith('#'))
key, region = env['AZURE_SPEECH_KEY'].strip('"'), env['AZURE_SPEECH_REGION'].strip('"')
root = os.path.join(os.path.dirname(__file__), '..'); out = os.path.join(root, 'public', 'audio'); os.makedirs(out, exist_ok=True)
load = lambda n: json.load(open(os.path.join(root, 'src', 'data', n), encoding='utf8'))
jobs = [(f"k-{k['id']}", k['kana'], '-12%') for k in load('kana.json')['kana']] + [(f"w-{w['id']}", w['written'], '-10%') for w in load('words.json')['words']]
# 直接念會含糊的，換一種寫法再生成
FIX = {'w-au': '会う。', 'k-i': 'イ。'}
def go(j):
    name, text, rate = j; text = FIX.get(name, text); path = os.path.join(out, name + '.mp3')
    if os.path.exists(path): return 0
    ssml = f'<speak version="1.0" xml:lang="ja-JP"><voice name="ja-JP-NanamiNeural"><prosody rate="{rate}">{text}</prosody></voice></speak>'
    r = urllib.request.Request(f'https://{region}.tts.speech.microsoft.com/cognitiveservices/v1', ssml.encode(), {'Ocp-Apim-Subscription-Key': key, 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3', 'User-Agent': 'kana'})
    data = urllib.request.urlopen(r, timeout=30).read()
    assert len(data) > 1000, name
    # 剪掉前後空白，點了馬上有聲音（需要 ffmpeg）
    trim = 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.12,areverse'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', 'pipe:0', '-af', trim, '-ac', '1', '-b:a', '64k', path], input=data, check=True)
    return len(text)
with f.ThreadPoolExecutor(4) as p: n = list(p.map(go, jobs))
print(len(jobs), '個音，這次新做', sum(x > 0 for x in n), '個，', sum(n), '個字元')
