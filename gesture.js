// gesture.js
// MediaPipe Hands + getUserMedia pinch detection with a simple interface.

(function () {
  // ----- Tunable constants -----
  const PINCH_THRESHOLD_PX = 60; // distance in pixels between thumb tip (4) and index tip (8)
  const SMOOTHING_WINDOW = 5; // how many recent frames to average for position
  const PINCH_HOLD_FRAMES = 3; // consecutive frames required before registering a PINCH

  const videoEl = document.getElementById("webcam");
  const debugGestureEl = document.getElementById("debug-gesture");
  const debugHandEl = document.getElementById("debug-hand");
  const debugSelectedEl = document.getElementById("debug-selected");
  const debugRaw4El = document.getElementById("debug-raw4");
  const debugRaw8El = document.getElementById("debug-raw8");
  const debugDistanceEl = document.getElementById("debug-distance");

  let hands;
  let lastIsPinching = false;
  let lastHandPos = null; // { x: 0-1, y: 0-1 } mirrored horizontally
  let pinchConsecutiveFrames = 0;
  let lastWristAngle = null; // radians
  let lastPinchDistancePx = null;

  const posHistory = []; // recent raw positions for smoothing

  // Exposed for main.js to update selected object label
  let selectedNameForDebug = null;

  function initHands() {
    if (!videoEl) {
      console.error("webcam element not found");
      return;
    }

    hands = new Hands({
      locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    hands.setOptions({
      maxNumHands: 1,
      modelComplexity: 1,
      minDetectionConfidence: 0.7,
      minTrackingConfidence: 0.7,
    });

    hands.onResults(onResults);

    // Access webcam via getUserMedia at 640x480
    navigator.mediaDevices
      .getUserMedia({
        video: {
          width: 640,
          height: 480,
        },
        audio: false,
      })
      .then((stream) => {
        videoEl.srcObject = stream;
        return videoEl.play();
      })
      .then(() => {
        // Start processing frames
        requestAnimationFrame(processVideoFrame);
      })
      .catch((err) => {
        console.error("Error accessing webcam", err);
      });
  }

  async function processVideoFrame() {
    if (videoEl.readyState >= 2 && hands) {
      try {
        await hands.send({ image: videoEl });
      } catch (e) {
        // MediaPipe might throw if called too fast; fail-soft
      }
    }
    requestAnimationFrame(processVideoFrame);
  }

  function onResults(results) {
    if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
      lastHandPos = null;
      pinchConsecutiveFrames = 0;
      lastIsPinching = false;
      lastPinchDistancePx = null;
      updateDebug(false, null, null, null, null);
      return;
    }

    const landmarks = results.multiHandLandmarks[0];
    const thumbTip = landmarks[4];
    const indexTip = landmarks[8];
    const wrist = landmarks[0];
    const midPalm = landmarks[9]; // roughly center of palm

    if (!thumbTip || !indexTip || !wrist || !midPalm) {
      lastHandPos = null;
      pinchConsecutiveFrames = 0;
      lastIsPinching = false;
      lastPinchDistancePx = null;
      updateDebug(false, null, null, null, null);
      return;
    }

    const videoWidth = videoEl.videoWidth || 640;
    const videoHeight = videoEl.videoHeight || 480;

    const thumbPx = {
      x: thumbTip.x * videoWidth,
      y: thumbTip.y * videoHeight,
    };
    const indexPx = {
      x: indexTip.x * videoWidth,
      y: indexTip.y * videoHeight,
    };

    const dxPx = indexPx.x - thumbPx.x;
    const dyPx = indexPx.y - thumbPx.y;
    const distancePx = Math.sqrt(dxPx * dxPx + dyPx * dyPx);
    lastPinchDistancePx = distancePx;

    const centerX = (thumbTip.x + indexTip.x) * 0.5;
    const centerY = (thumbTip.y + indexTip.y) * 0.5;

    // Mirror horizontally: webcam is visually mirrored
    const mirroredX = 1 - centerX;
    const mirroredY = centerY;

    const rawPos = { x: mirroredX, y: mirroredY };

    // Update smoothing history
    posHistory.push(rawPos);
    if (posHistory.length > SMOOTHING_WINDOW) {
      posHistory.shift();
    }

    // Compute smoothed position
    let smoothedPos = rawPos;
    if (posHistory.length > 0) {
      let sumX = 0;
      let sumY = 0;
      for (let i = 0; i < posHistory.length; i++) {
        sumX += posHistory[i].x;
        sumY += posHistory[i].y;
      }
      smoothedPos = {
        x: sumX / posHistory.length,
        y: sumY / posHistory.length,
      };
    }

    lastHandPos = smoothedPos;

    // Wrist rotation angle (in radians) using wrist -> midPalm vector
    const vx = midPalm.x - wrist.x;
    const vy = midPalm.y - wrist.y;
    lastWristAngle = Math.atan2(vy, vx);

    // Pinch hold logic
    const isPinchThisFrame = distancePx < PINCH_THRESHOLD_PX;
    if (isPinchThisFrame) {
      pinchConsecutiveFrames += 1;
    } else {
      pinchConsecutiveFrames = 0;
    }

    lastIsPinching = pinchConsecutiveFrames >= PINCH_HOLD_FRAMES;
    updateDebug(lastIsPinching, lastHandPos, thumbPx, indexPx, distancePx);
  }

  function updateDebug(isPinch, pos, thumbPx, indexPx, distancePx) {
    if (debugGestureEl) {
      debugGestureEl.textContent = isPinch ? "PINCH" : "OPEN";
    }
    if (debugHandEl) {
      if (!pos) {
        debugHandEl.textContent = "– , –";
      } else {
        const x = pos.x.toFixed(2);
        const y = pos.y.toFixed(2);
        debugHandEl.textContent = `${x} , ${y}`;
      }
    }
    if (debugRaw4El) {
      if (!thumbPx) {
        debugRaw4El.textContent = "– , –";
      } else {
        debugRaw4El.textContent = `${thumbPx.x.toFixed(0)} , ${thumbPx.y.toFixed(
          0
        )}`;
      }
    }
    if (debugRaw8El) {
      if (!indexPx) {
        debugRaw8El.textContent = "– , –";
      } else {
        debugRaw8El.textContent = `${indexPx.x.toFixed(0)} , ${indexPx.y.toFixed(
          0
        )}`;
      }
    }
    if (debugDistanceEl) {
      if (distancePx == null) {
        debugDistanceEl.textContent = "–";
      } else {
        debugDistanceEl.textContent = distancePx.toFixed(1);
      }
    }
    if (debugSelectedEl) {
      debugSelectedEl.textContent = selectedNameForDebug || "none";
    }
  }

  // ----- Public API -----

  function isPinching() {
    return lastIsPinching;
  }

  function handPosition() {
    return lastHandPos;
  }

  function wristAngle() {
    return lastWristAngle;
  }

  function pinchDistance() {
    return lastPinchDistancePx;
  }

  function setSelectedObjectName(name) {
    selectedNameForDebug = name || null;
    updateDebug(lastIsPinching, lastHandPos, null, null, null);
  }

  // Initialize on load
  window.addEventListener("load", initHands);

  window.gesture = {
    isPinching,
    handPosition,
    wristAngle,
    pinchDistance,
    setSelectedObjectName,
  };
})();

