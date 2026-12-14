import argparse
import json
import os
import shutil
import sys
import tempfile
import urllib.request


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


def _make_gradio_client(space_id: str, hf_token: str | None = None):
    from gradio_client import Client

    kwargs = {}
    if hf_token:
        try:
            return Client(space_id, token=hf_token)
        except TypeError:
            kwargs["hf_token"] = hf_token
    return Client(space_id, **kwargs)


def _extract_video_path(res, download_dir: str) -> str | None:
    cand = res
    if isinstance(res, (list, tuple)) and len(res) > 0:
        cand = res[0]
    if isinstance(cand, dict):
        cand = cand.get("video") or cand.get("path") or cand.get("url")
        if isinstance(cand, dict):
            cand = cand.get("path") or cand.get("url")
    if not cand:
        return None
    s = str(cand).strip()
    if os.path.exists(s):
        return s
    if s.startswith(("http://", "https://")):
        os.makedirs(download_dir, exist_ok=True)
        dl_path = os.path.join(download_dir, "wan22_dl.mp4")
        urllib.request.urlretrieve(s, dl_path)
        if os.path.exists(dl_path) and os.path.getsize(dl_path) > 20000:
            return dl_path
    return None


def generate_wan22_video(
    prompt: str,
    out_path: str,
    image_path: str = "",
    duration: float = 3.5,
    steps: int = 6,
    seed: int = 42,
    mode: str = "auto",
) -> int:
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    hf_token = os.environ.get("HF_TOKEN", "").strip() or None
    resolved_mode = (mode or os.environ.get("WAN22_MODE", "auto") or "auto").strip().lower()
    has_image = bool(image_path and os.path.exists(image_path))
    neg_prompt = (
        "blurry, distorted, low quality, static, watermark, text, logo, "
        "subtitles, deformed hands, jitter"
    )

    # 1. Free ZeroGPU Wan2.2-14B I2V Spaces (when input image is provided)
    if resolved_mode in ("auto", "zerogpu") and has_image:
        try:
            from gradio_client import handle_file
        except Exception as exc:
            sys.stderr.write(f"[HF_STUDIO] gradio_client unavailable: {str(exc)[:120]}\n")
            handle_file = None

        if handle_file is not None:
            space_specs = [
                ("zerogpu-aoti/wan2-2-fp8da-aoti-faster", None),
                ("linoyts/wan2-2-i2v-rCM", None),
                ("Upsampler/wan-2-2-14b-image-to-video", "end_image"),
                ("cbensimon/wan2-2-fp8da-aoti-preview2", "last_image"),
                ("r3gm/wan2-2-fp8da-aoti-preview", "last_image"),
            ]
            for space_id, extra_null_kw in space_specs:
                try:
                    client = _make_gradio_client(space_id, hf_token)
                    kwargs = {
                        "input_image": handle_file(image_path),
                        "prompt": prompt,
                        "steps": int(steps),
                        "negative_prompt": neg_prompt,
                        "duration_seconds": float(duration),
                        "guidance_scale": 1.0,
                        "guidance_scale_2": 1.0,
                        "seed": int(seed),
                        "randomize_seed": False,
                        "api_name": "/generate_video",
                    }
                    if extra_null_kw:
                        kwargs[extra_null_kw] = None
                    res = client.predict(**kwargs)
                    with tempfile.TemporaryDirectory() as tmp_dl:
                        vid_path = _extract_video_path(res, tmp_dl)
                        if vid_path and os.path.exists(vid_path) and os.path.getsize(vid_path) > 20000:
                            shutil.copyfile(vid_path, out_path)
                            return _result(
                                True,
                                provider=f"wan2.2-zerogpu:{space_id}",
                                model="Wan-AI/Wan2.2-I2V-A14B",
                                path=out_path,
                            )
                except Exception as exc:
                    sys.stderr.write(
                        f"[HF_STUDIO] Wan2.2 Space {space_id} skipped: {str(exc)[:160]}\n"
                    )

    # 2. Hugging Face Inference Providers (Wan-AI/Wan2.2-I2V-A14B / TI2V-5B / T2V-A14B)
    if resolved_mode in ("auto", "provider") and hf_token:
        try:
            from huggingface_hub import InferenceClient

            client = InferenceClient(provider="auto", api_key=hf_token)

            if has_image and hasattr(client, "image_to_video"):
                try:
                    with open(image_path, "rb") as img_f:
                        img_bytes = img_f.read()
                    vid_bytes = client.image_to_video(
                        img_bytes,
                        prompt=prompt,
                        model="Wan-AI/Wan2.2-I2V-A14B",
                    )
                    if isinstance(vid_bytes, (bytes, bytearray)) and len(vid_bytes) > 20000:
                        with open(out_path, "wb") as out_f:
                            out_f.write(vid_bytes)
                        return _result(
                            True,
                            provider="wan2.2-hf-provider:Wan-AI/Wan2.2-I2V-A14B",
                            model="Wan-AI/Wan2.2-I2V-A14B",
                            path=out_path,
                        )
                except Exception as exc:
                    sys.stderr.write(
                        f"[HF_STUDIO] HF Provider I2V skipped: {str(exc)[:160]}\n"
                    )

            for model in ("Wan-AI/Wan2.2-TI2V-5B", "Wan-AI/Wan2.2-T2V-A14B"):
                try:
                    vid_bytes = client.text_to_video(prompt=prompt, model=model)
                    if isinstance(vid_bytes, (bytes, bytearray)) and len(vid_bytes) > 20000:
                        with open(out_path, "wb") as out_f:
                            out_f.write(vid_bytes)
                        return _result(
                            True,
                            provider=f"wan2.2-hf-provider:{model}",
                            model=model,
                            path=out_path,
                        )
                except Exception as exc:
                    sys.stderr.write(
                        f"[HF_STUDIO] HF Provider {model} skipped: {str(exc)[:160]}\n"
                    )
        except Exception as exc:
            sys.stderr.write(f"[HF_STUDIO] InferenceClient Wan2.2 skipped: {str(exc)[:160]}\n")

    return _result(False, error="No Wan2.2 ZeroGPU Space or HF Provider endpoint succeeded")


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

    p_wan = sub.add_parser("wan22")
    p_wan.add_argument("--prompt", required=True)
    p_wan.add_argument("--out", required=True)
    p_wan.add_argument("--image", default="")
    p_wan.add_argument("--duration", type=float, default=3.5)
    p_wan.add_argument("--steps", type=int, default=6)
    p_wan.add_argument("--seed", type=int, default=42)
    p_wan.add_argument("--mode", default="auto")

    args = parser.parse_args()
    if args.cmd == "image":
        sys.exit(generate_image(args.prompt, args.out, args.width, args.height, args.seed))
    if args.cmd == "animate":
        sys.exit(animate_portrait(args.image, args.audio, args.out))
    if args.cmd == "wan22":
        sys.exit(
            generate_wan22_video(
                args.prompt,
                args.out,
                image_path=args.image,
                duration=args.duration,
                steps=args.steps,
                seed=args.seed,
                mode=args.mode,
            )
        )


if __name__ == "__main__":
    main()
