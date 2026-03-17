// main.js
// Connects gesture.js (MediaPipe) with scene.js (Three.js)

(function () {
  let prevPinching = false;
  let stageEl;
  let handCursorEl;
  let lastRotateAngle = null;

  function init() {
    if (!window.sceneManager || !window.gesture) {
      console.error("sceneManager or gesture not available on window.");
      return;
    }

    stageEl = document.getElementById("stage-root");
    handCursorEl = document.getElementById("hand-cursor");

    sceneManager.init();
    loop();
  }

  function loop() {
    const isPinch = gesture.isPinching();
    const handPos = gesture.handPosition(); // {x,y} in [0,1], mirrored
    const wristAngle = gesture.wristAngle();
    const pinchDist = gesture.pinchDistance();

    // Update on-screen hand cursor for visual feedback (screen space)
    if (handCursorEl && stageEl) {
      if (handPos) {
        const rect = stageEl.getBoundingClientRect();
        const xPx = handPos.x * rect.width;
        const yPx = handPos.y * rect.height;
        handCursorEl.style.left = `${xPx}px`;
        handCursorEl.style.top = `${yPx}px`;
        handCursorEl.style.opacity = "1";
      } else {
        handCursorEl.style.opacity = "0";
      }
    }

    const ndc = handPos
      ? {
          x: handPos.x * 2 - 1,
          y: 1 - handPos.y * 2,
        }
      : null;

    // Let the scene know pinch state for auto-rotation handling
    sceneManager.setIsPinching(isPinch);

    // Pinch = grab & move in screen plane (full screen)
    if (ndc) {
      if (!prevPinching && isPinch) {
        const obj = sceneManager.selectAtNDC(ndc.x, ndc.y);
        const name = obj ? obj.name || "object" : null;
        gesture.setSelectedObjectName(name);
      }

      if (isPinch) {
        const width = window.innerWidth || 640;
        const height = window.innerHeight || 480;
        const worldX = (handPos.x - 0.5) * width;
        const worldY = (0.5 - handPos.y) * height;
        sceneManager.moveSelectedToWorld(worldX, worldY);

        // Scale object based on pinch spread (thumb-index distance)
        if (pinchDist != null) {
          const MIN_D = 30;
          const MAX_D = 200;
          const CLAMPED = Math.min(MAX_D, Math.max(MIN_D, pinchDist));
          const t = (CLAMPED - MIN_D) / (MAX_D - MIN_D); // 0..1
          const MIN_S = 0.5;
          const MAX_S = 3.0;
          const scale = MIN_S + t * (MAX_S - MIN_S);
          sceneManager.setSelectedScale(scale);
        }

        lastRotateAngle = null; // reset rotation baseline while grabbing
      } else {
        // Open hand = rotate object based on wrist rotation angle
        if (wristAngle != null) {
          if (lastRotateAngle != null) {
            let delta = wristAngle - lastRotateAngle;
            // Wrap to [-PI, PI] to avoid jumps
            const PI = Math.PI;
            if (delta > PI) delta -= 2 * PI;
            if (delta < -PI) delta += 2 * PI;
            sceneManager.rotateSelected(delta * 0.05);
          }
          lastRotateAngle = wristAngle;
        } else {
          lastRotateAngle = null;
        }
      }
    } else {
      lastRotateAngle = null;
    }

    // On pinch release, clear selection
    if (prevPinching && !isPinch) {
      // Keep selection after release so rotation can immediately apply
    }

    prevPinching = isPinch;
    requestAnimationFrame(loop);
  }

  window.addEventListener("load", init);
})();

