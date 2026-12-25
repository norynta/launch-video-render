"""Reads one line per scene aloud. Input: JSON list of texts. Output: 0.wav, 1.wav, ... in the given folder."""
import json, sys
import soundfile as sf
from kokoro_onnx import Kokoro
texts, out, models = json.load(open(sys.argv[1])), sys.argv[2], sys.argv[3]
k = Kokoro(f"{models}/kokoro-v1.0.onnx", f"{models}/voices-v1.0.bin")
for i, t in enumerate(texts):
    samples, rate = k.create(t, voice="af_heart", speed=1.05, lang="en-us")
    sf.write(f"{out}/{i}.wav", samples, rate)
