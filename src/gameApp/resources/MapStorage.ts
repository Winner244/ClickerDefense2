import { Resources } from './Resources';
import { Tree } from './mined/Tree';
import { FruitTree } from './mined/FruitTree';
import { Bush } from './mined/Bush';
import { Floor } from '../floor/Floor';
import { Grass } from '../floor/Grass';
import { Animals } from '../animals/Animals';
import { Deer } from '../animals/Deer';
import { Hare } from '../animals/Hare';

export type MapResourceType = 'tree' | 'fruit_tree' | 'bush' | 'grass' | 'deer' | 'hare';

export interface MapResourceDto {
    type: MapResourceType;
    id?: string;
    x: number;
    y: number;
    variant?: number;
    radius?: number;
}

export class MapStorage {
    private static readonly TEMP_KEY = 'temp-map';
    private static readonly SAVED_KEY = 'saved-map';

    static loadSaved(): MapResourceDto[] {
        return this.safeRead(MapStorage.SAVED_KEY);
    }

    static loadTemp(): MapResourceDto[] {
        return this.safeRead(MapStorage.TEMP_KEY);
    }

    static loadWorking(): MapResourceDto[] {
        const temp = this.loadTemp();
        if (temp.length) {
            return temp;
        }

        return this.loadSaved();
    }

    static applyMap(map: MapResourceDto[]): void {
        Resources.clear();
        Floor.clear();
        Animals.init();
        map.forEach(item => this.spawnResource(item));
        Resources.resortMined();
    }

    static persistTempFromResources(): MapResourceDto[] {
        const map = MapStorage.exportFromResources();
        MapStorage.saveTemp(map);
        return map;
    }

    static saveTemp(map: MapResourceDto[]): void {
        MapStorage.safeWrite(MapStorage.TEMP_KEY, map);
    }

    static saveSaved(map: MapResourceDto[]): void {
        MapStorage.safeWrite(MapStorage.SAVED_KEY, map);
    }

    static commitTempToSaved(): void {
        const temp = this.loadTemp();
        if (temp.length) {
            this.saveSaved(temp);
        }
        else {
            localStorage.removeItem(MapStorage.SAVED_KEY);
        }
    }

    static exportFromResources(): MapResourceDto[] {
        const map: MapResourceDto[] = [];

        Resources.allMined.forEach(resource => {
          if (resource instanceof FruitTree) {
            map.push({
              type: 'fruit_tree',
              x: resource.x,
              y: resource.y,
            });
          }
          else if (resource instanceof Bush) {
              map.push({
                  type: 'bush',
                  x: resource.x,
                  y: resource.y,
                  variant: resource.variant,
              });
          }
          else if (resource instanceof Tree) {
              map.push({
                  type: 'tree',
                  x: resource.x,
                  y: resource.y,
                  variant: resource.variant,
              });
          }
        });

        Floor.grass.forEach(item => {
            map.push({
                type: 'grass',
                id: item.id,
                x: item.x,
                y: item.y,
                variant: item.variant,
            });
        });

        Animals.all.forEach(animal => {
            if (animal instanceof Hare) {
                map.push({ type: 'hare', x: animal.x, y: animal.y, radius: animal.radius });
            }
            if (animal instanceof Deer) {
                map.push({
                    type: 'deer',
                    x: animal.x,
                    y: animal.y,
                    radius: animal.radius,
                });
            }
        });

        return map;
    }

    static loadSavedToResources(): MapResourceDto[] {
        const map = this.loadSaved();
        if (map.length) {
            this.applyMap(map);
        }
        return map;
    }

    static loadWorkingToResources(): MapResourceDto[] {
        const map = this.loadWorking();
        if (map.length) {
            this.applyMap(map);
        }
        else {
            Resources.clear();
            Floor.clear();
        }
        return map;
    }

    private static spawnResource(item: MapResourceDto): void {
        switch (item.type) {
            case 'tree':
                Tree.init();
                Resources.AddResource(new Tree(item.x, item.y, item.variant ?? 0));
                break;

			case 'fruit_tree':
				FruitTree.init();
				Resources.AddResource(new FruitTree(item.x, item.y));
				break;

            case 'bush':
                Bush.init();
                Resources.AddResource(new Bush(item.x, item.y, item.variant ?? 0));
                break;

            case 'grass':
                Grass.init();
                Floor.addGrass(new Grass(item.x, item.y, item.variant ?? 0, item.id));
                break;

            case 'deer':
                Deer.init();
                Animals.add(new Deer(item.x, item.y, item.radius ?? Deer.DEFAULT_RADIUS));
                break;

            case 'hare':
                Hare.init();
                Animals.add(new Hare(item.x, item.y, item.radius ?? Hare.DEFAULT_RADIUS));
                break;
        }
    }

    private static normalize(raw: any): MapResourceDto | null {
        if (!raw || typeof raw !== 'object') {
            return null;
        }

		if (raw.type !== 'tree' && raw.type !== 'fruit_tree' && raw.type !== 'bush' && raw.type !== 'grass' && raw.type !== 'deer' && raw.type !== 'hare') {
            return null;
        }

        const x = Number(raw.x);
        const y = Number(raw.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
            return null;
        }


        const variant = Number(raw.variant);
        const radius = Number(raw.radius);
        const id = typeof raw.id === 'string' ? raw.id : undefined;

        return {
            type: raw.type,
            id,
            x,
            y,
            variant: Number.isFinite(variant) ? variant : 0,
            radius: Number.isFinite(radius) ? radius : undefined,
        };
    }

    private static safeRead(key: string): MapResourceDto[] {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) {
                return [];
            }
            const parsed = JSON.parse(raw);
            if (!Array.isArray(parsed)) {
                return [];
            }

            const result: MapResourceDto[] = [];
            parsed.forEach(item => {
                const normalized = this.normalize(item);
                if (normalized) {
                    result.push(normalized);
                }
            });

            return result;
        }
        catch (error) {
            console.error('MapStorage.safeRead error', error);
            return [];
        }
    }

    private static safeWrite(key: string, map: MapResourceDto[]): void {
        try {
            localStorage.setItem(key, JSON.stringify(map));
        }
        catch (error) {
            console.error('MapStorage.safeWrite error', error);
        }
    }
}
