@echo off
chcp 65001 >nul
cd /d "%~dp0"
python scripts\generate_spritesheet.py %*
pause
