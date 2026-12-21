@echo off
chcp 65001 >nul
cd /d "%~dp0"
title 라프텔 파티 서버

where node >nul 2>nul || (echo Node.js가 설치되어 있지 않아요. https://nodejs.org 에서 설치해 주세요. & pause & exit /b)
where ngrok >nul 2>nul || (echo ngrok이 설치되어 있지 않아요. & pause & exit /b)

if not exist node_modules (
  echo 처음 실행이라 필요한 파일을 설치하는 중...
  call npm install
)

rem 지난번에 남은 ngrok이 있으면 먼저 정리
taskkill /im ngrok.exe /f >nul 2>nul

echo ngrok을 켜는 중...
start "" /b ngrok http 3000 --log=false >nul

set "URL="
for /l %%i in (1,1,20) do (
  if not defined URL (
    timeout /t 1 >nul
    for /f "delims=" %%u in ('powershell -NoProfile -Command "try{(Invoke-RestMethod http://127.0.0.1:4040/api/tunnels).tunnels[0].public_url}catch{}"') do set "URL=%%u"
  )
)

if not defined URL (
  echo ngrok 주소를 가져오지 못했어요. ngrok 로그인 상태를 확인해 주세요.
  taskkill /im ngrok.exe /f >nul 2>nul
  pause & exit /b
)

echo.
echo ==============================================
echo  서버 주소: %URL%
echo  (클립보드에 복사됐어요. 확장 프로그램에 붙여 넣으세요)
echo.
echo  끌 때: 이 창에서 ESC 키를 누르세요
echo ==============================================
echo.
echo %URL%| clip

echo 서버를 켜는 중...
node index.js

echo ngrok을 끄는 중...
taskkill /im ngrok.exe /f >nul 2>nul
echo 서버가 꺼졌어요. 아무 키나 누르면 창이 닫혀요.
pause >nul
 
