import * as THREE from "three";

// The HTML over the arena: the tags of the heroes, the troll and the
// attacks, the dots over the intruders, and the texts that float up from a
// tap. Each tag follows its model on the screen, frame after frame.

/** How long a text floats up from a tap, in milliseconds (the length of its CSS animation). */
const FLOAT_TIME = 900;

export class TagLayer {
  private width = 1;
  private height = 1;
  private readonly point = new THREE.Vector3();
  private readonly floats = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly overlay: HTMLElement,
    private readonly camera: THREE.Camera,
  ) {}

  /** The size of the stage, in CSS pixels. */
  resize(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  /** A new tag over the arena, with its class. */
  tag(className = ""): HTMLElement {
    const element = document.createElement("span");
    if (className) element.className = className;
    return this.attach(element);
  }

  /** Puts a tag made earlier back over the arena. */
  attach(element: HTMLElement): HTMLElement {
    this.overlay.appendChild(element);
    return element;
  }

  /** Where `object` shows on the screen, `lift` above its origin, in pixels; `inFront` is false behind the camera. */
  screenOf(object: THREE.Object3D, lift: number): { x: number; y: number; inFront: boolean } {
    object.getWorldPosition(this.point);
    this.point.y += lift;
    this.point.project(this.camera);
    return {
      x: ((this.point.x + 1) / 2) * this.width,
      y: ((1 - this.point.y) / 2) * this.height,
      inFront: this.point.z <= 1,
    };
  }

  /** Puts `element` over `object`, `lift` above its origin; hides it when the object is behind the camera. */
  pin(object: THREE.Object3D, lift: number, element: HTMLElement) {
    const { x, y, inFront } = this.screenOf(object, lift);
    element.style.left = `${x}px`;
    element.style.top = `${y}px`;
    element.style.display = inFront ? "" : "none";
  }

  /** A text that floats up from a tap at (x, y), then goes: a gain, a power, a loss. */
  float(x: number, y: number, text: string, className: string) {
    const element = this.tag(`arena-float ${className}`);
    element.textContent = text;
    element.style.left = `${x}px`;
    element.style.top = `${y - 30}px`;
    this.floats.set(
      element,
      setTimeout(() => {
        element.remove();
        this.floats.delete(element);
      }, FLOAT_TIME),
    );
  }

  /** Takes off the texts still floating; each model takes its own tags off. */
  dispose() {
    for (const [element, timer] of this.floats) {
      clearTimeout(timer);
      element.remove();
    }
    this.floats.clear();
  }
}
