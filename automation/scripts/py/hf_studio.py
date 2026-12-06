import argparse
import json
import os
import shutil
import sys


def _result(ok, **extra):
    payload = {"ok": bool(ok), **extra}
    print(json.dumps(payload))
    return 0 if ok else 1


def generate_image(prompt: str, out_path: str, width: int, height: int, seed: int) -> int:
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    hf_token = os.environ.get("HF_TOKEN", "").strip() or None

    # 1. Hugging Face InferenceClient (router / hf-inference FLUX.1-schnell)
    if hf_token:
        try:
            from huggingface_hub import InferenceClient

            client = InferenceClient(api_key=hf_token)
            img = client.text_to_image(
                prompt,
                model="black-forest-labs/FLUX.1-schnell",
                width=width,
                height=height,
            )
            img.save(out_path)
            if os.path.exists(out_path) and os.path.getsize(out_path) > 3000:
                return _result(True, provider="huggingface:flux-1-schnell", path=out_path)
        except Exception as exc:
            sys.stderr.write(f"[HF_STUDIO] InferenceClient skipped: {str(exc)[:140]}\n")

    # 2. Public Gradio Space FLUX.1-schnell fallback (free ZeroGPU Space)
    try:
        from gradio_client import Client

        client = Client("black-forest-labs/FLUX.1-schnell", hf_token=hf_token)
        res = client.predict(
            prompt=prompt,
            seed=int(seed),
            randomize_seed=False,
            width=int(width),
            height=int(height),
            num_inference_steps=4,
            api_name="/infer",
        )
        img_path = res[0] if isinstance(res, (list, tuple)) else res
        if isinstance(img_path, dict):
            img_path = img_path.get("path") or img_path.get("url")
        if img_path and os.path.exists(str(img_path)):
            shutil.copyfile(str(img_path), out_path)
            if os.path.exists(out_path) and os.path.getsize(out_path) > 3000:
                return _result(True, provider="hf-space:flux-1-schnell", path=out_path)
    except Exception as exc:
        sys.stderr.write(f"[HF_STUDIO] Space image skipped: {str(exc)[:140]}\n")

    return _result(False, error="No HF image endpoint succeeded")


def animate_portrait(image_path: str, audio_path: str, out_path: str) -> int:
    if not os.path.exists(image_path) or not os.path.exists(audio_path):
        return _result(False, error="Missing input image or audio file")

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    hf_token = os.environ.get("HF_TOKEN", "").strip() or None

    space_candidates = [
        ("fffiloni/EchoMimic", "/generate_audio_driven_portrait"),
        ("BadToBest/EchoMimic", "/infer"),
    ]
    try:
        from gradio_client import Client, handle_file
    except Exception as exc:
        return _result(False, error=f"gradio_client unavailable: {str(exc)[:120]}")

    for space_id, api_name in space_candidates:
        try:
            client = Client(space_id, hf_token=hf_token)
            res = client.predict(
                handle_file(image_path),
                handle_file(audio_path),
                api_name=api_name,
            )
            vid_path = res[0] if isinstance(res, (list, tuple)) else res
            if isinstance(vid_path, dict):
                vid_path = vid_path.get("video") or vid_path.get("path")
            if vid_path and os.path.exists(str(vid_path)) and os.path.getsize(str(vid_path)) > 5000:
                shutil.copyfile(str(vid_path), out_path)
                return _result(True, provider=f"hf-space:{space_id}", path=out_path)
        except Exception as exc:
            sys.stderr.write(f"[HF_STUDIO] {space_id} skipped: {str(exc)[:140]}\n")

    return _result(False, error="Public HF animation Spaces unavailable or queued")


def main():
    parser = argparse.ArgumentParser(description="Free Hugging Face media studio helper")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_img = sub.add_parser("image")
    p_img.add_argument("--prompt", required=True)
    p_img.add_argument("--out", required=True)
    p_img.add_argument("--width", type=int, default=768)
    p_img.add_argument("--height", type=int, default=1344)
    p_img.add_argument("--seed", type=int, default=42)

    p_anim = sub.add_parser("animate")
    p_anim.add_argument("--image", required=True)
    p_anim.add_argument("--audio", required=True)
    p_anim.add_argument("--out", required=True)

    args = parser.parse_args()
    if args.cmd == "image":
        sys.exit(generate_image(args.prompt, args.out, args.width, args.height, args.seed))
    if args.cmd == "animate":
        sys.exit(animate_portrait(args.image, args.audio, args.out))


if __name__ == "__main__":
    main()
