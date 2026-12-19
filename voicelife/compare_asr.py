"""
compare_asr.py — сравнение large-v3 vs large-v3-turbo на одном файле.

Прогоняет один и тот же аудиофайл через обе модели Whisper и сохраняет
оба транскрипта в output/asr_compare/ для ручного сравнения.

Это подготовка к Решению 2 (выбор модели по эвристике). Не запускать
автоматически в основном пайплайне.
"""

import hashlib
import json
import os
import sys
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv
load_dotenv()

from faster_whisper import WhisperModel

OUTPUT = Path("output/asr_compare")
WHISPER_DEVICE = os.getenv("WHISPER_DEVICE", "cuda")
WHISPER_COMPUTE = os.getenv("WHISPER_COMPUTE_TYPE", "float16")
WHISPER_MODEL_LARGE = os.getenv("WHISPER_MODEL_LARGE", "large-v3")
WHISPER_MODEL_TURBO = os.getenv("WHISPER_MODEL_TURBO", "large-v3-turbo")


def file_hash(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def transcribe_with(model_name: str, audio_path: Path) -> dict:
    print(f"[Whisper] Загружаю {model_name}...")
    model = WhisperModel(model_name, device=WHISPER_DEVICE, compute_type=WHISPER_COMPUTE)
    segments, info = model.transcribe(str(audio_path), language="ru", beam_size=5)
    text = " ".join(seg.text.strip() for seg in segments).strip()
    # Собираем confidence метрики
    logprobs = []
    no_speech = []
    for seg in segments:
        logprobs.append(getattr(seg, "avg_logprob", -1.0))
        no_speech.append(getattr(seg, "no_speech_prob", 0.0))
    avg_logprob = sum(logprobs) / len(logprobs) if logprobs else -1.0
    avg_no_speech = sum(no_speech) / len(no_speech) if no_speech else 0.0

    # Выгружаем модель
    del model
    import gc, torch
    gc.collect()
    torch.cuda.empty_cache()

    return {
        "model": model_name,
        "text": text,
        "char_count": len(text),
        "avg_logprob": avg_logprob,
        "avg_no_speech_prob": avg_no_speech,
        "language": info.language,
        "duration": info.duration,
    }


def main():
    if len(sys.argv) < 2:
        print("Использование: python compare_asr.py <путь_к_аудиофайлу>")
        sys.exit(1)

    audio_path = Path(sys.argv[1])
    if not audio_path.exists():
        print(f"Файл не найден: {audio_path}")
        sys.exit(1)

    OUTPUT.mkdir(parents=True, exist_ok=True)

    h = file_hash(audio_path)
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")

    results = {}
    for model_name in [WHISPER_MODEL_LARGE, WHISPER_MODEL_TURBO]:
        results[model_name] = transcribe_with(model_name, audio_path)

    # Сохраняем результат сравнения
    compare = {
        "file": str(audio_path),
        "file_hash": h,
        "compared_at": datetime.now().isoformat(),
        "results": results,
    }
    out_file = OUTPUT / f"compare_{h[:8]}_{timestamp}.json"
    with open(out_file, "w", encoding="utf-8") as f:
        json.dump(compare, f, ensure_ascii=False, indent=2)

    # Также сохраняем чистые транскрипты
    for model_name, res in results.items():
        txt_file = OUTPUT / f"{h[:8]}_{model_name.replace('-', '_')}_{timestamp}.txt"
        with open(txt_file, "w", encoding="utf-8") as f:
            f.write(res["text"])

    print(f"\nСравнение сохранено: {out_file}")
    for model_name, res in results.items():
        print(f"  {model_name}: {res['char_count']} симв., avg_logprob={res['avg_logprob']:.3f}, no_speech={res['avg_no_speech_prob']:.3f}")


if __name__ == "__main__":
    main()