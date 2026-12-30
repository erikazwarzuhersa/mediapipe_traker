import time
from pathlib import Path
import cv2
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

opsi = vision.HandLandmarkerOptions(
    base_options=python.BaseOptions(
        model_asset_path=str(Path(__file__).parent / "hand_landmarker.task")),
    running_mode=vision.RunningMode.VIDEO,
    num_hands=2,
)
detektor = vision.HandLandmarker.create_from_options(opsi)

def kartun(area):
    warna = cv2.bilateralFilter(area, 9, 150, 150)   # haluskan warna
    warna = warna // 32 * 32 + 16                    # kurangi jumlah warna
    abu = cv2.medianBlur(cv2.cvtColor(area, cv2.COLOR_BGR2GRAY), 5)
    tepi = cv2.adaptiveThreshold(abu, 255, cv2.ADAPTIVE_THRESH_MEAN_C,
                                 cv2.THRESH_BINARY, 9, 5)
    return cv2.bitwise_and(warna, warna, mask=tepi)  # tambah garis tepi

def heatmap(area):
    abu = cv2.cvtColor(area, cv2.COLOR_BGR2GRAY)
    return cv2.applyColorMap(abu, cv2.COLORMAP_JET)

efek = kartun
kamera = cv2.VideoCapture(0)

while True:
    berhasil, frame = kamera.read()
    if not berhasil:
        break
    frame = cv2.flip(frame, 1)
    tinggi, lebar = frame.shape[:2]

    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
    gambar = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
    hasil = detektor.detect_for_video(gambar, int(time.monotonic() * 1000))

    if len(hasil.hand_landmarks) == 2:
        xs, ys = [], []
        for tangan in hasil.hand_landmarks:
            for i in (4, 8):       # ujung jempol dan telunjuk
                xs.append(min(max(int(tangan[i].x * lebar), 0), lebar))
                ys.append(min(max(int(tangan[i].y * tinggi), 0), tinggi))
        x1, x2, y1, y2 = min(xs), max(xs), min(ys), max(ys)

        if x2 - x1 > 20 and y2 - y1 > 20:
            frame[y1:y2, x1:x2] = efek(frame[y1:y2, x1:x2])
            cv2.rectangle(frame, (x1, y1), (x2, y2), (255, 255, 255), 2)

    cv2.imshow("Filter Jari", frame)
    tombol = cv2.waitKey(1) & 0xFF
    if tombol == ord("q"):
        break
    elif tombol == ord("1"):
        efek = kartun
    elif tombol == ord("2"):
        efek = heatmap

kamera.release()
cv2.destroyAllWindows()
detektor.close()