"""Cuts the person out of a video for vp explainer: writes a black and white video, white where the person is, at the
rate of the recording (at most 540 lines), and prints where the person stands as JSON, in 0-1 of the frame:
{"box": [x0, y0, x1, y1], "face": [x, y, height] or null, "seen": share of frames with a person}.
Runs on this computer (MediaPipe, Apache 2.0); nothing is sent anywhere.
Usage: matte.py MODEL IN OUT.mp4 [seconds]
"""
import json, subprocess, sys
import cv2
import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions, vision

model, src, out = sys.argv[1:4]
probe = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate:format=duration', '-of', 'json', src], capture_output=True, check=True).stdout)
num, den = map(int, probe['streams'][0]['r_frame_rate'].split('/')); fps = min(30, num / den)
limit = ['-t', sys.argv[4]] if len(sys.argv) > 4 else []

# a first frame, turned the way a phone held it, tells the size
cap = subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-frames:v', '1', '-f', 'image2pipe', '-c:v', 'png', '-'], capture_output=True, check=True).stdout
H, W = cv2.imdecode(np.frombuffer(cap, np.uint8), 1).shape[:2]
k = min(1, 540 / min(W, H)); W, H = int(W * k) // 2 * 2, int(H * k) // 2 * 2  # half of full HD: the person's edge needs no more
read = subprocess.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-i', src, *limit, '-an', '-vf', f'fps={fps:.3f},scale={W}:{H}', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE, bufsize=W * H * 3)
write = subprocess.Popen(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{W}x{H}', '-r', f'{fps:.3f}', '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-pix_fmt', 'yuv420p', out], stdin=subprocess.PIPE)

seg = vision.ImageSegmenter.create_from_options(vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=model), running_mode=vision.RunningMode.VIDEO, output_confidence_masks=True))
r = max(4, min(W, H) // 60)
box = lambda a: cv2.boxFilter(a, -1, (2 * r + 1, 2 * r + 1))
last, n, edges, faces = None, 0, [], []
while True:
    raw = read.stdout.read(W * H * 3)
    if len(raw) < W * H * 3: break
    frame = np.frombuffer(raw, np.uint8).reshape(H, W, 3)
    masks = seg.segment_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=frame), int(n * 1000 / fps)).confidence_masks
    # the first mask is the background; the rest are hair, skin, clothes and what the person holds
    m = cv2.resize(1 - np.squeeze(masks[0].numpy_view()), (W, H), interpolation=cv2.INTER_LINEAR).astype(np.float32)
    skin = np.squeeze(masks[3].numpy_view()) > 0.6  # the fourth mask: skin of the face
    if skin.sum() > skin.size * 0.0008:
        ys, xs = np.nonzero(skin); fy = np.quantile(ys, [0.02, 0.98]) / skin.shape[0]; faces.append((float(np.median(xs)) / skin.shape[1], float(fy.mean()), float(fy[1] - fy[0])))
    # the model sees a small picture: a guided filter pulls its soft edge onto the real one in the frame
    g = cv2.cvtColor(frame, cv2.COLOR_RGB2GRAY).astype(np.float32) / 255
    mg, mm = box(g), box(m)
    a = (box(g * m) - mg * mm) / (box(g * g) - mg * mg + 1e-4); b = mm - a * mg
    m = np.clip((box(a) * g + box(b) - 0.35) / 0.5, 0, 1)
    # one person: anything not joined to the largest shape is a poster, a chair, a passer-by
    count, label, stats, _ = cv2.connectedComponentsWithStats((m > 0.4).astype(np.uint8))
    if count > 1:
        top = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
        if stats[top, cv2.CC_STAT_AREA] > W * H * 0.02:
            x, y, w, h = stats[top, :4]; edges.append((x / W, y / H, (x + w) / W, (y + h) / H))
            keep = cv2.dilate((label == top).astype(np.uint8), np.ones((2 * r + 1, 2 * r + 1), np.uint8)); m = m * keep
        else: m = m * 0
    # a little of the frame before, so the edge does not flicker; where the person moved, the new one wins
    if last is not None: move = np.clip(np.abs(m - last) * 3, 0, 1); m = m * (0.6 + 0.4 * move) + last * (0.4 - 0.4 * move)
    last = m
    write.stdin.write((m * 255).astype(np.uint8).tobytes()); n += 1
write.stdin.close(); write.wait(); read.wait()
if write.returncode or not n: sys.exit('the cut-out could not be written')
if not edges: print(json.dumps({'box': [0, 0, 1, 1], 'face': None, 'seen': 0})); sys.exit()
e = np.array(edges)
print(json.dumps({'face': [round(float(v), 3) for v in np.median(np.array(faces), axis=0)] if len(faces) > n / 4 else None, 'box': [round(float(v), 3) for v in (*np.quantile(e[:, :2], 0.05, axis=0), *np.quantile(e[:, 2:], 0.95, axis=0))], 'seen': round(len(edges) / n, 3)}))
