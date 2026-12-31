import { HandLandmarker, FilesetResolver, DrawingUtils } from '@mediapipe/tasks-vision';
import { SynthEngine } from './synthEngine.js';
import { mapGesturesToMusic, getScaleDegreeLabels } from './gestureMapper.js';

const video = document.getElementById('webcam');
const canvas = document.getElementById('output_canvas');
const ctx = canvas.getContext('2d');
const startOverlay = document.getElementById('startOverlay');
const startBtn = document.getElementById('startBtn');
const hudLeft = document.getElementById('hudLeft');
const hudRight = document.getElementById('hudRight');
const keySelect = document.getElementById('keySelect');
const presetSelect = document.getElementById('presetSelect');
const toggleGuideBtn = document.getElementById('toggleGuideBtn');
const leftGuideBox = document.getElementById('leftGuideBox');
const rightGuideBox = document.getElementById('rightGuideBox');
const degreeList = document.getElementById('degreeList');
const volumeBars = document.querySelectorAll('.vol-bar');
const chordDisplay = document.getElementById('chordDisplay');
const notesDisplay = document.getElementById('notesDisplay');
const modeToggleBtn = document.getElementById('modeToggleBtn');
const modeStatusText = document.getElementById('modeStatusText');

const synth = new SynthEngine();
let handLandmarker = null;
let lastVideoTime = -1;
let isGuideOpen = true;
let leftHandOnly = false;
let drawingUtils = null;
let shownChordKey = '';
let shownVolumeBars = -1;

// Objek gaya dipakai ulang di setiap frame
const CONNECTOR_STYLE = { color: '#f59e0b', lineWidth: 2 };
const LANDMARK_STYLE = { color: '#ffffff', lineWidth: 1, radius: 3 };

// Urutan ikon untuk derajat I, II, III, IV (Jempol), V (5 Jari), VI, VII
const LEFT_HAND_ICONS = new Array('☝️', '✌️', '🤟', '👍', '🖐️', '🤘', '🤙');

function renderDegreeGuide() {
  const degrees = getScaleDegreeLabels(keySelect.value);
  const reversed = [...degrees].map((d, i) => ({ ...d, icon: LEFT_HAND_ICONS[i] })).reverse();

  degreeList.innerHTML = reversed
    .map(
      (item) => `
      <div class="guide-row">
        <div class="note-roman">
          <span class="note-label">${item.note}</span>
          <span class="roman-label">${item.roman}</span>
        </div>
        <span class="hand-icon">${item.icon}</span>
      </div>
    `
    )
    .join('');
}

function updateVolumeMeter(volume) {
  const activeCount = Math.round((volume / 0.8) * volumeBars.length);
  if (activeCount === shownVolumeBars) return;
  shownVolumeBars = activeCount;
  volumeBars.forEach((bar, index) => {
    const barFromBottom = volumeBars.length - 1 - index;
    bar.classList.toggle('active', barFromBottom < activeCount);
  });
}

async function setupMediaPipe() {
  try {
    const vision = await FilesetResolver.forVisionTasks('/wasm');
    handLandmarker = await HandLandmarker.createFromOptions(vision, {
      baseOptions: {
        modelAssetPath: '/hand_landmarker.task',
        delegate: 'GPU',
      },
      runningMode: 'VIDEO',
      numHands: 2,
    });
  } catch (err) {
    console.error('Gagal memuat MediaPipe:', err);
    startBtn.disabled = false;
    startBtn.textContent = 'Coba Lagi';
    throw err;
  }
}

async function startApp() {
  startBtn.disabled = true;
  startBtn.textContent = 'Memuat Model AI...';

  synth.init();
  await setupMediaPipe();

  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: 1280, height: 720 },
  });
  video.srcObject = stream;

  video.addEventListener('loadeddata', () => {
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    drawingUtils = new DrawingUtils(ctx);
    startOverlay.style.display = 'none';
    hudLeft.style.display = 'flex';
    hudRight.style.display = 'flex';
    renderDegreeGuide();
    predictLoop();
  }, { once: true });
}

// DOM hanya disentuh saat akor berganti
function updateChordDisplay(chordKey, chordName, noteNames) {
  if (chordKey === shownChordKey) return;
  shownChordKey = chordKey;
  chordDisplay.textContent = chordName;
  notesDisplay.innerHTML = noteNames
    .map((note) => `<span class="note-tag">${note}</span>`)
    .join('');
}

function predictLoop() {
  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const results = handLandmarker.detectForVideo(video, performance.now());

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    let leftHand = null;
    let rightHand = null;

    if (results.landmarks && results.handednesses) {
      results.landmarks.forEach((landmarks, idx) => {
        const label = results.handednesses[idx][0].categoryName;
        if (label === 'Right') leftHand = landmarks;
        if (label === 'Left') rightHand = landmarks;

        drawingUtils.drawConnectors(landmarks, HandLandmarker.HAND_CONNECTIONS, CONNECTOR_STYLE);
        drawingUtils.drawLandmarks(landmarks, LANDMARK_STYLE);
      });
    }

    const musicState = mapGesturesToMusic(
      leftHand,
      rightHand,
      leftHandOnly,
      keySelect.value
    );

    if (musicState.active) {
      synth.playChord(musicState.frequencies, musicState.chordKey);
      synth.updateModulation(musicState);
      updateVolumeMeter(musicState.volume);
      updateChordDisplay(musicState.chordKey, musicState.chordName, musicState.noteNames);
    } else {
      synth.silence();
      updateVolumeMeter(0);
      updateChordDisplay('', '— —', []);
    }
  }

  requestAnimationFrame(predictLoop);
}

startBtn.addEventListener('click', startApp);
keySelect.addEventListener('change', renderDegreeGuide);
presetSelect.addEventListener('change', (e) => synth.setPreset(e.target.value));

toggleGuideBtn.addEventListener('click', () => {
  isGuideOpen = !isGuideOpen;
  leftGuideBox.style.display = isGuideOpen ? 'block' : 'none';
  rightGuideBox.style.display = (isGuideOpen && !leftHandOnly) ? 'block' : 'none';
  toggleGuideBtn.textContent = isGuideOpen ? 'Tutup Panduan' : 'Buka Panduan';
});

modeToggleBtn.addEventListener('click', () => {
  leftHandOnly = !leftHandOnly;
  modeStatusText.textContent = leftHandOnly ? 'Mode Tangan Kiri' : 'Mode 2 Tangan';
  rightGuideBox.style.display = (isGuideOpen && !leftHandOnly) ? 'block' : 'none';
});
