import threading, time
from pathlib import Path
import cv2
import torch
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

# Model anime (diunduh otomatis saat pertama kali)
device = "mps" if torch.backends.mps.is_available() else "cpu"
model = torch.hub.load("bryandlee/animegan2-pytorch:main", "generator",
                       pretrained="face_paint_512_v2", trust_repo=True).to(device).eval()

opsi = vision.HandLandmarkerOptions(
    base_options=python.BaseOptions(
        model_asset_path=str(Path(__file__).parent / "hand_landmarker.task")),
    running_mode=vision.RunningMode.VIDEO, num_hands=2)
detektor = vision.HandLandmarker.create_from_options(opsi)

def jadikan_anime(area):
    t, l = area.shape[:2]
    sisi = max(t, l)                     # jadikan persegi agar wajah tidak gepeng
    atas, kiri = (sisi - t) // 2, (sisi - l) // 2
    kotak = cv2.copyMakeBorder(area, atas, sisi - t - atas, kiri, sisi - l - kiri,
                               cv2.BORDER_REPLICATE)
    rgb = cv2.cvtColor(cv2.resize(kotak, (512, 512)), cv2.COLOR_BGR2RGB)
    x = torch.from_numpy(rgb).permute(2, 0, 1).float().unsqueeze(0).to(device) / 127.5 - 1
    with torch.no_grad():
        y = model(x)[0]
    y = ((y.clamp(-1, 1) + 1) * 127.5).byte().permute(1, 2, 0).cpu().numpy()
    y = cv2.resize(cv2.cvtColor(y, cv2.COLOR_RGB2BGR), (sisi, sisi))
    return y[atas:atas + t, kiri:kiri + l]

# AI bekerja di "jalur terpisah" supaya kamera tetap lancar
antrean, anime = None, None

def pekerja():
    global antrean, anime
    while True:
        if antrean is None:
            time.sleep(0.01)
            continue
        area, antrean = antrean, None
        anime = jadikan_anime(area)

threading.Thread(target=pekerja, daemon=True).start()

kamera = cv2.VideoCapture(0)
while True:
    berhasil, frame = kamera.read()
    if not berhasil:
        break
    frame = cv2.flip(frame, 1)
    tinggi, lebar = frame.shape[:2]
    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
    hasil = detektor.detect_for_video(
        mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb),
        int(time.monotonic() * 1000))

    if len(hasil.hand_landmarks) == 2:
        titik = [t[i] for t in hasil.hand_landmarks for i in (4, 8)]
        xs = [min(max(int(p.x * lebar), 0), lebar) for p in titik]
        ys = [min(max(int(p.y * tinggi), 0), tinggi) for p in titik]
        x1, x2, y1, y2 = min(xs), max(xs), min(ys), max(ys)

        if x2 - x1 > 60 and y2 - y1 > 60:
            antrean = frame[y1:y2, x1:x2].copy()
            if anime is not None:
                frame[y1:y2, x1:x2] = cv2.resize(anime, (x2 - x1, y2 - y1))
            cv2.rectangle(frame, (x1, y1), (x2, y2), (255, 255, 255), 2)

    cv2.imshow("Filter Anime", frame)
    if cv2.waitKey(1) & 0xFF == ord("q"):
        break

kamera.release()
cv2.destroyAllWindows()