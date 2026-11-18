# ClickerDefense2

## Генерация картинок
- Все сгенерированные картинки сохранять только в `C:\Projects\1. Game\ClickerDefense2\src\assets\img\temp` (это дефолт `-o` в `scripts/generate_image.py`; не переопределять `-o`/`--out`).
- Скрипты: `scripts/generate_image.py` (одиночные картинки), `scripts/generate_spritesheet.py` (спрайт-листы), `scripts/edit_image.py` (правка картинки по инструкции через Qwen-Image-Edit-2511: повороты персонажа, смена позы с сохранением внешности). Работают через локальный ComfyUI (`http://127.0.0.1:8188`).
- Без заднего фона: флаг `-t` (прозрачный PNG).

## Локализация (обязательно)
- Любой текст, который видит игрок, — только через локали: `this.props.language.<Секция>.<Ключ>` (компонент подключён через `connect` к `state.settings`). Это касается и атрибутов: `title`, `alt`, `aria-label`, `placeholder`, а также текста, рисуемого на canvas.
- Новый ключ добавлять сразу в три места: `src/models/common/DisctionaryLanguageList.ts` (тип), `src/assets/languages/ru.ts` и `src/assets/languages/en.ts`.
- Захардкоженные строки в UI (русские или английские) запрещены. Исключения — служебные/отладочные страницы (`/test`), `console.*`, ключи и идентификаторы.
- После правок UI проверять: grep по `title=|alt=|aria-label=|placeholder=` и по кириллице/латинице в JSX-тексте `src/reactApp` и `src/gameApp`, чтобы не осталось строк вне локалей.
