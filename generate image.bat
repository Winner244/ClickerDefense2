@echo off
chcp 65001 >nul
cd /d "%~dp0"
python scripts\generate_image.py %*
//2d game art, soldier character, three-quarter top-down view from a 45 degree high angle, camera looking down diagonally at the soldier from the front, full body, green military uniform, helmet, holding a rifle, stylized game style, clean bold outlines, vibrant colors, centered
pause
