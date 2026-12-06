import os
import sys
import urllib.request

MODEL_URLS = {
    "kokoro-v1.0.onnx": "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx",
    "voices-v1.0.bin": "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin",
}


def ensure_file(dest_path: str, url: str):
    if os.path.exists(dest_path) and os.path.getsize(dest_path) > 100_000:
        return True
    os.makedirs(os.path.dirname(dest_path), exist_ok=True)
    tmp_path = dest_path + ".part"
    urllib.request.urlretrieve(url, tmp_path)
    if os.path.getsize(tmp_path) < 100_000:
        raise RuntimeError(f"Downloaded file too small: {dest_path}")
    os.replace(tmp_path, dest_path)
    return True


def main():
    if len(sys.argv) < 3:
        sys.stderr.write("Usage: kokoro_tts.py <text> <out_wav> [voice] [speed] [model_dir]\n")
        sys.exit(2)

    text = sys.argv[1].strip()
    out_wav = sys.argv[2]
    voice = sys.argv[3].strip() if len(sys.argv) > 3 and sys.argv[3].strip() else "am_michael"
    speed = float(sys.argv[4]) if len(sys.argv) > 4 else 1.06
    model_dir = (
        sys.argv[5]
        if len(sys.argv) > 5 and sys.argv[5].strip()
        else os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), ".kokoro-tts")
    )

    try:
        import soundfile as sf
        from kokoro_onnx import Kokoro
    except Exception as exc:
        sys.stderr.write(f"kokoro_onnx unavailable: {exc}\n")
        sys.exit(3)

    onnx_path = os.path.join(model_dir, "kokoro-v1.0.onnx")
    voices_path = os.path.join(model_dir, "voices-v1.0.bin")

    ensure_file(onnx_path, MODEL_URLS["kokoro-v1.0.onnx"])
    ensure_file(voices_path, MODEL_URLS["voices-v1.0.bin"])

    kokoro = Kokoro(onnx_path, voices_path)
    samples, sample_rate = kokoro.create(text, voice=voice, speed=speed, lang="en-us")
    os.makedirs(os.path.dirname(os.path.abspath(out_wav)), exist_ok=True)
    sf.write(out_wav, samples, sample_rate)
    print(f"OK:{sample_rate}:{len(samples)}")


if __name__ == "__main__":
    main()
