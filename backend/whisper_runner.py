import sys
import wave
import numpy as np
from faster_whisper import WhisperModel

wav_path = sys.argv.pop()
with wave.open(wav_path, "rb") as w:
    frames = w.readframes(w.getnframes())
    audio = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0

model = WhisperModel("small.en", device="cpu", compute_type="int8")
segments, _ = model.transcribe(
    audio,
    beam_size=2,
    vad_filter=True,
    initial_prompt="FBO, FBS, VSS, ATS, Claude Code, tmux, JSONL, TypeScript, Python, Git, API, webhook, SHA256, audit, transcript, codebase, refactoring."
)
print(" ".join(s.text.strip() for s in segments))
