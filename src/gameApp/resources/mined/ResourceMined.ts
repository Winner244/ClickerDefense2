import {AttackedObject} from "../../../models/objects/AttackedObject";

/// Добываемый Ресурс - базовый класс для всех ресурсов на карте
export class ResourceMined extends AttackedObject{

  cursorHover: HTMLImageElement|string|null = null;

  /** Посажен игроком (сохраняется отдельно от карты, см. Planting) */
  isPlanted: boolean = false;

  /** Optional progress bar to show near the cursor while hovering this resource. */
  getCursorProgress(): { current: number; max: number; color?: string; borderColor?: string; backgroundColor?: string } | null {
    return null;
  }

    /** Непроходимое основание (обходят юниты и звери): по центру половина ширины, нижняя 1/5 высоты */
    get obstacleRect(): { left: number; top: number; right: number; bottom: number } {
        const w = this.width / 2;
        const left = this.x + (this.width - w) / 2;
        return { left, top: this.y + this.height - this.height / 5, right: left + w, bottom: this.y + this.height };
    }

    onClicked(damage: number, mouseX: number, mouseY: number): void{
        
    }

    draw(drawsDiffMs: number): void{
		if(!this.imageHandler.isImagesCompleted){
			return;
		}

		super.drawBase(drawsDiffMs);

		this.drawHealth();
    }

    drawHealth(): void{
        super.drawHealthBase(this.x + 10, this.y - 2, this.width - 10);
    }
}