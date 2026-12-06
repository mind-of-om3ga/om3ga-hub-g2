import base64
import io
import json
import os
import re
import sys
import time
import wave
from pathlib import Path
import numpy as np

# VP_ONLY=1 (hosted VPS): speaker-embedding daemon only - whisper is never imported
# or loaded, keeping RAM small. Transcription stays with the cloud STT providers.
VP_ONLY = os.environ.get("VP_ONLY") == "1"

WAKE_PROMPT = (
    "Hey Omega, OM3GA, Clear Voice, Grok, O3, Wife, Crypto, Calendar, Navigation, Widgets, "
    "Messages, Notes, Translator, Call Alerts, Email."
)
HALLUCINATION_RE = re.compile(
    r"^(?:boom,?\s*)?(?:thanks|thank you)\s+for\s+watching[.!,?\s]*(?:bye[.!,?\s]*)?$",
    re.IGNORECASE,
)

CC_DIR = Path.home() / ".cc-g2"
VP_MODEL_PATH = CC_DIR / "models" / "nemo_en_titanet_small.onnx"
VP_STORE_PATH = CC_DIR / "self_voiceprint.json"
MAX_VP_SAMPLES = 5

model = None
if not VP_ONLY:
    from faster_whisper import WhisperModel
    model = WhisperModel("small.en", device="cpu", compute_type="int8", cpu_threads=12)

extractor = None
vp_embeddings = []
vp_centroid = None


def l2_norm(vec: np.ndarray) -> np.ndarray:
    v = np.asarray(vec, dtype=np.float32)
    n = float(np.linalg.norm(v))
    return v / n if n > 1e-8 else v


def rebuild_centroid() -> None:
    global vp_centroid
    if not vp_embeddings:
        vp_centroid = None
        return
    stacked = np.stack([l2_norm(e) for e in vp_embeddings], axis=0)
    vp_centroid = l2_norm(np.mean(stacked, axis=0))


def load_voiceprint() -> None:
    global vp_embeddings
    vp_embeddings = []
    if VP_STORE_PATH.is_file():
        try:
            data = json.loads(VP_STORE_PATH.read_text(encoding="utf-8"))
            raw = data.get("embeddings", [])
            if isinstance(raw, list):
                vp_embeddings = [l2_norm(np.asarray(e, dtype=np.float32)) for e in raw[-MAX_VP_SAMPLES:]]
        except Exception as exc:
            print(f"[voiceprint] load failed: {exc}", file=sys.stderr, flush=True)
    rebuild_centroid()


def save_voiceprint() -> None:
    CC_DIR.mkdir(parents=True, exist_ok=True)
    payload = {
        "samples": len(vp_embeddings),
        "updatedAt": int(time.time() * 1000),
        "embeddings": [e.tolist() for e in vp_embeddings],
    }
    VP_STORE_PATH.write_text(json.dumps(payload), encoding="utf-8")


def init_speaker_extractor() -> None:
    global extractor
    if not VP_MODEL_PATH.is_file():
        print(f"[voiceprint] model missing at {VP_MODEL_PATH}", file=sys.stderr, flush=True)
        return
    try:
        import sherpa_onnx
        cfg = sherpa_onnx.SpeakerEmbeddingExtractorConfig(
            model=str(VP_MODEL_PATH),
            num_threads=4,
            provider="cpu",
        )
        if cfg.validate():
            extractor = sherpa_onnx.SpeakerEmbeddingExtractor(cfg)
            print("[voiceprint] TitaNet-Small loaded", file=sys.stderr, flush=True)
    except Exception as exc:
        print(f"[voiceprint] init failed: {exc}", file=sys.stderr, flush=True)


def compute_embedding(samples_16k: np.ndarray):
    if extractor is None or samples_16k.size < 4800:
        return None
    wav = np.ascontiguousarray(samples_16k, dtype=np.float32)
    st = extractor.create_stream()
    st.accept_waveform(16000, wav)
    st.input_finished()
    if not extractor.is_ready(st):
        return None
    vec = np.asarray(extractor.compute(st), dtype=np.float32)
    if vec.size == 0 or not np.all(np.isfinite(vec)):
        return None
    return l2_norm(vec)


def extract_voiced_slice(raw_audio: np.ndarray, seg_list) -> np.ndarray:
    chunks = []
    n = raw_audio.size
    for s in seg_list:
        a = max(0, int(float(s.start) * 16000))
        b = min(n, int(float(s.end) * 16000))
        if b - a >= 1600:
            chunks.append(raw_audio[a:b])
    if chunks:
        merged = np.concatenate(chunks)
        if merged.size >= 4800:
            return merged
    return raw_audio


init_speaker_extractor()
load_voiceprint()
print(json.dumps({"ready": True, "voiceprintLoaded": extractor is not None, "voiceprintSamples": len(vp_embeddings)}), flush=True)

for line in sys.stdin:
    line = line.strip()
    if not line:
        continue
    req_id = ""
    try:
        msg = json.loads(line)
        req_id = str(msg.get("id", ""))
        action = str(msg.get("action", "transcribe"))

        if action == "voiceprint_status":
            print(json.dumps({
                "id": req_id,
                "ok": True,
                "modelLoaded": extractor is not None,
                "samples": len(vp_embeddings),
            }), flush=True)
            continue

        if action == "voiceprint_clear":
            vp_embeddings = []
            rebuild_centroid()
            try:
                if VP_STORE_PATH.exists():
                    VP_STORE_PATH.unlink()
            except Exception:
                pass
            print(json.dumps({"id": req_id, "ok": True, "samples": 0}), flush=True)
            continue

        if "wav_b64" in msg:
            wav_src = io.BytesIO(base64.b64decode(msg["wav_b64"]))
        else:
            wav_src = msg["wav"]
        with wave.open(wav_src, "rb") as w:
            frames = w.readframes(w.getnframes())
        raw_audio = np.frombuffer(frames, dtype=np.int16).astype(np.float32) / 32768.0

        if action == "embed":
            if extractor is None:
                print(json.dumps({"id": req_id, "error": "Voiceprint model not loaded"}), flush=True)
                continue
            if raw_audio.size < 12800:
                print(json.dumps({"id": req_id, "error": "Too short - speak for at least 3-5 seconds"}), flush=True)
                continue
            emb = compute_embedding(raw_audio)
            if emb is None:
                print(json.dumps({"id": req_id, "error": "Failed to extract voiceprint"}), flush=True)
                continue
            print(json.dumps({
                "id": req_id,
                "ok": True,
                "embedding": emb.tolist(),
                "durationSec": round(raw_audio.size / 16000.0, 2),
            }), flush=True)
            continue

        if action == "verify":
            embs = [l2_norm(np.asarray(e, dtype=np.float32)) for e in msg.get("embeddings", []) if isinstance(e, list) and e]
            emb = compute_embedding(raw_audio) if (extractor is not None and raw_audio.size >= 4800) else None
            if not embs or emb is None:
                print(json.dumps({"id": req_id, "sim": None}), flush=True)
                continue
            stacked = np.stack(embs, axis=0)
            centroid = l2_norm(stacked.mean(axis=0))
            sim = 0.7 * float(np.dot(emb, centroid)) + 0.3 * max(float(np.dot(emb, e)) for e in embs)
            print(json.dumps({"id": req_id, "ok": True, "sim": round(sim, 4)}), flush=True)
            continue

        if action == "enroll":
            if extractor is None:
                print(json.dumps({"id": req_id, "error": "Voiceprint model not loaded"}), flush=True)
                continue
            if model is None:
                print(json.dumps({"id": req_id, "error": "whisper_disabled_vp_only"}), flush=True)
                continue
            reset = bool(msg.get("reset", False))
            seg_gen, _ = model.transcribe(
                raw_audio,
                beam_size=2,
                vad_filter=True,
                condition_on_previous_text=False,
            )
            seg_list = list(seg_gen)
            transcript = " ".join(s.text.strip() for s in seg_list).strip()
            voiced = extract_voiced_slice(raw_audio, seg_list)
            if voiced.size < 12800:
                print(json.dumps({"id": req_id, "error": "Too short — speak for at least 3-5 seconds"}), flush=True)
                continue
            emb = compute_embedding(voiced)
            if emb is None:
                print(json.dumps({"id": req_id, "error": "Failed to extract voiceprint"}), flush=True)
                continue
            if reset:
                vp_embeddings = [emb]
            else:
                vp_embeddings = (vp_embeddings + [emb])[-MAX_VP_SAMPLES:]
            rebuild_centroid()
            save_voiceprint()
            print(json.dumps({
                "id": req_id,
                "ok": True,
                "samples": len(vp_embeddings),
                "durationSec": round(voiced.size / 16000.0, 2),
                "transcript": transcript,
            }), flush=True)
            continue

        if model is None:
            print(json.dumps({"id": req_id, "error": "whisper_disabled_vp_only"}), flush=True)
            continue

        beam = int(msg.get("beam", 2))
        mode = str(msg.get("mode", "default"))
        audio = raw_audio.copy()
        kwargs = {
            "beam_size": beam,
            "vad_filter": True,
            "condition_on_previous_text": False,
        }
        if mode == "captions":
            if audio.size > 0:
                active = audio[np.abs(audio) > 0.015]
                ref_rms = float(np.sqrt(np.mean(active * active))) if active.size > 160 else float(np.sqrt(np.mean(audio * audio)))
                if 0.012 < ref_rms < 0.12:
                    gain = min(3.5, 0.12 / ref_rms)
                    audio = audio * gain
                audio = (np.tanh(audio * 1.35) / np.tanh(1.35)).astype(np.float32)
                audio = np.clip(audio, -1.0, 1.0)
            kwargs["beam_size"] = 1
            kwargs["best_of"] = 1
            kwargs["temperature"] = 0.0
            kwargs["vad_filter"] = True
            kwargs["vad_parameters"] = {"min_silence_duration_ms": 180, "speech_pad_ms": 220}
            kwargs["no_speech_threshold"] = 0.58
            kwargs["log_prob_threshold"] = -0.90
        else:
            kwargs["initial_prompt"] = WAKE_PROMPT

        seg_gen, _ = model.transcribe(audio, **kwargs)
        seg_list = list(seg_gen)
        text = " ".join(s.text.strip() for s in seg_list).strip()
        if mode == "captions" and HALLUCINATION_RE.match(text):
            text = ""

        speaker_sim = None
        if mode == "captions" and text and vp_centroid is not None and extractor is not None:
            voiced = extract_voiced_slice(raw_audio, seg_list)
            emb = compute_embedding(voiced)
            if emb is not None:
                centroid_sim = float(np.dot(emb, vp_centroid))
                best_clip_sim = max(float(np.dot(emb, e)) for e in vp_embeddings)
                speaker_sim = round(0.7 * centroid_sim + 0.3 * best_clip_sim, 4)

        print(json.dumps({
            "id": req_id,
            "text": text,
            "speakerSim": speaker_sim,
            "voiceprintSamples": len(vp_embeddings),
        }), flush=True)
    except Exception as exc:
        print(json.dumps({"id": req_id, "error": str(exc)}), flush=True)
