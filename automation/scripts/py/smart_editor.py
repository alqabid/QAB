import argparse
import json
import os
import sys


def score_motion_energy(cap, start_sec: float, duration_sec: float) -> float:
    import cv2

    fps = cap.get(cv2.CAP_PROP_FPS) or 25.0
    frame_a_idx = max(0, int((start_sec + 0.4) * fps))
    frame_b_idx = max(frame_a_idx + 2, int((start_sec + min(2.2, max(0.8, duration_sec * 0.2))) * fps))

    cap.set(cv2.CAP_PROP_POS_FRAMES, frame_a_idx)
    ok_a, f_a = cap.read()
    cap.set(cv2.CAP_PROP_POS_FRAMES, frame_b_idx)
    ok_b, f_b = cap.read()
    if not ok_a or not ok_b or f_a is None or f_b is None:
        return 0.0

    g_a = cv2.cvtColor(cv2.resize(f_a, (160, 90)), cv2.COLOR_BGR2GRAY)
    g_b = cv2.cvtColor(cv2.resize(f_b, (160, 90)), cv2.COLOR_BGR2GRAY)
    diff = cv2.absdiff(g_a, g_b)
    return float(diff.mean())


def detect_best_shot(video_path: str, duration_sec: float = 15.0, max_scan_sec: float = 22.0) -> dict:
    if not video_path or not os.path.exists(video_path):
        return {"ok": False, "error": "video not found"}

    try:
        import cv2
        from scenedetect import AdaptiveDetector, SceneManager, open_video
    except Exception as exc:
        return {"ok": False, "error": f"pyscenedetect/cv2 unavailable: {str(exc)[:120]}"}

    try:
        video = open_video(video_path)
        sm = SceneManager()
        sm.add_detector(AdaptiveDetector(adaptive_threshold=2.6, min_scene_len=15))
        sm.detect_scenes(video, duration=f"{float(max_scan_sec):.1f}s")
        scenes = sm.get_scene_list()

        cap = cv2.VideoCapture(video_path)
        total_dur = max(4.0, float(duration_sec or 15.0))
        candidates = []

        for start_tc, end_tc in scenes:
            s = float(start_tc.get_seconds())
            e = float(end_tc.get_seconds())
            span = e - s
            if span < 1.8:
                continue
            if s > max(1.5, total_dur - 5.0):
                continue
            safe_s = round(min(max(0.0, s + 0.15), max(0.5, total_dur - 4.0)), 2)
            energy = score_motion_energy(cap, safe_s, total_dur)
            # Prefer clean post-bumper shots (1.2s..10s) with crisp motion over static title slates
            bumper_bonus = 4.0 if 1.2 <= safe_s <= 10.5 else 0.0
            candidates.append((energy + bumper_bonus, safe_s))

        if not candidates:
            # Sample 3 offsets with OpenCV motion scoring even if single continuous shot
            for off in (1.5, 4.0, 7.5):
                if off < total_dur - 4.5:
                    candidates.append((score_motion_energy(cap, off, total_dur), off))

        cap.release()
        candidates.sort(key=lambda x: x[0], reverse=True)
        best_sec = round(float(candidates[0][1]), 1) if candidates else 0.0
        return {
            "ok": True,
            "bestStartSec": best_sec,
            "sceneCount": len(scenes),
            "engine": "pyscenedetect",
        }
    except Exception as exc:
        return {"ok": False, "error": str(exc)[:160]}


def main():
    parser = argparse.ArgumentParser(description="Open-source PySceneDetect smart editorial selector")
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_best = sub.add_parser("best-shot")
    p_best.add_argument("video", help="Input video file path")
    p_best.add_argument("--duration", type=float, default=15.0)
    p_best.add_argument("--max-scan", type=float, default=22.0)

    args = parser.parse_args()
    if args.cmd == "best-shot":
        res = detect_best_shot(args.video, duration_sec=args.duration, max_scan_sec=args.max_scan)
        print(json.dumps(res))
        sys.exit(0 if res.get("ok") else 1)


if __name__ == "__main__":
    main()
