const KEY_OFFSETS = {
  C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5,
  'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11
};

const BASE_MAJOR_STEPS = new Array(0, 2, 4, 5, 7, 9, 11);
const ROMAN_NUMERALS = new Array('I', 'II', 'III', 'IV', 'V', 'VI', 'VII');
const CHROMATIC_NAMES = new Array('C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B');

export function getScaleDegreeLabels(rootKey = 'C') {
  const offset = KEY_OFFSETS[rootKey] ?? 0;
  return BASE_MAJOR_STEPS.map((step, index) => {
    const noteIndex = (offset + step) % 12;
    return {
      note: CHROMATIC_NAMES[noteIndex],
      roman: ROMAN_NUMERALS[index]
    };
  });
}

function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function midiToNoteName(midi) {
  const note = CHROMATIC_NAMES[midi % 12];
  const octave = Math.floor(midi / 12) - 1;
  return `${note}${octave}`;
}

function getFingerStates(landmarks) {
  // Deteksi ibu jari terbuka (mendukung tangan menghadap depan maupun miring)
  const thumbOpen = Math.abs(landmarks[4].x - landmarks[2].x) > 0.045 || landmarks[4].y < landmarks[3].y - 0.03;
  const indexOpen = landmarks[8].y < landmarks[6].y;
  const middleOpen = landmarks[12].y < landmarks[10].y;
  const ringOpen = landmarks[16].y < landmarks[14].y;
  const pinkyOpen = landmarks[20].y < landmarks[18].y;

  const fourFingersCount = new Array(indexOpen, middleOpen, ringOpen, pinkyOpen).filter(Boolean).length;
  const totalCount = new Array(thumbOpen, indexOpen, middleOpen, ringOpen, pinkyOpen).filter(Boolean).length;

  return { thumbOpen, indexOpen, middleOpen, ringOpen, pinkyOpen, fourFingersCount, totalCount };
}

export function mapGesturesToMusic(leftHand, rightHand, leftHandOnly = false, rootKey = 'C') {
  if (!leftHand) {
    return { active: false };
  }

  // 1. TANGAN KIRI: Derajat Akor (I - VII) dengan gestur ergonomis
  const lf = getFingerStates(leftHand);
  let degreeIndex = 0;

  if (lf.indexOpen && lf.pinkyOpen && !lf.middleOpen && !lf.ringOpen) {
    degreeIndex = 5; // VI (Telunjuk + Kelingking)
  } else if (lf.thumbOpen && lf.pinkyOpen && !lf.indexOpen && !lf.middleOpen) {
    degreeIndex = 6; // VII (Jempol + Kelingking)
  } else if (lf.thumbOpen && lf.fourFingersCount === 0) {
    degreeIndex = 3; // IV / Nada F pada C Mayor (Jempol saja - jauh lebih mudah!)
  } else if (lf.totalCount >= 5) {
    degreeIndex = 4; // V (Semua 5 jari terbuka)
  } else if (lf.fourFingersCount === 3) {
    degreeIndex = 2; // III (3 jari: Telunjuk + Tengah + Manis)
  } else if (lf.fourFingersCount === 2) {
    degreeIndex = 1; // II (2 jari: Telunjuk + Tengah)
  } else {
    degreeIndex = 0; // I (1 jari: Telunjuk)
  }

  // 2. TANGAN KIRI: Kemiringan Telapak (Mayor vs Minor)
  const wristX = leftHand[0].x;
  const middleMcpX = leftHand[9].x;
  const isMinor = (middleMcpX - wristX) > 0.05;

  const keyOffset = KEY_OFFSETS[rootKey] ?? 0;
  const rootMidi = 60 + keyOffset + BASE_MAJOR_STEPS[degreeIndex];
  const rootName = CHROMATIC_NAMES[rootMidi % 12];

  // 3. TANGAN KANAN: Voicing & Oktaf
  let intervals = isMinor ? new Array(0, 3, 7) : new Array(0, 4, 7);
  let qualityLabel = isMinor ? 'm' : 'Mayor';
  let octaveShift = 0;
  let volume = 0.55;
  let filterFreq = 2200;
  let distortionAmount = 15;

  if (!leftHandOnly && rightHand) {
    const rf = getFingerStates(rightHand);
    const voicingCount = rf.fourFingersCount;

    if (!isMinor) {
      if (voicingCount === 2) { intervals = new Array(4, 7, 12); qualityLabel = 'Mayor (Inv 1)'; }
      else if (voicingCount === 3) { intervals = new Array(0, 4, 7, 11); qualityLabel = 'Mayor 7'; }
      else if (voicingCount >= 4) { intervals = new Array(0, 4, 7, 10); qualityLabel = 'Dom 7'; }
    } else {
      if (voicingCount === 2) { intervals = new Array(3, 7, 12); qualityLabel = 'm (Inv 1)'; }
      else if (voicingCount === 3) { intervals = new Array(0, 3, 7, 10); qualityLabel = 'm7'; }
      else if (voicingCount >= 4) { intervals = new Array(0, 3, 6, 9); qualityLabel = 'dim7'; }
    }

    octaveShift = rf.thumbOpen ? -12 : 0;

    const rightY = rightHand[9].y;
    volume = Math.max(0, Math.min(0.8, (1 - rightY) * 0.9));

    const rightX = rightHand[9].x;
    filterFreq = 300 + (1 - rightX) * 5500;
    distortionAmount = 5 + (1 - rightX) * 60;
  } else if (!leftHandOnly && !rightHand) {
    volume = 0;
  }

  const midiNotes = intervals.map((step) => rootMidi + step + octaveShift);
  const frequencies = midiNotes.map(midiToFreq);
  const noteNames = midiNotes.map(midiToNoteName);
  const chordName = `${rootName} ${qualityLabel}${octaveShift < 0 ? ' (Rendah)' : ''}`;

  return {
    active: true,
    chordKey: `${chordName}-${frequencies.join(',')}`,
    chordName,
    noteNames,
    frequencies,
    volume,
    filterFreq,
    distortionAmount,
  };
}
