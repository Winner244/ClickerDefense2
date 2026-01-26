import { Grass } from './Grass';

export class Floor {
    static grass: Grass[] = [];

    static clear(): void {
        Floor.grass = [];
    }

    static addGrass(item: Grass): void {
        Floor.grass.push(item);
    }

    static removeGrass(id: string): void {
        Floor.grass = Floor.grass.filter(x => x.id !== id);
    }

    static getGrassById(id: string | null): Grass | null {
        if (!id) {
            return null;
        }
        return Floor.grass.find(x => x.id === id) ?? null;
    }

    static draw(ctx: CanvasRenderingContext2D): void {
        Floor.grass.forEach(item => item.draw(ctx));
    }
}
