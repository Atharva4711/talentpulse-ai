/**
 * TalentPulse AI — Edge Computer Vision & Anti-Cheat Proctoring Engine
 * Runs MediaPipe FaceLandmarker (numFaces=2 for multi-face detection & gaze/pose)
 * and HandLandmarker (gesture composure vs face-touch/fidgeting) when available,
 * gracefully degrading to HTML5 canvas frame-motion or simulated telemetry offline.
 */

const WASM_CDN =
  'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

let cachedEnginePromise = null;

function clamp(v, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(v)));
}

/**
 * Lazily initializes MediaPipe FaceLandmarker & HandLandmarker.
 * Returns null if WebGL/WASM/CDN is unavailable so callers fall back seamlessly.
 */
export async function initVisionDetectors() {
  if (cachedEnginePromise) return cachedEnginePromise;

  cachedEnginePromise = (async () => {
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks(WASM_CDN);

      const [faceLandmarker, handLandmarker] = await Promise.all([
        vision.FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: FACE_MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numFaces: 2,
          outputFaceBlendshapes: false,
          outputFacialTransformationMatrixes: false,
        }),
        vision.HandLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numHands: 2,
        }),
      ]);

      return { mode: 'mediapipe-live', faceLandmarker, handLandmarker };
    } catch {
      return null;
    }
  })();

  return cachedEnginePromise;
}

/**
 * Captures a tiny compressed JPEG thumbnail from the live video element
 * when a proctoring violation occurs. Returns null if video isn't ready.
 */
export function captureViolationSnapshot(videoEl) {
  try {
    if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) return null;
    const canvas = document.createElement('canvas');
    canvas.width = 240;
    canvas.height = 135;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.5);
  } catch {
    return null;
  }
}

/**
 * Evaluates a single video frame for face count, gaze centering, hand gesture state,
 * and composure/confidence index.
 */
export function analyzeVideoFrame(detectors, videoEl, nowMs, prevMetrics = {}) {
  if (
    !detectors?.faceLandmarker ||
    !videoEl ||
    videoEl.readyState < 2 ||
    !videoEl.videoWidth
  ) {
    return null;
  }

  try {
    const faceRes = detectors.faceLandmarker.detectForVideo(videoEl, nowMs);
    const faces = faceRes?.faceLandmarks || [];
    const faceCount = faces.length;

    const handRes = detectors.handLandmarker
      ? detectors.handLandmarker.detectForVideo(videoEl, nowMs)
      : { landmarks: [] };
    const hands = handRes?.landmarks || [];
    const handCount = hands.length;

    let gazeFocusPct = prevMetrics.gazeFocusPct ?? 92;
    let gestureLabel = 'Composed';
    let gestureScore = prevMetrics.gestureScore ?? 92;

    if (faceCount === 0) {
      gazeFocusPct = clamp((prevMetrics.gazeFocusPct ?? 80) - 18, 15, 100);
      gestureLabel = 'Face Not Visible';
      gestureScore = clamp((prevMetrics.gestureScore ?? 80) - 10, 35, 100);
    } else {
      const primary = faces[0];
      // Nose tip (#1), left eye outer (#33), right eye outer (#263)
      const nose = primary[1];
      const leftEye = primary[33];
      const rightEye = primary[263];

      if (nose && leftEye && rightEye) {
        const eyeMidX = (leftEye.x + rightEye.x) / 2;
        const yawOffset = Math.abs(nose.x - eyeMidX);
        const centerOffsetX = Math.abs(nose.x - 0.5);
        const centerOffsetY = Math.abs(nose.y - 0.48);

        const rawFocus =
          100 - yawOffset * 260 - centerOffsetX * 85 - centerOffsetY * 65;
        gazeFocusPct = clamp(
          (prevMetrics.gazeFocusPct ?? 92) * 0.55 + clamp(rawFocus, 35, 100) * 0.45
        );

        // Check hand proximity to face landmarks (face-touch / fidgeting vs open expressive)
        if (handCount > 0) {
          let nearFace = false;
          for (const hand of hands) {
            const wrist = hand[0];
            const indexTip = hand[8];
            for (const pt of [wrist, indexTip]) {
              if (!pt) continue;
              const dist = Math.hypot(pt.x - nose.x, pt.y - nose.y);
              if (dist < 0.16) nearFace = true;
            }
          }
          if (nearFace) {
            gestureLabel = 'Face-Touch / Fidget';
            gestureScore = clamp((prevMetrics.gestureScore ?? 90) - 6, 48, 100);
          } else {
            gestureLabel = handCount === 2 ? 'Expressive Balanced' : 'Controlled Gesture';
            gestureScore = clamp((prevMetrics.gestureScore ?? 90) + 2, 65, 98);
          }
        } else {
          gestureLabel = 'Steady Posture';
          gestureScore = clamp((prevMetrics.gestureScore ?? 92) + 1, 70, 96);
        }
      }
    }

    const multiFacePenalty = faceCount > 1 ? 28 : 0;
    const confidenceScore = clamp(
      gazeFocusPct * 0.55 + gestureScore * 0.45 - multiFacePenalty
    );

    return {
      engine: 'mediapipe-live',
      faceCount,
      handCount,
      gazeFocusPct,
      gestureScore,
      gestureLabel,
      confidenceScore,
    };
  } catch {
    return null;
  }
}

/**
 * Generates smooth, deterministic fallback vision metrics when camera hardware
 * or MediaPipe WASM is unavailable (e.g., headless demo or no webcam).
 */
export function simulateFallbackVisionTick(prevMetrics = {}, tabSwitches = 0) {
  const baseGaze = clamp(94 - tabSwitches * 5 + (Math.random() * 4 - 2), 62, 99);
  const baseGesture = clamp(92 - tabSwitches * 3 + (Math.random() * 4 - 2), 68, 98);
  const confidenceScore = clamp(baseGaze * 0.55 + baseGesture * 0.45);
  return {
    engine: prevMetrics.engine === 'canvas-fallback' ? 'canvas-fallback' : 'simulated-hud',
    faceCount: 1,
    handCount: 0,
    gazeFocusPct: baseGaze,
    gestureScore: baseGesture,
    gestureLabel: baseGesture >= 88 ? 'Steady Posture' : 'Minor Drift',
    confidenceScore,
  };
}
