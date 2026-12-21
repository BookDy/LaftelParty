// content.js (싱크 미수신 수정 + 넷플릭스·유튜브 지원 통합본)
// 사이트별 차이(비디오 찾기, 탐색 방법, 제목 읽기)는 아래 ADAPTERS 에만 모아 두고
// 동기화 흐름(이벤트 전송/수신)은 사이트와 상관없이 공통으로 쓸 수 있음
// sites.js 가 이 파일보다 먼저 로드되어야 합니다 (manifest의 js 순서지키기 필수!).

/*(function () {

    let role = null;
    let isSyncing = false;
    let video = null;

    chrome.runtime.sendMessage({ type: "CHECK_JOIN" }, (res) => {

        console.log("방 참여 여부 확인:", res);

        if (res && res.hostId) {
            console.log("참여할 방 발견:", res.hostId);
            chrome.runtime.sendMessage({ type: "TRY_JOIN" }, (res) => {
                if (res.status === "success") {
                    console.log("방 참여 성공:", res.hostId);
                } else {
                    console.warn("방 참여 실패:", res.status);
                }
            });

        }
    });

    // 1. 비디오 요소 감지
    const waitForVideo = setInterval(() => {
        const v = document.querySelector('video');
        if (v) {
            video = v;
            clearInterval(waitForVideo);
            attachVideoEvents();
        }
    }, 1000);


    function attachVideoEvents() {
        if (!video) return;
        video.onplay = () => sendEventToBackground('play');
        video.onpause = () => sendEventToBackground('pause');
        let seekTimeout = null;
        video.onseeked = () => {
            clearTimeout(seekTimeout);
            seekTimeout = setTimeout(() => {sendEventToBackground('seek'); }, 200);
        };
    }

    // 2. 백그라운드로 호스트 이벤트 전달
    function sendEventToBackground(type) {
        // 1. 동기화 중이거나 비디오 요소가 없으면 중단
        if (isSyncing || !video) return;

        // 2. 크롬 런타임이 유효한지 확인 (확장 프로그램 컨텍스트가 아닐 때 오류 방지)
        if (!chrome.runtime?.id)
        {
            console.warn("확장 프로그램 연결이 끊어졌습니다. 페이지를 새로고침하세요.");
            return;
        }

        const animeInfo = getAnimeInfo(); // 애니메이션 정보 가져오기

        // 3. 백그라운드로 메시지 전송
        chrome.runtime.sendMessage({
            type: "SEND_HOST_EVENT",
            data: {
                type: type,
                time: video.currentTime, //영상 시간정보 추가
                title: animeInfo.title, // 제목추가
                episode: animeInfo.episode // 화수 정보 추가    
            }
        }, (response) => {
            // 4. 마지막 에러 체크 (수신 측이 없거나 응답이 없을 때 발생)
            if (chrome.runtime.lastError) {
                // 이 로그가 찍힌다면 background.js에서 응답을 안 줬거나 연결이 끊긴 것임
                console.debug("전송 알림:", chrome.runtime.lastError.message);
                return;
            }

            // 백그라운드에서 보낸 응답 확인 (디버깅용)
            if (response && response.status === "success") {
                console.log(`${type} 이벤트 전송 완료`);
            }
        });
    }

    // 3. 백그라운드로부터 오는 동기화 명령 수신
    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        if (msg.type === "video_sync" && video) {
            const data = msg.data;
            //굳이 필요한가? 아닌거 같은데
            //chrome.runtime.sendMessage({
            //    type: "UPDATE_INFO",
            //    data: {
            //        title: data.title,
            //        episode: data.episode,
            //        isPlaying: data.playing,
            //        time: data.time
            //    }
            //});
            if (!isSyncing) {
                isSyncing = true;

                video.currentTime = data.time;

                if (data.type === "play") {
                    video.play().catch(() => { console.warn("자동 재생이 차단되었습니다. 화면을 한 번 클릭해주세요."); });
                } else if (data.type === "pause") {
                    video.pause();
                }
                console.log(`동기화: ${data.type==="play" ? "재생" : "일시정지"}, 시간: ${data.time}`);

                const syncingInterval = setTimeout(() => { isSyncing = false; clearInterval(syncingInterval); }, 800);
                
                sendResponse({ status: "success", receivedTime: data.time });
            } else {
                // 비디오를 못 찾았거나 타입이 다를 때도 응답은 보냅니다.
                sendResponse({ status: "ignored" });
            }

            return true;
            }
            
    });
    


    // 4. 애니메이션 정보 가져오기
    function getAnimeInfo() {
        // 라프텔 페이지 구조에 따라 선택자는 변경될 수 있습니다. 
        // 보통 h1이나 특정 클래스명을 가진 요소에 제목이 있습니다.
        const titleElement = document.querySelector('.sc-64c05df2-6');
        const episodeElement = document.querySelector('.sc-64c05df2-7');

        return {
            title: titleElement ? titleElement.innerText.trim() : "제목 없음",
            episode: episodeElement ? episodeElement.innerText.trim() : "정보 없음"
        };
    }
})();*/


(function () {

    let isSyncing = false;
    let video = null;
    let adapter = null;
    let pendingSync = null; // 광고 중 등 바로 적용할 수 없을 때 보류한 동기화 명령
    let queuedSync = null;  // 직전 동기화를 적용하는 중에 들어온 명령 (끝나면 이어서 적용)
    let syncTimer = null;


    //시청자 싱크 보정 설정
    const DRIFT_LIMIT = 2;  //방장과 싱크 차이나는 최대 초
    const CHECK_INTERVAL = 3000; //3초마다 확인
    let localActionTimer = null; //확인용 타이머

    //광고 처리용 변수
    let inAd = false; // 광고 중인지 확인
    let lastMainTime = null; //광고 전에 영상이 몇시, 몇분, 몇초였는지
    let adEndTimer = null; //광고가 끝나고 1초 기다림
    let adTarget = null; //광고인지 아닌지 확인하는 요소(유튜브는 확인, 라프텔, 넷플릭스는 확인요망)


    //재생 상태인지 반환하는 함수, 알 수 없음이면 null 반환
    function isPlayingState(data) {
        if (typeof data.playing === "boolean") return data.playing;
        if (data.type === "play") return true;
        if (data.type === "pause") return false;
        return null;
    }

    // ───────────────────────── 사이트별 어댑터 ─────────────────────────

    const defaultAdapter = {
        findVideo: () => document.querySelector("video"),
        isBusy: () => false,                         // true면 이벤트 전송/동기화 적용을 미룸(광고중 등을 제외하기 위함)
        adTarget: () => null,                       //광고가 시작/끝날 때 확인하는 요소
        seek: async (v, time) => { v.currentTime = time; },
        play: (v) => v.play(),
        pause: async (v) => v.pause(),
        getInfo: () => ({ title: document.title || "제목 없음", episode: "정보 없음" })
    };

   
    

    // 넷플릭스 페이지 스크립트(netflix-page.js)와 통신, 넷플릭스는 영상을 라프텔처럼 직접 옮길 수 없음(10초 후로 옮겨라 등) API와 소통해야함.
    let bridgeSeq = 0;
    function callNetflix(cmd, extra = {}) {
        return new Promise((resolve) => {  //Promise는 함수가 다 끝나면 그 함수 반환 값을 나중에 반환한다는 함수 await과 비슷
            const id = ++bridgeSeq; // 내가 보낸 요청을 구분하기 위한 함수
            const onMsg = (event) => {  // 요청 답장을 받는 함수
                const m = event.data;
                if (event.source !== window || !m || m.source !== "laftel-party-page" || m.id !== id) return; // 같은 페이지에서 온 요청이 아니거나 내용이 비어있거나 netflix-page.js가 보낸게 아니거나, 다른 id의 요청이면 무시
                window.removeEventListener("message", onMsg); //요청 답장을 받았다면 리스너를 제거
                clearTimeout(timer);    //요청 답장을 받았다면 타이머를 제거
                resolve(m.ok);          //성공 여부반환
            };
            const timer = setTimeout(() => {                //1초 안에 답장이없으면 포기 / 답장을 계속 기다리는 걸 방지
                window.removeEventListener("message", onMsg);
                resolve(false);
            }, 1000);
            window.addEventListener("message", onMsg);      //리스너 생성->답장 받기 위해
            window.postMessage({ source: "laftel-party-content", id, cmd, ...extra }, "*");     //요청 보내기(메시지 보내기) id: 요청 식별용, cmd:seek,play등 명령어, ...extra:기타 시간 등의 값
        });
    }

    const ADAPTERS = {
        laftel: {
            ...defaultAdapter,
            getInfo() {
                // 라프텔 페이지 구조에 따라 선택자는 변경될 수 있음
                // 보통 h1이나 특정 클래스명을 가진 요소에 제목이 있음
                // 라프텔 광고 표시 요소 확인 요망, 만약 찾으면 isBusy: () => !!document.querySelector("선택자")
                const titleElement = document.querySelector('.sc-64c05df2-6');
                const episodeElement = document.querySelector('.sc-64c05df2-7');
                return {
                    title: titleElement ? titleElement.innerText.trim() : "제목 없음",
                    episode: episodeElement ? episodeElement.innerText.trim() : "정보 없음"
                };
            }
        },

        netflix: {
            ...defaultAdapter,
            // 넷플릭스는 video.currentTime 을 직접 바꾸면 오류(M7375)가 나므로 내부 플레이어 API 사용
            // 넷플릭스 광고 표시 요소 확인 요망, 만약 찾으면 isBusy: () => !!document.querySelector("선택자")
            async seek(v, time) {
                const ok = await callNetflix("seek", { time });
                if (!ok) console.warn("넷플릭스 탐색 실패: 플레이어 API를 찾지 못했습니다. 페이지를 새로고침해 보세요.");
            },
            async play(v) {
                if (!(await callNetflix("play"))) return v.play();
            },
            async pause(v) {
                if (!(await callNetflix("pause"))) v.pause();
            },
            getInfo() {
                const box = document.querySelector('[data-uia="video-title"]');
                if (box) {
                    const title = box.querySelector("h4")?.innerText.trim() || box.innerText.split("\n")[0].trim();
                    const episode = [...box.querySelectorAll("span")].map((s) => s.innerText.trim()).filter(Boolean).join(" ");
                    return { title: title || "제목 없음", episode: episode || "정보 없음" };
                }
                return { title: document.title.replace(/\s*-\s*Netflix\s*$/i, "") || "제목 없음", episode: "정보 없음" };
            }
        },

        youtube: {
            ...defaultAdapter,
            findVideo: () => document.querySelector("#movie_player video.html5-main-video") || document.querySelector("video"),
            // 광고 재생 중에는 광고 영상의 시간이 잡히므로 전송/적용 모두 보류
            isBusy: () => !!document.querySelector("#movie_player.ad-showing"),
            adTarget: () => document.querySelector("#movie_player"), // 광고중이면 ad=showing class가 붙게 만듦
            getInfo() {
                const title = document.querySelector("h1.ytd-watch-metadata yt-formatted-string")?.innerText.trim()
                    || document.title.replace(/\s*-\s*YouTube\s*$/i, "");
                const channel = document.querySelector("ytd-watch-metadata #channel-name a")?.innerText.trim();
                return { title: title || "제목 없음", episode: channel || "정보 없음" };
            }
        }
    };

    // ───────────────────────── 연결 끊김 안내 ─────────────────────────
    // 연결 끊기면 안내

    function isExtensionAlive() {
        return !!chrome.runtime?.id;
    }

    let noticeShown = false;
    function showDisconnectedNotice() {
        if (noticeShown) return;        //알림이 있는지 확인->오류가 나서 새로고침 해야하는데 새 오류가 날 때마다 계속 바뀌는거 방지용
        noticeShown = true;
        console.warn("확장 프로그램 연결이 끊어졌습니다. 페이지를 새로고침하세요.");

        const box = document.createElement("div");
        box.id = "laftel-party-disconnected";
        // 사이트 CSS 영향을 덜 받도록 스타일을 직접 지정
        box.style.cssText = [
            "position:fixed", "top:16px", "left:50%", "transform:translateX(-50%)",
            "z-index:2147483647", "background:#ff4d4d", "color:#fff",
            "padding:10px 14px", "border-radius:8px", "font:bold 14px sans-serif",
            "box-shadow:0 2px 10px rgba(0,0,0,.3)", "display:flex", "gap:10px", "align-items:center"
        ].join(";");

        const text = document.createElement("span");
        text.textContent = "라프텔 파티 연결이 끊어졌어요. 페이지를 새로고침하세요.";

        const reloadBtn = document.createElement("button");
        reloadBtn.textContent = "새로고침";
        reloadBtn.style.cssText = "background:#fff;color:#ff4d4d;border:none;border-radius:6px;padding:4px 10px;font:bold 13px sans-serif;cursor:pointer";
        reloadBtn.addEventListener("click", () => location.reload());

        const closeBtn = document.createElement("button");
        closeBtn.textContent = "✕";
        closeBtn.style.cssText = "background:none;color:#fff;border:none;font:bold 14px sans-serif;cursor:pointer";
        closeBtn.addEventListener("click", () => box.remove());

        box.append(text, reloadBtn, closeBtn);
        // 전체화면일 때는 전체화면 요소 안에 넣어야 보입니다
        (document.fullscreenElement || document.body).appendChild(box);
    }

    // ───────────────── [추가] 방장용 "시청자도 이 영상으로 이동" 버튼 ─────────────────
    // 방장이 방의 영상과 다른 영상(예: 다음 화)을 보고 있을 때만 화면 위쪽에 버튼을 띄웁니다.
    // 방장이 버튼 누를 때만 따라감->보안이슈로 인해

    let followBox = null;
    let lastCheckedHref = null;

    function hideFollowButton() {
        if (followBox) { followBox.remove(); followBox = null; }
    }

    function showFollowButton() {
        if (followBox) return;
        followBox = document.createElement("div");
        followBox.id = "laftel-party-follow";
        followBox.style.cssText = [
            "position:fixed", "top:16px", "left:50%", "transform:translateX(-50%)",
            "z-index:2147483647", "background:#816bff", "color:#fff",
            "padding:10px 14px", "border-radius:8px", "font:bold 14px sans-serif",
            "box-shadow:0 2px 10px rgba(0,0,0,.3)", "display:flex", "gap:10px", "align-items:center"
        ].join(";");

        const text = document.createElement("span");
        text.textContent = "파티 방과 다른 영상이에요.";

        const goBtn = document.createElement("button");
        goBtn.textContent = "시청자도 이 영상으로 이동";
        goBtn.style.cssText = "background:#fff;color:#816bff;border:none;border-radius:6px;padding:4px 10px;font:bold 13px sans-serif;cursor:pointer";
        goBtn.addEventListener("click", () => {
            goBtn.disabled = true;
            chrome.runtime.sendMessage({ type: "HOST_CHANGE_VIDEO" }, (res) => {
                if (chrome.runtime.lastError) return;
                if (res && res.status === "success") {
                    hideFollowButton();
                } else {
                    goBtn.disabled = false;
                    text.textContent = "이동 실패: " + (res?.message || res?.status || "응답 없음");
                }
            });
        });

        const closeBtn = document.createElement("button");
        closeBtn.textContent = "✕";
        closeBtn.style.cssText = "background:none;color:#fff;border:none;font:bold 14px sans-serif;cursor:pointer";
        closeBtn.addEventListener("click", hideFollowButton);

        followBox.append(text, goBtn, closeBtn);
        (document.fullscreenElement || document.body).appendChild(followBox);
    }

    // 주소가 바뀌었을 때만(넷플릭스·유튜브는 새로고침 없이 주소가 바뀜) background 에 물어봅니다.
    function checkHostVideo() {
        if (location.href === lastCheckedHref) return;
        lastCheckedHref = location.href;
        chrome.runtime.sendMessage({ type: "GET_HOST_VIDEO_STATE" }, (res) => {
            if (chrome.runtime.lastError || !res) return;
            if (res.isHost && !res.sameVideo) showFollowButton();
            else hideFollowButton();
        });
    }



    // ───────────────────────── 방 참여 확인 ─────────────────────────

    // 초대 링크로 들어온 경우 참여 (background 가 이미 접속을 시작했으면 바로 success)
    chrome.runtime.sendMessage({ type: "CHECK_JOIN" }, (res) => {
        if (chrome.runtime.lastError || !res || !res.hostId) return;
        chrome.runtime.sendMessage({ type: "TRY_JOIN" }, (r) => {
            if (chrome.runtime.lastError) return;
            if (r && r.status === "success") console.log("방 참여 성공:", r.hostId);
            else console.warn("방 참여 실패:", r && r.status);
        });
    });

    // ───────────────────────── 1. 비디오 요소 감지 ─────────────────────────
    // 넷플릭스는 다음 화로 넘어가면 video 요소를 새로 만들고, 넷플릭스·유튜브 모두
    // 새로고침 없이 페이지를 이동(SPA)하므로 한 번 찾고 끝내지 않고 계속 확인합니다.

    let seekTimeout = null;
    //방장이면 이벤트 전송, 시청자면 onLocalAction 함수로 방장 상태로 되돌림
    const onPlay = () => { sendEventToBackground('play'); onLocalAction(); };
    const onPause = () => {sendEventToBackground('pause'); onLocalAction(); };
    const onSeeked = () => {
        clearTimeout(seekTimeout);
        seekTimeout = setTimeout(() => { sendEventToBackground('seek'); }, 200);
        onLocalAction();
    };

    //영상 데이터가 준비되면 보류해둔 싱크를 바로 적용
    const onVideoReady = () => {
        
        if (pendingSync) { pendingSync = null; requestCurrentSync(); }
    };

    //광고가 아닐 때, 본편 위치를 기억(광고 중, 영상 튕김 등을 위한 변수값)
    const onTimeUpdate = () => {
        if (inAd || !video || !adapter || adapter.isBusy() || video.seeking) return; //광고중, 비디오 요소 없음, 어댑터 없음, 비디오 찾는 중 등등이면 싱크 취소
        lastMainTime = video.currentTime;
    }


    //video.onplay를 직접적으로 쓰면 사이트 코드와 충돌이 일어날 수 있다고 함. addEventListenr로 충돌 방지
    function attachVideoEvents(v) {
        v.addEventListener("play", onPlay);
        v.addEventListener("pause", onPause);
        v.addEventListener("seeked", onSeeked);
        v.addEventListener("loadeddata", onVideoReady);
        v.addEventListener("timeupdate", onTimeUpdate);
    }

    function detachVideoEvents(v) {
        v.removeEventListener("play", onPlay);
        v.removeEventListener("pause", onPause);
        v.removeEventListener("seeked", onSeeked);
        v.removeEventListener("loadeddata", onVideoReady);
        v.removeEventListener("timeupdate", onTimeUpdate);
    }




    //시청자 싱크 보정
    //background에게 방장 싱크가 어디인지 물어보고 비교
    //방장이거나 방에 없으면 null (하는 일 없음)
    //3초마다 자동 확인 (늦게 로드 or 버퍼링으로 밀렸을 때 등)
    //시청자가 비디오 조작시 0.3초 뒤 방장 싱크로 되돌림
    function checkDrift() {
        if (!video || !adapter || isSyncing || inAd || adapter.isBusy() || !isExtensionAlive()) return;
        if (video.readyState < 1 || video.seeking || video.ended) return; // 아직 로딩 중이거나 탐색중, 비디오 끝났을 땐 넘김
        if (!video.paused && video.readyState < 3) return; // 버퍼링 중이면 버퍼링 끝날 때까지 기다림
        chrome.runtime.sendMessage({ type: "REQUEST_SYNC" }, (data) => {
            if (chrome.runtime.lastError || !data || !video || isSyncing) return;
            const shouldPlay = isPlayingState(data);
            const playDiff = shouldPlay !== null && shouldPlay === video.paused; // 재생해ㅑ하는데 멈춰있거나 멈춰야하는데 재생중이면 true
            const timeDiff = typeof data.time === "number" ? Math.abs(video.currentTime - data.time) : 0; // time이 없으면 시간 차이 없음 => 싱크 안 맞춤
            if (playDiff || timeDiff > DRIFT_LIMIT) {
                console.log(`[파티] 방장과 어긋나서 싱크를 다시 맞춥니다 (시간차이 ${timeDiff.toFixed(1)}초, 재생 상태 ${playDiff ? "다름" : "같음"})`);
                receiveSync(data);
            }
        });

    }

    //동기화 적용 때문에 생긴 이벤트(isSyncing으로 확인)은 무시하고 사람이 직접 조작시 확인
    function onLocalAction() {
        if (isSyncing) return;
        clearTimeout(localActionTimer);
        localActionTimer = setTimeout(checkDrift, 300); //0.3초후 싱크 다시 맞추기
    }


    //브라우저가 자동 재생 막은 경우 안내
    let autoplayBox = null;
    function showAutoplayNotice() {
        if (autoplayBox) return;
        console.warn("자동 재생이 차단되었습니다. 화면을 한 번 클릭해주세요.");
        autoplayBox = document.createElement("div");
        autoplayBox.id = "laftel-party-autoplay";
        autoplayBox.style.cssText = [
            "position:fixed", "top:16px", "left:50%", "transform:translateX(-50%)",
            "z-index:2147483647", "background:#816bff", "color:#fff", "cursor:pointer",
            "padding:10px 14px", "border-radius:8px", "font:bold 14px sans-serif",
            "box-shadow:0 2px 10px rgba(0,0,0,.3)"
        ].join(";");

        autoplayBox.textContent = "브라우저가 자동 재생을 막았습니다. 여기를 클릭하면 방장과 맞춰집니다.";
        autoplayBox.addEventListener("click", () => {
            autoplayBox.remove();
            autoplayBox = null;
            checkDrift();
        });
        (document.fullscreenElement || document.body).appendChild(autoplayBox); //전체화면이면 전체화면으로, 아니면 body에 붙임
    }

    //광고 감지
    //광고 중에는 inAd때문에 광고 영상의 재생/정지/탐색이 전송되지 않음
    //광고가 끝나면 1초 기다렸다가 상태를 보냄
    function checkAd() {
        const nowAd = !!adapter && adapter.isBusy();
        if (nowAd && !inAd) {
            console.log(`[파티] 광고 시작 -> 시청자는 ${lastMainTime ?? "현재"} 위치에서 정지`);
            sendEventToBackground('pause', true); // inAd = true로 바뀌기 전에 보냄
            inAd = true;
        } else if (!nowAd && inAd && !adEndTimer) {
            adEndTimer = setTimeout(() => {
                adEndTimer = null;
                if (adapter && adapter.isBusy()) return; // 그 사이 다음 광고 재생됨.
                inAd = false;
                console.log("[파티] 광고 끝");
                if (video) sendEventToBackground(video.paused ? 'pause' : 'play'); // 방장: 지금 본편 위치 전송, 시청자 : 없음
                checkDrift(); // 방장: 없음, 시청자: 방장 위치 따라잡기
            }, 1000);
        }
    }

    const adObserver = new MutationObserver(checkAd);
    
    function refreshPlayer() {
        // 연결이 끊겼으면 더 확인해도 소용없으므로 반복을 멈추고 안내만 띄움
        if (!isExtensionAlive()) {
            clearInterval(refreshTimer);
            // 플레이어 페이지에서만 안내 (라프텔 메인 화면 등에서는 굳이 띄우지 않음)
            if (adapter) showDisconnectedNotice();
            return;
        }

        const site = PartySites.getSiteByURL(location.href);
        adapter = site ? ADAPTERS[site.id] : null;

        const v = adapter ? adapter.findVideo() : null;
        if (v !== video) {
            if (video) detachVideoEvents(video);
            video = v;
            if (video) {
                attachVideoEvents(video);
                console.log(`[파티] ${site.name} 비디오 연결됨`);
                requestCurrentSync();
            }
        }

        if (adapter) checkHostVideo();
        else hideFollowButton();

        //광고 표시 요소가 바뀌면 알림
        const t = adapter ? adapter.adTarget() : null;
        if (t !== adTarget) {
            adObserver.disconnect();
            adTarget = t;
            if (t) adObserver.observe(t, { attributes: true, attributeFilter: ["class"] });
        }
        checkAd(); //1초마다 더 확인용 (observer를 놓친 경우 대비)

        if (pendingSync && video && adapter && !adapter.isBusy() && video.readyState >=1) {
            // 광고가 끝남 → 보류한 신호는 시간이 지났으므로 background 에서 현재 예상 상태를 다시 받음
            pendingSync = null;
            requestCurrentSync();
        }
    }

    // 비디오를 찾은 직후, 페이지 로딩 중 놓친 동기화 상태를 받아옵니다.
    function requestCurrentSync() {
        chrome.runtime.sendMessage({ type: "REQUEST_SYNC" }, (data) => {
            if (chrome.runtime.lastError || !data) return;
            receiveSync(data);
        });
    }

    const refreshTimer = setInterval(refreshPlayer, 1000);
    refreshPlayer();
    setInterval(checkDrift, CHECK_INTERVAL); // 시청자 싱크 주기적 확인

    /* 동기화 상태를 주기적으로 확인 하는 것으로 변경
    // 비디오를 찾은 직후, 페이지 로딩 중 놓친 동기화 상태를 받아옵니다.
    function requestCurrentSync() {
        chrome.runtime.sendMessage({ type: "REQUEST_SYNC" }, (data) => {
            if (chrome.runtime.lastError || !data) return;
            receiveSync(data);
        });
    }

    refreshPlayer();
    setInterval(refreshPlayer, 1000);
    */

    // ───────────────────────── 2. 백그라운드로 호스트 이벤트 전달 ─────────────────────────
    //adpause : 광고 시작 알림이면 true, adPause보내고 기본값을 false
    function sendEventToBackground(type, adPause = false) {
        // 동기화 중이거나 비디오 요소가 없거나 광고 중이면 중단
        if (isSyncing || !video || !adapter) return;
        if (!adPause && (inAd || adapter.isBusy())) return;

        // 크롬 런타임이 유효한지 확인 (확장 프로그램 컨텍스트가 아닐 때 오류 방지)
        if (!isExtensionAlive()) {
            showDisconnectedNotice();
            return;
        }

        const info = adapter.getInfo();

        chrome.runtime.sendMessage({
            type: "SEND_HOST_EVENT",
            data: {
                type: type,
                //time: video.currentTime,
                time: adPause ? lastMainTime : video.currentTime, // 광고중이면 마지막 시간, 아니라면 현재 시간
                playing: adPause ? false : !video.paused, // 재생 중인지 같이 보냄(가끔 재생/정지 동기화가 안 될 경우가 있었음)
                title: info.title,
                episode: info.episode
            }
        }, (response) => {
            if (chrome.runtime.lastError) {
                console.debug("전송 알림:", chrome.runtime.lastError.message);
                return;
            }
            if (response && response.status === "success") {
                console.log(`${type} 이벤트 전송 완료`);
            }
        });
    }

    // ───────────────────────── 3. 동기화 명령 적용 ─────────────────────────
    // 동기화를 적용하는 중(800ms)에 온 신호는 버리지 않고 마지막 것을 보관했다가 이어서 적용합니다.
    // 광고 중(유튜브)에는 pendingSync 로 보류했다가 광고가 끝나면 적용합니다.

    // 반환값: "success" | "pending" | "no_video"
    function receiveSync(data) {
        if (!video || !adapter) return "no_video";
        if (adapter.isBusy()) { pendingSync = data; return "pending"; }
        if (video.readyState < 1) { pendingSync = data; return "pending"; }
        if (isSyncing) { queuedSync = data; return "pending"; }
        applySync(data);
        return "success";
    }

    async function applySync(data) {
        isSyncing = true;
        try {
            // 0.5초 이하 차이는 탐색하지 않음 (끊김 방지)
            /*if (Math.abs(video.currentTime - data.time) > 0.5) {
                await adapter.seek(video, data.time);
            }*/
            //0.5초 이하 차이는 탐색하지 않음 (끊김 방지) + time이 숫자일 때만 탐색(없으면 정지/ 재생만)
            if (typeof data.time === "number" && Math.abs(video.currentTime - data.time) > 0.5) {
                await adapter.seek(video, data.time);
            }

            // 입장 직후 받는 lastState 는 type 대신 playing 값을 가질 수 있음
            /*
            if (data.type === "play" || data.playing === true) {
                await Promise.resolve(adapter.play(video)).catch(() => {
                    console.warn("자동 재생이 차단되었습니다. 화면을 한 번 클릭해주세요.");
                });
            } else if (data.type === "pause" || data.playing === false) {
                await adapter.pause(video);
            }
            console.log(`동기화: ${data.type}, 시간: ${data.time}`);
        } catch (e) {
            console.warn("동기화 적용 실패:", e);
        }*/
            //playing 값으로 판단하게 변경(seek 이벤트도 재생/ 정지 상태를 같이 맞춤)
            const shouldPlay = isPlayingState(data);
            if (shouldPlay === true) {
                await Promise.resolve(adapter.play(video)).catch((e) => {
                    //자동 재생 차단이면 화면에 클릭 안내
                    if (e && e.name === "NotAllowedError") showAutoplayNotice();
                    else console.warn("재생 실패:", e);
                });
            } else if (shouldPlay === false) {
                await adapter.pause(video);
            }
            console.log(`동기화: ${data.type}, 시간: ${data.time}`);
        } catch (e) {
            console.warn("동기화 적용 실패:", e);
        }

        clearTimeout(syncTimer);
        syncTimer = setTimeout(() => {
            isSyncing = false;
            if (queuedSync) {
                const next = queuedSync;
                queuedSync = null;
                receiveSync(next);
            }
        }, 800);
    }

    chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
             // 팝업이 "살아 있니?" 하고 물어보면 대답 (대답이 없으면 팝업이 새로고침 안내를 띄움)
        if (msg.type === "PING") {
            sendResponse({ ok: true, hasVideo: !!video }); // !!는 어떤 값이든 true나 false를 반환하기 위한 표현, 있으면 true 없으면 false 반환
            return;
        }
              // 방장이 시청자를 이 영상으로 옮긴 직후: 지금 재생 상태를 한 번 보내 줌
        if (msg.type === "SEND_CURRENT_STATE") {
            hideFollowButton();
            if (video) sendEventToBackground(video.paused ? 'pause' : 'play');
            sendResponse({ ok: true });
            return;
        }
        if (msg.type !== "video_sync") return;
        const status = receiveSync(msg.data);
        sendResponse({ status, receivedTime: msg.data.time });
    });
})();
