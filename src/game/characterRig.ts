import * as THREE from 'three';
import { tryLoadGlbCharacter } from './modelLoader.ts';
import type { LoadedGlbCharacter } from './modelLoader.ts';
import { createDeliveryBoxLabelTexture } from './signage.ts';
import type { AnimClip, CarriedItem, CharacterGender } from './types.ts';

type CarriedSlotKind = CarriedItem['kind'];

interface CarryMaterialSet {
  cookedGood: THREE.MeshStandardMaterial;
  cookedOvercooked: THREE.MeshStandardMaterial;
  cookedUndercooked: THREE.MeshStandardMaterial;
  cookedBurnt: THREE.MeshStandardMaterial;
  glow: THREE.MeshBasicMaterial;
}

interface CarrySlotRig {
  group: THREE.Group;
  kinds: Record<CarriedSlotKind, THREE.Group>;
  glow: THREE.Mesh;
  pattyMesh: THREE.Mesh;
  trayPattyMesh: THREE.Mesh;
  trayParts: {
    burger: THREE.Group;
    fries: THREE.Group;
    coffee: THREE.Group;
  };
}

export interface CharacterRigOptions {
  gender: CharacterGender;
  shirtHex: number;
  pantsHex?: number;
  hairHex?: number;
  skinHex?: number;
  accentHex?: number;
  roleApron?: boolean;
  chefCap?: boolean;
  badgeColor?: string;
  blazer?: boolean;
  glbUrl?: string | null;
}

export class CharacterRig {
  public readonly root: THREE.Group;
  private readonly proceduralGroup: THREE.Group;
  private readonly torsoGroup: THREE.Group;
  private readonly headGroup: THREE.Group;
  private readonly leftArm: THREE.Group;
  private readonly rightArm: THREE.Group;
  private readonly leftLeg: THREE.Group;
  private readonly rightLeg: THREE.Group;
  private readonly badgeMesh: THREE.Mesh | null = null;
  private readonly carryAnchor: THREE.Group;
  private carryKey = '';
  private hasCarry = false;
  private hasBox = false;
  private carryBuilt = false;
  private trayGroup: THREE.Group | null = null;
  private boxGroup: THREE.Group | null = null;
  private boxLabelMat: THREE.MeshBasicMaterial | null = null;
  private lastHeldBoxLabel = '';
  private readonly boxLabelTextures = new Map<string, THREE.CanvasTexture>();
  private carrySlots: CarrySlotRig[] = [];
  private carryMats: CarryMaterialSet | null = null;

  private glbCharacter: LoadedGlbCharacter | null = null;
  private activeGlbClip: AnimClip | null = null;
  private phase = Math.random() * Math.PI * 2;
  private currentAnim: AnimClip = 'idle';

  constructor(options: CharacterRigOptions) {
    this.root = new THREE.Group();
    this.proceduralGroup = new THREE.Group();
    this.root.add(this.proceduralGroup);

    const skinMat = new THREE.MeshStandardMaterial({
      color: options.skinHex ?? 0xe8bc96,
      roughness: 0.76,
    });
    const shirtMat = new THREE.MeshStandardMaterial({
      color: options.shirtHex,
      roughness: 0.72,
    });
    const pantsMat = new THREE.MeshStandardMaterial({
      color: options.pantsHex ?? 0x1e293b,
      roughness: 0.84,
    });
    const shoeMat = new THREE.MeshStandardMaterial({
      color: 0x111827,
      roughness: 0.44,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: options.hairHex ?? (options.gender === 'female' ? 0x3b2314 : 0x1f2937),
      roughness: 0.78,
    });
    const accentMat = new THREE.MeshStandardMaterial({
      color: options.accentHex ?? 0xfef3c7,
      roughness: 0.55,
    });

    // Subtle ground shadow disc for visual grounding on all surfaces
    const contactShadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.32, 18),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.26,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.02;
    this.root.add(contactShadow);

    // Legs (pivot at hip height y = 0.76)
    this.leftLeg = this.createLeg(pantsMat, shoeMat);
    this.leftLeg.position.set(-0.11, 0.76, 0);
    this.proceduralGroup.add(this.leftLeg);

    this.rightLeg = this.createLeg(pantsMat, shoeMat);
    this.rightLeg.position.set(0.11, 0.76, 0);
    this.proceduralGroup.add(this.rightLeg);

    // Torso group (pivot at waist y = 0.76)
    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.set(0, 0.76, 0);
    this.proceduralGroup.add(this.torsoGroup);

    this.carryAnchor = new THREE.Group();
    this.carryAnchor.position.set(0, 0.28, 0.44);
    this.torsoGroup.add(this.carryAnchor);

    const torsoW = options.gender === 'female' ? 0.36 : 0.42;
    const torsoH = 0.56;
    const torsoD = 0.24;
    const torsoMesh = new THREE.Mesh(
      new THREE.BoxGeometry(torsoW, torsoH, torsoD),
      shirtMat,
    );
    torsoMesh.position.y = torsoH / 2;
    torsoMesh.castShadow = true;
    torsoMesh.receiveShadow = true;
    this.torsoGroup.add(torsoMesh);

    if (options.gender === 'female' && !options.blazer && !options.roleApron) {
      const skirt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.25, 0.24, 12),
        pantsMat,
      );
      skirt.position.y = -0.02;
      skirt.castShadow = true;
      this.torsoGroup.add(skirt);
    }

    if (options.roleApron) {
      const apron = new THREE.Mesh(
        new THREE.BoxGeometry(torsoW * 0.88, 0.62, 0.05),
        accentMat,
      );
      apron.position.set(0, 0.14, torsoD / 2 + 0.015);
      apron.castShadow = true;
      this.torsoGroup.add(apron);
    }

    if (options.blazer) {
      const lapelLeft = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.38, 0.04),
        accentMat,
      );
      lapelLeft.position.set(-0.07, 0.34, torsoD / 2 + 0.01);
      lapelLeft.rotation.z = 0.18;
      this.torsoGroup.add(lapelLeft);

      const lapelRight = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.38, 0.04),
        accentMat,
      );
      lapelRight.position.set(0.07, 0.34, torsoD / 2 + 0.01);
      lapelRight.rotation.z = -0.18;
      this.torsoGroup.add(lapelRight);

      const tie = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.32, 0.045),
        new THREE.MeshStandardMaterial({ color: options.accentHex ?? 0x38bdf8, roughness: 0.45 }),
      );
      tie.position.set(0, 0.31, torsoD / 2 + 0.015);
      this.torsoGroup.add(tie);
    }

    if (options.badgeColor) {
      const badge = new THREE.Mesh(
        new THREE.BoxGeometry(0.11, 0.06, 0.03),
        new THREE.MeshStandardMaterial({
          color: options.badgeColor,
          emissive: options.badgeColor,
          emissiveIntensity: 0.25,
          roughness: 0.3,
        }),
      );
      badge.position.set(0.1, 0.43, torsoD / 2 + 0.035);
      this.torsoGroup.add(badge);
      this.badgeMesh = badge;
    }

    // Arms (pivot at shoulder)
    const shoulderX = torsoW / 2 + 0.075;
    this.leftArm = this.createArm(shirtMat, skinMat);
    this.leftArm.position.set(-shoulderX, 0.5, 0);
    this.torsoGroup.add(this.leftArm);

    this.rightArm = this.createArm(shirtMat, skinMat);
    this.rightArm.position.set(shoulderX, 0.5, 0);
    this.torsoGroup.add(this.rightArm);

    // Head group
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.62, 0);
    this.torsoGroup.add(this.headGroup);

    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 10), skinMat);
    neck.position.y = -0.02;
    this.headGroup.add(neck);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.3), skinMat);
    head.position.y = 0.18;
    head.castShadow = true;
    head.receiveShadow = true;
    this.headGroup.add(head);

    // Eyes facing +Z
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const leftEye = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.045, 0.02), eyeMat);
    leftEye.position.set(-0.07, 0.2, 0.155);
    const rightEye = leftEye.clone();
    rightEye.position.x = 0.07;
    this.headGroup.add(leftEye, rightEye);

    // Hair variants
    const hairTop = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.11, 0.32), hairMat);
    hairTop.position.set(0, 0.34, -0.01);
    hairTop.castShadow = true;
    this.headGroup.add(hairTop);

    const hairBack = new THREE.Mesh(
      new THREE.BoxGeometry(0.33, options.gender === 'female' ? 0.32 : 0.18, 0.1),
      hairMat,
    );
    hairBack.position.set(0, options.gender === 'female' ? 0.16 : 0.24, -0.14);
    this.headGroup.add(hairBack);

    if (options.gender === 'female') {
      const ponytail = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.22, 10), hairMat);
      ponytail.position.set(0, 0.18, -0.22);
      ponytail.rotation.x = 0.35;
      this.headGroup.add(ponytail);
    }

    if (options.chefCap) {
      const capBand = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.17, 0.09, 14), accentMat);
      capBand.position.set(0, 0.38, 0);
      const capPuff = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), accentMat);
      capPuff.scale.set(1.05, 0.72, 1.05);
      capPuff.position.set(0, 0.48, 0);
      this.headGroup.add(capBand, capPuff);
    }

    if (options.glbUrl) {
      void this.attachGlbOverride(options.glbUrl);
    }
  }

  public async attachGlbOverride(url: string): Promise<boolean> {
    const loaded = await tryLoadGlbCharacter(url);
    if (!loaded) return false;
    this.glbCharacter = loaded;
    this.proceduralGroup.visible = false;
    this.root.add(loaded.root);
    this.activeGlbClip = null;
    return true;
  }

  private createLeg(pantsMat: THREE.Material, shoeMat: THREE.Material): THREE.Group {
    const leg = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.68, 0.16), pantsMat);
    shaft.position.y = -0.34;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    leg.add(shaft);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.1, 0.25), shoeMat);
    shoe.position.set(0, -0.71, 0.045);
    shoe.castShadow = true;
    leg.add(shoe);
    return leg;
  }

  private createArm(sleeveMat: THREE.Material, skinMat: THREE.Material): THREE.Group {
    const arm = new THREE.Group();
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.12), sleeveMat);
    sleeve.position.y = -0.17;
    sleeve.castShadow = true;
    arm.add(sleeve);

    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, 0.1), skinMat);
    forearm.position.y = -0.44;
    forearm.castShadow = true;
    arm.add(forearm);
    return arm;
  }

  public setClip(clip: AnimClip): void {
    this.currentAnim = clip;
  }

  private ensureCarryRig(): void {
    if (this.carryBuilt) return;
    this.carryBuilt = true;

    const bunMat = new THREE.MeshStandardMaterial({ color: 0xd99b52, roughness: 0.8 });
    const rawMat = new THREE.MeshStandardMaterial({ color: 0xe88b84, roughness: 0.72 });
    const cookedGood = new THREE.MeshStandardMaterial({ color: 0x6d3b1d, roughness: 0.78 });
    const cookedOvercooked = new THREE.MeshStandardMaterial({ color: 0x3b2316, roughness: 0.8 });
    const cookedUndercooked = new THREE.MeshStandardMaterial({ color: 0xb86f5c, roughness: 0.78 });
    const cookedBurnt = new THREE.MeshStandardMaterial({ color: 0x1f1916, roughness: 0.92 });
    const trayDarkMat = new THREE.MeshStandardMaterial({ color: 0x0b1324, roughness: 0.45, metalness: 0.35 });
    const trayMetalMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.26, metalness: 0.86 });
    const trayMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48 });
    const friesMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.65 });
    const wrapperMat = new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.85 });
    const cupMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 });
    const basketMetalMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.28,
      metalness: 0.88,
    });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0xc92a2a, roughness: 0.45 });
    const charMat = new THREE.MeshStandardMaterial({ color: 0x1c1917, roughness: 0.95 });
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xfde047,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    this.carryMats = {
      cookedGood,
      cookedOvercooked,
      cookedUndercooked,
      cookedBurnt,
      glow: glowMat,
    };

    const makeRoundedRect = (w: number, h: number, r: number): THREE.Shape => {
      const shape = new THREE.Shape();
      const x = -w / 2;
      const y = -h / 2;
      shape.moveTo(x + r, y);
      shape.lineTo(x + w - r, y);
      shape.quadraticCurveTo(x + w, y, x + w, y + r);
      shape.lineTo(x + w, y + h - r);
      shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      shape.lineTo(x + r, y + h);
      shape.quadraticCurveTo(x, y + h, x, y + h - r);
      shape.lineTo(x, y + r);
      shape.quadraticCurveTo(x, y, x + r, y);
      return shape;
    };

    const rimGeom = new THREE.ExtrudeGeometry(makeRoundedRect(0.68, 0.46, 0.09), {
      depth: 0.03,
      bevelEnabled: true,
      bevelSize: 0.012,
      bevelThickness: 0.012,
      bevelSegments: 2,
      curveSegments: 6,
    });
    rimGeom.translate(0, 0, -0.015);
    const baseGeom = new THREE.ExtrudeGeometry(makeRoundedRect(0.6, 0.38, 0.075), {
      depth: 0.024,
      bevelEnabled: true,
      bevelSize: 0.008,
      bevelThickness: 0.008,
      bevelSegments: 1,
      curveSegments: 6,
    });
    baseGeom.translate(0, 0, -0.012);

    const trayGroup = new THREE.Group();
    trayGroup.position.set(0, 0.02, 0.03);
    const rim = new THREE.Mesh(rimGeom, trayDarkMat);
    rim.rotation.x = -Math.PI / 2;
    rim.castShadow = true;
    rim.receiveShadow = true;
    const base = new THREE.Mesh(baseGeom, trayMetalMat);
    base.rotation.x = -Math.PI / 2;
    base.position.y = 0.012;
    base.castShadow = true;
    base.receiveShadow = true;
    trayGroup.add(rim, base);
    trayGroup.visible = false;
    this.carryAnchor.add(trayGroup);
    this.trayGroup = trayGroup;

    // Reusable held cardboard delivery box (toggled against the tray).
    const heldBoxMat = new THREE.MeshStandardMaterial({ color: 0xc48a4f, roughness: 0.82 });
    const heldTapeMat = new THREE.MeshStandardMaterial({ color: 0xf0d29b, roughness: 0.55 });
    const heldBoxGroup = new THREE.Group();
    // Kept below shoulder height and wider than the shoulders so the box stays
    // readable from the third-person follow camera without blocking the view.
    heldBoxGroup.position.set(0, -0.19, 0.06);
    const heldBoxW = 0.84;
    const heldBoxH = 0.38;
    const heldBoxD = 0.5;
    const boxBodyMesh = new THREE.Mesh(new THREE.BoxGeometry(heldBoxW, heldBoxH, heldBoxD), heldBoxMat);
    boxBodyMesh.position.y = heldBoxH / 2;
    boxBodyMesh.castShadow = true;
    boxBodyMesh.receiveShadow = true;
    const boxTapeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.014, heldBoxD + 0.02), heldTapeMat);
    boxTapeMesh.position.set(0, heldBoxH + 0.002, 0);
    const boxLabelMat = new THREE.MeshBasicMaterial({ map: null, transparent: true });
    const boxLabelGeom = new THREE.PlaneGeometry(0.4, 0.25);
    const heldFrontLabel = new THREE.Mesh(boxLabelGeom, boxLabelMat);
    heldFrontLabel.position.set(0, heldBoxH * 0.5, heldBoxD / 2 + 0.004);
    const heldBackLabel = new THREE.Mesh(boxLabelGeom, boxLabelMat);
    heldBackLabel.rotation.y = Math.PI;
    heldBackLabel.position.set(0, heldBoxH * 0.5, -(heldBoxD / 2 + 0.004));
    const heldRightLabel = new THREE.Mesh(boxLabelGeom, boxLabelMat);
    heldRightLabel.rotation.y = Math.PI / 2;
    heldRightLabel.position.set(heldBoxW / 2 + 0.004, heldBoxH * 0.5, 0);
    const heldLeftLabel = new THREE.Mesh(boxLabelGeom, boxLabelMat);
    heldLeftLabel.rotation.y = -Math.PI / 2;
    heldLeftLabel.position.set(-(heldBoxW / 2 + 0.004), heldBoxH * 0.5, 0);
    heldBoxGroup.add(
      boxBodyMesh,
      boxTapeMesh,
      heldFrontLabel,
      heldBackLabel,
      heldRightLabel,
      heldLeftLabel,
    );
    heldBoxGroup.visible = false;
    this.carryAnchor.add(heldBoxGroup);
    this.boxGroup = heldBoxGroup;
    this.boxLabelMat = boxLabelMat;

    const pattyGeom = new THREE.CylinderGeometry(0.18, 0.18, 0.06, 14);
    const bunGeom = new THREE.SphereGeometry(0.16, 12, 8);
    const wrapperGeom = new THREE.BoxGeometry(0.32, 0.02, 0.28);
    const basketGeom = new THREE.BoxGeometry(0.28, 0.16, 0.22);
    const friesGeom = new THREE.BoxGeometry(0.23, 0.14, 0.17);
    const gripGeom = new THREE.BoxGeometry(0.06, 0.04, 0.18);
    const cupGeom = new THREE.CylinderGeometry(0.085, 0.065, 0.24, 12);
    const sleeveGeom = new THREE.CylinderGeometry(0.08, 0.072, 0.09, 12);
    const lidGeom = new THREE.CylinderGeometry(0.09, 0.09, 0.03, 12);
    const burntGeom = new THREE.DodecahedronGeometry(0.16, 0);
    const plateGeom = new THREE.BoxGeometry(0.56, 0.035, 0.36);
    const paperGeom = new THREE.BoxGeometry(0.24, 0.02, 0.22);
    const miniPattyBotGeom = new THREE.CylinderGeometry(0.1, 0.1, 0.04, 12);
    const miniPattyGeom = new THREE.CylinderGeometry(0.098, 0.098, 0.04, 12);
    const miniBunTopGeom = new THREE.SphereGeometry(0.1, 12, 8);
    const miniFriesGeom = new THREE.BoxGeometry(0.14, 0.16, 0.12);
    const miniCupGeom = new THREE.CylinderGeometry(0.06, 0.048, 0.18, 10);
    const glowGeom = new THREE.RingGeometry(0.07, 0.22, 18);

    for (let i = 0; i < 4; i += 1) {
      const slot = new THREE.Group();
      slot.visible = false;

      const rawGroup = new THREE.Group();
      const rawPatty = new THREE.Mesh(pattyGeom, rawMat);
      rawPatty.position.y = 0.03;
      rawPatty.castShadow = true;
      rawGroup.add(rawPatty);

      const cookedGroup = new THREE.Group();
      const cookedPatty = new THREE.Mesh(pattyGeom, cookedGood);
      cookedPatty.position.y = 0.03;
      cookedPatty.castShadow = true;
      cookedGroup.add(cookedPatty);

      const bunGroup = new THREE.Group();
      const bun = new THREE.Mesh(bunGeom, bunMat);
      bun.scale.y = 0.68;
      bun.position.y = 0.11;
      bun.castShadow = true;
      bunGroup.add(bun);

      const wrapperGroup = new THREE.Group();
      const sheet = new THREE.Mesh(wrapperGeom, wrapperMat);
      sheet.position.y = 0.012;
      wrapperGroup.add(sheet);

      const friesGroup = new THREE.Group();
      const basket = new THREE.Mesh(basketGeom, basketMetalMat);
      basket.position.y = 0.08;
      basket.castShadow = true;
      const friesFill = new THREE.Mesh(friesGeom, friesMat);
      friesFill.position.y = 0.13;
      const grip = new THREE.Mesh(gripGeom, gripMat);
      grip.position.set(0, 0.14, -0.18);
      friesGroup.add(basket, friesFill, grip);

      const coffeeGroup = new THREE.Group();
      const cup = new THREE.Mesh(cupGeom, cupMat);
      cup.position.y = 0.12;
      cup.castShadow = true;
      const sleeve = new THREE.Mesh(sleeveGeom, bunMat);
      sleeve.position.y = 0.11;
      const lid = new THREE.Mesh(lidGeom, trayMat);
      lid.position.y = 0.25;
      coffeeGroup.add(cup, sleeve, lid);

      const burntGroup = new THREE.Group();
      const charLump = new THREE.Mesh(burntGeom, charMat);
      charLump.scale.set(1.2, 0.65, 1.0);
      charLump.position.y = 0.104;
      charLump.castShadow = true;
      burntGroup.add(charLump);

      const burgerGroup = new THREE.Group();
      const burgerPlate = new THREE.Mesh(plateGeom, trayMat);
      burgerPlate.position.y = 0.018;
      burgerPlate.castShadow = true;
      const burgerPart = new THREE.Group();
      const burgerPaper = new THREE.Mesh(paperGeom, wrapperMat);
      burgerPaper.position.set(-0.12, 0.04, 0);
      const burgerBot = new THREE.Mesh(miniPattyBotGeom, bunMat);
      burgerBot.position.set(-0.12, 0.065, 0);
      const burgerPat = new THREE.Mesh(miniPattyGeom, cookedGood);
      burgerPat.position.set(-0.12, 0.105, 0);
      const burgerTop = new THREE.Mesh(miniBunTopGeom, bunMat);
      burgerTop.scale.y = 0.55;
      burgerTop.position.set(-0.12, 0.145, 0);
      burgerPart.add(burgerPaper, burgerBot, burgerPat, burgerTop);
      const friesPart = new THREE.Group();
      const miniFries = new THREE.Mesh(miniFriesGeom, friesMat);
      miniFries.position.set(0.12, 0.13, -0.05);
      friesPart.add(miniFries);
      const coffeePart = new THREE.Group();
      const miniCup = new THREE.Mesh(miniCupGeom, cupMat);
      miniCup.position.set(0.16, 0.13, 0.09);
      coffeePart.add(miniCup);
      burgerGroup.add(burgerPlate, burgerPart, friesPart, coffeePart);

      const glow = new THREE.Mesh(glowGeom, glowMat);
      glow.rotation.x = -Math.PI / 2;
      glow.position.y = 0.045;
      glow.visible = false;

      slot.add(
        rawGroup,
        cookedGroup,
        bunGroup,
        wrapperGroup,
        friesGroup,
        coffeeGroup,
        burntGroup,
        burgerGroup,
        glow,
      );
      this.carryAnchor.add(slot);
      this.carrySlots.push({
        group: slot,
        kinds: {
          raw_patty: rawGroup,
          cooked_patty: cookedGroup,
          bun: bunGroup,
          wrapper: wrapperGroup,
          fries_basket: friesGroup,
          burger_tray: burgerGroup,
          coffee_cup: coffeeGroup,
          burnt_item: burntGroup,
        },
        glow,
        pattyMesh: cookedPatty,
        trayPattyMesh: burgerPat,
        trayParts: {
          burger: burgerPart,
          fries: friesPart,
          coffee: coffeePart,
        },
      });
    }
  }

  public setCarriedItems(
    items: readonly CarriedItem[],
    trayLevel: number,
    heldBoxLabel: string | null = null,
  ): void {
    const clipped = items.slice(0, 4);
    const boxLabel = heldBoxLabel ?? '';
    const key = `${trayLevel}|${boxLabel}|${clipped
      .map(
        (item) =>
          `${item.id}:${item.kind}:${item.quality}:${item.heldQuality}:${
            item.tray
              ? `${item.tray.hasBurger ? 1 : 0}${item.tray.hasFries ? 1 : 0}${item.tray.hasCoffee ? 1 : 0}:${item.tray.quality}`
              : ''
          }:${item.drinkName ?? ''}`,
      )
      .join(',')}`;
    if (key === this.carryKey) return;
    this.carryKey = key;
    this.hasBox = boxLabel.length > 0;
    this.hasCarry = !this.hasBox && clipped.length > 0;

    this.ensureCarryRig();
    const mats = this.carryMats;
    if (!mats) return;

    if (this.boxGroup) this.boxGroup.visible = this.hasBox;
    if (this.hasBox && this.boxLabelMat) {
      if (this.lastHeldBoxLabel !== boxLabel || !this.boxLabelMat.map) {
        this.lastHeldBoxLabel = boxLabel;
        let texture = this.boxLabelTextures.get(boxLabel);
        if (!texture) {
          texture = createDeliveryBoxLabelTexture(boxLabel);
          this.boxLabelTextures.set(boxLabel, texture);
        }
        this.boxLabelMat.map = texture;
        this.boxLabelMat.needsUpdate = true;
      }
    }

    const showTray = !this.hasBox && trayLevel >= 1;
    if (this.trayGroup) this.trayGroup.visible = showTray;

    if (this.hasBox || clipped.length === 0) {
      for (const slot of this.carrySlots) slot.group.visible = false;
      return;
    }
    const count = clipped.length;

    for (let i = 0; i < this.carrySlots.length; i += 1) {
      const slot = this.carrySlots[i];
      if (!slot) continue;
      if (i >= count) {
        slot.group.visible = false;
        continue;
      }
      const item = clipped[i];
      if (!item) continue;
      const displayKind: CarriedSlotKind = item.quality === 'burnt' ? 'burnt_item' : item.kind;
      slot.group.visible = true;

      if (showTray) {
        let x = 0;
        let z = 0.01;
        let itemScale = 0.72;
        if (count === 2) {
          x = i === 0 ? -0.155 : 0.155;
        } else if (count >= 3) {
          x = i % 2 === 0 ? -0.15 : 0.15;
          z = i < 2 ? -0.1 : 0.1;
          itemScale = 0.56;
        }
        slot.group.position.set(x, 0.05, z);
        slot.group.scale.setScalar(displayKind === 'burger_tray' ? Math.min(itemScale, 0.5) : itemScale);
      } else {
        slot.group.position.set(0, -0.03, 0.01);
        slot.group.scale.setScalar(displayKind === 'burger_tray' ? 0.9 : 1);
      }

      for (const kind of Object.keys(slot.kinds) as CarriedSlotKind[]) {
        slot.kinds[kind].visible = kind === displayKind;
      }

      const qualityMat =
        item.heldQuality === 'overcooked'
          ? mats.cookedOvercooked
          : item.heldQuality === 'undercooked'
            ? mats.cookedUndercooked
            : item.heldQuality === 'burnt'
              ? mats.cookedBurnt
              : mats.cookedGood;
      slot.pattyMesh.material = qualityMat;
      slot.trayPattyMesh.material = qualityMat;

      const tray = item.tray;
      slot.trayParts.burger.visible = Boolean(tray?.hasBurger);
      slot.trayParts.fries.visible = Boolean(tray?.hasFries);
      slot.trayParts.coffee.visible = Boolean(tray?.hasCoffee);
      slot.glow.visible = item.quality === 'perfect';
    }
  }

  public update(dt: number, clip?: AnimClip): void {
    if (clip) this.currentAnim = clip;

    if (this.glbCharacter) {
      if (this.activeGlbClip !== this.currentAnim) {
        const nextAction = this.glbCharacter.actions[this.currentAnim] ?? this.glbCharacter.actions.idle;
        if (nextAction) {
          this.glbCharacter.mixer.stopAllAction();
          nextAction.reset().fadeIn(0.15).play();
        }
        this.activeGlbClip = this.currentAnim;
      }
      this.glbCharacter.mixer.update(dt);
      return;
    }

    const anim = this.currentAnim;
    const isCarrying = this.hasCarry || this.hasBox;
    const speed =
      anim === 'run' ? 12.5 : anim === 'walk' ? 7.8 : anim === 'work' ? 6.5 : 2.2;
    this.phase += dt * speed;

    if (anim === 'walk' || anim === 'run') {
      const amp = anim === 'run' ? 0.72 : 0.48;
      const swing = Math.sin(this.phase) * amp;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      if (isCarrying) {
        this.leftArm.rotation.x = -0.95 + Math.sin(this.phase) * 0.08;
        this.rightArm.rotation.x = -0.95 - Math.sin(this.phase) * 0.08;
        this.leftArm.rotation.z = 0.12;
        this.rightArm.rotation.z = -0.12;
        this.carryAnchor.position.y = 0.28 + Math.abs(Math.sin(this.phase)) * (anim === 'run' ? 0.055 : 0.03);
      } else {
        this.leftArm.rotation.x = -swing * 0.85;
        this.rightArm.rotation.x = swing * 0.85;
        this.leftArm.rotation.z = -0.05;
        this.rightArm.rotation.z = 0.05;
      }
      this.torsoGroup.position.y = 0.76 + Math.abs(Math.cos(this.phase)) * (anim === 'run' ? 0.065 : 0.032);
      this.torsoGroup.rotation.x = anim === 'run' ? 0.14 : 0.04;
      this.headGroup.rotation.x = anim === 'run' ? -0.08 : 0;
    } else if (anim === 'work') {
      const typeSwing = Math.sin(this.phase * 1.4) * 0.16;
      this.leftLeg.rotation.x = 0;
      this.rightLeg.rotation.x = 0;
      this.leftArm.rotation.x = -1.05 + typeSwing;
      this.rightArm.rotation.x = -1.05 - typeSwing;
      this.leftArm.rotation.z = 0.14;
      this.rightArm.rotation.z = -0.14;
      this.torsoGroup.position.y = 0.76 + Math.sin(this.phase * 0.8) * 0.015;
      this.torsoGroup.rotation.x = 0.1;
      this.headGroup.rotation.x = 0.15;
      this.carryAnchor.position.y = 0.28;
    } else if (anim === 'sit') {
      this.leftLeg.rotation.x = -Math.PI * 0.48;
      this.rightLeg.rotation.x = -Math.PI * 0.48;
      this.leftArm.rotation.x = -0.78 + Math.sin(this.phase * 0.7) * 0.05;
      this.rightArm.rotation.x = -0.78 - Math.sin(this.phase * 0.7) * 0.05;
      this.leftArm.rotation.z = 0.08;
      this.rightArm.rotation.z = -0.08;
      this.torsoGroup.position.y = 0.46;
      this.torsoGroup.rotation.x = 0.04;
      this.headGroup.rotation.x = Math.sin(this.phase * 0.4) * 0.05;
    } else {
      const breathe = Math.sin(this.phase) * 0.015;
      this.leftLeg.rotation.x = 0;
      this.rightLeg.rotation.x = 0;
      if (isCarrying) {
        this.leftArm.rotation.x = -0.95 + breathe;
        this.rightArm.rotation.x = -0.95 + breathe;
        this.leftArm.rotation.z = 0.12;
        this.rightArm.rotation.z = -0.12;
        this.carryAnchor.position.y = 0.28 + breathe;
      } else {
        this.leftArm.rotation.x = breathe * 2;
        this.rightArm.rotation.x = -breathe * 2;
        this.leftArm.rotation.z = -0.05;
        this.rightArm.rotation.z = 0.05;
      }
      this.torsoGroup.position.y = 0.76 + breathe;
      this.torsoGroup.rotation.x = 0;
      this.headGroup.rotation.x = 0;
    }

    if (this.badgeMesh) {
      this.badgeMesh.visible = true;
    }
  }

  public dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry) geometries.add(obj.geometry);
        const mat = obj.material;
        if (Array.isArray(mat)) {
          for (const m of mat) materials.add(m);
        } else if (mat) {
          materials.add(mat);
        }
      }
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const texture of this.boxLabelTextures.values()) texture.dispose();
    this.boxLabelTextures.clear();
    this.carrySlots = [];
    this.trayGroup = null;
    this.boxGroup = null;
    this.boxLabelMat = null;
    this.lastHeldBoxLabel = '';
    this.hasBox = false;
    this.hasCarry = false;
    this.carryKey = '';
    this.carryMats = null;
    this.carryBuilt = false;
  }
}
