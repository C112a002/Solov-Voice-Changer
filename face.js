/* Solov 即時變臉：匯入 VRM/GLB 模型 + 攝影機臉部追蹤
   函式庫（首次使用從 CDN 載入）：
   - three.js（MIT）、@pixiv/three-vrm（MIT）
   - MediaPipe Face Landmarker（Apache-2.0，Google）
   追蹤與渲染都在本機完成，攝影機畫面不上傳。 */

const $ = (id) => document.getElementById(id);
const OUTPUT_MODE = new URLSearchParams(location.search).has("output");
if (OUTPUT_MODE) document.body.classList.add("face-output-mode");

const CDN = {
  three: "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js",
  gltf: "https://cdn.jsdelivr.net/npm/three@0.180.0/examples/jsm/loaders/GLTFLoader.js",
  vrm: "https://cdn.jsdelivr.net/npm/@pixiv/three-vrm@3.4.5/lib/three-vrm.module.min.js",
  mediapipe: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs",
  mediapipeWasm: "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm",
  faceModel: "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task",
};

let THREE = null, GLTFLoader = null, VRMLoaderPlugin = null, VRMUtils = null;
let renderer = null, scene = null, camera = null, clock = null;
let modelRoot = null;      // 目前模型（Group）
let vrm = null;            // VRM 實例（若有）
let headBone = null;       // GLB 頭部骨骼
let morphMeshes = [];      // GLB morph target meshes
let demoParts = null;      // 內建示範頭像零件
let modelBuffer = null, modelName = "";
let baseHeadQuat = null;
let framing = { zoom: 1, y: 0, x: 0 };
let bgColor = "#191423";
let sensitivity = 1, smoothing = 0.45;

const pose = { yaw: 0, pitch: 0, roll: 0, blinkL: 0, blinkR: 0, jaw: 0, smile: 0, brow: 0, browDown: 0, mouthEe: 0, mouthOh: 0, mouthOu: 0, lookX: 0, lookY: 0 };
let mirrorMode = true, faceStyle = "normal", lastFaceSeen = 0, capeSway = 0, capeSwayVel = 0, prevYaw = 0;
const targetPose = { ...pose };

function setStatus(text) { const el = $("faceStatus"); if (el) el.textContent = text; }

async function loadLibs() {
  if (THREE) return;
  setStatus("載入 3D 執行庫中…");
  THREE = await import(CDN.three);
  // GLTFLoader / three-vrm 內部 import "three"，用 import map 對應（見 index.html）
  ({ GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js"));
  const vrmLib = await import("@pixiv/three-vrm");
  VRMLoaderPlugin = vrmLib.VRMLoaderPlugin;
  VRMUtils = vrmLib.VRMUtils;
}

function initScene() {
  const canvas = $("faceCanvas");
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.background = new THREE.Color(bgColor);
  camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.01, 100);
  camera.position.set(0, 0, 3);
  scene.add(new THREE.AmbientLight(0xffffff, 1.15));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(1.2, 1.6, 2.4);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xbcd2ff, 0.7);
  fill.position.set(-1.6, 0.4, 1.8);
  scene.add(fill);
  clock = new THREE.Clock();
  resizeCanvas();
  window.addEventListener("resize", resizeCanvas);
  renderer.setAnimationLoop(renderFrame);
}

function resizeCanvas() {
  if (!renderer) return;
  const canvas = $("faceCanvas");
  const w = OUTPUT_MODE ? window.innerWidth : (canvas.clientWidth || 960);
  const h = OUTPUT_MODE ? window.innerHeight : Math.round(w * 9 / 16);
  renderer.setSize(w, h, false);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function clearModel() {
  if (modelRoot) {
    scene.remove(modelRoot);
    modelRoot.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
    });
  }
  modelRoot = null; vrm = null; headBone = null; morphMeshes = []; demoParts = null; baseHeadQuat = null; minecraftParts = null;
}

/* 依模型包圍盒把鏡頭對準頭部上方區域 */
function frameModel(distFactor = 0.85) {
  if (!modelRoot) return;
  const box = new THREE.Box3().setFromObject(modelRoot);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const focusY = box.max.y - size.y * 0.16; // 頭部大約位置
  modelRoot.position.x = -center.x;
  modelRoot.position.y = -focusY;
  const dist = Math.max(size.y * distFactor, 0.9);
  camera.position.set(0, 0, dist);
  applyFraming();
}

function applyFraming() {
  if (!camera) return;
  camera.zoom = framing.zoom;
  camera.setViewOffset(
    renderer.domElement.width, renderer.domElement.height,
    -framing.x * renderer.domElement.width * 0.01,
    framing.y * renderer.domElement.height * 0.01,
    renderer.domElement.width, renderer.domElement.height);
  camera.updateProjectionMatrix();
}

/* 內建示範頭像：不用匯入模型也能先測追蹤與虛擬攝影機 */
let demoStyle = "purple";
function buildDemoAvatar() {
  clearModel();
  const g = new THREE.Group();
  const palette = { purple: [0xf2c9a4, 0x3a2a4d, 0x6d5bd0], cute: [0xffe3d3, 0xff9ec7, 0xffc2dd], cool: [0xd9b48f, 0x14141c, 0x23232e] }[demoStyle] || [0xf2c9a4, 0x3a2a4d, 0x6d5bd0];
  const skin = new THREE.MeshStandardMaterial({ color: palette[0], roughness: 0.65 });
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.5, 48, 32), skin);
  head.scale.set(0.88, 1.05, 0.94);
  g.add(head);
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.53, 48, 32, 0, Math.PI * 2, 0, Math.PI * 0.52),
    new THREE.MeshStandardMaterial({ color: palette[1], roughness: 0.8 }));
  hair.scale.copy(head.scale); hair.position.y = 0.05;
  g.add(hair);
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x221a33, roughness: 0.3 });
  const mkEye = (x) => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.055, 24, 16), eyeMat);
    e.position.set(x, 0.08, 0.44); g.add(e); return e;
  };
  const eyeL = mkEye(-0.17), eyeR = mkEye(0.17);
  const browMat = new THREE.MeshStandardMaterial({ color: 0x3a2a4d });
  const mkBrow = (x) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.025, 0.02), browMat);
    b.position.set(x, 0.22, 0.45); g.add(b); return b;
  };
  const browL = mkBrow(-0.17), browR = mkBrow(0.17);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.14, 16), skin);
  nose.rotation.x = Math.PI / 2.4; nose.position.set(0, -0.06, 0.48);
  g.add(nose);
  const mouth = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 24, 16),
    new THREE.MeshStandardMaterial({ color: 0x9c4a5a, roughness: 0.5 }));
  mouth.scale.set(1.25, 0.32, 0.4); mouth.position.set(0, -0.27, 0.42);
  g.add(mouth);
  const body = new THREE.Mesh(
    new THREE.CylinderGeometry(0.34, 0.62, 0.9, 32),
    new THREE.MeshStandardMaterial({ color: palette[2], roughness: 0.75 }));
  body.position.y = -0.95;
  g.add(body);
  demoParts = { head: g, eyeL, eyeR, browL, browR, mouth };
  modelRoot = new THREE.Group();
  modelRoot.add(g);
  scene.add(modelRoot);
  frameModel(2.1);
}

async function loadModelFromBuffer(buffer, name) {
  await loadLibs();
  if (!renderer) initScene();
  setStatus(`載入模型 ${name} 中…`);
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  const gltf = await loader.parseAsync(buffer, "");
  clearModel();
  vrm = gltf.userData.vrm || null;
  modelRoot = new THREE.Group();
  if (vrm) {
    VRMUtils.rotateVRM0(vrm);
    modelRoot.add(vrm.scene);
    headBone = vrm.humanoid?.getNormalizedBoneNode("head") || null;
  } else {
    modelRoot.add(gltf.scene);
    gltf.scene.traverse((o) => {
      if (o.isBone && /head/i.test(o.name) && !headBone) headBone = o;
      if (o.isMesh && o.morphTargetDictionary) morphMeshes.push(o);
    });
  }
  if (headBone) baseHeadQuat = headBone.quaternion.clone();
  scene.add(modelRoot);
  frameModel();
  modelBuffer = buffer; modelName = name; skinBuffer = null;
  const morphCount = morphMeshes.reduce((n, m) => n + Object.keys(m.morphTargetDictionary).length, 0);
  setStatus(vrm
    ? `已載入 VRM 模型「${name}」，支援表情與頭部追蹤。開啟攝影機即可即時變臉。`
    : `已載入模型「${name}」${headBone ? "，可驅動頭部" : "（找不到頭部骨骼，改驅動整個模型）"}${morphCount ? `，偵測到 ${morphCount} 個表情 morph target` : "，無表情 morph target"}。`);
  broadcastModel();
  updateModelInfo(vrm ? `VRM 模型：${name}（表情 ${vrm.expressionManager ? "支援" : "無"}、頭部骨骼 ${headBone ? "有" : "無"}）`
    : `GLB 模型：${name}（頭部骨骼 ${headBone ? "有" : "無"}、表情 morph ${morphCount} 個）`);
  rememberRecent(name);
}

function setMorph(mesh, names, value) {
  for (const n of names) {
    const idx = mesh.morphTargetDictionary[n];
    if (idx !== undefined) { mesh.morphTargetInfluences[idx] = value; return; }
  }
}

function applyPose() {
  const s = sensitivity;
  const yaw = pose.yaw * s, pitch = pose.pitch * s, roll = pose.roll * s;
  if (minecraftParts) {
    minecraftParts.headGroup.rotation.set(pitch, yaw, roll);
    minecraftParts.lidL.scale.y = Math.max(0.01, pose.blinkL);
    minecraftParts.lidR.scale.y = Math.max(0.01, pose.blinkR);
    minecraftParts.armR.rotation.x = pitch * 0.35;
    minecraftParts.armL.rotation.x = pitch * 0.35;
    return;
  }
  if (demoParts) {
    demoParts.head.rotation.set(pitch, yaw, roll);
    demoParts.eyeL.scale.y = demoParts.eyeR.scale.y = Math.max(0.08, 1 - Math.max(pose.blinkL, pose.blinkR));
    demoParts.mouth.scale.y = 0.32 + pose.jaw * 1.5;
    demoParts.mouth.scale.x = 1.25 + pose.smile * 0.7;
    demoParts.browL.position.y = demoParts.browR.position.y = 0.22 + pose.brow * 0.06;
    return;
  }
  if (!modelRoot) return;
  if (headBone && baseHeadQuat) {
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, roll, "YXZ"));
    headBone.quaternion.copy(baseHeadQuat).multiply(q);
  } else {
    modelRoot.rotation.set(pitch * 0.7, yaw * 0.7, roll * 0.7);
  }
  if (vrm?.expressionManager) {
    const em = vrm.expressionManager;
    em.setValue("blinkLeft", pose.blinkL);
    em.setValue("blinkRight", pose.blinkR);
    em.setValue("aa", Math.min(1, pose.jaw * 1.15));
    em.setValue("happy", pose.smile * 0.85);
    em.setValue("surprised", pose.brow * 0.6);
    em.setValue("angry", pose.browDown * 0.7);
    em.setValue("ih", pose.mouthEe * 0.8);
    em.setValue("oh", pose.mouthOh * 0.9);
    em.setValue("ou", pose.mouthOu * 0.9);
    if (vrm.lookAt) vrm.lookAt.lookAt(new THREE.Vector3(pose.lookX * 2, -pose.lookY * 1.5, 3));
  }
  for (const mesh of morphMeshes) {
    setMorph(mesh, ["eyeBlinkLeft", "blinkLeft", "Blink_L", "eye_close_L"], pose.blinkL);
    setMorph(mesh, ["eyeBlinkRight", "blinkRight", "Blink_R", "eye_close_R"], pose.blinkR);
    setMorph(mesh, ["jawOpen", "mouthOpen", "aa", "A"], Math.min(1, pose.jaw * 1.15));
    setMorph(mesh, ["mouthSmileLeft", "mouthSmile", "happy", "smile"], pose.smile);
    setMorph(mesh, ["mouthSmileRight"], pose.smile);
    setMorph(mesh, ["browInnerUp", "browUp", "surprised"], pose.brow);
    setMorph(mesh, ["browDownLeft", "browDown", "angry"], pose.browDown);
    setMorph(mesh, ["browDownRight"], pose.browDown);
    setMorph(mesh, ["mouthStretchLeft", "ee", "ih"], pose.mouthEe);
    setMorph(mesh, ["mouthFunnel", "oh"], pose.mouthOh);
    setMorph(mesh, ["mouthPucker", "ou"], pose.mouthOu);
  }
}

const oneEuro = {};
function oneEuroFilter(key, value, dt) {
  // 速度自適應：慢動作強過濾去抖，快動作放寬降低延遲
  const minCutoff = 0.4 + (1 - smoothing) * 4.5;
  const beta = 0.35;
  const st = oneEuro[key] || (oneEuro[key] = { x: value, dx: 0 });
  const dx = dt > 0 ? (value - st.x) / dt : 0;
  const aD = 1 / (1 + 1 / (2 * Math.PI * 1.0 * Math.max(dt, 0.001)));
  st.dx += (dx - st.dx) * aD;
  const cutoff = minCutoff + beta * Math.abs(st.dx);
  const a = 1 / (1 + 1 / (2 * Math.PI * cutoff * Math.max(dt, 0.001)));
  st.x += (value - st.x) * a;
  return st.x;
}
let renderFps = 0, renderFpsTime = 0, renderFrames = 0;
function renderFrame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  for (const key of Object.keys(pose)) pose[key] = oneEuroFilter(key, targetPose[key], dt);
  renderFrames++;
  const nowMs = performance.now();
  if (nowMs - renderFpsTime > 1000) { renderFps = renderFrames; renderFrames = 0; renderFpsTime = nowMs; }
  if (capeMesh) {
    const yawVel = dt > 0 ? (pose.yaw - prevYaw) / dt : 0;
    capeSwayVel += (-capeSway * 28 - capeSwayVel * 5 + yawVel * 2.2) * dt;
    capeSway += capeSwayVel * dt;
    capeMesh.rotation.x = 0.14 + capeSway * 0.12;
    capeMesh.rotation.z = capeSway * 0.08;
  }
  prevYaw = pose.yaw;
  applyPose();
  if (vrm) vrm.update(dt);
  renderer.render(scene, camera);
}

/* ---------- 攝影機 + MediaPipe 追蹤 ---------- */
let faceLandmarker = null, camStream = null, tracking = false, lastVideoTime = -1, fpsCount = 0, fpsTime = 0;

async function initTracker() {
  if (faceLandmarker) return;
  setStatus("載入臉部追蹤模型中（首次約 4MB）…");
  const vision = await import(CDN.mediapipe);
  const fileset = await vision.FilesetResolver.forVisionTasks(CDN.mediapipeWasm);
  faceLandmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: CDN.faceModel, delegate: "GPU" },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  }).catch(async () => vision.FaceLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: CDN.faceModel, delegate: "CPU" },
    runningMode: "VIDEO",
    numFaces: 1,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  }));
}

async function refreshCameras() {
  const select = $("faceCameraSelect");
  if (!select || !navigator.mediaDevices?.enumerateDevices) return;
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
  const current = select.value;
  select.innerHTML = devices.length
    ? devices.map((d, i) => `<option value="${d.deviceId}">${d.label || `攝影機 ${i + 1}`}</option>`).join("")
    : `<option value="">預設攝影機</option>`;
  if (current) select.value = current;
}

async function startCamera() {
  await loadLibs();
  if (!renderer) { initScene(); if (!modelRoot) buildDemoAvatar(); }
  await initTracker();
  const deviceId = $("faceCameraSelect")?.value;
  camStream = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, ...(deviceId ? { deviceId: { exact: deviceId } } : {}) },
    audio: false,
  });
  const video = $("faceVideo");
  video.srcObject = camStream;
  await video.play();
  await refreshCameras();
  tracking = true;
  $("faceCamBtn").textContent = "停止攝影機";
  setStatus("追蹤中：轉頭、眨眼、張嘴、微笑都會即時驅動模型。");
  requestAnimationFrame(trackLoop);
}

function stopCamera() {
  tracking = false;
  camStream?.getTracks().forEach((t) => t.stop());
  camStream = null;
  const video = $("faceVideo");
  if (video) video.srcObject = null;
  $("faceCamBtn").textContent = "開啟攝影機追蹤";
  Object.assign(targetPose, { yaw: 0, pitch: 0, roll: 0, blinkL: 0, blinkR: 0, jaw: 0, smile: 0, brow: 0 });
  setStatus("攝影機已停止。");
}

function trackLoop() {
  if (!tracking) return;
  const video = $("faceVideo");
  if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const result = faceLandmarker.detectForVideo(video, performance.now());
    if (result.faceLandmarks?.length) {
      const lm = result.faceLandmarks[0];
      const nose = lm[1], leftEye = lm[33], rightEye = lm[263], chin = lm[152], forehead = lm[10];
      const cx = (leftEye.x + rightEye.x) / 2, cy = (forehead.y + chin.y) / 2;
      // 鏡像：使用者往左轉，模型也往左轉
      lastFaceSeen = performance.now();
      setTrackState("ok", "追蹤穩定");
      targetPose.yaw = THREE.MathUtils.clamp((nose.x - cx) * 4.2, -0.9, 0.9) * (mirrorMode ? 1 : -1);
      targetPose.pitch = THREE.MathUtils.clamp((nose.y - cy) * 3.4, -0.7, 0.7);
      targetPose.roll = Math.atan2(rightEye.y - leftEye.y, rightEye.x - leftEye.x) * -1;
      const shapes = {};
      for (const c of result.faceBlendshapes?.[0]?.categories || []) shapes[c.categoryName] = c.score;
      const blinkBoost = faceStyle === "cute" ? 1.25 : 1;
      targetPose.blinkL = Math.min(1, (mirrorMode ? shapes.eyeBlinkRight : shapes.eyeBlinkLeft) || 0) * blinkBoost;
      targetPose.blinkR = Math.min(1, (mirrorMode ? shapes.eyeBlinkLeft : shapes.eyeBlinkRight) || 0) * blinkBoost;
      targetPose.jaw = shapes.jawOpen || 0;
      if (mouthSyncLevel !== null) targetPose.jaw = Math.max(targetPose.jaw, mouthSyncLevel);
      targetPose.smile = Math.min(1, Math.max(shapes.mouthSmileLeft || 0, shapes.mouthSmileRight || 0) * (faceStyle === "cute" ? 1.3 : 1));
      targetPose.brow = shapes.browInnerUp || 0;
      targetPose.browDown = Math.max(shapes.browDownLeft || 0, shapes.browDownRight || 0);
      targetPose.mouthEe = Math.max(shapes.mouthStretchLeft || 0, shapes.mouthStretchRight || 0);
      targetPose.mouthOh = shapes.mouthFunnel || 0;
      targetPose.mouthOu = shapes.mouthPucker || 0;
      targetPose.lookX = ((shapes.eyeLookOutLeft || 0) - (shapes.eyeLookInLeft || 0)) * (mirrorMode ? 1 : -1);
      targetPose.lookY = (shapes.eyeLookDownLeft || 0) - (shapes.eyeLookUpLeft || 0);
      fpsCount++;
      const now = performance.now();
      if (now - fpsTime > 1000) {
        const el = $("faceFps");
        if (el) el.textContent = `追蹤 ${fpsCount} fps · 渲染 ${renderFps} fps`;
        fpsCount = 0; fpsTime = now;
      }
      broadcastPose();
    } else if (performance.now() - lastFaceSeen > 600) {
      // 追蹤遺失：緩慢回到中性姿勢，避免跳變
      setTrackState("lost", "追蹤遺失，緩慢回到中性姿勢");
      for (const key of Object.keys(targetPose)) targetPose[key] *= 0.96;
      broadcastPose();
    } else {
      setTrackState("warn", "追蹤不穩定");
    }
  }
  requestAnimationFrame(trackLoop);
}

/* ---------- 輸出視窗（給 OBS 擷取成虛擬攝影機） ---------- */
const channel = ("BroadcastChannel" in window) ? new BroadcastChannel("solov-face-output") : null;
let lastBroadcast = 0;
function broadcastPose() {
  if (!channel || OUTPUT_MODE) return;
  const now = performance.now();
  if (now - lastBroadcast < 33) return;
  lastBroadcast = now;
  channel.postMessage({ type: "pose", pose: targetPose, framing, bgColor, sensitivity, smoothing });
}
function broadcastModel() {
  if (!channel || OUTPUT_MODE) return;
  channel.postMessage({ type: "model", buffer: modelBuffer, name: modelName, framing, bgColor });
}

if (OUTPUT_MODE && channel) {
  channel.onmessage = async (event) => {
    const msg = event.data || {};
    if (msg.type === "pose") {
      Object.assign(targetPose, msg.pose);
      framing = msg.framing; bgColor = msg.bgColor;
      sensitivity = msg.sensitivity; smoothing = msg.smoothing;
      if (scene) scene.background.set(bgColor);
      applyFraming();
    } else if (msg.type === "skin") {
      framing = msg.framing; bgColor = msg.bgColor;
      await loadLibs();
      if (!renderer) initScene();
      capeBuffer = msg.capeBuffer || null;
      nameTagText = msg.nameTagText || ""; nameTagShow = msg.nameTagShow !== false;
      if (msg.buffer) await loadMinecraftSkin(msg.buffer, msg.name, msg.slim);
      scene.background.set(bgColor);
      applyFraming();
    } else if (msg.type === "capeTag") {
      nameTagText = msg.nameTagText || ""; nameTagShow = msg.nameTagShow !== false;
      if (msg.capeBuffer) { try { await applyCape(msg.capeBuffer); } catch (_) {} }
      else if (capeMesh && minecraftParts) { minecraftParts.root.remove(capeMesh); capeMesh = null; capeBuffer = null; }
      refreshNameTag();
    } else if (msg.type === "model") {
      framing = msg.framing; bgColor = msg.bgColor;
      await loadLibs();
      if (!renderer) initScene();
      if (msg.buffer) await loadModelFromBuffer(msg.buffer, msg.name);
      else buildDemoAvatar();
      scene.background.set(bgColor);
      applyFraming();
    }
  };
  (async () => {
    await loadLibs();
    initScene();
    buildDemoAvatar();
    channel.postMessage({ type: "ready" });
  })();
}

/* ---------- UI 綁定 ---------- */
function bindUi() {
  if (OUTPUT_MODE) return;
  const fileInput = $("faceModelFile");
  $("faceImportBtn")?.addEventListener("click", () => fileInput.click());
  fileInput?.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    try {
      await loadModelFromBuffer(await file.arrayBuffer(), file.name);
    } catch (error) {
      setStatus(`模型載入失敗：${error.message}。請確認是 VRM 或 GLB 格式。`);
    }
    fileInput.value = "";
  });
  const drop = $("faceStage");
  drop?.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("dragging"); });
  drop?.addEventListener("dragleave", () => drop.classList.remove("dragging"));
  drop?.addEventListener("drop", async (e) => {
    e.preventDefault(); drop.classList.remove("dragging");
    const file = e.dataTransfer.files?.[0];
    if (file) {
      try {
        if (/\.png$/i.test(file.name)) await loadMinecraftSkin(await file.arrayBuffer(), file.name, $("faceSkinSlim")?.checked);
        else await loadModelFromBuffer(await file.arrayBuffer(), file.name);
      } catch (error) { setStatus(`載入失敗：${error.message}`); }
    }
  });
  $("faceDemoBtn")?.addEventListener("click", async () => {
    await loadLibs();
    if (!renderer) initScene();
    buildDemoAvatar();
    modelBuffer = null; modelName = ""; skinBuffer = null;
    setStatus("已切換為內建示範頭像。開啟攝影機即可測試追蹤。");
    broadcastModel();
  });
  $("faceCamBtn")?.addEventListener("click", async () => {
    try {
      if (tracking) stopCamera();
      else await startCamera();
    } catch (error) {
      setStatus(`攝影機啟動失敗：${error.message}。請確認已允許攝影機權限，且沒有被其他程式占用。`);
    }
  });
  $("faceOutputBtn")?.addEventListener("click", () => {
    const [ow, oh] = ($("faceOutputRes")?.value || "1280x720").split("x");
    window.open(`${location.pathname}?output=1`, "solov-face-output", `width=${ow},height=${oh}`);
    setStatus("已開啟輸出視窗。接著在 OBS 加入「視窗擷取」選這個視窗，啟動虛擬攝影機後，到 Google Meet／Discord 的視訊設定選「OBS Virtual Camera」。");
  });
  const bindRange = (id, fn) => $(id)?.addEventListener("input", (e) => fn(Number(e.target.value)));
  bindRange("faceZoom", (v) => { framing.zoom = v / 100; applyFraming(); broadcastPose(); });
  bindRange("faceOffsetY", (v) => { framing.y = v; applyFraming(); broadcastPose(); });
  bindRange("faceOffsetX", (v) => { framing.x = v; applyFraming(); broadcastPose(); });
  bindRange("faceSensitivity", (v) => { sensitivity = v / 100; });
  bindRange("faceSmoothing", (v) => { smoothing = v / 100; });
  $("faceBg")?.addEventListener("input", (e) => {
    bgColor = e.target.value;
    if (scene) scene.background.set(bgColor);
    broadcastPose();
  });
  document.querySelectorAll("[data-face-bg]").forEach((btn) => {
    btn.addEventListener("click", () => {
      bgColor = btn.dataset.faceBg;
      $("faceBg").value = bgColor;
      if (scene) scene.background.set(bgColor);
      broadcastPose();
    });
  });
  if (channel) {
    channel.onmessage = (event) => {
      if (event.data?.type === "ready") { if (skinBuffer) broadcastSkin(); else broadcastModel(); }
    };
  }
  const skinInput = $("faceSkinFile");
  $("faceSkinBtn")?.addEventListener("click", () => skinInput.click());
  skinInput?.addEventListener("change", async () => {
    const file = skinInput.files?.[0];
    if (!file) return;
    try {
      await loadMinecraftSkin(await file.arrayBuffer(), file.name, $("faceSkinSlim")?.checked);
    } catch (error) {
      setStatus(`皮膚載入失敗：${error.message}`);
    }
    skinInput.value = "";
  });
  $("faceSkinFetchBtn")?.addEventListener("click", async () => {
    const username = $("faceSkinUsername")?.value.trim();
    if (!username) { setStatus("請先輸入 Minecraft 玩家名稱。"); return; }
    setStatus(`抓取玩家「${username}」的皮膚中…`);
    try {
      const res = await fetch(`https://minotar.net/skin/${encodeURIComponent(username)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}，查無此玩家或服務暫時無法使用`);
      await loadMinecraftSkin(await res.arrayBuffer(), `${username} 的皮膚`, $("faceSkinSlim")?.checked);
    } catch (error) {
      setStatus(`皮膚抓取失敗：${error.message}`);
    }
  });
  $("faceSkinSlim")?.addEventListener("change", async (e) => {
    if (skinBuffer) {
      try { await loadMinecraftSkin(skinBuffer, skinName, e.target.checked); } catch (_) {}
    }
  });
  refreshCameras().catch(() => {});
  // 進入分頁時才初始化 3D（省流量），由 app.js 呼叫
  window.__solovFaceInit = async () => {
    if (renderer) { resizeCanvas(); return; }
    try {
      await loadLibs();
      initScene();
      buildDemoAvatar();
      setStatus("已載入示範頭像。匯入你的 VRM／GLB 模型，或直接開啟攝影機測試追蹤。");
    } catch (error) {
      setStatus(`3D 執行庫載入失敗：${error.message}。請檢查網路後重新整理。`);
    }
  };
}

bindUi();
if (!OUTPUT_MODE && location.hash === "#face") window.__solovFaceInit?.();

/* ---------- Minecraft 皮膚紋理轉模型 ----------
   支援 64x64（1.8+）與 64x32（舊版）皮膚，經典／纖細手臂。
   依官方皮膚 UV 佈局組裝頭、身體、手臂、腿與外層（帽子／外套等）。 */
let minecraftParts = null;
let skinBuffer = null, skinName = "", skinSlim = false;

function skinBox(tex, texW, texH, u, v, w, h, d, scale = 1) {
  // Minecraft 佈局：top / bottom / right / front / left / back
  const regions = {
    top:    [u + d, v, w, d],
    bottom: [u + d + w, v, w, d],
    right:  [u, v + d, d, h],
    front:  [u + d, v + d, w, h],
    left:   [u + d + w, v + d, d, h],
    back:   [u + d + w + d, v + d, w, h],
  };
  const geo = new THREE.BoxGeometry(w * scale, h * scale, d * scale);
  const uv = geo.attributes.uv;
  // BoxGeometry 面順序：+x, -x, +y, -y, +z, -z；每面 4 個頂點
  const faces = ["left", "right", "top", "bottom", "front", "back"];
  faces.forEach((face, i) => {
    const [rx, ry, rw, rh] = regions[face];
    const x0 = rx / texW, x1 = (rx + rw) / texW;
    // flipY=false：影像最上列 v=0，區域上緣 v=ry/texH
    const yTop = ry / texH, yBottom = (ry + rh) / texH;
    const corners = [[x0, yTop], [x1, yTop], [x0, yBottom], [x1, yBottom]];
    corners.forEach(([cx, cy], j) => uv.setXY(i * 4 + j, cx, cy));
  });
  const mat = new THREE.MeshStandardMaterial({
    map: tex, transparent: true, alphaTest: 0.1, roughness: 0.9, metalness: 0,
  });
  return new THREE.Mesh(geo, mat);
}

async function loadMinecraftSkin(buffer, name, slim = false) {
  await loadLibs();
  if (!renderer) initScene();
  const blob = new Blob([buffer], { type: "image/png" });
  const bitmap = await createImageBitmap(blob);
  const texW = bitmap.width, texH = bitmap.height;
  if (![64, 128, 256].includes(texW) || ![32, 64, 128, 256].includes(texH)) {
    throw new Error(`皮膚尺寸 ${texW}x${texH} 不支援，請用 64x64 或 64x32 的 PNG`);
  }
  const unit = texW / 64; // 高解析皮膚縮放
  const legacy = texH === texW / 2;
  if (!slim && !legacy) {
    // slim 皮膚右手臂外側欄（x=54..55）多為透明
    const probe = document.createElement("canvas");
    probe.width = texW; probe.height = texH;
    const pctx = probe.getContext("2d", { willReadFrequently: true });
    pctx.drawImage(bitmap, 0, 0);
    const a1 = pctx.getImageData(54 * unit, 24 * unit, 1, 1).data[3];
    const a2 = pctx.getImageData(55 * unit, 24 * unit, 1, 1).data[3];
    if (a1 < 10 && a2 < 10) slim = true;
  }
  // 舊版皮膚的帽子層常以不透明黑色表示透明，轉成真正的透明像素
  let texImage = bitmap;
  if (legacy) {
    const canvas = document.createElement("canvas");
    canvas.width = texW; canvas.height = texH;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(bitmap, 0, 0);
    const img = ctx.getImageData(0, 0, texW, texH);
    for (let y = 0; y < 16 * unit; y++) {
      for (let x = 32 * unit; x < 64 * unit; x++) {
        const i = (y * texW + x) * 4;
        if (img.data[i] === 0 && img.data[i + 1] === 0 && img.data[i + 2] === 0) img.data[i + 3] = 0;
      }
    }
    ctx.putImageData(img, 0, 0);
    texImage = canvas;
  }
  const tex = new THREE.Texture(texImage);
  tex.flipY = false; // UV 已依影像列順序計算，不再翻轉
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;

  clearModel();
  minecraftParts = null;
  const S = 1 / 16; // 1 像素 = 1/16 單位
  const root = new THREE.Group();
  const armW = slim ? 3 : 4;

  const part = (u, v, w, h, d, overlayU, overlayV) => {
    const g = new THREE.Group();
    g.add(skinBox(tex, texW, texH, u * unit, v * unit, w * unit, h * unit, d * unit, S / unit));
    if (overlayU !== undefined) {
      const ov = skinBox(tex, texW, texH, overlayU * unit, overlayV * unit,
        w * unit, h * unit, d * unit, (S / unit) * 1.06);
      g.add(ov);
    }
    return g;
  };

  // 頭（樞紐在脖子，頭中心在樞紐上方 4px）
  const headGroup = new THREE.Group();
  headGroup.position.y = 24 * S;
  const head = part(0, 0, 8, 8, 8, 32, 0);
  head.position.y = 4 * S;
  headGroup.add(head);
  // 眨眼眼皮與張嘴（用皮膚色近似）
  const lidMat = new THREE.MeshStandardMaterial({ color: 0xc89878, roughness: 0.9 });
  const mkLid = (x) => {
    const lid = new THREE.Mesh(new THREE.BoxGeometry(2.05 * S, 1.05 * S, 0.12 * S), lidMat);
    lid.position.set(x * S, 5.5 * S, 4.06 * S);
    lid.scale.y = 0.01;
    headGroup.add(lid);
    return lid;
  };
  const lidL = mkLid(-1.5), lidR = mkLid(1.5);
  root.add(headGroup);

  // 身體
  const body = part(16, 16, 8, 12, 4, legacy ? undefined : 20, legacy ? undefined : 32);
  body.position.y = 18 * S;
  root.add(body);

  // 手臂（樞紐在肩膀）
  const mkArm = (side) => {
    const isRight = side === "right";
    const base = isRight ? [40, 16, 40, 32] : (legacy ? [40, 16, 40, 32] : [32, 48, 48, 48]);
    const arm = part(base[0], base[1], armW, 12, 4, legacy ? undefined : base[2], legacy ? undefined : base[3]);
    const pivot = new THREE.Group();
    pivot.position.set((isRight ? -(4 + armW / 2) : (4 + armW / 2)) * S, 23 * S, 0);
    arm.position.y = -5 * S;
    if (!isRight && legacy) arm.scale.x = -1;
    pivot.add(arm);
    pivot.rotation.z = isRight ? 0.06 : -0.06;
    root.add(pivot);
    return pivot;
  };
  const armR = mkArm("right"), armL = mkArm("left");

  // 腿
  const mkLeg = (side) => {
    const isRight = side === "right";
    const base = isRight ? [4, 16, 4, 32] : (legacy ? [4, 16, 4, 32] : [20, 48, 4, 48]);
    const leg = part(base[0], base[1], 4, 12, 4, legacy ? undefined : base[2], legacy ? undefined : base[3]);
    leg.position.set((isRight ? -2 : 2) * S, 6 * S, 0);
    if (!isRight && legacy) leg.scale.x = -1;
    root.add(leg);
    return leg;
  };
  mkLeg("right"); mkLeg("left");

  minecraftParts = { headGroup, lidL, lidR, armR, armL, root };
  modelRoot = new THREE.Group();
  modelRoot.add(root);
  scene.add(modelRoot);
  frameModel(1.15);
  skinBuffer = buffer; skinName = name; skinSlim = slim;
  modelBuffer = null; modelName = "";
  setStatus(`已把 Minecraft 皮膚「${name}」轉成模型（${texW}x${texH}${legacy ? " 舊版格式" : ""}${slim ? "，纖細手臂" : "，經典手臂"}）。開啟攝影機即可即時變臉。`);
  updateModelInfo(`Minecraft 皮膚模型：${name}（${texW}x${texH}）`);
  rememberRecent(name);
  capeMesh = null;
  if (capeBuffer) { try { await applyCape(capeBuffer); } catch (_) {} }
  refreshNameTag();
  broadcastSkin();
}

function broadcastSkin() {
  if (!channel || OUTPUT_MODE) return;
  channel.postMessage({ type: "skin", buffer: skinBuffer, name: skinName, slim: skinSlim, framing, bgColor, capeBuffer, nameTagText, nameTagShow });
}

/* ---------- Minecraft 披風與名稱標籤 ---------- */
let capeBuffer = null, capeMesh = null, nameTagSprite = null;
let nameTagText = "", nameTagShow = true, nameTagColor = "#ffffff", nameTagBold = false;

function capeBox(tex, texW, texH) {
  // 披風紋理 64x32：正面 (1,1,10,16)、背面 (12,1,10,16)、邊緣與上下
  const S = 1 / 16, unit = texW / 64;
  const regions = {
    front: [1, 1, 10, 16], back: [12, 1, 10, 16],
    left: [0, 1, 1, 16], right: [11, 1, 1, 16],
    top: [1, 0, 10, 1], bottom: [11, 0, 10, 1],
  };
  const geo = new THREE.BoxGeometry(10 * S, 16 * S, 1 * S);
  const uv = geo.attributes.uv;
  const faces = ["left", "right", "top", "bottom", "front", "back"];
  faces.forEach((face, i) => {
    const [rx, ry, rw, rh] = regions[face].map((n) => n * unit);
    const x0 = rx / texW, x1 = (rx + rw) / texW;
    const yTop = ry / texH, yBottom = (ry + rh) / texH;
    [[x0, yTop], [x1, yTop], [x0, yBottom], [x1, yBottom]]
      .forEach(([cx, cy], j) => uv.setXY(i * 4 + j, cx, cy));
  });
  const mat = new THREE.MeshStandardMaterial({
    map: tex, transparent: true, alphaTest: 0.1, roughness: 0.9, side: THREE.DoubleSide,
  });
  return new THREE.Mesh(geo, mat);
}

async function applyCape(buffer) {
  if (!minecraftParts) throw new Error("請先載入 Minecraft 皮膚模型，再套用披風");
  const bitmap = await createImageBitmap(new Blob([buffer], { type: "image/png" }));
  if (bitmap.width < 22 || bitmap.height < 17) {
    throw new Error(`披風紋理尺寸 ${bitmap.width}x${bitmap.height} 不正確，應為 64x32`);
  }
  const tex = new THREE.Texture(bitmap);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = false;
  tex.needsUpdate = true;
  if (capeMesh) minecraftParts.root.remove(capeMesh);
  capeMesh = capeBox(tex, bitmap.width, bitmap.height);
  const S = 1 / 16;
  capeMesh.position.set(0, 16 * S, -2.6 * S);
  capeMesh.scale.x = 1.9;
  capeMesh.rotation.x = 0.14; // 微微向後垂
  minecraftParts.root.add(capeMesh);
  capeBuffer = buffer;
}

function makeNameTagSprite(text) {
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const font = `${nameTagBold ? "800" : "600"} 44px 'Segoe UI', 'Microsoft JhengHei', sans-serif`;
  ctx.font = font;
  const textW = Math.ceil(ctx.measureText(text).width);
  canvas.width = textW + 36;
  canvas.height = 64;
  const c = canvas.getContext("2d");
  c.fillStyle = "rgba(0,0,0,0.35)";
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.font = font;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = nameTagColor;
  c.shadowColor = "rgba(0,0,0,0.8)";
  c.shadowOffsetX = 3; c.shadowOffsetY = 3;
  c.fillText(text, canvas.width / 2, canvas.height / 2 + 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  const h = 0.16;
  sprite.scale.set(h * canvas.width / canvas.height, h, 1);
  return sprite;
}

function refreshNameTag() {
  if (nameTagSprite && minecraftParts) minecraftParts.root.remove(nameTagSprite);
  nameTagSprite = null;
  if (!minecraftParts || !nameTagShow || !nameTagText.trim()) return;
  nameTagSprite = makeNameTagSprite(nameTagText.trim());
  nameTagSprite.position.y = 2.32; // 頭頂上方
  minecraftParts.root.add(nameTagSprite);
}

function broadcastCapeAndTag() {
  if (!channel || OUTPUT_MODE) return;
  channel.postMessage({ type: "capeTag", capeBuffer, nameTagText, nameTagShow });
}

/* 披風與名稱標籤 UI */
if (!OUTPUT_MODE) {
  const capeInput = $("faceCapeFile");
  $("faceCapeBtn")?.addEventListener("click", () => capeInput.click());
  capeInput?.addEventListener("change", async () => {
    const file = capeInput.files?.[0];
    if (!file) return;
    try {
      await applyCape(await file.arrayBuffer());
      setStatus(`已套用披風「${file.name}」。`);
      broadcastCapeAndTag();
    } catch (error) {
      setStatus(`披風載入失敗：${error.message}`);
    }
    capeInput.value = "";
  });
  $("faceCapeFetchBtn")?.addEventListener("click", async () => {
    const username = $("faceSkinUsername")?.value.trim();
    if (!username) { setStatus("請先輸入 Minecraft 玩家名稱，再抓取披風。"); return; }
    setStatus(`抓取玩家「${username}」的 OptiFine 披風中…`);
    try {
      const res = await fetch(`https://s.optifine.net/capes/${encodeURIComponent(username)}.png`);
      if (!res.ok) throw new Error(`HTTP ${res.status}，此玩家可能沒有 OptiFine 披風`);
      await applyCape(await res.arrayBuffer());
      setStatus(`已套用玩家「${username}」的披風。`);
      broadcastCapeAndTag();
    } catch (error) {
      setStatus(`披風抓取失敗：${error.message}。也可以改用「匯入披風 PNG」。`);
    }
  });
  $("faceNameTag")?.addEventListener("input", (e) => {
    nameTagText = e.target.value;
    refreshNameTag();
    broadcastCapeAndTag();
  });
  $("faceNameTagShow")?.addEventListener("change", (e) => {
    nameTagShow = e.target.checked;
    refreshNameTag();
    broadcastCapeAndTag();
  });
  // 抓取玩家皮膚時，名稱標籤預設帶入玩家名稱
  $("faceSkinFetchBtn")?.addEventListener("click", () => {
    const username = $("faceSkinUsername")?.value.trim();
    if (username && !$("faceNameTag").value) {
      $("faceNameTag").value = username;
      nameTagText = username;
    }
  });
}

/* ---------- 追蹤狀態、嘴型同步、背景、錄影、快捷鍵 ---------- */
let mouthSyncLevel = null, mouthAnalyser = null, mouthStream = null, mouthTimer = null;
function setTrackState(state, text) {
  const light = $("faceTrackLight"), label = $("faceTrackState");
  if (light) light.className = "track-light" + (state === "ok" ? " ok" : state === "warn" ? " warn" : "");
  if (label) label.textContent = text;
}
function updateModelInfo(text) {
  const el = $("faceModelInfo");
  if (el) el.textContent = text;
}
function rememberRecent(name) {
  try {
    const list = JSON.parse(localStorage.getItem("solov-face-recent") || "[]")
      .filter((n) => n !== name);
    list.unshift(name);
    localStorage.setItem("solov-face-recent", JSON.stringify(list.slice(0, 5)));
    showRecent();
  } catch (_) {}
}
function showRecent() {
  const el = $("faceRecent");
  if (!el) return;
  try {
    const list = JSON.parse(localStorage.getItem("solov-face-recent") || "[]");
    el.textContent = list.length ? `最近使用：${list.join("、")}` : "";
  } catch (_) {}
}
async function setMouthSync(on) {
  if (!on) {
    mouthSyncLevel = null;
    clearInterval(mouthTimer);
    mouthStream?.getTracks().forEach((t) => t.stop());
    mouthStream = null;
    return;
  }
  mouthStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const ctx = new AudioContext();
  const src = ctx.createMediaStreamSource(mouthStream);
  mouthAnalyser = ctx.createAnalyser();
  mouthAnalyser.fftSize = 512;
  src.connect(mouthAnalyser);
  const data = new Uint8Array(mouthAnalyser.fftSize);
  mouthTimer = setInterval(() => {
    mouthAnalyser.getByteTimeDomainData(data);
    let sum = 0;
    for (const v of data) sum += (v - 128) * (v - 128);
    const rms = Math.sqrt(sum / data.length) / 128;
    mouthSyncLevel = Math.min(1, Math.max(0, (rms - 0.02) * 6));
  }, 50);
}

if (!OUTPUT_MODE) {
  showRecent();
  $("faceMirror")?.addEventListener("change", (e) => { mirrorMode = e.target.checked; });
  $("faceStyle")?.addEventListener("change", (e) => {
    faceStyle = e.target.value;
    if (faceStyle === "robot") smoothing = 0.15;
    if (faceStyle === "cute") smoothing = 0.55;
    if (faceStyle === "normal") smoothing = 0.45;
    const slider = $("faceSmoothing");
    if (slider) slider.value = Math.round(smoothing * 100);
  });
  $("faceMouthSync")?.addEventListener("change", async (e) => {
    try { await setMouthSync(e.target.checked); }
    catch (error) { setStatus(`嘴型同步啟動失敗：${error.message}`); e.target.checked = false; }
  });
  document.querySelectorAll("[data-face-frame]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const full = btn.dataset.faceFrame === "full";
      framing.zoom = full ? 0.55 : 1;
      framing.y = full ? -12 : 0;
      $("faceZoom").value = Math.round(framing.zoom * 100);
      $("faceOffsetY").value = framing.y;
      applyFraming(); broadcastPose();
    });
  });
  document.querySelectorAll("[data-face-demo]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      demoStyle = btn.dataset.faceDemo;
      await loadLibs();
      if (!renderer) initScene();
      buildDemoAvatar();
      modelBuffer = null; skinBuffer = null;
      setStatus("已切換示範頭像風格。");
      broadcastModel();
    });
  });
  const resetPose = () => {
    for (const key of Object.keys(targetPose)) targetPose[key] = 0;
    for (const key of Object.keys(pose)) pose[key] = 0;
    for (const key of Object.keys(oneEuro)) delete oneEuro[key];
  };
  $("faceResetPoseBtn")?.addEventListener("click", resetPose);
  $("faceResetParamsBtn")?.addEventListener("click", () => {
    framing = { zoom: 1, y: 0, x: 0 };
    sensitivity = 1; smoothing = 0.45; bgColor = "#191423";
    $("faceZoom").value = 100; $("faceOffsetY").value = 0; $("faceOffsetX").value = 0;
    $("faceSensitivity").value = 100; $("faceSmoothing").value = 45;
    $("faceBg").value = bgColor;
    if (scene) { scene.background = new THREE.Color(bgColor); renderer.setClearAlpha(1); }
    applyFraming(); resetPose(); broadcastPose();
    setStatus("參數已重置。");
  });
  document.querySelectorAll("[data-face-bgmode]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      await loadLibs();
      if (!renderer) { initScene(); buildDemoAvatar(); }
      if (btn.dataset.faceBgmode === "transparent") {
        scene.background = null;
        renderer.setClearAlpha(0);
        setStatus("透明背景：OBS 視窗擷取不支援透明通道，建議搭配綠幕色度鍵；透明適用於瀏覽器合成。");
      } else {
        const canvas = document.createElement("canvas");
        canvas.width = 16; canvas.height = 256;
        const ctx = canvas.getContext("2d");
        const grad = ctx.createLinearGradient(0, 0, 0, 256);
        grad.addColorStop(0, "#2b2350"); grad.addColorStop(1, "#0d0a1f");
        ctx.fillStyle = grad; ctx.fillRect(0, 0, 16, 256);
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        scene.background = tex;
        renderer.setClearAlpha(1);
      }
    });
  });
  const bgInput = $("faceBgImageFile");
  $("faceBgImageBtn")?.addEventListener("click", () => bgInput.click());
  bgInput?.addEventListener("change", async () => {
    const file = bgInput.files?.[0];
    if (!file) return;
    await loadLibs();
    if (!renderer) { initScene(); buildDemoAvatar(); }
    const bitmap = await createImageBitmap(file, { imageOrientation: "flipY" });
    const tex = new THREE.Texture(bitmap);
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    scene.background = tex;
    renderer.setClearAlpha(1);
    setStatus(`已套用背景圖片「${file.name}」。`);
    bgInput.value = "";
  });
  $("faceNameTagColor")?.addEventListener("input", (e) => {
    nameTagColor = e.target.value; refreshNameTag(); broadcastCapeAndTag();
  });
  $("faceNameTagBold")?.addEventListener("change", (e) => {
    nameTagBold = e.target.checked; refreshNameTag(); broadcastCapeAndTag();
  });
  let recorder = null, recordChunks = [];
  $("faceRecordBtn")?.addEventListener("click", async () => {
    if (recorder) { recorder.stop(); return; }
    await loadLibs();
    if (!renderer) { initScene(); buildDemoAvatar(); }
    const canvasStream = $("faceCanvas").captureStream(30);
    recorder = new MediaRecorder(canvasStream, { mimeType: "video/webm" });
    recordChunks = [];
    recorder.ondataavailable = (e) => recordChunks.push(e.data);
    recorder.onstop = () => {
      const blob = new Blob(recordChunks, { type: "video/webm" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "solov-face-recording.webm";
      a.click();
      recorder = null;
      $("faceRecordBtn").textContent = "開始錄影";
      setStatus("錄影已下載（WebM）。");
    };
    recorder.start();
    $("faceRecordBtn").textContent = "停止錄影並下載";
    setStatus("錄影中…");
  });
  document.addEventListener("keydown", (e) => {
    if ($("panelFace")?.hidden) return;
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || "")) return;
    if (e.code === "Space") { e.preventDefault(); $("faceCamBtn")?.click(); }
    if (e.key === "r" || e.key === "R") resetPose();
  });
}
