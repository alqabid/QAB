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


def generate_image(prompt: str, out_path: str, width: int, height: int, seed: int, mode: str = "default") -> int:
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    hf_token = os.environ.get("HF_TOKEN", "").strip() or None

    # Design mode prioritizes native typography & poster-grade open-source models:
    # Qwen/Qwen-Image (Apache 2.0) -> HiDream-ai/HiDream-I1 (MIT) -> FLUX.1-schnell
    model_order = (
        [
            "Qwen/Qwen-Image",
            "HiDream-ai/HiDream-I1-Fast",
            "black-forest-labs/FLUX.1-schnell",
        ]
        if mode == "design"
        else ["black-forest-labs/FLUX.1-schnell"]
    )

    # 1. Hugging Face InferenceClient (router / hf-inference)
    if hf_token:
        for model_id in model_order:
            try:
                from huggingface_hub import InferenceClient

                client = InferenceClient(api_key=hf_token)
                img = client.text_to_image(
                    prompt,
                    model=model_id,
                    width=width,
                    height=height,
                )
                img.save(out_path)
                if os.path.exists(out_path) and os.path.getsize(out_path) > 3000:
                    short_name = model_id.split("/")[-1].lower()
                    return _result(True, provider=f"huggingface:{short_name}", path=out_path)
            except Exception as exc:
                sys.stderr.write(f"[HF_STUDIO] InferenceClient {model_id} skipped: {str(exc)[:140]}\n")

    # 2. Public ZeroGPU Spaces for graphic/poster typography models (free)
    if mode == "design":
        design_spaces = [
            ("Qwen/Qwen-Image", "qwen-image"),
            ("HiDream-ai/HiDream-I1-Dev", "hidream-i1-dev"),
        ]
        for space_id, label in design_spaces:
            try:
                from gradio_client import Client

                client = _make_gradio_client(space_id, hf_token)
                res = None
                for api_ep in ("/infer", "/predict", "/generate"):
                    try:
                        res = client.predict(prompt, api_name=api_ep)
                        break
                    except Exception:
                        continue
                img_path = res[0] if isinstance(res, (list, tuple)) else res
                if isinstance(img_path, dict):
                    img_path = img_path.get("path") or img_path.get("url")
                if img_path and os.path.exists(str(img_path)):
                    shutil.copyfile(str(img_path), out_path)
                    if os.path.exists(out_path) and os.path.getsize(out_path) > 3000:
                        return _result(True, provider=f"hf-space:{label}", path=out_path)
            except Exception as exc:
                sys.stderr.write(f"[HF_STUDIO] Design space {space_id} skipped: {str(exc)[:140]}\n")

    # 3. Public Gradio Space FLUX.1-schnell fallback (free ZeroGPU Space)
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


def relight_subject(image_path: str, prompt: str, out_path: str) -> int:
    """Harmonizes a subject portrait cutout with target poster lighting using IC-Light (Apache 2.0)."""
    if not os.path.exists(image_path):
        return _result(False, error="Missing input image for IC-Light relighting")
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    hf_token = os.environ.get("HF_TOKEN", "").strip() or None
    try:
        from gradio_client import handle_file

        client = _make_gradio_client("lllyasviel/IC-Light", hf_token)
        res = client.predict(
            input_fg=handle_file(image_path),
            prompt=prompt,
            api_name="/process_relight",
        )
        # IC-Light commonly returns (gallery_list, ...) or a file path dict
        candidate = res[0] if isinstance(res, (list, tuple)) and res else res
        if isinstance(candidate, (list, tuple)) and candidate:
            candidate = candidate[0]
        if isinstance(candidate, dict):
            candidate = candidate.get("image") or candidate.get("path") or candidate.get("url")
        if isinstance(candidate, dict):
            candidate = candidate.get("path") or candidate.get("url")
        if candidate and os.path.exists(str(candidate)) and os.path.getsize(str(candidate)) > 3000:
            shutil.copyfile(str(candidate), out_path)
            return _result(True, provider="hf-space:ic-light", path=out_path)
    except Exception as exc:
        sys.stderr.write(f"[HF_STUDIO] IC-Light relight skipped: {str(exc)[:140]}\n")
    return _result(False, error="IC-Light ZeroGPU Space unavailable or busy")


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


LTX_ZEROGPU_SPACES = [
    "Lightricks/ltx-video-distilled",
    "Lightricks/LTX-Video-0.9.7-distilled",
    "fffiloni/LTX-Video-ZeroGPU",
]

ACE_STEP_SPACES = [
    "ACE-Step/ACE-Step",
    "ACE-Music/ACE-Step",
]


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


def _extract_audio_path(res, download_dir: str) -> str | None:
    cand = res
    if isinstance(res, (list, tuple)) and len(res) > 0:
        cand = res[0]
    if isinstance(cand, dict):
        cand = cand.get("path") or cand.get("url")
    if not cand:
        return None
    s = str(cand).strip()
    if os.path.exists(s):
        return s
    if s.startswith(("http://", "https://")):
        os.makedirs(download_dir, exist_ok=True)
        dl_path = os.path.join(download_dir, "acestep_dl.wav")
        urllib.request.urlretrieve(s, dl_path)
        if os.path.exists(dl_path) and os.path.getsize(dl_path) > 8000:
            return dl_path
    return None


def generate_ltx_video(
    prompt: str,
    out_path: str,
    image_path: str = "",
    duration: float = 3.5,
    seed: int = 42,
) -> int:
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    hf_token = os.environ.get("HF_TOKEN", "").strip() or None
    has_image = bool(image_path and os.path.exists(image_path))
    neg_prompt = (
        "worst quality, blurry, jittery, distorted faces, text watermark, subtitles"
    )

    try:
        from gradio_client import handle_file
    except Exception as exc:
        sys.stderr.write(f"[HF_STUDIO] gradio_client unavailable for LTX-Video: {str(exc)[:120]}\n")
        return _result(False, error="gradio_client unavailable")

    num_frames = max(25, min(121, int(round(float(duration) * 24)) + 1))

    for space_id in LTX_ZEROGPU_SPACES:
        try:
            client = _make_gradio_client(space_id, hf_token)
            res = None
            if has_image:
                for api_name in ("/image_to_video", "/generate", "/predict"):
                    try:
                        res = client.predict(
                            prompt=prompt,
                            negative_prompt=neg_prompt,
                            input_image_filepath=handle_file(image_path),
                            height_ui=512,
                            width_ui=768,
                            mode="image-to-video",
                            duration_ui=float(duration),
                            seed_ui=int(seed),
                            randomize_seed=False,
                            api_name=api_name,
                        )
                        break
                    except Exception:
                        res = None
            if res is None:
                try:
                    res = client.predict(
                        prompt=prompt,
                        negative_prompt=neg_prompt,
                        height=512,
                        width=768,
                        num_frames=num_frames,
                        seed=int(seed),
                    )
                except Exception:
                    res = client.predict(prompt)

            with tempfile.TemporaryDirectory() as tmp_dl:
                vid_path = _extract_video_path(res, tmp_dl)
                if vid_path and os.path.exists(vid_path) and os.path.getsize(vid_path) > 20000:
                    shutil.copyfile(vid_path, out_path)
                    return _result(
                        True,
                        provider=f"ltx-zerogpu:{space_id}",
                        model="Lightricks/LTX-Video",
                        path=out_path,
                    )
        except Exception as exc:
            sys.stderr.write(f"[HF_STUDIO] LTX Space {space_id} skipped: {str(exc)[:160]}\n")

    return _result(False, error="No LTX-Video ZeroGPU Space succeeded")


def generate_acestep_music(
    prompt: str,
    out_path: str,
    duration: float = 60.0,
    seed: int = 42,
) -> int:
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    hf_token = os.environ.get("HF_TOKEN", "").strip() or None
    for space_id in ACE_STEP_SPACES:
        try:
            client = _make_gradio_client(space_id, hf_token)
            try:
                res = client.predict(
                    audio_duration=float(duration),
                    prompt=prompt,
                    lyrics="[inst]",
                    infer_step=27,
                    guidance_scale=15.0,
                    manual_seeds=str(int(seed)),
                    api_name="/__call__",
                )
            except Exception:
                res = client.predict(float(duration), prompt, "[inst]")

            with tempfile.TemporaryDirectory() as tmp_dl:
                audio_path = _extract_audio_path(res, tmp_dl)
                if audio_path and os.path.exists(audio_path) and os.path.getsize(audio_path) > 8000:
                    shutil.copyfile(audio_path, out_path)
                    return _result(
                        True,
                        provider=f"acestep-zerogpu:{space_id}",
                        model="ACE-Step/ACE-Step-v1-3.5B",
                        path=out_path,
                    )
        except Exception as exc:
            sys.stderr.write(f"[HF_STUDIO] ACE-Step {space_id} skipped: {str(exc)[:160]}\n")

    return _result(False, error="No ACE-Step ZeroGPU Space succeeded")


def generate_wan22_video(
    prompt: str,
    out_path: str,
    image_path: str = "",
    duration: float = 3.5,
    steps: int = 6,
    seed: int = 42,
    mode: str = "auto",
    engine: str = "auto",
) -> int:
    resolved_engine = (engine or os.environ.get("AI_VIDEO_ENGINE", "auto") or "auto").strip().lower()
    if resolved_engine in ("ltx", "ltx-video", "ltx2"):
        return generate_ltx_video(prompt, out_path, image_path=image_path, duration=duration, seed=seed)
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

    if resolved_engine == "auto" and mode != "provider":
        ltx_rc = generate_ltx_video(prompt, out_path, image_path=image_path, duration=duration, seed=seed)
        if ltx_rc == 0:
            return 0

    return _result(False, error="No Wan2.2/LTX ZeroGPU Space or HF Provider endpoint succeeded")


def main():
    parser = argparse.ArgumentParser(description="Free Hugging Face media studio helper")
    sub = parser.add_subparsers(dest="cmd", required=True)

    p_img = sub.add_parser("image")
    p_img.add_argument("--prompt", required=True)
    p_img.add_argument("--out", required=True)
    p_img.add_argument("--width", type=int, default=768)
    p_img.add_argument("--height", type=int, default=1344)
    p_img.add_argument("--seed", type=int, default=42)
    p_img.add_argument("--mode", default="default")

    p_relight = sub.add_parser("relight")
    p_relight.add_argument("--image", required=True)
    p_relight.add_argument("--prompt", required=True)
    p_relight.add_argument("--out", required=True)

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
    p_wan.add_argument("--engine", default="auto")

    p_ltx = sub.add_parser("ltx")
    p_ltx.add_argument("--prompt", required=True)
    p_ltx.add_argument("--out", required=True)
    p_ltx.add_argument("--image", default="")
    p_ltx.add_argument("--duration", type=float, default=3.5)
    p_ltx.add_argument("--seed", type=int, default=42)

    p_music = sub.add_parser("music")
    p_music.add_argument("--prompt", required=True)
    p_music.add_argument("--out", required=True)
    p_music.add_argument("--duration", type=float, default=60.0)
    p_music.add_argument("--seed", type=int, default=42)

    args = parser.parse_args()
    if args.cmd == "image":
        sys.exit(generate_image(args.prompt, args.out, args.width, args.height, args.seed, mode=args.mode))
    if args.cmd == "relight":
        sys.exit(relight_subject(args.image, args.prompt, args.out))
    if args.cmd == "animate":
        sys.exit(animate_portrait(args.image, args.audio, args.out))
    if args.cmd == "ltx":
        sys.exit(generate_ltx_video(args.prompt, args.out, image_path=args.image, duration=args.duration, seed=args.seed))
    if args.cmd == "music":
        sys.exit(generate_acestep_music(args.prompt, args.out, duration=args.duration, seed=args.seed))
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
                engine=args.engine,
            )
        )


if __name__ == "__main__":
    main()
