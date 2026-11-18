# ClickerDefense2

## Генерация картинок
- Все сгенерированные картинки сохранять только в `C:\Projects\1. Game\ClickerDefense2\src\assets\img\temp` (это дефолт `-o` в `scripts/generate_image.py`; не переопределять `-o`/`--out`).
- Скрипты: `scripts/generate_image.py` (одиночные картинки), `scripts/generate_spritesheet.py` (спрайт-листы). Работают через локальный ComfyUI (`http://127.0.0.1:8188`).
- Без заднего фона: флаг `-t` (прозрачный PNG).
