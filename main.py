import time
from pathlib import Path

import math
import numpy as np

import cv2
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

#1. siapkan pendeksi tangan
model = Path(__file__).parent / "hand_landmarker.task"
opsi = vision.HandLandmarkerOptions(
    base_options=python.BaseOptions(model_asset_path=str(model)),
    running_mode=vision.RunningMode.VIDEO,
    num_hands= 1
)
detektor = vision.HandLandmarker.create_from_options(opsi)


kamera = cv2.VideoCapture(0)

def jarak(a,b, lebar, tinggi):
    dx = (a.x - b.x) * lebar
    dy = (a.y - b.y) * tinggi
    return math.hypot(dx, dy)
kanvas = None
sebelumnya = None

daftar_warna = {
    ord("1"): (255, 255, 0),
    ord("2"): (0, 255, 0),
    ord("3"): (0, 0, 255),
}
warna = daftar_warna[ord("1")]

mencubit = False
hilang = 0

rasio = 0.0
waktu_lalu = time.monotonic()

while True:
    berhasil, frame = kamera.read()
    if not berhasil:
        break
    if kanvas is None:
        kanvas = np.zeros_like(frame)

    frame = cv2.flip(frame, 1)
#2. OpenCV memalai uturan warna BGR mediaPipe menggunakan RGB, jadi kita perlu mengubahnya

    rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
    gambar_mp = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)

    #Deteksi (perlu waktu dalam milidetik)
    waktu_ms = int(time.monotonic() * 1000 )
    hasil = detektor.detect_for_video(gambar_mp, waktu_ms)

    #4 Gambar titik
    tinggi, lebar, _ = frame.shape
    for tangan in hasil.hand_landmarks:
        for titik in tangan:
            rasio =jarak(tangan[4], tangan[8], lebar, tinggi)/jarak(tangan[0], tangan[9], lebar, tinggi)
            hilang = 0
            if mencubit:
                mencubit = rasio < 0.35    # sedang menggambar: berhenti jika ≥ 0.35
            else:
                mencubit = rasio < 0.2     # belum menggambar: mulai jika < 0.2

            teks = "Mencubit" if mencubit else "Terbuka"
            cv2.putText(frame, f"{teks} {rasio:.2f}", (30, 50), cv2.FONT_HERSHEY_SIMPLEX, 1, (0, 255, 255), 2)
            if mencubit:
                x = int((tangan[4].x + tangan[8].x) / 2 * lebar)
                y = int((tangan[4].y + tangan[8].y) / 2 * tinggi)
                if sebelumnya:
                    cv2.line(kanvas, sebelumnya, (x, y), warna, 8)
                sebelumnya = (x, y)
            else:
                sebelumnya = None
            x = int(titik.x * lebar)
            y = int(titik.y * tinggi)
            cv2.circle(frame, (x, y), 5, (255, 255, 0), -1)
            
    if not hasil.hand_landmarks:
        hilang += 1
        if hilang > 5:                 # toleransi 5 frame
            sebelumnya = None
            mencubit = False
    coretan = kanvas.any(axis=2)
    frame[coretan] = kanvas[coretan]
    sekarang = time.monotonic()
    fps = 1 / max(sekarang - waktu_lalu, 0.001)
    waktu_lalu = sekarang

    info = [
        f"Rasio   : {rasio:.2f}",
        f"Mencubit: {mencubit}",
        f"Tangan  : {len(hasil.hand_landmarks)}",
        f"Hilang  : {hilang}",
        f"FPS     : {fps:.0f}",
    ]
    for i, baris in enumerate(info):
        cv2.putText(frame, baris, (30, 100 + i * 35),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)

    # batang rasio: hijau = ambang mulai, merah = ambang berhenti
    cv2.rectangle(frame, (30, 280), (30 + int(min(rasio, 1) * 300), 300), (255, 255, 0), -1)
    cv2.line(frame, (30 + int(0.2 * 300), 270), (30 + int(0.2 * 300), 310), (0, 255, 0), 3)
    cv2.line(frame, (30 + int(0.35 * 300), 270), (30 + int(0.35 * 300), 310), (0, 0, 255), 3)

    cv2.imshow("Air Canvas", frame)

    tombol = cv2.waitKey(1) & 0xFF
    if tombol == ord("q"):
        break
    elif tombol == ord("c"):
        kanvas[:] = 0                          # hapus semua
    elif tombol == ord("s"):
        cv2.imwrite("lukisan.png", kanvas)     # simpan
        print("Tersimpan: lukisan.png")
    elif tombol in daftar_warna:
        warna = daftar_warna[tombol]


kamera.release()
cv2.destroyAllWindows()
detektor.close()