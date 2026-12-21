@echo off
setlocal
cd /d "%~dp0" || exit /b 1
echo Simply Pay - publish via GitHub and Cloudflare Pages
echo.

set "branch="
for /f "delims=" %%B in ('git branch --show-current') do set "branch=%%B"
if not "%branch%"=="main" (
  echo Switch to the main branch before publishing.
  goto failed
)
git fetch --no-tags origin main
if errorlevel 1 goto failed
set "release="
for /f %%H in ('git rev-parse --verify HEAD') do set "release=%%H"
if not defined release goto failed
git merge-base --is-ancestor origin/main %release%
if errorlevel 1 (
  echo GitHub has newer changes. Integrate them before publishing.
  goto failed
)
for /f %%H in ('git rev-list --full-history -1 origin/main..%release% -- plugin .codex-attachments .codex-remote-attachments') do (
  echo The pending commits include private plugin or attachment files.
  goto failed
)
echo Commits ready to publish
git log --oneline origin/main..%release%
echo.
echo Local changes below are not part of this release.
git status --short
echo.
git push --dry-run origin %release%:refs/heads/main
if errorlevel 1 goto failed
if /i "%~1"=="--check" exit /b 0

choice /m "Publish committed main to public GitHub and trigger the live site build"
if not "%errorlevel%"=="1" exit /b 0
git push origin %release%:refs/heads/main
if errorlevel 1 goto failed
echo GitHub is up to date. Cloudflare Pages automatically builds new commits.
pause
exit /b 0

:failed
echo Nothing was published.
if /i not "%~1"=="--check" pause
exit /b 1
