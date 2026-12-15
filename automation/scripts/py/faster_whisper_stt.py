import argparse
import json
import os
import sys


def main():
    parser = argparse.ArgumentParser(description="Faster-Whisper word-level transcription")
    parser.add_argument("audio", help="Input audio/wav path")
    parser.add_argument("--model", default=os.environ.get("WHISPER_MODEL", "base.en") or "base.en")
    args = parser.parse_args()

    if not os.path.exists(args.audio):
        print(json.dumps({"ok": False, "error": "audio missing"}))
        sys.exit(1)

    try:
        from faster_whisper import WhisperModel
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"faster_whisper unavailable: {str(exc)[:120]}"}))
        sys.exit(2)

    try:
        model = WhisperModel(args.model, device="cpu", compute_type="int8")
        segments, _ = model.transcribe(
            args.audio,
            beam_size=1,
            vad_filter=True,
            word_timestamps=True,
        )
        words = []
        text_parts = []
        for seg in segments:
            seg_text = str(getattr(seg, "text", "") or "").strip()
            if seg_text:
                text_parts.append(seg_text)
            for w in (getattr(seg, "words", None) or []):
                tok = str(getattr(w, "word", "") or "").strip().replace(".", "").replace(",", "")
                if not tok or tok == "-":
                    continue
                start_ms = max(0, int(round(float(getattr(w, "start", 0.0)) * 1000)))
                end_ms = max(start_ms + 90, int(round(float(getattr(w, "end", 0.0)) * 1000)))
                words.append({"text": tok, "startMs": start_ms, "endMs": end_ms})

        print(
            json.dumps(
                {
                    "ok": True,
                    "engine": "faster-whisper",
                    "words": words,
                    "fullTranscript": " ".join(text_parts),
                }
            )
        )
        sys.exit(0)
    except Exception as exc:
        print(json.dumps({"ok": False, "error": str(exc)[:160]}))
        sys.exit(3)


if __name__ == "__main__":
    main()
