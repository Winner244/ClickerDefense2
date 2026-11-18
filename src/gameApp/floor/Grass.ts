import { ObjectScale } from '../../models/objects/ObjectScale';
import { ImageHandler } from '../ImageHandler';
import { Helper } from '../helpers/Helper';

import grass1 from '../../assets/img/decorations/grass/1.png';

export class Grass {
    static readonly imageHandler: ImageHandler = new ImageHandler();
    static readonly EDITOR_VARIANT_IMAGE_URLS: string[] = [grass1];
    private static readonly images: HTMLImageElement[] = [];

    static init(): void {
        if (!Grass.imageHandler.isEmpty) {
            return;
        }

        Grass.imageHandler.add(Grass.images).src = grass1;
    }

    static getEditorImage(variant: number): HTMLImageElement | null {
        if (!Grass.images.length) {
            return null;
        }
        const safeVariant = Math.abs(Math.floor(variant)) % Grass.images.length;
        return Grass.images[safeVariant] ?? null;
    }

    readonly id: string;
    x: number;
    y: number;
    readonly variant: number;
    /** Декаль лежит под поверхностью земли (видна только там, где поверхность очищена) */
    isBelowGround: boolean = false;

    /** масштаб относительно оригинального размера */
    get scale(): number {
        return this._scale;
    }
    set scale(value: number) {
        this._scale = ObjectScale.clamp(value);
    }
    private _scale: number = 1;

    constructor(x: number, y: number, variant: number = 0, id?: string) {
        Grass.init();
        this.id = id || Helper.generateUid();
        this.x = x;
        this.y = y;
        const variantsCount = Grass.images.length;
        this.variant = Math.abs(Math.floor(variant)) % Math.max(1, variantsCount);
    }

    get image(): HTMLImageElement | null {
        if (!Grass.images.length) {
            return null;
        }
        return Grass.images[this.variant % Grass.images.length] ?? null;
    }

    get width(): number {
        return (this.image?.width || 64) * this.scale;
    }

    get height(): number {
        return (this.image?.height || 64) * this.scale;
    }

    containsPoint(worldX: number, worldY: number): boolean {
        return worldX >= this.x && worldX <= this.x + this.width && worldY >= this.y && worldY <= this.y + this.height;
    }

    draw(ctx: CanvasRenderingContext2D): void {
        const img = this.image;
        if (!img || !img.complete) {
            return;
        }

        ctx.drawImage(img, this.x, this.y, this.width, this.height);
    }
}
