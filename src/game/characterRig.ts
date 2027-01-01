import * as THREE from 'three';
import { tryLoadGlbCharacter } from './modelLoader.ts';
import type { LoadedGlbCharacter } from './modelLoader.ts';
import { buildCharacterBody, poseCharacter } from './characterParts.ts';
import type { CharacterBody } from './characterParts.ts';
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
  /** Enables seated typing hand motion even without a blazer (e.g. Order Manager). */
  typing?: boolean;
  glbUrl?: string | null;
}

export class CharacterRig {
  public readonly root: THREE.Group;
  private readonly proceduralGroup: THREE.Group;
  private readonly body: CharacterBody;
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

    this.body = buildCharacterBody(this.root, this.proceduralGroup, options);

    this.carryAnchor = new THREE.Group();
    this.carryAnchor.position.set(0, 0.28, 0.44);
    this.body.torso.add(this.carryAnchor);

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
    const speed =
      anim === 'run'
        ? 12.5
        : anim === 'walk'
          ? 7.8
          : anim === 'work'
            ? 6.5
            : anim === 'type'
              ? 6.8
              : anim === 'tap'
                ? 7.6
                : anim === 'eat'
                  ? 4.1
                  : 2.2;
    this.phase += dt * speed;
    const bob = poseCharacter(
      this.body,
      anim,
      this.phase,
      this.hasCarry || this.hasBox,
      this.hasBox,
      dt,
    );
    this.carryAnchor.position.y = 0.28 + bob;
  }

  public dispose(): void {
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry && !obj.geometry.userData.shared) geometries.add(obj.geometry);
        const mat = obj.material;
        if (Array.isArray(mat)) {
          for (const m of mat) if (!m.userData.shared) materials.add(m);
        } else if (mat && !mat.userData.shared) {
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