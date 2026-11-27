# 网页文件改动后，运行这个脚本把它们同步进 APK 工程
@echo off
cd /d "%~dp0"
echo 正在把 ..\a-day 的网页文件复制到 app\src\main\assets\web ...
robocopy "..\a-day" "app\src\main\assets\web" index.html styles.css app.js manifest.json icon-192.png icon-512.png icon-180.png icon-maskable-512.png /NJH /NJS /NP /NFL /NDL >nul
if %errorlevel% LEQ 7 (
  echo 完成。
) else (
  echo 复制失败，检查 ..\a-day 是否存在。
)
echo.
pause
