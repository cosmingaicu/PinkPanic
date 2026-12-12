@echo off
setlocal
set "BL=blender.exe"
for /d %%G in ("%ProgramFiles%\Blender Foundation\Blender *") do if exist "%%~fG\blender.exe" set "BL=%%~fG\blender.exe"
if "%~1"=="" (
 echo Drag an animated Y Bot FBX onto this file.
 pause
 exit /b 1
)
"%BL%" -b --factory-startup --python-exit-code 1 -P "%~dp0Blender\export_motion.py" -- "%~f1" "%~dpn1.atlas.json"
if errorlevel 1 (echo Conversion failed. Check Blender and the FBX action.) else (echo Import %~n1.atlas.json in TAKEOVER.)
pause
