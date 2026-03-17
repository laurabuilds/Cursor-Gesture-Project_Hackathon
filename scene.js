// scene.js
// Three.js scene setup and interaction utilities (no OrbitControls)

(function () {
  const objects = [];
  let scene, camera, renderer;
  let raycaster;
  let canvasEl;
  let selectedObject = null;
  let selectedOriginalEmissive = null;
  let isMouseDown = false;
  let isPinchingNow = false;

  function init() {
    canvasEl = document.getElementById("three-canvas");
    if (!canvasEl) {
      console.error("three-canvas element not found");
      return;
    }

    const width = window.innerWidth || 640;
    const height = window.innerHeight || 480;

    scene = new THREE.Scene();
    scene.background = null;

    const halfW = width / 2;
    const halfH = height / 2;
    camera = new THREE.OrthographicCamera(
      -halfW,
      halfW,
      halfH,
      -halfH,
      -1000,
      1000
    );
    camera.position.set(0, 0, 100);
    camera.lookAt(0, 0, 0);

    renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: true,
      alpha: true,
    });
    renderer.setPixelRatio(window.devicePixelRatio || 1);
    renderer.setSize(width, height, false);

    raycaster = new THREE.Raycaster();

    // Lights
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0x202030, 0.9);
    hemiLight.position.set(0, 4, 0);
    scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 0.7);
    dirLight.position.set(5, 10, 7);
    scene.add(dirLight);

    // Single primary object in center
    makeSceneObjects();

    window.addEventListener("resize", handleResize);
    setupMouseControls();
    animate();
  }

  function makeSceneObjects() {
    const material = new THREE.MeshStandardMaterial({
      color: 0x5ad1ff,
      emissive: 0x05111a,
      metalness: 0.4,
      roughness: 0.3,
    });

    // Larger cube in orthographic (pixel) units
    const geo = new THREE.BoxGeometry(240, 240, 240);
    const cube = new THREE.Mesh(geo, material);
    cube.position.set(0, 0, 0);
    cube.name = "Control Cube";
    cube.castShadow = true;
    cube.receiveShadow = true;

    scene.add(cube);
    objects.push(cube);

    // Ensure there is always a selected object for gesture control
    selectedObject = cube;
    selectedOriginalEmissive = cube.material.emissive.clone();
    applyHighlight(cube);
  }

  function handleResize() {
    if (!renderer || !camera || !canvasEl) return;
    const width = window.innerWidth || 640;
    const height = window.innerHeight || 480;
    const halfW = width / 2;
    const halfH = height / 2;

    camera.left = -halfW;
    camera.right = halfW;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.updateProjectionMatrix();

    renderer.setSize(width, height, false);
  }

  function animate() {
    requestAnimationFrame(animate);

    // Subtle idle motion for life (single object)
    if (objects[0]) {
      const obj = objects[0];
      const t = performance.now() * 0.0004;
      obj.position.y = 0 + Math.sin(t) * 0.04;
    }

    // Auto-rotate selected object while pinching
    if (selectedObject && isPinchingNow) {
      selectedObject.rotation.y += 0.02;
    }

    renderer.render(scene, camera);
  }

  // ----- Selection helpers -----

  function clearSelection() {
    if (selectedObject && selectedOriginalEmissive) {
      selectedObject.material.emissive.copy(selectedOriginalEmissive);
    }
    selectedObject = null;
    selectedOriginalEmissive = null;
  }

  function applyHighlight(obj) {
    if (!obj || !obj.material) return;
    selectedOriginalEmissive = selectedOriginalEmissive || obj.material.emissive.clone();
    obj.material.emissive.setHex(0xffff33); // soft yellow highlight
  }

  function selectAtNDC(ndcX, ndcY) {
    if (!raycaster || !camera) return null;
    const mouse = new THREE.Vector2(ndcX, ndcY);
    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(objects, false);
    if (intersects.length > 0) {
      clearSelection();
      selectedObject = intersects[0].object;
      selectedOriginalEmissive = selectedObject.material.emissive.clone();
      applyHighlight(selectedObject);
    }
    return selectedObject;
  }

  function moveSelectedToNDC(ndcX, ndcY) {
    if (!selectedObject || !camera || !raycaster) return;

    const mouse = new THREE.Vector2(ndcX, ndcY);
    raycaster.setFromCamera(mouse, camera);

    const ray = raycaster.ray;
    const origin = ray.origin;
    const dir = ray.direction;

    const targetZ = selectedObject.position.z;
    const t = (targetZ - origin.z) / dir.z;
    if (!isFinite(t)) return;

    const newPos = new THREE.Vector3(
      origin.x + dir.x * t,
      origin.y + dir.y * t,
      targetZ
    );

    selectedObject.position.x = newPos.x;
    selectedObject.position.y = newPos.y;
  }

  function getSelectedObjectName() {
    return selectedObject ? selectedObject.name || "object" : null;
  }

  function moveSelectedToWorld(x, y) {
    if (!selectedObject) return;
    selectedObject.position.x = x;
    selectedObject.position.y = y;
  }

  function setSelectedScale(scale) {
    if (!selectedObject || !scale) return;
    selectedObject.scale.setScalar(scale);
  }

  function rotateSelected(angleDelta) {
    if (!selectedObject || !angleDelta) return;
    const ROTATE_SPEED = 1.0;
    selectedObject.rotation.y += angleDelta * ROTATE_SPEED;
  }

  function setIsPinching(isPinching) {
    isPinchingNow = !!isPinching;
  }

  // ----- Mouse controls (fallback) -----

  function setupMouseControls() {
    if (!canvasEl) return;

    canvasEl.addEventListener("mousedown", (event) => {
      isMouseDown = true;
      const ndc = getMouseNDC(event);
      selectAtNDC(ndc.x, ndc.y);
    });

    canvasEl.addEventListener("mousemove", (event) => {
      if (!isMouseDown) return;
      const ndc = getMouseNDC(event);
      moveSelectedToNDC(ndc.x, ndc.y);
    });

    const endMouse = () => {
      isMouseDown = false;
      // Do not clear selection on mouse up; keeps selection consistent with gestures
    };

    canvasEl.addEventListener("mouseup", endMouse);
    canvasEl.addEventListener("mouseleave", endMouse);
  }

  function getMouseNDC(event) {
    const rect = canvasEl.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    return { x, y };
  }

  // Public API
  window.sceneManager = {
    init,
    selectAtNDC,
    moveSelectedToNDC,
    moveSelectedToWorld,
    clearSelection,
    getSelectedObjectName,
    rotateSelected,
    setSelectedScale,
    setIsPinching,
  };
})();

