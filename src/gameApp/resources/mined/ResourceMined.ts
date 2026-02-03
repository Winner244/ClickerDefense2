import {AttackedObject} from "../../../models/objects/AttackedObject";

/// Добываемый Ресурс - базовый класс для всех ресурсов на карте
export class ResourceMined extends AttackedObject{

  cursorHover: HTMLImageElement|string|null = null;

  /** Optional progress bar to show near the cursor while hovering this resource. */
  getCursorProgress(): { current: number; max: number; color?: string; borderColor?: string; backgroundColor?: string } | null {
    return null;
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