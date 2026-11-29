
@echo off
setlocal
title VELOCITY - GIT SYNC UTILITY
color 0B

cd /d "%~dp0"

echo.
echo  ==========================================
echo          VELOCITY - SYNC UTILITY
echo  ==========================================
echo.

:: ==========================================
:: PHASE 1 - INITIALIZATION
:: ==========================================

echo [PHASE 1] INITIALIZING...
echo.

git --version >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Git is not installed or not in PATH.
    goto FAILED
)

if not exist ".git" (
    echo [INFO] Initializing Git repository...
    git init
    if errorlevel 1 goto FAILED
) else (
    echo [OK] Git repository already initialized.
)

git branch -M main
if errorlevel 1 goto FAILED

git remote get-url origin >nul 2>&1
if errorlevel 1 (
    echo.
    echo [SETUP] No GitHub remote found.
    set /p "REMOTE_URL=Enter your GitHub repository URL: "

    if not defined REMOTE_URL (
        echo [ERROR] Repository URL is required.
        goto FAILED
    )

    git remote add origin "%REMOTE_URL%"
    if errorlevel 1 goto FAILED
) else (
    echo [OK] GitHub remote detected.
)

echo.
echo [OK] Initialization complete.
echo.

:: ==========================================
:: PHASE 2 - COMMIT MESSAGE
:: ==========================================

echo [PHASE 2] COMMIT MESSAGE
echo.
set /p "COMMIT_MSG=Enter commit message (Enter for auto): "

if not defined COMMIT_MSG (
    set "COMMIT_MSG=Velocity update"
    echo [INFO] Using automatic message.
)

echo.
echo [OK] Commit message: %COMMIT_MSG%
echo.

:: ==========================================
:: PHASE 3 - FILE SELECTION
:: ==========================================

echo [PHASE 3] FILE SELECTION
echo.
echo Press ENTER immediately to stage EVERYTHING.
echo Otherwise, enter file paths one at a time.
echo Example: index.html
echo Example: assets/music/theme.mp3
echo.

:: Protect previously staged changes.
git diff --cached --quiet
if errorlevel 1 (
    echo [ERROR] You already have staged changes.
    echo Please commit or unstage them before syncing.
    goto FAILED
)

set /p "FILE=Enter first file path: "

if not defined FILE (
    echo.
    echo [INFO] Staging all project changes...
    git add -A
    if errorlevel 1 goto FAILED
) else (
    :ADD_FILES
    echo [INFO] Staging: %FILE%
    git add -A -- "%FILE%"
    if errorlevel 1 goto FAILED

    set "FILE="
    set /p "FILE=Enter another file path (Enter to finish): "

    if defined FILE goto ADD_FILES
)

echo.
git diff --cached --quiet
if not errorlevel 1 (
    echo [INFO] No changes to commit.
    goto SUCCESS
)

echo [OK] File selection complete.
echo.

:: ==========================================
:: PHASE 4 - COMMIT AND PUSH
:: ==========================================

echo [PHASE 4] PUSHING TO GITHUB
echo.

echo [INFO] Creating commit...
git commit -m "%COMMIT_MSG%"
if errorlevel 1 goto FAILED

echo.
echo [INFO] Uploading to GitHub...
git push -u origin main
if errorlevel 1 goto FAILED

echo.
echo  ==========================================
echo             SYNC SUCCESSFUL!
echo  ==========================================
echo.
goto END

:SUCCESS
echo.
echo  ==========================================
echo          NOTHING TO SYNC
echo  ==========================================
echo.
goto END

:FAILED
echo.
echo  ==========================================
echo              SYNC FAILED
echo  ==========================================
echo.
echo [INFO] Check the error messages above.
echo Your local project files have not been deleted.

:END
echo.
pause
endlocal
       