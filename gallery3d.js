/**
 * ASVA 活泉 · 《嘘｜她声与共振》
 * First-Person 3D Neo-Oriental Virtual Art Gallery Engine (Three.js WebGL)
 * - 4 interconnected thematic 3D gallery rooms + Entrance Atrium + Courtyard Pond
 * - All 22 real artworks with true aspect-ratio 3D frames, wall placards & overhead light halos
 * - Floor click-to-walk water-ripple reticle, 360° drag-look, WASD/Arrows, Mobile AR Gyroscope, Auto-Tour
 * - Real-time Day Rice-Paper <-> Soft Twilight 3D lighting & atmosphere transition
 */

class AsvaGallery3D {
  constructor(container, data, callbacks = {}) {
    this.container = container;
    this.data = data;
    this.cb = callbacks;

    this.theme = "day"; // "day" | "twilight"
    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    // Camera / First-Person State
    this.eyeHeight = 1.68;
    this.pos = new THREE.Vector3(0, this.eyeHeight, 10.2);
    this.targetPos = this.pos.clone();
    this.yaw = 0; // 0 looks toward -Z
    this.pitch = 0;
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.isGliding = false;
    this.walkBobPhase = 0;

    // Input State
    this.keys = {};
    this.dpad = { forward: false, back: false, left: false, right: false };
    this.isDragging = false;
    this.dragMoved = false;
    this.lastX = 0;
    this.lastY = 0;
    this.gyroEnabled = false;
    this.gyroBaseAlpha = null;

    // Scene Collections
    this.artworkMeshes = [];
    this.artworkSpots = []; // { work, index, viewPos, viewYaw, mesh }
    this.floorMesh = null;
    this.reticleGroup = null;
    this.silkCurtains = [];
    this.floatingMotes = null;
    this.waveSculpture = null;
    this.wallMaterials = [];
    this.trimMaterials = [];
    this.floorMaterial = null;
    this.ceilingMaterial = null;
    this.pondMaterial = null;
    this.skyBackdropMat = null;
    this.lanternMats = [];
    this.spotlightHalos = [];
    this.ambientLight = null;
    this.hemiLight = null;
    this.sunLight = null;
    this.roomLights = [];
    this.finalePlaqueMesh = null;

    // Active / Nearby State
    this.activeWorkIndex = -1;
    this.nearbyWorkIndex = -1;
    this.currentRoomId = 0;
    this.autoTour = false;
    this.autoTourIdx = 0;
    this.autoTourTimer = 0;

    this._initRenderer();
    this._initScene();
    this._buildArchitecture();
    this._buildCourtyard();
    this._buildArtworks();
    this._buildFinaleSculpture();
    this._buildFloorReticle();
    this._buildAmbientParticles();
    this._bindEvents();
    this.setTheme("day");
    this._animate();
  }

  _initRenderer() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.container.appendChild(this.renderer.domElement);

    const aspect = this.container.clientWidth / this.container.clientHeight;
    this.camera = new THREE.PerspectiveCamera(
      aspect < 0.85 ? 72 : 58,
      aspect,
      0.1,
      140
    );
    this.camera.position.copy(this.pos);
    this.camera.rotation.order = "YXZ";
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xf3ece1);
    this.scene.fog = new THREE.FogExp2(0xf3ece1, 0.014);

    this.ambientLight = new THREE.AmbientLight(0xfff7ec, 0.95);
    this.scene.add(this.ambientLight);

    this.hemiLight = new THREE.HemisphereLight(0xfff6ea, 0xd8c8b6, 0.65);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xffe9d2, 0.72);
    this.sunLight.position.set(-14, 18, 12);
    this.scene.add(this.sunLight);

    // Warm gallery ceiling lights per room
    const roomZs = [7, -8, -30, -53, -74];
    roomZs.forEach((z) => {
      const pt = new THREE.PointLight(0xffe4c4, 1.1, 26, 1.4);
      pt.position.set(0, 4.1, z);
      this.scene.add(pt);
      this.roomLights.push(pt);
    });
  }

  // Generate subtle procedural rice-paper plaster texture
  _makePaperTexture(baseHex = "#f5efe6", noiseAlpha = 0.035) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2400; i++) {
      const x = Math.random() * 256;
      const y = Math.random() * 256;
      const w = 1 + Math.random() * 4;
      ctx.fillStyle = `rgba(130, 108, 88, ${Math.random() * noiseAlpha})`;
      ctx.fillRect(x, y, w, 1);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 2);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Generate high-res crisp canvas wall typography panel
  _makeWallTextTexture(lines, opts = {}) {
    const c = document.createElement("canvas");
    c.width = opts.width || 1024;
    c.height = opts.height || 512;
    const ctx = c.getContext("2d");

    ctx.clearRect(0, 0, c.width, c.height);
    if (opts.bg) {
      ctx.fillStyle = opts.bg;
      ctx.fillRect(0, 0, c.width, c.height);
    }

    if (opts.border) {
      ctx.strokeStyle = opts.border;
      ctx.lineWidth = 3;
      ctx.strokeRect(20, 20, c.width - 40, c.height - 40);
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    lines.forEach((l) => {
      ctx.fillStyle = l.color || "#3a2e2a";
      ctx.font = l.font || '400 44px "Songti SC", "STSong", "Noto Serif SC", serif';
      ctx.fillText(l.text, c.width / 2, l.y);
    });

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  // Generate soft radial overhead light halo for gallery wall above each painting
  _makeLightHaloTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    const g = ctx.createRadialGradient(128, 30, 8, 128, 110, 125);
    g.addColorStop(0, "rgba(255, 232, 198, 0.55)");
    g.addColorStop(0.5, "rgba(255, 224, 185, 0.18)");
    g.addColorStop(1, "rgba(255, 224, 185, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Generate warm natural light-oak wood plank floor texture (inspired by reference gallery photos)
  _makeWoodFloorTexture() {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 512;
    const ctx = c.getContext("2d");

    ctx.fillStyle = "#d8ba8f";
    ctx.fillRect(0, 0, 512, 512);

    const plankCount = 8;
    const plankW = 512 / plankCount;
    const tones = ["#d9bc92", "#d2b285", "#ddc29a", "#cfa97b", "#d6b78c", "#dcc098", "#d0ae80", "#d8ba90"];

    for (let i = 0; i < plankCount; i++) {
      const x = i * plankW;
      ctx.fillStyle = tones[i % tones.length];
      ctx.fillRect(x, 0, plankW, 512);

      // Subtle longitudinal oak wood grain streaks
      for (let g = 0; g < 36; g++) {
        const gx = x + Math.random() * plankW;
        const alpha = 0.03 + Math.random() * 0.05;
        ctx.fillStyle = Math.random() > 0.45 ? `rgba(128, 92, 52, ${alpha})` : `rgba(255, 244, 224, ${alpha})`;
        ctx.fillRect(gx, 0, 1 + Math.random() * 2, 512);
      }

      // Subtle horizontal plank end-joint staggered per column
      const jointY = ((i * 173) % 440) + 36;
      ctx.fillStyle = "rgba(110, 78, 44, 0.22)";
      ctx.fillRect(x, jointY, plankW, 1.5);

      // Vertical plank seam
      ctx.fillStyle = "rgba(116, 84, 48, 0.26)";
      ctx.fillRect(x, 0, 1.5, 512);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 32);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  // Generate warm woven jute/sisal area rug texture
  _makeSisalRugTexture() {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#b58e62";
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 4) {
      for (let x = 0; x < 256; x += 6) {
        const alt = ((x / 6 + y / 4) % 2 === 0);
        ctx.fillStyle = alt ? "rgba(148, 108, 66, 0.42)" : "rgba(218, 184, 138, 0.32)";
        ctx.fillRect(x, y, 5, 3);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(6, 8);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  _buildArchitecture() {
    const H = 4.8;
    const W = 12; // x: -6 to +6
    const zStart = 12;
    const zEnd = -84;
    const totalLen = zStart - zEnd; // 96m
    const centerZ = (zStart + zEnd) / 2;

    const paperTex = this._makePaperTexture("#f5efe6", 0.04);
    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xf6f0e7,
      map: paperTex,
      roughness: 0.92,
      metalness: 0.02
    });
    this.wallMaterials.push(wallMat);

    const trimMat = new THREE.MeshStandardMaterial({
      color: 0xc2a882,
      roughness: 0.5,
      metalness: 0.25
    });
    this.trimMaterials.push(trimMat);

    // Warm Natural Light-Oak Wood Plank Floor
    const floorTex = this._makeWoodFloorTexture();
    this.floorMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: floorTex,
      roughness: 0.44,
      metalness: 0.04
    });

    const floorGeo = new THREE.PlaneGeometry(W, totalLen);
    this.floorMesh = new THREE.Mesh(floorGeo, this.floorMaterial);
    this.floorMesh.rotation.x = -Math.PI / 2;
    this.floorMesh.position.set(0, 0, centerZ);
    this.floorMesh.name = "walkable-floor";
    this.scene.add(this.floorMesh);

    // Ceiling with recessed skylight strips
    this.ceilingMaterial = new THREE.MeshStandardMaterial({
      color: 0xf7f2ea,
      roughness: 0.95
    });
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, totalLen), this.ceilingMaterial);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(0, H, centerZ);
    this.scene.add(ceil);

    // Linear skylight luminous beams running down ceiling
    const skylightMat = new THREE.MeshBasicMaterial({ color: 0xfff8ee, transparent: true, opacity: 0.85 });
    this.lanternMats.push(skylightMat);
    [-2.4, 2.4].forEach((sx) => {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.45, totalLen - 6), skylightMat);
      strip.rotation.x = Math.PI / 2;
      strip.position.set(sx, H - 0.02, centerZ);
      this.scene.add(strip);
    });

    // Right solid wall (x = +6)
    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(totalLen, H), wallMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(W / 2, H / 2, centerZ);
    this.scene.add(rightWall);

    // Baseboard trim right
    const rightBase = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, totalLen), trimMat);
    rightBase.position.set(W / 2 - 0.03, 0.07, centerZ);
    this.scene.add(rightBase);

    // Left wall (x = -6): Alternating solid gallery wall segments & panoramic courtyard windows!
    // Solid bays where left-side artworks hang, open glass bays in Atrium & between acts
    const leftSolidSegments = [
      { z1: -1.5, z2: -16.5 },
      { z1: -20.5, z2: -40.5 },
      { z1: -44.0, z2: -62.5 },
      { z1: -66.5, z2: -84.0 }
    ];
    leftSolidSegments.forEach((seg) => {
      const len = seg.z1 - seg.z2;
      const cz = (seg.z1 + seg.z2) / 2;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, H), wallMat);
      m.rotation.y = Math.PI / 2;
      m.position.set(-W / 2, H / 2, cz);
      this.scene.add(m);

      const base = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, len), trimMat);
      base.position.set(-W / 2 + 0.03, 0.07, cz);
      this.scene.add(base);
    });

    // Window mullions on open courtyard glass sections
    const glassBays = [
      { z1: 12.0, z2: -1.5 },
      { z1: -16.5, z2: -20.5 },
      { z1: -40.5, z2: -44.0 },
      { z1: -62.5, z2: -66.5 }
    ];
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.14,
      roughness: 0.1,
      metalness: 0.1
    });
    glassBays.forEach((bay) => {
      const len = bay.z1 - bay.z2;
      const cz = (bay.z1 + bay.z2) / 2;
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(len, H - 0.3), glassMat);
      pane.rotation.y = Math.PI / 2;
      pane.position.set(-W / 2, H / 2, cz);
      this.scene.add(pane);

      // Slender Oriental wood/bronze vertical mullions
      const count = Math.max(2, Math.round(len / 2.2));
      for (let i = 0; i <= count; i++) {
        const mz = bay.z1 - (len / count) * i;
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.08, H, 0.07), trimMat);
        mullion.position.set(-W / 2, H / 2, mz);
        this.scene.add(mullion);
      }
      // Horizontal lattice transom
      const transom = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, len), trimMat);
      transom.position.set(-W / 2, H - 0.85, cz);
      this.scene.add(transom);

      // Hanging flowing sheer silk curtain near window edge (轻纱帷幔)
      this._addSilkCurtain(-W / 2 + 0.38, bay.z1 - 0.55);
    });

    // Back Entrance Wall (z = +12) & Far Finale Wall (z = -84)
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), wallMat);
    backWall.rotation.y = Math.PI;
    backWall.position.set(0, H / 2, zStart);
    this.scene.add(backWall);

    const endWall = new THREE.Mesh(new THREE.PlaneGeometry(W, H), wallMat);
    endWall.position.set(0, H / 2, zEnd);
    this.scene.add(endWall);

    // ===== Entrance Feature Partition Wall at z = +2.5 =====
    const introWall = new THREE.Mesh(new THREE.BoxGeometry(4.4, H - 0.4, 0.35), wallMat);
    introWall.position.set(0, (H - 0.4) / 2, 2.5);
    this.scene.add(introWall);

    const introTex = this._makeWallTextTexture([
      { text: "ASVA 活泉 · 用艺术点亮爱与美的生命", y: 108, font: '400 24px "Songti SC", serif', color: "#b33d2e" },
      { text: "嘘｜她声与共振", y: 208, font: '400 72px "Songti SC", serif', color: "#2c2421" },
      { text: "小调，亦是发声", y: 294, font: '400 32px "Songti SC", serif', color: "#7a6a60" },
      { text: "一声轻“嘘”，不是沉默，是邀你放轻脚步，安静倾听", y: 368, font: '400 24px "Songti SC", serif', color: "#8c7a6b" },
      { text: "愿你在这些画面里，遇见他人，也照见自己", y: 422, font: '400 22px "Songti SC", serif', color: "#b89867" }
    ]);
    const introSign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.1, 2.05),
      new THREE.MeshBasicMaterial({ map: introTex, transparent: true })
    );
    introSign.position.set(0, 2.35, 2.69);
    this.scene.add(introSign);

    // ===== Inter-Room Oriental Moon-Gate Portal Dividers =====
    const portals = [
      { z: -18, roman: "第二幕", title: "裂隙与低语", en: "ACT II · FISSURES & WHISPERS" },
      { z: -42, roman: "第三幕", title: "镜面与边界", en: "ACT III · MIRRORS & BOUNDARIES" },
      { z: -64, roman: "第四幕", title: "成为海与光", en: "ACT IV · BECOMING SEA & LIGHT" }
    ];

    portals.forEach((p) => {
      // Left & Right architectural piers leaving a generous 4.8m center opening
      const pierW = (W - 4.8) / 2; // 3.6m each
      [-1, 1].forEach((side) => {
        const pier = new THREE.Mesh(new THREE.BoxGeometry(pierW, H, 0.42), wallMat);
        pier.position.set(side * (W / 2 - pierW / 2), H / 2, p.z);
        this.scene.add(pier);
      });
      // Top header beam above doorway
      const header = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.15, 0.42), wallMat);
      header.position.set(0, H - 1.15 / 2, p.z);
      this.scene.add(header);

      // Subtle champagne-gold portal arch trim
      const archRing = new THREE.Mesh(
        new THREE.TorusGeometry(2.38, 0.045, 12, 48, Math.PI),
        trimMat
      );
      archRing.position.set(0, 1.35, p.z + 0.22);
      this.scene.add(archRing);

      // Bilingual Curatorial Typography right on the portal header!
      const pTex = this._makeWallTextTexture([
        { text: `${p.roman} · ${p.title}`, y: 185, font: '400 54px "Songti SC", serif', color: "#2c2421" },
        { text: p.en, y: 295, font: '400 22px Georgia, serif', color: "#b33d2e" }
      ], { width: 1024, height: 380 });
      const pSign = new THREE.Mesh(
        new THREE.PlaneGeometry(4.2, 1.05),
        new THREE.MeshBasicMaterial({ map: pTex, transparent: true })
      );
      pSign.position.set(0, H - 0.56, p.z + 0.23);
      this.scene.add(pSign);

      // Flowing sheer silk curtains framing each portal
      this._addSilkCurtain(-2.25, p.z + 0.3);
      this._addSilkCurtain(2.25, p.z + 0.3);

      // Warm hanging Oriental lantern accent beside portal (glows softly in twilight)
      this._addLantern(-3.2, 3.35, p.z + 0.45);
      this._addLantern(3.2, 3.35, p.z + 0.45);
    });

    // Curated Sparse Sculptural Gallery Furniture (inspired by reference photos)
    this._buildCuratedFurniture();

    // Finale Wall Community Plaque at z = -83.85
    const finTex = this._makeWallTextTexture([
      { text: "ASVA 活泉 · 微信艺术社群", y: 120, font: '400 48px "Songti SC", serif', color: "#b33d2e" },
      { text: "愿你在每一件作品前，听见只属于自己的共振", y: 225, font: '400 28px "Songti SC", serif', color: "#2c2421" },
      { text: "点击此处 · 领取专属共振电子藏票 & 加入艺术雅集", y: 325, font: '400 24px "Songti SC", serif', color: "#8c7252" }
    ], { width: 1024, height: 420, bg: "#fbf7f0", border: "#cbb189" });

    this.finalePlaqueMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(5.2, 2.15),
      new THREE.MeshBasicMaterial({ map: finTex })
    );
    this.finalePlaqueMesh.position.set(0, 2.15, -83.85);
    this.finalePlaqueMesh.userData = { isFinaleCommunity: true };
    this.scene.add(this.finalePlaqueMesh);
  }

  _buildCuratedFurniture() {
    const sisalTex = this._makeSisalRugTexture();
    const rugMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: sisalTex,
      roughness: 0.95,
      metalness: 0.0
    });
    const blackWoodMat = new THREE.MeshStandardMaterial({
      color: 0x1b1918,
      roughness: 0.52,
      metalness: 0.08
    });
    const rawTimberMat = new THREE.MeshStandardMaterial({
      color: 0x8f5b34,
      roughness: 0.72,
      metalness: 0.04
    });
    const glassTopMat = new THREE.MeshPhysicalMaterial({
      color: 0xeff4f0,
      transparent: true,
      opacity: 0.42,
      roughness: 0.08,
      metalness: 0.05
    });
    const ceramicMat = new THREE.MeshStandardMaterial({
      color: 0xece4d8,
      roughness: 0.65
    });

    const addRug = (x, z, w, d) => {
      const rug = new THREE.Mesh(new THREE.BoxGeometry(w, 0.018, d), rugMat);
      rug.position.set(x, 0.009, z);
      this.scene.add(rug);
    };

    // Helper: Architectural Matte Black Timber Bench-Sofa (reference left)
    const addBlackArchSofa = (x, z, rotY = 0) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      // Seat deck
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.14, 2.25), blackWoodMat);
      seat.position.set(0, 0.42, 0);
      g.add(seat);
      // Low architectural backrest
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.46, 2.25), blackWoodMat);
      back.position.set(-0.32, 0.62, 0);
      g.add(back);
      // Chunky architectural end panels / armrests
      [-1.06, 1.06].forEach((ez) => {
        const end = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.78, 0.14), blackWoodMat);
        end.position.set(0, 0.39, ez);
        g.add(end);
      });
      // Center support legs
      [-0.36, 0.36].forEach((cz) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.36, 0.08), blackWoodMat);
        leg.position.set(0.28, 0.18, cz);
        g.add(leg);
      });
      this.scene.add(g);
    };

    // Helper: Sculptural Black Slatted Lounge Chair (reference right)
    const addSlattedLoungeChair = (x, z, rotY = 0) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = rotY;
      // Reclined slatted seat + tall angled backrest
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.045, 0.72), blackWoodMat);
      seat.position.set(0, 0.36, 0);
      seat.rotation.z = 0.16;
      g.add(seat);

      // Tall reclined slatted backrest (6 vertical slats)
      const backGroup = new THREE.Group();
      backGroup.position.set(0.28, 0.36, 0);
      backGroup.rotation.z = -0.34;
      for (let i = 0; i < 6; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.88, 0.045), blackWoodMat);
        slat.position.set(0, 0.44, -0.3 + i * 0.12);
        backGroup.add(slat);
      }
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.05, 0.72), blackWoodMat);
      topRail.position.set(0, 0.86, 0);
      backGroup.add(topRail);
      g.add(backGroup);

      // Swept rear & front timber legs + slim armrests
      [-0.34, 0.34].forEach((lz) => {
        const frontLeg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.48, 0.045), blackWoodMat);
        frontLeg.position.set(-0.28, 0.24, lz);
        g.add(frontLeg);
        const rearLeg = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.76, 0.045), blackWoodMat);
        rearLeg.position.set(0.46, 0.22, lz);
        rearLeg.rotation.z = 0.72;
        g.add(rearLeg);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.035, 0.045), blackWoodMat);
        arm.position.set(0.05, 0.52, lz);
        g.add(arm);
      });
      this.scene.add(g);
    };

    // Helper: Raw-Timber & Thick Glass Low Coffee Table (reference center)
    const addTimberGlassTable = (x, z) => {
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      // Two sculptural raw timber block supports
      [-0.52, 0.48].forEach((tz, i) => {
        const block = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.36, 0.46), rawTimberMat);
        block.position.set(i === 0 ? -0.04 : 0.04, 0.18, tz);
        block.rotation.y = i === 0 ? 0.08 : -0.06;
        g.add(block);
      });
      // Thick beveled glass slab top
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.03, 1.72), glassTopMat);
      top.position.set(0, 0.375, 0);
      g.add(top);
      // Minimal ceramic tea vessel accent
      const vessel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.09, 0.14, 16), ceramicMat);
      vessel.position.set(0.04, 0.46, -0.15);
      g.add(vessel);
      this.scene.add(g);
    };

    // 1. Room 1 (z = -8): Quiet restrained viewing bench + woven rug
    addRug(0, -8.0, 2.8, 3.2);
    const r1Bench = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.07, 2.1), blackWoodMat);
    r1Bench.position.set(0, 0.43, -8.0);
    this.scene.add(r1Bench);
    [-0.86, 0.86].forEach((lz) => {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.42, 0.1), blackWoodMat);
      leg.position.set(0, 0.21, -8.0 + lz);
      this.scene.add(leg);
    });

    // 2. Room 2 (z = -30): Signature Collector Salon Island (directly inspired by reference photos!)
    addRug(0, -30.0, 4.3, 4.6);
    addBlackArchSofa(-1.38, -30.0, 0);
    addTimberGlassTable(0.02, -30.0);
    addSlattedLoungeChair(1.42, -30.0, 0);
    // Small sculptural black wood pedestal accent at rug corner
    const totem = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.68, 0.22), blackWoodMat);
    totem.position.set(1.15, 0.34, -31.5);
    this.scene.add(totem);

    // 3. Room 3 (z = -53): Restrained lone slatted lounge chair + ceramic pedestal on woven rug
    addRug(0, -53.0, 2.8, 2.8);
    addSlattedLoungeChair(0.25, -53.0, -0.35);
    const sideBlock = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.32), rawTimberMat);
    sideBlock.position.set(-0.75, 0.23, -53.4);
    this.scene.add(sideBlock);
    const vase = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.085, 0.22, 16), ceramicMat);
    vase.position.set(-0.75, 0.57, -53.4);
    this.scene.add(vase);
  }

  _addSilkCurtain(x, z) {
    const geo = new THREE.PlaneGeometry(0.85, 4.4, 6, 16);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xfffcf7,
      transparent: true,
      opacity: 0.32,
      roughness: 0.9,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 2.35, z);
    mesh.userData = {
      basePos: geo.attributes.position.array.slice(),
      phase: Math.random() * Math.PI * 2
    };
    this.scene.add(mesh);
    this.silkCurtains.push(mesh);
  }

  _addLantern(x, y, z) {
    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 1.4, 6),
      new THREE.MeshBasicMaterial({ color: 0x8b7355 })
    );
    cord.position.set(x, y + 0.7, z);
    this.scene.add(cord);

    const bodyMat = new THREE.MeshBasicMaterial({ color: 0xffe4c4, transparent: true, opacity: 0.88 });
    this.lanternMats.push(bodyMat);
    const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.34, 16), bodyMat);
    lantern.position.set(x, y, z);
    this.scene.add(lantern);
  }

  // Build serene Oriental Courtyard Pond + Pink Magnolia Trees outside the left windows!
  _buildCourtyard() {
    // Pond water surface outside x < -6
    this.pondMaterial = new THREE.MeshStandardMaterial({
      color: 0xb9cbd0,
      roughness: 0.12,
      metalness: 0.35
    });
    const pond = new THREE.Mesh(new THREE.PlaneGeometry(14, 100), this.pondMaterial);
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(-13.2, -0.05, -36);
    this.scene.add(pond);

    // Distant courtyard garden enclosure wall
    const gardenWallMat = new THREE.MeshStandardMaterial({ color: 0xede6dc, roughness: 0.95 });
    this.wallMaterials.push(gardenWallMat);
    const gardenWall = new THREE.Mesh(new THREE.PlaneGeometry(100, 6), gardenWallMat);
    gardenWall.rotation.y = Math.PI / 2;
    gardenWall.position.set(-18, 2.8, -36);
    this.scene.add(gardenWall);

    // Stylized poetic Magnolia Blossom Trees & Slender Bamboo Silhouettes
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6f594c, roughness: 0.9 });
    const blossomMat = new THREE.MeshStandardMaterial({
      color: 0xf4c8ce,
      roughness: 0.85,
      emissive: 0x4a242c,
      emissiveIntensity: 0.12
    });
    const bambooMat = new THREE.MeshStandardMaterial({ color: 0x7b937a, roughness: 0.8 });

    const treeZs = [7.5, 2.0, -18.5, -42.2, -64.5];
    treeZs.forEach((tz, i) => {
      const tx = -9.5 - (i % 2) * 1.8;
      // Trunk
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 3.2, 8), trunkMat);
      trunk.position.set(tx, 1.5, tz);
      trunk.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.1;
      this.scene.add(trunk);

      // Soft blossom clusters
      [
        [0, 3.1, 0, 1.15],
        [0.75, 2.75, 0.4, 0.85],
        [-0.7, 2.9, -0.35, 0.9],
        [0.2, 3.6, -0.4, 0.78]
      ].forEach(([dx, dy, dz, r]) => {
        const cloud = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), blossomMat);
        cloud.position.set(tx + dx, dy, tz + dz);
        cloud.scale.set(1.15, 0.72, 1.05);
        this.scene.add(cloud);
      });

      // Slender bamboo stalks beside the pond
      for (let b = 0; b < 4; b++) {
        const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 4.6, 6), bambooMat);
        stalk.position.set(tx - 2.2 + b * 0.42, 2.2, tz + 1.4 - b * 0.35);
        stalk.rotation.z = (b - 1.5) * 0.03;
        this.scene.add(stalk);
      }
    });
  }

  // Place all 22 real artworks on the 4 thematic room walls with exact aspect ratio & museum placards
  _buildArtworks() {
    const loader = new THREE.TextureLoader();
    const haloTex = this._makeLightHaloTexture();

    // Curated spatial coordinates for all 22 artworks across 4 rooms
    // side: "right" (x = +5.92, faces -X) | "left" (x = -5.92, faces +X)
    const layoutByAct = {
      1: [
        { side: "right", z: -2.5 },
        { side: "right", z: -8.0 },
        { side: "right", z: -13.5 },
        { side: "left", z: -5.2 },
        { side: "left", z: -12.2 }
      ],
      2: [
        { side: "right", z: -22.0 },
        { side: "right", z: -27.5 },
        { side: "right", z: -33.0 },
        { side: "right", z: -38.5 },
        { side: "left", z: -24.0 },
        { side: "left", z: -30.5 },
        { side: "left", z: -37.0 }
      ],
      3: [
        { side: "right", z: -46.5 },
        { side: "right", z: -53.0 },
        { side: "right", z: -59.5 },
        { side: "left", z: -46.5 },
        { side: "left", z: -53.0 },
        { side: "left", z: -59.5 }
      ],
      4: [
        { side: "right", z: -69.5 },
        { side: "right", z: -76.5 },
        { side: "left", z: -69.5 },
        { side: "left", z: -76.5 }
      ]
    };

    const actCounters = { 1: 0, 2: 0, 3: 0, 4: 0 };
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xc9af84,
      roughness: 0.4,
      metalness: 0.35
    });
    const backingMat = new THREE.MeshStandardMaterial({ color: 0xfaf6ef, roughness: 0.9 });

    this.data.artworks.forEach((work, globalIdx) => {
      const slotIdx = actCounters[work.act]++;
      const slot = (layoutByAct[work.act] || [])[slotIdx] || { side: "right", z: -10 - globalIdx * 3 };
      const isRight = slot.side === "right";
      const wallX = isRight ? 5.93 : -5.93;
      const rotY = isRight ? -Math.PI / 2 : Math.PI / 2;

      const group = new THREE.Group();
      group.position.set(wallX, 2.02, slot.z);
      group.rotation.y = rotY;
      this.scene.add(group);

      // Overhead soft gallery light halo on wall
      const haloMat = new THREE.MeshBasicMaterial({
        map: haloTex,
        transparent: true,
        opacity: 0.55,
        depthWrite: false
      });
      this.spotlightHalos.push(haloMat);
      const halo = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.0), haloMat);
      halo.position.set(0, 0.55, 0.01);
      group.add(halo);

      // Default canvas placeholder before image dimensions resolve
      const defaultW = 1.85;
      const defaultH = 1.65;

      const frameOuter = new THREE.Mesh(new THREE.BoxGeometry(defaultW + 0.16, defaultH + 0.16, 0.06), frameMat);
      frameOuter.position.z = 0.03;
      group.add(frameOuter);

      const matBoard = new THREE.Mesh(new THREE.BoxGeometry(defaultW + 0.06, defaultH + 0.06, 0.07), backingMat);
      matBoard.position.z = 0.035;
      group.add(matBoard);

      const artMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.02 });
      const artMesh = new THREE.Mesh(new THREE.PlaneGeometry(defaultW, defaultH), artMat);
      artMesh.position.z = 0.075;
      artMesh.userData = { workIndex: globalIdx, workId: work.id };
      group.add(artMesh);
      this.artworkMeshes.push(artMesh);

      // Museum Wall Placard right beside the painting (每幅画旁边的实体墙面展签!)
      const placardTex = this._makeWallTextTexture([
        { text: `NO. ${work.id}  ·  ${work.medium === "AI" ? "AI 共创" : work.medium}`, y: 68, font: '400 22px sans-serif', color: "#9b8e84" },
        { text: `《${work.title}》`, y: 145, font: '400 42px "Songti SC", serif', color: "#2c2421" },
        { text: `${work.artist}${work.size ? "  ·  " + work.size : ""}`, y: 215, font: '400 26px "Songti SC", serif', color: "#b33d2e" },
        { text: "点击画作 · 展开完整介绍与语音说明", y: 288, font: '400 20px sans-serif', color: "#8c7b6e" }
      ], { width: 512, height: 340, bg: "#fcf9f3", border: "#d8c7af" });

      const placardMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(0.76, 0.5),
        new THREE.MeshBasicMaterial({ map: placardTex })
      );
      placardMesh.position.set(defaultW / 2 + 0.54, -0.35, 0.02);
      placardMesh.userData = { workIndex: globalIdx, workId: work.id };
      group.add(placardMesh);
      this.artworkMeshes.push(placardMesh);

      // Load real artwork image & resize frame to true aspect ratio!
      loader.load(work.image, (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        artMat.map = tex;
        artMat.needsUpdate = true;

        const img = tex.image;
        if (img && img.width && img.height) {
          const aspect = img.width / img.height;
          let targetH = 1.75;
          let targetW = targetH * aspect;
          if (targetW > 2.65) {
            targetW = 2.65;
            targetH = targetW / aspect;
          }
          artMesh.geometry.dispose();
          artMesh.geometry = new THREE.PlaneGeometry(targetW, targetH);

          frameOuter.geometry.dispose();
          frameOuter.geometry = new THREE.BoxGeometry(targetW + 0.16, targetH + 0.16, 0.06);

          matBoard.geometry.dispose();
          matBoard.geometry = new THREE.BoxGeometry(targetW + 0.06, targetH + 0.06, 0.07);

          placardMesh.position.x = targetW / 2 + 0.54;
        }
      });

      // Compute ideal standing viewpoint in front of this painting
      const viewDist = 3.05;
      const viewX = isRight ? wallX - viewDist : wallX + viewDist;
      const viewYaw = isRight ? -Math.PI / 2 : Math.PI / 2;

      this.artworkSpots.push({
        work,
        index: globalIdx,
        viewPos: new THREE.Vector3(viewX, this.eyeHeight, slot.z),
        viewYaw,
        wallPos: new THREE.Vector3(wallX, 2.02, slot.z)
      });
    });
  }

  // Floating 3D Golden Silk Acoustic Wave Sculpture in Room 4 (第四幕中央声波共振装置)
  _buildFinaleSculpture() {
    const group = new THREE.Group();
    group.position.set(0, 1.9, -73);

    const ribbonMat = new THREE.MeshStandardMaterial({
      color: 0xdcb882,
      emissive: 0x8e5d3a,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.6,
      transparent: true,
      opacity: 0.86
    });

    for (let r = 0; r < 3; r++) {
      const pts = [];
      for (let i = 0; i <= 48; i++) {
        const t = (i / 48) * Math.PI * 2;
        const radius = 1.05 + r * 0.24 + Math.sin(t * 3 + r) * 0.16;
        pts.push(new THREE.Vector3(
          Math.cos(t) * radius,
          Math.sin(t * 2 + r * 1.1) * 0.32,
          Math.sin(t) * radius
        ));
      }
      const curve = new THREE.CatmullRomCurve3(pts, true);
      const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.022, 8, true), ribbonMat);
      group.add(tube);
    }

    // Minimalist round plinth underneath
    const plinth = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.25, 0.18, 32),
      new THREE.MeshStandardMaterial({ color: 0xeae2d6, roughness: 0.6 })
    );
    plinth.position.y = -1.81;
    group.add(plinth);

    this.scene.add(group);
    this.waveSculpture = group;
  }

  // Concentric Water-Ripple Floor Reticle (地面水波点击漫步光环)
  _buildFloorReticle() {
    this.reticleGroup = new THREE.Group();
    const ringMat1 = new THREE.MeshBasicMaterial({
      color: 0xb33d2e,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide
    });
    const ringMat2 = new THREE.MeshBasicMaterial({
      color: 0xc8a46e,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide
    });

    const inner = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.21, 32), ringMat1);
    inner.rotation.x = -Math.PI / 2;
    const outer = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.32, 32), ringMat2);
    outer.rotation.x = -Math.PI / 2;

    this.reticleGroup.add(inner, outer);
    this.reticleGroup.position.set(0, 0.02, 5);
    this.reticleGroup.visible = false;
    this.scene.add(this.reticleGroup);
  }

  // Subtle floating dawn petals / twilight golden motes inside the 3D gallery
  _buildAmbientParticles() {
    const count = 180;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 11;
      positions[i * 3 + 1] = 0.5 + Math.random() * 4.0;
      positions[i * 3 + 2] = 10 - Math.random() * 92;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xe3b6ad,
      size: 0.055,
      transparent: true,
      opacity: 0.55
    });
    this.floatingMotes = new THREE.Points(geo, mat);
    this.scene.add(this.floatingMotes);
  }

  // ========== Real-Time Day Rice-Paper <-> Soft Twilight Lighting ==========
  setTheme(theme) {
    this.theme = theme === "twilight" ? "twilight" : "day";
    const isTwilight = this.theme === "twilight";

    // Atmosphere & Fog
    const bgHex = isTwilight ? 0x261f28 : 0xf3ece1;
    this.scene.background.setHex(bgHex);
    this.scene.fog.color.setHex(bgHex);
    this.scene.fog.density = isTwilight ? 0.017 : 0.012;

    // Walls (Day: warm rice-paper ivory | Twilight: romantic dusty plum-taupe, NOT cold black)
    this.wallMaterials.forEach((m) => {
      m.color.setHex(isTwilight ? 0x453a46 : 0xf6f0e7);
    });
    this.trimMaterials.forEach((m) => {
      m.color.setHex(isTwilight ? 0xd2af7c : 0xc2a882);
    });
    if (this.floorMaterial) {
      this.floorMaterial.color.setHex(isTwilight ? 0x6d5646 : 0xffffff);
      this.floorMaterial.roughness = isTwilight ? 0.36 : 0.44;
    }
    if (this.ceilingMaterial) {
      this.ceilingMaterial.color.setHex(isTwilight ? 0x332a35 : 0xf7f2ea);
    }
    if (this.pondMaterial) {
      this.pondMaterial.color.setHex(isTwilight ? 0x273244 : 0xb9cbd0);
    }

    // Lights
    this.ambientLight.color.setHex(isTwilight ? 0xdcb4a6 : 0xfff7ec);
    this.ambientLight.intensity = isTwilight ? 0.62 : 0.96;

    this.hemiLight.color.setHex(isTwilight ? 0xb48c9a : 0xfff6ea);
    this.hemiLight.groundColor.setHex(isTwilight ? 0x2a2028 : 0xd8c8b6);
    this.hemiLight.intensity = isTwilight ? 0.45 : 0.65;

    this.sunLight.color.setHex(isTwilight ? 0x99a8d4 : 0xffe9d2);
    this.sunLight.intensity = isTwilight ? 0.35 : 0.72;

    this.roomLights.forEach((pt) => {
      pt.color.setHex(isTwilight ? 0xffcfa0 : 0xffe8ce);
      pt.intensity = isTwilight ? 1.85 : 1.05;
    });

    this.spotlightHalos.forEach((m) => {
      m.opacity = isTwilight ? 0.85 : 0.45;
    });

    this.lanternMats.forEach((m) => {
      m.color.setHex(isTwilight ? 0xffc88a : 0xfff8ee);
      m.opacity = isTwilight ? 0.95 : 0.78;
    });

    if (this.floatingMotes) {
      this.floatingMotes.material.color.setHex(isTwilight ? 0xebd09d : 0xe3b6ad);
      this.floatingMotes.material.opacity = isTwilight ? 0.78 : 0.5;
    }
  }

  // ========== Navigation APIs ==========
  walkToArtwork(index) {
    const spot = this.artworkSpots[index];
    if (!spot) return;
    this.activeWorkIndex = index;
    this.targetPos.copy(spot.viewPos);
    const desktopOffset = window.innerWidth > 900 ? -0.15 : 0;
    this.targetYaw = spot.viewYaw + desktopOffset;
    this.targetPitch = 0.03;
    this.isGliding = true;
    if (this.cb.onSelectArtwork) this.cb.onSelectArtwork(index);
  }

  jumpToAct(actId) {
    const actSpawns = {
      0: { z: 9.2, yaw: 0 },
      1: { z: 0.2, yaw: 0 },
      2: { z: -19.5, yaw: 0 },
      3: { z: -43.5, yaw: 0 },
      4: { z: -65.5, yaw: 0 }
    };
    const sp = actSpawns[actId] || actSpawns[1];
    this.targetPos.set(0, this.eyeHeight, sp.z);
    this.targetYaw = sp.yaw;
    this.targetPitch = 0;
    this.isGliding = true;
  }

  setAutoTour(enabled) {
    this.autoTour = enabled;
    if (enabled) {
      this.autoTourIdx = Math.max(0, this.activeWorkIndex >= 0 ? this.activeWorkIndex : 0);
      this.autoTourTimer = 0;
      this.walkToArtwork(this.autoTourIdx);
    }
  }

  setDpad(dir, active) {
    this.dpad[dir] = active;
    if (active) {
      this.isGliding = false;
      this.autoTour = false;
      if (this.cb.onAutoTourStop) this.cb.onAutoTourStop();
    }
  }

  async toggleGyroscope() {
    if (this.gyroEnabled) {
      this.gyroEnabled = false;
      this.gyroBaseAlpha = null;
      return false;
    }
    if (typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function") {
      try {
        const perm = await DeviceOrientationEvent.requestPermission();
        if (perm !== "granted") return false;
      } catch {
        return false;
      }
    }
    this.gyroEnabled = true;
    this.gyroBaseAlpha = null;
    return true;
  }

  // ========== Input & Raycasting Events ==========
  _bindEvents() {
    const dom = this.renderer.domElement;

    window.addEventListener("resize", () => {
      if (!this.container.clientWidth) return;
      const aspect = this.container.clientWidth / this.container.clientHeight;
      this.camera.fov = aspect < 0.85 ? 72 : 58;
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(this.container.clientWidth, this.container.clientHeight);
    });

    // Pointer Drag to Look + Click Floor/Artwork
    dom.addEventListener("pointerdown", (e) => {
      this.isDragging = true;
      this.dragMoved = false;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });

    window.addEventListener("pointermove", (e) => {
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

      if (this.isDragging) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        if (Math.abs(dx) > 3 || Math.abs(dy) > 3) this.dragMoved = true;
        this.lastX = e.clientX;
        this.lastY = e.clientY;

        this.isGliding = false;
        this.targetYaw += dx * 0.0042;
        this.targetPitch = Math.max(-0.42, Math.min(0.45, this.targetPitch + dy * 0.0032));
      } else {
        // Update floor click-to-walk reticle hover
        this._updateFloorReticle();
      }
    });

    window.addEventListener("pointerup", (e) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      if (!this.dragMoved && e.target === dom) {
        this._handleSceneClick();
      }
    });

    // Mouse Wheel gentle forward/backward stroll
    dom.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.isGliding = false;
      const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const step = -Math.sign(e.deltaY) * 1.15;
      this.targetPos.addScaledVector(forward, step);
      this._clampPosition(this.targetPos);
    }, { passive: false });

    // Keyboard WASD / Arrow Keys
    window.addEventListener("keydown", (e) => {
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
      this.keys[e.code] = true;
      if (["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
        this.isGliding = false;
      }
    });
    window.addEventListener("keyup", (e) => {
      this.keys[e.code] = false;
    });

    // Mobile AR Gyroscope Orientation
    window.addEventListener("deviceorientation", (e) => {
      if (!this.gyroEnabled || e.alpha == null) return;
      if (this.gyroBaseAlpha == null) this.gyroBaseAlpha = e.alpha;
      const deltaAlpha = THREE.MathUtils.degToRad(e.alpha - this.gyroBaseAlpha);
      const beta = THREE.MathUtils.degToRad((e.beta || 75) - 75);
      this.targetYaw = deltaAlpha;
      this.targetPitch = Math.max(-0.35, Math.min(0.35, beta * 0.6));
    });
  }

  _updateFloorReticle() {
    if (!this.floorMesh || !this.reticleGroup) return;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // Check if hovering an artwork first
    const artHits = this.raycaster.intersectObjects([...this.artworkMeshes, this.finalePlaqueMesh].filter(Boolean));
    if (artHits.length > 0 && artHits[0].distance < 22) {
      this.renderer.domElement.style.cursor = "pointer";
      this.reticleGroup.visible = false;
      return;
    }

    const floorHits = this.raycaster.intersectObject(this.floorMesh);
    if (floorHits.length > 0 && floorHits[0].distance < 26) {
      const pt = floorHits[0].point;
      this.reticleGroup.position.set(pt.x, 0.025, pt.z);
      this.reticleGroup.visible = true;
      this.renderer.domElement.style.cursor = "pointer";
    } else {
      this.reticleGroup.visible = false;
      this.renderer.domElement.style.cursor = "grab";
    }
  }

  _handleSceneClick() {
    this.raycaster.setFromCamera(this.pointer, this.camera);

    // 1. Check Finale Community Wall click
    if (this.finalePlaqueMesh) {
      const finHits = this.raycaster.intersectObject(this.finalePlaqueMesh);
      if (finHits.length > 0 && finHits[0].distance < 20) {
        if (this.cb.onOpenWechat) this.cb.onOpenWechat();
        return;
      }
    }

    // 2. Check Artwork or Wall Placard click -> smooth glide to painting & open details!
    const artHits = this.raycaster.intersectObjects(this.artworkMeshes);
    if (artHits.length > 0 && artHits[0].distance < 28) {
      const idx = artHits[0].object.userData.workIndex;
      if (typeof idx === "number") {
        this.autoTour = false;
        if (this.cb.onAutoTourStop) this.cb.onAutoTourStop();
        this.walkToArtwork(idx);
        return;
      }
    }

    // 3. Check Walkable Floor click -> smooth teleport walk!
    const floorHits = this.raycaster.intersectObject(this.floorMesh);
    if (floorHits.length > 0 && floorHits[0].distance < 28) {
      const pt = floorHits[0].point;
      this.targetPos.set(pt.x, this.eyeHeight, pt.z);
      this._clampPosition(this.targetPos);
      this.isGliding = true;
      this.autoTour = false;
      if (this.cb.onAutoTourStop) this.cb.onAutoTourStop();
    }
  }

  _clampPosition(v) {
    v.x = Math.max(-4.9, Math.min(4.9, v.x));
    v.z = Math.max(-81.5, Math.min(10.8, v.z));
    // Gentle collision avoidance around the center entrance feature wall at z=2.5
    if (Math.abs(v.z - 2.5) < 0.9 && Math.abs(v.x) < 2.55) {
      v.x = v.x >= 0 ? 2.65 : -2.65;
    }
    v.y = this.eyeHeight;
  }

  _detectRoomAndNearby() {
    const z = this.pos.z;
    let roomId = 0;
    if (z <= 2 && z > -18) roomId = 1;
    else if (z <= -18 && z > -42) roomId = 2;
    else if (z <= -42 && z > -64) roomId = 3;
    else if (z <= -64) roomId = 4;

    if (roomId !== this.currentRoomId) {
      this.currentRoomId = roomId;
      if (this.cb.onRoomChange) this.cb.onRoomChange(roomId);
    }

    // Find closest artwork within 4.4 meters for AR proximity prompt
    let closestIdx = -1;
    let minDist = 4.4;
    for (let i = 0; i < this.artworkSpots.length; i++) {
      const d = this.pos.distanceTo(this.artworkSpots[i].wallPos);
      if (d < minDist) {
        minDist = d;
        closestIdx = i;
      }
    }
    if (closestIdx !== this.nearbyWorkIndex) {
      this.nearbyWorkIndex = closestIdx;
      if (this.cb.onNearbyArtwork) this.cb.onNearbyArtwork(closestIdx);
    }
  }

  _animate() {
    requestAnimationFrame(() => this._animate());
    const dt = Math.min(this.clock.getDelta(), 0.05);
    const t = this.clock.elapsedTime;

    // 1. Continuous WASD / D-Pad First-Person Walking
    const moveSpeed = 4.4 * dt;
    const turnSpeed = 1.65 * dt;
    const forward = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const right = new THREE.Vector3(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    let walkingManually = false;

    if (this.keys["KeyW"] || this.keys["ArrowUp"] || this.dpad.forward) {
      this.targetPos.addScaledVector(forward, moveSpeed);
      walkingManually = true;
    }
    if (this.keys["KeyS"] || this.keys["ArrowDown"] || this.dpad.back) {
      this.targetPos.addScaledVector(forward, -moveSpeed);
      walkingManually = true;
    }
    if (this.keys["KeyA"]) {
      this.targetPos.addScaledVector(right, -moveSpeed);
      walkingManually = true;
    }
    if (this.keys["KeyD"]) {
      this.targetPos.addScaledVector(right, moveSpeed);
      walkingManually = true;
    }
    if (this.keys["ArrowLeft"] || this.dpad.left) {
      this.targetYaw += turnSpeed;
    }
    if (this.keys["ArrowRight"] || this.dpad.right) {
      this.targetYaw -= turnSpeed;
    }
    if (walkingManually) this._clampPosition(this.targetPos);

    // 2. Auto-Tour Cinema Walkthrough
    if (this.autoTour) {
      this.autoTourTimer += dt;
      if (this.autoTourTimer > 7.0) {
        this.autoTourTimer = 0;
        this.autoTourIdx = (this.autoTourIdx + 1) % this.artworkSpots.length;
        this.walkToArtwork(this.autoTourIdx);
      }
    }

    // 3. Smooth Camera Interpolation + Gentle Natural Head-Bob
    const distToTarget = this.pos.distanceTo(this.targetPos);
    const lerpFactor = 1 - Math.exp(-5.2 * dt);
    this.pos.lerp(this.targetPos, lerpFactor);

    // Shortest-angle yaw interpolation
    let diffYaw = this.targetYaw - this.yaw;
    while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
    while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
    this.yaw += diffYaw * (1 - Math.exp(-7.5 * dt));
    this.pitch += (this.targetPitch - this.pitch) * (1 - Math.exp(-7.5 * dt));

    if (distToTarget > 0.06) {
      this.walkBobPhase += dt * 7.2;
    }
    const bobY = distToTarget > 0.06 ? Math.sin(this.walkBobPhase) * 0.022 : Math.sin(t * 1.1) * 0.004;

    this.camera.position.set(this.pos.x, this.pos.y + bobY, this.pos.z);
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.pitch;

    // 4. Animate Sheer Silk Curtains (轻纱微动)
    this.silkCurtains.forEach((curtain) => {
      const posAttr = curtain.geometry.attributes.position;
      const base = curtain.userData.basePos;
      const phase = curtain.userData.phase;
      for (let i = 0; i < posAttr.count; i++) {
        const by = base[i * 3 + 1];
        const factor = Math.max(0, (2.2 - by) / 4.4); // sway more near bottom
        const sway = Math.sin(t * 1.1 + by * 0.8 + phase) * 0.09 * factor;
        posAttr.setZ(i, base[i * 3 + 2] + sway);
      }
      posAttr.needsUpdate = true;
    });

    // 5. Animate Finale Acoustic Wave Sculpture
    if (this.waveSculpture) {
      this.waveSculpture.rotation.y = t * 0.18;
      this.waveSculpture.position.y = 1.9 + Math.sin(t * 0.9) * 0.08;
    }

    // 6. Animate Floor Reticle Pulse
    if (this.reticleGroup && this.reticleGroup.visible) {
      const s = 1 + Math.sin(t * 3.5) * 0.08;
      this.reticleGroup.scale.set(s, 1, s);
    }

    // 7. Animate Floating Dawn Petals / Twilight Golden Motes
    if (this.floatingMotes) {
      const posAttr = this.floatingMotes.geometry.attributes.position;
      const isTwilight = this.theme === "twilight";
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) + (isTwilight ? 0.0028 : -0.002);
        if (y > 4.5) y = 0.5;
        if (y < 0.4) y = 4.4;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;
    }

    this._detectRoomAndNearby();
    this.renderer.render(this.scene, this.camera);
  }
}

window.AsvaGallery3D = AsvaGallery3D;
