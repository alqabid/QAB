import json
import sys
import os


def track_faces(video_path: str, sample_fps: float = 2.0):
    try:
        import cv2
    except Exception as exc:
        return {"ok": False, "reason": f"cv2 unavailable: {exc}", "keyframes": []}

    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return {"ok": False, "reason": "could not open video", "keyframes": []}

    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    step = max(1, int(round(fps / max(0.5, sample_fps))))

    mp_detector = None
    engine = "opencv-haar"
    try:
        import mediapipe as mp

        if hasattr(mp, "solutions") and hasattr(mp.solutions, "face_detection"):
            mp_detector = mp.solutions.face_detection.FaceDetection(
                model_selection=1, min_detection_confidence=0.45
            )
            engine = "mediapipe"
    except Exception:
        mp_detector = None

    haar = None
    if mp_detector is None:
        cascade_path = os.path.join(cv2.data.haarcascades, "haarcascade_frontalface_default.xml")
        haar = cv2.CascadeClassifier(cascade_path)

    raw_points = []
    two_person_hits = 0
    sampled = 0
    frame_idx = 0

    try:
        while True:
            ret, frame = cap.read()
            if not ret:
                break
            if frame_idx % step == 0:
                sampled += 1
                h, w = frame.shape[:2]
                detections = []

                if mp_detector is not None:
                    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                    res = mp_detector.process(rgb)
                    if res and res.detections:
                        for det in res.detections:
                            box = det.location_data.relative_bounding_box
                            cx = (box.xmin + box.width * 0.5) * 100.0
                            cy = (box.ymin + box.height * 0.42) * 100.0
                            area = max(0.0, box.width * box.height)
                            detections.append((area, cx, cy))
                elif haar is not None and not haar.empty():
                    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
                    faces = haar.detectMultiScale(gray, scaleFactor=1.15, minNeighbors=5, minSize=(36, 36))
                    for (fx, fy, fw, fh) in faces:
                        cx = ((fx + fw * 0.5) / max(1, w)) * 100.0
                        cy = ((fy + fh * 0.42) / max(1, h)) * 100.0
                        area = (fw * fh) / max(1.0, float(w * h))
                        detections.append((area, cx, cy))

                if len(detections) >= 2:
                    two_person_hits += 1
                if detections:
                    detections.sort(key=lambda d: d[0], reverse=True)
                    _, cx, cy = detections[0]
                    raw_points.append(
                        {
                            "sec": round(frame_idx / fps, 3),
                            "xPct": max(14.0, min(86.0, cx)),
                            "yPct": max(14.0, min(78.0, cy)),
                            "faceCount": len(detections),
                        }
                    )
            frame_idx += 1
    finally:
        cap.release()
        if mp_detector is not None:
            mp_detector.close()

    if not raw_points:
        return {
            "ok": False,
            "engine": engine,
            "reason": "no faces detected",
            "keyframes": [],
            "twoPersonRatio": 0.0,
        }

    # Exponential moving average smoothing for steady OpusClip-style panning
    alpha = 0.35
    smooth_x = raw_points[0]["xPct"]
    smooth_y = raw_points[0]["yPct"]
    smoothed = []
    for pt in raw_points:
        smooth_x = alpha * pt["xPct"] + (1.0 - alpha) * smooth_x
        smooth_y = alpha * pt["yPct"] + (1.0 - alpha) * smooth_y
        smoothed.append(
            {
                "sec": pt["sec"],
                "xPct": round(smooth_x, 1),
                "yPct": round(smooth_y, 1),
                "faceCount": pt["faceCount"],
            }
        )

    return {
        "ok": True,
        "engine": engine,
        "sampledFrames": sampled,
        "durationSec": round(total_frames / fps, 2) if total_frames > 0 else 0,
        "twoPersonRatio": round(two_person_hits / max(1, sampled), 3),
        "keyframes": smoothed,
    }


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(json.dumps({"ok": False, "reason": "missing video path"}))
        sys.exit(0)
    vpath = sys.argv[1]
    sfps = float(sys.argv[2]) if len(sys.argv) > 2 else 2.0
    print(json.dumps(track_faces(vpath, sfps)))
