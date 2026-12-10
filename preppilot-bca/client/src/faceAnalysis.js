// Face analysis using Google MediaPipe Face Landmarker.
// The model finds 478 points on the face + "blendshapes"
// (scores from 0 to 1 like eyeBlinkLeft, eyeLookOutLeft, mouthSmileLeft).
// Everything runs inside the browser. The video is NOT sent to the server.

import { FaceLandmarker } from "@mediapipe/tasks-vision";
import wasmLoaderPath from "@mediapipe/tasks-vision/vision_wasm_internal.js?url";
import wasmBinaryPath from "@mediapipe/tasks-vision/vision_wasm_internal.wasm?url";

// load the face model (file is in public/models folder)
export async function loadFaceModel() {
  return await FaceLandmarker.createFromOptions(
    { wasmLoaderPath, wasmBinaryPath },
    {
      baseOptions: { modelAssetPath: "/models/face_landmarker.task" },
      runningMode: "VIDEO",
      numFaces: 2,
      outputFaceBlendshapes: true,
    }
  );
}

// empty counters at the start of interview
export function newStats() {
  return {
    totalFrames: 0,
    faceFrames: 0,
    eyeFrames: 0,
    eyeContactFrames: 0,
    movingFrames: 0,
    smileFrames: 0,
    otherFaceFrames: 0,
    blinks: 0,
    startTime: null,
    lastNose: null,
    eyesClosed: false,
  };
}

// check one video frame and update the counters
export function analyzeFrame(result, stats) {
  stats.totalFrames++;

  const faces = result.faceLandmarks.length;
  if (faces === 0) {
    stats.lastNose = null;
    return { face: false, looking: false };
  }
  if (faces > 1) stats.otherFaceFrames++;
  stats.faceFrames++;

  const points = result.faceLandmarks[0];
  // convert blendshapes list into object: shapes.eyeBlinkLeft = 0.1 ...
  const shapes = {};
  result.faceBlendshapes[0].categories.forEach((c) => {
    shapes[c.categoryName] = c.score;
  });

  // 1. Blink: both eyes closed
  const blink = (shapes.eyeBlinkLeft + shapes.eyeBlinkRight) / 2;
  if (blink > 0.5) {
    if (!stats.eyesClosed) stats.blinks++; // count only when eyes close (not every frame)
    stats.eyesClosed = true;
  } else {
    stats.eyesClosed = false;
  }

  // 2. Head turned left/right? (nose position between left and right side of face, 0.5 = straight)
  const nose = points[1];
  const left = points[234];
  const right = points[454];
  const turn = (nose.x - left.x) / (right.x - left.x);
  const headStraight = turn > 0.3 && turn < 0.7;

  // 3. Eyes looking away? (left, right, up or down)
  const lookSide = Math.max(shapes.eyeLookOutLeft, shapes.eyeLookOutRight, shapes.eyeLookInLeft, shapes.eyeLookInRight);
  const lookUp = (shapes.eyeLookUpLeft + shapes.eyeLookUpRight) / 2;
  const lookDown = (shapes.eyeLookDownLeft + shapes.eyeLookDownRight) / 2;
  const eyesOnScreen = lookSide < 0.5 && lookUp < 0.5 && lookDown < 0.6;

  // eye contact is checked only when eyes are open
  let looking = false;
  if (blink <= 0.5) {
    stats.eyeFrames++;
    looking = headStraight && eyesOnScreen;
    if (looking) stats.eyeContactFrames++;
  } else {
    looking = true; // a blink is not looking away
  }

  // 4. Head movement: how much the nose moved since last frame
  if (stats.lastNose) {
    const moved = Math.hypot(nose.x - stats.lastNose.x, nose.y - stats.lastNose.y);
    if (moved > 0.01) stats.movingFrames++;
  }
  stats.lastNose = { x: nose.x, y: nose.y };

  // 5. Smile
  const smile = (shapes.mouthSmileLeft + shapes.mouthSmileRight) / 2;
  if (smile > 0.4) stats.smileFrames++;

  return { face: true, looking };
}
