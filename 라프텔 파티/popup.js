document.addEventListener('DOMContentLoaded', async () => {
    const inputArea = document.getElementById('input-area');
    const statusArea = document.getElementById('status-area');
    const msgArea = document.getElementById('msg');

    // 버튼이 popup.html 에 없어도 오류로 멈추지 않게 연결하는 함수.
    const on = (id, fn) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('click', fn);
        else console.warn(`popup.html 에 #${id} 가 없습니다.`);
    };

    const hasSites = typeof PartySites !== 'undefined'; // popup.html 에 sites.js 가 포함됐는지


    // 팝업이 열리자마자 현재 연결된 상태가 있는지 체크
    chrome.runtime.sendMessage({ type: "GET_STATUS" }, (info) => {
        if (info) {
            //showStatus(info.url, info.room, info.role, info.lastTime, info.isPlaying, info.title, info.episode); //room제거
            //showStatus(info.inviteURL, info.role, info.lastTime, info.isPlaying, info.title, info.episode, info);
            showStatus(info); // info를 그냥 통째로 넘김;
        }
    });
    //팝업창에 상태 표시
    /*const showStatus = (url, room, role, lastTime = 0, isPlaying, title, episode) => {
        inputArea.style.display = 'none';
        statusArea.style.display = 'block';

        document.getElementById('display-url').innerText = url;
        document.getElementById('display-room').innerText = room;


        // 1. 제목 및 화수 표시
        const animeText = title ? `${title} - ${episode}` : "재생 중인 정보 없음";  //title이 있다면 애니메이션 제목과 화수를 보여주고 아니면 재생 중인 정보 없음으로 뜸.
        document.getElementById('display-anime').innerText = animeText;

        // 2. 시간 포맷팅 (00:00:00)
        const timeStr = formatTime(lastTime);

        // 3. 재생/멈춤 아이콘 및 텍스트 설정
        const statusIcon = isPlaying ? "▶️ 재생 중" : "⏸️ 일시정지";
        const roleText = role === 'host' ? '방장' : '시청자';

        // 4. 화면 출력
        document.getElementById('display-role').innerText =
            `상태: ${roleText} | ${statusIcon} (${timeStr})`;
    };
    */
   //마지막에 info추가 => 서버 연결 상태 표기용
    const showStatus = (info = {}) => {
        const { inviteURL, role, lastTime = 0, isPlaying = false, title, episode, connState, reconnectAttempt } = info;
        inputArea.style.display = 'none';
        statusArea.style.display = 'block';

        document.getElementById('display-url').innerText = inviteURL; //초대 URL 표기;
        //document.getElementById('display-room').innerText = room;


        // 1. 제목 및 화수 표시
        const animeText = title ? `${title} - ${episode}` : "재생 중인 정보 없음";  //title이 있다면 애니메이션 제목과 화수를 보여주고 아니면 재생 중인 정보 없음으로 뜸.
        document.getElementById('display-anime').innerText = animeText;

        // 2. 시간 포맷팅 (00:00:00)
        const timeStr = formatTime(lastTime);

        // 3. 재생/멈춤 아이콘 및 텍스트 설정
        const statusIcon = isPlaying ? "▶️ 재생 중" : "⏸️ 일시정지";
        const roleText = role === 'host' ? '방장' : '시청자';

        // 4. 화면 출력
        // [추가] 서버와 재연결 중이면 그 사실을 먼저 보여줌
        const connText = connState === 'reconnecting' ? `⚠️ 서버 연결 끊김 - 재연결 중 (${reconnectAttempt || 0}/10)\n ` : '';
        document.getElementById('display-role').innerText =
            `${connText}상태: ${roleText} | ${statusIcon} (${timeStr})`;


        // 5. 방장일 때만 "시청자도 이 영상으로 이동" 버튼 보이기
        const followBtn = document.getElementById('followBtn');
        if (followBtn) followBtn.style.display = role === 'host' ? 'block' : 'none';
    };

    // 방장이 지금 보고 있는 탭의 영상으로 시청자들을 이동시킵니다.
    // 방은 그대로 유지되므로 방을 새로 만들거나 초대 링크를 다시 보낼 필요가 없습니다.
    on('followBtn', async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab || !hasSites || !PartySites.getSiteByURL(tab.url || "")) {
            msgArea.innerText = "지금 탭이 라프텔/넷플릭스/유튜브 플레이어 페이지가 아니에요.";
            return;
        }
        msgArea.innerText = "시청자들을 이동시키는 중...";
        chrome.runtime.sendMessage({ type: "HOST_CHANGE_VIDEO", tabId: tab.id }, (res) => {
            if (res && res.status === "success") {
                msgArea.innerText = "시청자들이 이 영상으로 이동했어요.";
            } else {
                msgArea.innerText = "이동 실패: " + (res?.message || res?.status || "응답없음.");
            }
        });

    });

    //서버 주소 정리, https://를 빼먹었거나 끝에 /가 붙어있어도 동작하게
    //https://가 없으면 socket.io가 chrome-extension:// 주소로 접속해버림.
    const normalizeServerURL = (raw) => {
        let s = (raw || "").trim();
        if (!s) return "";
        if (!/^https?:\/\//i.test(s)) s = "https://" + s;
        return s.replace(/\/+$/, "")
    };

    const openIfInviteLink = async (raw) => {
        let u;
        try {
            u = new URL((raw || "").trim());
        } catch (e) {
            return false;
        }

        if (!u.searchParams.get('party') || !u.searchParams.get('serverURL')) return false;
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tab) chrome.tabs.update(tab.id, { url: u.toString() });
        else chrome.tabs.create({ url: u.toString() });
        msgArea.innerText = "초대 링크에요! 그 링크로 방에 들어가는 중...";
        return true;
    };


    //데이터 보내는 함수 (생성/참여 버튼 공통)
    const handleConnection = async (type) => {
        const rawInput = document.getElementById('serverURL').value;
        if (await openIfInviteLink(rawInput)) return;
        const serverURL = normalizeServerURL(rawInput);
        if (!serverURL) {
            msgArea.innerText = "서버 주소를 입력해주세요.";
            return;
        }
        const data = {
            type: type, //"TRY_CREATE" or "TRY_JOIN"
            serverURL,
            //room, 패스워드 용
            //pw   패스워드 용
        };

        console.log("📤 백그라운드로 보낼 데이터:", data); // 로그 추가
        msgArea.innerText = "연결 시도 중...";

        // Background에 연결 요청
        chrome.runtime.sendMessage(data, (response) => {
            if (response && response.status === "success") {
                //showStatus(data.serverUrl, data.room, response.role, data.lastTime, data.isPlaying, data.title, data.episode);->room 없애기

                // [변경] data.URL 은 없는 값이라 초대 링크 자리에 undefined 가 떴음 → 서버가 준 초대 링크 사용
                showStatus({ inviteURL: response.inviteURL, role: response.role });
                msgArea.innerText = "성공적으로 연결되었습니다!";
            } else if (chrome.runtime.lastError) {
                // [추가] 백그라운드(서비스 워커)가 응답하지 못함
                msgArea.innerText = "실패: 확장 프로그램 오류 (chrome://extensions 에서 새로고침 후 다시 시도)";
            } else {
                // [변경] 예전에는 "실패: error" 만 보여서 이유를 알 수 없었음 → 이유(message)도 표시
                msgArea.innerText = "실패: " + (response?.message || response?.status || "응답 없음");
            }
        });


    };


    const handleCopy = () => {
        const inviteURL = document.getElementById('display-url').innerText;

        navigator.clipboard.writeText(inviteURL).then(() => {
            alert("초대 URL이 클립보드에 복사되었습니다!");
        }).catch(err => {
            console.error('초대 URL 복사 실패:', err);
        });

    }

    on('createBtn', () => handleConnection("TRY_CREATE"))
    //document.getElementById('joinBtn').addEventListener('click', () => handleConnection("TRY_JOIN"));  //   참여 버튼 클릭 시 handleConnection 함수 호출, "TRY_JOIN" 타입 전달

    on('leaveBtn', () => {
        chrome.runtime.sendMessage({ type: "DISCONNECT" }, () => {
            location.reload();
        });
    });

    on('URLCopyBtn', () => { handleCopy() }); // 복사 버튼 클릭 시 handleCopy 함수 호출

    // 현재 탭의 content.js 가 살아 있는지 확인
    // 확장 프로그램을 새로고침/업데이트한 뒤에는 이미 열려 있던 페이지가 응답하지 못하므로
    // PING 에 대답이 없으면 "페이지를 새로고침하세요" 안내를 보여줍니다.
    const pageWarning = document.getElementById('page-warning');
    let activeTabId = null;

    const checkPageConnection = async () => {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab || !tab.url) return;
        activeTabId = tab.id;

        // 지원하는 플레이어 페이지(라프텔/넷플릭스/유튜브)가 아니면 확인하지 않음
        if (!pageWarning || !hasSites || !PartySites.getSiteByURL(tab.url)) {
            if(pageWarning) pageWarning.style.display = 'none';
            return;
        }

        chrome.tabs.sendMessage(tab.id, { type: "PING" }, (res) => {
            // lastError = 받는 쪽(content.js)이 없음 → 연결 끊김
            const disconnected = chrome.runtime.lastError || !res || !res.ok;
            pageWarning.style.display = disconnected ? 'block' : 'none';
        });
    };

    on('reloadTabBtn', () => {
        if (activeTabId === null) return;
        chrome.tabs.reload(activeTabId);
        pageWarning.style.display = 'none';
        msgArea.innerText = "페이지를 새로고침했어요.";
    });

    checkPageConnection();




    // 실시간 업데이트를 위한 타이머 변수
    let updateInterval = null;

    // 상태를 가져와서 UI를 갱신하는 함수
    const fetchStatus = () => {
        chrome.runtime.sendMessage({ type: "GET_STATUS" }, (info) => {
            if (info) {
                showStatus(info);//[추가] 연결 상태 표시용;
            } else if (statusArea.style.display === 'block') {
                //[추가] 팝업을 보고 있는 동안 방이 정리되었다면 입력 화면으로 되돌리고 이유를 표시
                statusArea.style.display = 'none';
                inputArea.style.display = 'block';
                showNotice();
            }
        });
    };

    const showNotice = () => {
        chrome.runtime.sendMessage({ type: "GET_NOTICE" }, (res) => {
            if (chrome.runtime.lastError) return;
            if (res && res.notice) msgArea.innerText = res.notice;
        });
    };
    showNotice();

    // 1. 팝업이 열리자마자 한 번 실행
    fetchStatus();

    // 2. 1초마다 반복 실행 (팝업이 닫히면 자동으로 멈춤)
    updateInterval = setInterval(fetchStatus, 1000);

    // 팝업이 닫힐 때 타이머 정리
    window.onunload = () => {
        clearInterval(updateInterval);
    };
});

function formatTime(seconds) {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);

    const displayH = h > 0 ? `${String(h).padStart(2, '0')}:` : ''; // 1시간 미만이면 '시' 생략 가능
    return `${displayH}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
