import os
import sys


def main():
    if len(sys.argv) < 3:
        sys.stderr.write("Usage: rembg_cutout.py <input_img> <output_png> [model_name]\n")
        sys.exit(2)

    in_path = sys.argv[1]
    out_path = sys.argv[2]
    model_name = sys.argv[3].strip() if len(sys.argv) > 3 and sys.argv[3].strip() else "u2net_human_seg"

    try:
        from PIL import Image
        from rembg import new_session, remove
    except Exception as exc:
        sys.stderr.write(f"rembg unavailable: {exc}\n")
        sys.exit(3)

    img = Image.open(in_path).convert("RGBA")
    session = new_session(model_name)
    out = remove(img, session=session)
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    out.save(out_path, format="PNG")
    print(f"OK:{out_path}")


if __name__ == "__main__":
    main()
