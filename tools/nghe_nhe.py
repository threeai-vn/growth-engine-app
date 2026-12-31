"""Máy nghe nhẹ cho voice_tts.Hear: Whisper turbo 8-bit (RAM 0,9 GB thay vì 1,6; đỉnh 1,5 thay vì 2,1), chạy bằng python của mlx_whisper.
Vào: mỗi dòng "<giây khung>\t<ngôn ngữ>\t<wav>". Ra: HEARD <json>. Khung 10 giây nhanh hơn khung 30 (đo 112 câu: 0,51 so với 1,25 s/câu) nhưng hay nghe nhầm hơn,
nên bên gọi dùng khung 10 trước, lệch thì hỏi lại khung 30 (khung 30 8-bit lệch 10/112 câu, bằng bản đầy đủ)."""
import json
import sys

import mlx.core as mx
import mlx.nn as nn
from mlx_whisper.audio import load_audio, log_mel_spectrogram, pad_or_trim
from mlx_whisper.decoding import DecodingOptions, decode
from mlx_whisper.load_models import load_model

mx.set_cache_limit(150_000_000)
m = load_model("mlx-community/whisper-large-v3-turbo", dtype=mx.float16)
nn.quantize(m, bits=8)
mx.eval(m.parameters())
mx.clear_cache()
PE = m.encoder._positional_embedding


def nghe(giay: int, lang: str, wav: str) -> str:
    a = load_audio(wav)
    if len(a) > 28 * 16000:   # đoạn dài: cách nghe thường, tự cắt khúc
        import mlx_whisper
        from mlx_whisper.transcribe import ModelHolder
        m.encoder._positional_embedding = PE
        ModelHolder.model, ModelHolder.model_path = m, "san"
        return mlx_whisper.transcribe(a, path_or_hf_repo="san", language=lang, condition_on_previous_text=False)["text"]
    if len(a) > (giay - 1) * 16000:
        giay = 30
    m.encoder._positional_embedding = PE[: giay * 50]
    mel = pad_or_trim(log_mel_spectrogram(a, n_mels=m.dims.n_mels, padding=giay * 16000), giay * 100, axis=-2).astype(mx.float16)
    return decode(m, mel[None], DecodingOptions(language=lang, temperature=0, without_timestamps=True, sample_len=60 if giay <= 10 else None))[0].text


for ln in sys.stdin:
    try:
        g, lang, wav = ln.rstrip("\n").split("\t", 2)
        t = nghe(int(g), lang, wav)
    except Exception as e:  # noqa: BLE001
        print(str(e)[:200], file=sys.stderr, flush=True)
        t = None
    print("HEARD " + json.dumps(t), flush=True)
