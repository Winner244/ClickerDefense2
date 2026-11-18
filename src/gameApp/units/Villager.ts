import { Draw } from '../gameSystems/Draw';

import FrontLeftImage from '../../assets/img/units/villager/villager_front_left.png';

/** Направления, в которые может смотреть житель */
export type VillagerDirection = 'frontLeft' | 'frontRight';

const frontLeft = new Image();

/** Житель (рисуется в общем Y-отсортированном списке объектов мира) */
export class Villager {
    static readonly HEIGHT: number = 80; //высота жителя на карте (px мира)

    /** Точка опоры — центр низа (ноги), координаты мира */
    footX: number;
    footY: number;
    direction: VillagerDirection;

    constructor(footX: number, footY: number, direction: VillagerDirection = 'frontLeft') {
        this.footX = footX;
        this.footY = footY;
        this.direction = direction;
    }

    static init(): void {
        if (!frontLeft.src) {
            frontLeft.src = FrontLeftImage;
        }
    }

    get height(): number {
        return Villager.HEIGHT;
    }

    get width(): number {
        return frontLeft.height > 0 ? this.height / frontLeft.height * frontLeft.width : this.height / 2;
    }

    get x(): number {
        return this.footX - this.width / 2;
    }

    get y(): number {
        return this.footY - this.height;
    }

    draw(drawsDiffMs: number): void {
        if (!frontLeft.complete || frontLeft.width <= 0) {
            return;
        }
        const ctx = Draw.ctx;
        ctx.save();
        // тень под ногами
        ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
        ctx.beginPath();
        ctx.ellipse(this.footX, this.footY - 2, this.width * 0.4, this.width * 0.14, 0, 0, Math.PI * 2);
        ctx.fill();
        if (this.direction === 'frontRight') {
            ctx.translate(this.footX * 2, 0);
            ctx.scale(-1, 1);
        }
        ctx.drawImage(frontLeft, this.x, this.y, this.width, this.height);
        ctx.restore();
    }
}
