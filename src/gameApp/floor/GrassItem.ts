import { ImageHandler } from '../ImageHandler';

import grassItem1 from '../../assets/img/decorations/grass/g1.png';
import grassItem2 from '../../assets/img/decorations/grass/g2.png';
import grassItem3 from '../../assets/img/decorations/grass/g3.png';
import { Draw } from '../gameSystems/Draw';

export class GrassItem {
    static readonly imageHandler: ImageHandler = new ImageHandler();
    private static readonly images: HTMLImageElement[] = [];

    static init(): void {
        if (!GrassItem.imageHandler.isEmpty) {
            return;
        }

        GrassItem.imageHandler.add(GrassItem.images).src = grassItem1;
        GrassItem.imageHandler.add(GrassItem.images).src = grassItem2;
        GrassItem.imageHandler.add(GrassItem.images).src = grassItem3;
    }

    static getImage(variant: number): HTMLImageElement | null {
        if (!GrassItem.images.length) {
            return null;
        }
        const safeVariant = Math.abs(Math.floor(variant)) % GrassItem.images.length;
        return GrassItem.images[safeVariant] ?? null;
    }

    x: number;
    y: number;
    readonly variant: number;

    constructor(x: number, y: number, variant: number) {
        GrassItem.init();
        this.x = x;
        this.y = y;
        this.variant = variant;
    }

    get image(): HTMLImageElement | null {
        return GrassItem.getImage(this.variant);
    }

    get width(): number {
        return this.image?.width || 16;
    }

    get height(): number {
        return this.image?.height || 16;
    }

    draw(): void {
        if (!this.image) {
            return;
        }

        Draw.ctx.drawImage(this.image, this.x, this.y, this.width, this.height);
    }
}
