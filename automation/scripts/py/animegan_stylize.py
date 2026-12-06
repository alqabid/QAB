import os
import sys
import urllib.request

STYLE_MODELS = {
    "hayao": (
        "AnimeGANv3_Hayao_36.onnx",
        "https://github.com/TachibanaYoshino/AnimeGANv3/releases/download/v1.1.0/AnimeGANv3_Hayao_36.onnx",
    ),
    "shinkai": (
        "AnimeGANv3_Shinkai_37.onnx",
        "https://github.com/TachibanaYoshino/AnimeGANv3/releases/download/v1.1.0/AnimeGANv3_Shinkai_37.onnx",
    ),
    "portrait": (
        "AnimeGANv3_JP_face_v1.0.onnx",
        "https://github.com/TachibanaYoshino/AnimeGANv3/releases/download/v1.1.0/AnimeGANv3_JP_face_v1.0.onnx",
    ),
}


def ensure_model(model_dir: str, style_key: str) -> str:
    fname, url = STYLE_MODELS.get(style_key, STYLE_MODELS["hayao"])
    dest = os.path.join(model_dir, fname)
    if os.path.exists(dest) and os.path.getsize(dest) > 500_000:
        return dest
    os.makedirs(model_dir, exist_ok=True)
    tmp = dest + ".part"
    urllib.request.urlretrieve(url, tmp)
    if os.path.getsize(tmp) < 500_000:
        raise RuntimeError(f"AnimeGANv3 download incomplete: {fname}")
    os.replace(tmp, dest)
    return dest


def main():
    if len(sys.argv) < 3:
        sys.stderr.write("Usage: animegan_stylize.py <in_img> <out_img> [style] [model_dir]\n")
        sys.exit(2)

    in_path = sys.argv[1]
    out_path = sys.argv[2]
    style_key = sys.argv[3].strip().lower() if len(sys.argv) > 3 and sys.argv[3].strip() else "hayao"
    model_dir = (
        sys.argv[4]
        if len(sys.argv) > 4 and sys.argv[4].strip()
        else os.path.join(
            os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
            ".animegan-models",
        )
    )

    try:
        import cv2
        import numpy as np
        import onnxruntime as ort
    except Exception as exc:
        sys.stderr.write(f"onnxruntime/cv2 unavailable: {exc}\n")
        sys.exit(3)

    model_path = ensure_model(model_dir, style_key)
    img = cv2.imread(in_path)
    if img is None:
        raise RuntimeError(f"Could not read image: {in_path}")

    orig_h, orig_w = img.shape[:2]
    # AnimeGANv3 ONNX models expect dimensions divisible by 8 (or multiple of 32 for safety)
    target_w = max(256, min(1024, (orig_w // 32) * 32 or 512))
    target_h = max(256, min(1024, (orig_h // 32) * 32 or 512))

    rgb = cv2.cvtColor(cv2.resize(img, (target_w, target_h)), cv2.COLOR_BGR2RGB).astype(np.float32)
    blob = (rgb / 127.5 - 1.0)[np.newaxis, ...]

    sess = ort.InferenceSession(model_path, providers=["CPUExecutionProvider"])
    in_meta = sess.get_inputs()[0]
    if len(in_meta.shape) == 4 and in_meta.shape[1] == 3:
        blob = np.transpose(blob, (0, 3, 1, 2))

    out_name = sess.get_outputs()[0].name
    result = sess.run([out_name], {in_meta.name: blob})[0][0]
    if result.ndim == 3 and result.shape[0] == 3:
        result = np.transpose(result, (1, 2, 0))

    styled = ((result + 1.0) * 127.5).clip(0, 255).astype(np.uint8)
    bgr = cv2.cvtColor(styled, cv2.COLOR_RGB2BGR)
    if bgr.shape[0] != orig_h or bgr.shape[1] != orig_w:
        bgr = cv2.resize(bgr, (orig_w, orig_h), interpolation=cv2.INTER_CUBIC)

    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    cv2.imwrite(out_path, bgr)
    print(f"OK:{out_path}")


if __name__ == "__main__":
    main()
