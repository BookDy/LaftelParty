// background.js
// try {
//     importScripts('./socket.io.min.js'); // 파일이 같은 폴더에 있어야 함
// } catch (e) {
//     console.error("라이브러리 로드 실패:", e);
// }

// let socket = null;
// let currentInfo = null;     //상태 저장용
// let timerInterval = null;


// //링크 가로채기
// chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {

//     if (currentInfo==null) {
//        const currentURL = tab.url || changeInfo.url;
//          if (currentURL && currentURL.includes("laftel.net/player")) {
//             const urlObj = new URL(currentURL);
//             const hostId = urlObj.searchParams.get('party');
//             const serverURL = urlObj.searchParams.get('serverURL');
//             if (hostId && serverURL) {
//                 currentInfo = {
//                     ...currentInfo,
//                     hostId: hostId,
//                     serverURL: serverURL
//                 };

//                 console.log("주소 세탁 및 재이동");

//                 const cleanURL = currentURL.split('?')[0]; // 쿼리 파라미터 제거
//                 chrome.tabs.update(tabId, { url: cleanURL }); //주소세탁
//             }



//         console.log(`현재 hostId : ${hostId}, serverURL : ${serverURL}`);
//     } else {
//         console.log(`주소 분석 실패 changeInfo.URL : ${currentURL}`);
//     }
//     }
// });





// chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {

//     console.log("받은 메시지:", msg); //디버깅용로그
//     // 1. 상태 확인
//     if (msg.type === "GET_STATUS") {
//         sendResponse(currentInfo);
//         return true;
//     }

//     // 2. 서버 연결 시도 (생성/참여)
//     // if (msg.type === "TRY_JOIN" || msg.type === "TRY_CREATE") {
//     if (msg.type === "TRY_CREATE") {
//         console.log("1. 연결 시도 메시지 수신:", msg); // 확인용 로그

//         try {
//             if (typeof io === "undefined") {
//                 console.error("2. 에러: io 라이브러리가 로드되지 않음");
//                 sendResponse({ status: "error", message: "라이브러리 로드 실패" });
//                 return true;
//             }

//             if (socket) socket.disconnect(); // 기존 연결이 있으면 끊기;

//             socket = io(msg.serverURL, {
//                 reconnection: true,                 //끊겼을 때 자동 재연결 활성화
//                 extraHeaders: {
//                     "Bypass-Tunnel-Reminder": "true" // ngrok 우회 헤더 (필요한 경우)"
//                 },
//                 transports: ['websocket']
//             });

//             socket.once("connect", () => {
//                 console.log("3.서버와 진짜로 연결됨! ID:", socket.id);
//                 chrome.tabs.query({ url: "*://*.laftel.net/player*" }, (tabs) => {

//                     if (tabs.length === 0) {
//                         console.log("라프텔 탭을 찾지 못했습니다. (권한 설정이나 페이지 주소를 확인하세요)");
//                         return;
//                     }

//                     tabs.forEach(tab => {
//                         //탭의 URL이 라프텔인지 확인, tab .url이 undefined일 수 있으므로 안전하게 체크
//                         console.log(`라프텔 탭 발견 (ID: ${tab.id}), 메시지 전송 중...`);

//                         //const event = msg.type === "TRY_CREATE" ? "create_room" : "join_room";
//                         const event = "create_room"; // 방 생성으로 고정, 참여는 라프텔 플레이어에서 링크로 하도록 유도";
//                         //socket.emit(event, { room: msg.room, pw: msg.pw }, (res) => {
//                         socket.emit(event, { LaftelURL: tab.url, ServerURL: msg.serverURL }, (res) => {
//                             console.log("서버 응답 도착:", res);
//                             currentInfo = {
//                                 ...currentInfo,
//                                 LaftelTabId : tab.id,
//                                 LaftelURL: tab.url,
//                                 inviteURL: res.inviteURL, // 방 초대 URL
//                                 hostId : res.hostId,
//                                 role: res.role // 서버에서 내려주는 역할 (host/viewer)
//                             };

//                             /*console.log("inviteURL로 이동");

//                             if (res.inviteURL) {
//                                 chrome.tabs.update(tab.id, { url: res.inviteURL }, (updatedTab) => {
//                                     console.log("탭 URL 업데이트 완료:", updatedTab.url);
//                                 });
//                             }*/

//                             sendResponse(res);
//                         });

//                     });
//                 });


//                 /*// [추가] 서버에서 보내는 동기화 이벤트를 직접 감시해야 합니다!
//                 socket.on("video_sync", (serverData) => {
//                     console.log("서버로부터 동기화 신호 수신:", serverData);

//                     currentInfo.lastTime = serverData.time;
//                     currentInfo.isPlaying = serverData.type === 'play';
//                     currentInfo.title = serverData.title; // 제목 업데이트
//                     currentInfo.episode = serverData.episode; // 화수 업데이트

//                     // 재생 상태에 따라 백그라운드 자체 타이머 가동
//                     clearInterval(timerInterval);

//                     if (currentInfo.isPlaying) {
//                         timerInterval = setInterval(() => {
//                             if (currentInfo) currentInfo.lastTime += 1;
//                         }, 1000);
//                     }

//                     // 현재 라프텔 탭을 찾아 전송
//                     chrome.tabs.query({ url: "*://*.laftel.net/player*" }, (tabs) => {

//                         if (tabs.length === 0) {
//                             console.log("라프텔 탭을 찾지 못했습니다. (권한 설정이나 페이지 주소를 확인하세요)");
//                             return;
//                         }

//                         tabs.forEach(tab => {
//                                 console.log(`라프텔 탭 발견 (ID: ${tab.id}), 메시지 전송 중...`);

//                                 chrome.tabs.sendMessage(tab.id, {
//                                     type: "video_sync", // 컨텐트 스크립트가 기다리는 타입명
//                                     data: serverData     // 서버에서 받은 {time, playing, title...} 객체
//                                 }, (response) => {
//                                     if (chrome.runtime.lastError) {
//                                         // Content Script가 아직 로드 안 됐거나 페이지가 유효하지 않을 때 발생
//                                         console.warn(`탭 ${tab.id} 전송 실패:`, chrome.runtime.lastError.message);
//                                     } else {
//                                         console.log(`탭 ${tab.id} 동기화 성공!`);
//                                         console.log("탭 응답:", response); // 디버깅용 응답 로그
//                                     }
//                                 });
//                         });
//                     });
//                 });*/

//             });

//             socket.once("connect_error", (err) => {
//                 console.error("서버 연결 실패:", err.message);
//                 sendResponse({ status: "error", message: "서버 연결 실패" });
//             });

//             return true;
//         } catch (e) {
//             console.error("런타임 에러 발생:", e);
//             sendResponse({ status: "error", message: e.message });
//         }
//         return true;
//     }
//     else if (msg.type === "TRY_JOIN")
//     {
//         console.log("1. 참여 시도 메시지 수신:", msg); // 확인용 로그
//         //if (socket) socket.disconnect(); // 기존 연결이 있으면 끊기;

//         try {
//             if (typeof io === "undefined") {
//                 console.error("2. 에러: io 라이브러리가 로드되지 않음");
//                 sendResponse({ status: "error", message: "라이브러리 로드 실패" });
//                 return true;
//             }
//             if (currentInfo && currentInfo.serverURL) {
//                 console.log("3. 서버 URL 확인됨, 연결 시도:", currentInfo.serverURL);
//                 socket = io(currentInfo.serverURL, {
//                     reconnection: true,                 //끊겼을 때 자동 재연결 활성화
//                     extraHeaders: {
//                         "Bypass-Tunnel-Reminder": "true" // ngrok 우회 헤더 (필요한 경우)"
//                     },
//                     transports: ['websocket']
//                 });
//             } else {
//                 console.log("3. 서버 URL이 없어서 연결 시도하지 않음");
//                 return false; // currentInfo나 serverURL이 없으면 연결 시도하지 않음
//             }


//             socket.once("connect", () => {
//                 console.log("3.서버와 진짜로 연결됨! ID:", socket.id);
//                 // [추가] 서버에서 보내는 동기화 이벤트를 직접 감시해야 합니다!
//                 socket.on("video_sync", (serverData) => {
//                     console.log("서버로부터 동기화 신호 수신:", serverData);
//                     /*
//                     currentInfo.lastTime = serverData.time;
//                     currentInfo.isPlaying = serverData.type === 'play';
//                     currentInfo.title = serverData.title; // 제목 업데이트
//                     currentInfo.episode = serverData.episode; // 화수 업데이트
//                     */

//                     currentInfo = {
//                         ...currentInfo,
//                         lastTime : serverData.time,
//                         isPlaying : serverData.type === 'play',
//                         title : serverData.title,
//                         episode : serverData.episode
//                     };

//                     // 재생 상태에 따라 백그라운드 자체 타이머 가동
//                     clearInterval(timerInterval);

//                     if (currentInfo.isPlaying) {
//                         timerInterval = setInterval(() => {
//                             if (currentInfo) currentInfo.lastTime += 1;
//                         }, 1000);
//                     }

//                     // 현재 라프텔 탭을 찾아 전송
//                     chrome.tabs.query({ url: "*://*.laftel.net/player*" }, (tabs) => {

//                         if (tabs.length === 0) {
//                             console.log("라프텔 탭을 찾지 못했습니다. (권한 설정이나 페이지 주소를 확인하세요)");
//                             return;
//                         }

//                         tabs.forEach(tab => {
//                             console.log(`라프텔 탭 발견 (ID: ${tab.id}), 메시지 전송 중...`);

//                             chrome.tabs.sendMessage(tab.id, {
//                                 type: "video_sync", // 컨텐트 스크립트가 기다리는 타입명
//                                 data: serverData     // 서버에서 받은 {time, playing, title...} 객체
//                             }, (response) => {
//                                 if (chrome.runtime.lastError) {
//                                     // Content Script가 아직 로드 안 됐거나 페이지가 유효하지 않을 때 발생
//                                     console.warn(`탭 ${tab.id} 전송 실패:`, chrome.runtime.lastError.message);
//                                 } else {
//                                     console.log(`탭 ${tab.id} 동기화 성공!`);
//                                     console.log("탭 응답:", response); // 디버깅용 응답 로그
//                                 }
//                             });
//                         });
//                     });
//                 });


//                 const event = "join_room"; // 참여는 라프텔 플레이어에서 링크로 하도록 유도
//                 socket.emit(event, { hostId: currentInfo.hostId }, (res) => {
//                     console.log("서버 응답 도착:", res);
//                     currentInfo = {
//                         LaftelURL: res.LaftelURL,
//                         inviteURL: res.inviteURL, // 방 초대 URL
//                         hostId: res.hostId,
//                         role: res.role // 서버에서 내려주는 역할 (host/viewer)
//                     };

//                     sendResponse({
//                         status: "success",
//                         ...res
//                     });

//                 });

//             });

//             socket.once("connect_error", (err) => {
//                 console.error("서버 연결 실패:", err.message);
//                 sendResponse({ status: "error", message: "서버 연결 실패" });
//             });

//             socket.on("disconnect", (reason) => {
//                 console.error("소켓 연결 끊김!! 사유:", reason);
//                 if (reason === "io server disconnect") {
//                     // 서버에서 강제로 끊은 경우 재연결 시도
//                     socket.connect();
//                 }
//             });



//             return true;


//         } catch (e) {
//                 console.error("런타임 에러 발생:", e);
//             sendResponse({ status: "error", message: e.message });

//             return false;
//         }

//         return true;
//     } else if (msg.type === "CHECK_JOIN")
//     {
//         if (currentInfo && currentInfo.hostId) {
//             sendResponse({ hostId: currentInfo.hostId });
//             console.log("현재 hostId:", currentInfo.hostId); //디버깅용 로그
//         } else {
//             sendResponse({ hostId: null });
//         }
//     }


//     // 3. 호스트 이벤트 전송 (이 로직은 반드시 addListener 내부에 있어야 함)
//     if (msg.type === "SEND_HOST_EVENT") {
//         console.log(`현재 역할 : ${currentInfo?.role}`); //디버깅용 로그
//         if (socket && currentInfo?.role === 'host') {       //호스트인지 확인. currentInfo가 null일 때 오류 방지 위해 옵셔널 체이닝 사용(?붙인것)
//             console.log("받은 데이터 확인", msg.data); //디버깅용로그
//             currentInfo.lastTime = msg.data.time;
//             currentInfo.isPlaying = (msg.data.type === 'play');
//             currentInfo.title = msg.data.title; // 제목 업데이트
//             currentInfo.episode = msg.data.episode; // 화수 받은 데이터 확인업데이트

//             clearInterval(timerInterval);

//             if (currentInfo.isPlaying) {
//                 timerInterval = setInterval(() => {
//                     if (currentInfo) currentInfo.lastTime += 1;
//                 }, 1000);
//             }

//             //서버로 전송
//             socket.emit("host_event", {
//                 hostId : currentInfo.hostId,
//              ...msg.data
//             });

//             console.log("보낸 데이터 확인", currentInfo); //디버깅용로그
//             sendResponse({ status: "success" });

//         }
//         return true;
//      }





//     // 4. 접속 해제
//     if (msg.type === "DISCONNECT") {
//         if (socket) {
//             socket.disconnect();
//             socket = null;
//             if (currentInfo) {
//                 chrome.tabs.update(currentInfo.LaftelTabId, { url: currentInfo.LaftelURL }, (updatedTab) => {
//                     console.log("탭 URL 업데이트 완료:", updatedTab.url);
//                 });

//                 currentInfo = null;
//             }

//         }
//         sendResponse({ status: "success" });


//         return true;
//     }

//     return true;


//     //굳이 필요한가? 어차피 서버 동기화 신호 오면 동기화 됨.
//     //// background.js의 메시지 리스너 안에 추가
//     //if (msg.type === "UPDATE_INFO") {
//     //    if (currentInfo) {
//     //        currentInfo.title = msg.data.title;
//     //        currentInfo.episode = msg.data.episode;
//     //    }
//     //}


// });


// background.js (싱크 미수신 버그 수정)
try {
    importScripts('./socket.io.min.js');
    importScripts('./sites.js');         // 지원 사이트 목록 (라프텔/넷플릭스/유튜브)
} catch (e) {
    console.error("라이브러리 로드 실패:", e);
}

let socket = null;
let currentInfo = null;   // { role, serverURL, hostId, hostKey, LaftelTabId, LaftelURL, inviteURL, lastTime, isPlaying, title, episode }
let lastSync = null;      // 시청자: 마지막으로 받은 동기화 신호 { ...data, at }
let timerInterval = null;
let pendingReply = null;  // 팝업/컨텐트의 TRY_CREATE·TRY_JOIN 응답 대기
const MAX_RECONNECT = 10; // 재연결 최대 시도 횟수 10회면 대략 40초, 안 되면 방 정리
let lastNotice = null; // 팝업에 한 번 보여 줄 안내 문구(예 : "서버 연결이 끊겨 방에서 나왔어요.")

// URL이 적절한 것 인지 확인
function cleanServerURL(raw) { 
    let u;
    try {
        u = new URL(String(raw || "").trim());
    } catch (e) {
        return null;
    }

    if (u.protocol !== 'https:' && u.protocol !== 'http:')
        return null;

    if (/(^|\.)(laftel\.net|netflix\.com|youtube\.com)$/.test(u.hostname))
        return null;

    return u.origin;
}

//data.playing이 있으면 그 값, 없으면 type으로 판단, 알 수 없으면 null
function isPlayingState(data) {
    if (!data) return null;
    if (typeof data.playing === 'boolean') return data.playing;
    if (data.type === 'play') return true;
    if (data.type === 'pause') return false;
    return null;
}


// ---------------------------------------------------------------
// [수정] MV3 서비스 워커는 잠들었다 깨어나면 전역 변수가 모두 사라진다고 함. 정보를 storage에 저장 필요
//        방 정보를 chrome.storage.session 에 저장했다가 복구
//        (manifest.json 의 permissions 에 "storage" 가 필요)
// ---------------------------------------------------------------

const store = chrome.storage && chrome.storage.session;

function saveInfo() {
    if (store) store.set({ currentInfo, lastSync, lastNotice }).catch(() => { });
}

const ready = (store ? store.get(['currentInfo', 'lastSync', 'lastNotice']) : Promise.resolve({}))
    .then((saved) => {//저장소에 있으면 읽어오고 없으면 빈 객체를 읽어 오고 나서 함수 실행
        if (saved.lastNotice && !lastNotice) lastNotice = saved.lastNotice;    //팝업 시 안내 문구, 기존 문구가 있을 시 그대로 둠, background가 꺼졌을 때 팝업 내용 저장용
        if (saved.currentInfo && !currentInfo) {        //저장된 방 정보는 있는데 지금 메모리에 없으면 복구
            currentInfo = saved.currentInfo;
            lastSync = saved.lastSync || null;
            console.log("저장된 방 정보 복구:", currentInfo);
            if (currentInfo.serverURL && currentInfo.hostId) connectSocket();
        }
    })
    .catch((e) => console.warn("상태 복구 실패:", e));

function replyOnce(res) {
    if (pendingReply) {
        const r = pendingReply;
        pendingReply = null;
        try { r(res); } catch (e) { /* 팝업이 이미 닫힘 */ }
    }
}

function startTimer() {
    clearInterval(timerInterval);
    if (currentInfo && currentInfo.isPlaying) {
        timerInterval = setInterval(() => { if (currentInfo) currentInfo.lastTime += 1; }, 1000);
    }
}

// ---------------------------------------------------------------
//   예전 코드는 socket.once("connect") 안에서만 방에 들어갔다 => 재연결의 경우가 빠짐
//   socket.io 는 재연결되면 새 socket.id 를 받고 서버의 방에서도 빠지기 때문에,
//   한 번이라도 끊겼다 붙으면 방에 '들어가 있는 것처럼 보이지만' 신호를 못 받았습니다.
//   이제 connect 이벤트(최초 + 모든 재연결)마다 방에 다시 들어가게함 => 재연결이 안되서 중간에 방장의 신호를 못 받던 것 수정
// ---------------------------------------------------------------
function connectSocket() {
    if (typeof io === "undefined") {
        replyOnce({ status: "error", message: "라이브러리 로드 실패" });
        return;
    }
    //서버 주소 확인 용
    if (!cleanServerURL(currentInfo?.serverURL)) {
        console.warn("잘못된 서버 주소라 접속하지 않습니다:", currentInfo?.serverURL);
        replyOnce({ status: "error", message: "서버 주소가 올바르지 않아요" });
        leaveRoom(false, "서버 주소가 올바르지 않아 방에서 나왔어요. 서버 주소(https://...ngrok-free.dev)를 다시 확인해 주세요.");
        return;
    }

    if (socket) {
        socket.removeAllListeners();
        socket.disconnect();
    }

    let everConnected = false; //한 번이라도 연결된 적 있는지(재연결 확인용)
    socket = io(currentInfo.serverURL, {
        reconnection: true,
        reconnectionAttempts: MAX_RECONNECT, //재접속 최대 횟수(무제한 허용 x => 서버가 꺼짐 등을 확인 위함)
        forceNew:true,                      //연결할 때마다 새로 만들기(이전 연결의 재시도가 남지 않게) // io를 새로 부르기(방 만들기, 방들어가기 등 새로운 사용자로 생성될 때)만 재연결 횟수 리셋, 방 재연결 시에만 재연결 횟수 카운트
        reconnectionDelayMax: 5000,
        extraHeaders: { "Bypass-Tunnel-Reminder": "true", "ngrok-skip-browser-warning": "true" },
        transports: ['websocket']
    });

    socket.on("connect", () => {
        console.log("서버 연결됨 ID:", socket.id);
        everConnected = true;
        setConnState("connected");
        enterRoom();
    });

    socket.on("connect_error", (err) => {
        console.error("서버 연결 실패:", err.message);
        //처음부터 못 만들면 바로 정리, 이전에는 계속 접속 시도 했음.
        const giveUp = !everConnected && pendingReply && currentInfo?.role === 'host';
        replyOnce({ status: "error", message: "서버 연결 실패(주소가 맞는지, 서버가 켜져 있는지 확인): " + err.message });
        if (giveUp) leaveRoom(false);
    });

    socket.on("disconnect", (reason) => {
        console.warn("소켓 연결 끊김:", reason);

        if (!currentInfo) return;
        setConnState("reconnecting", 0); // 팝업에 연결 끊김 표시
        // 서버에서 끊긴 경우 자동 재연결이 되지 않으므로 직접 다시 연결
        if (reason === "io server disconnect" && currentInfo) socket.connect();
    });

    socket.io.on("reconnect_attempt", (attempt) => {
        console.log(`재연결 시도 ${attempt}/${MAX_RECONNECT}`);
        setConnState("reconnecting", attempt);
    });

 
    socket.io.on("reconnect_failed", () => {
        console.warn("재연결 실패: 서버와 연결할 수 없습니다. 방을 정리합니다.");
        leaveRoom(false, "서버 연결이 끊겨 방에서 나왔어요. 서버가 켜져있는 지 확인 후 다시 방을 생성하시거나 참가하세요.");
    });

    socket.on("server_shutdown", () => {
        console.warn("서버가 종료되었습니다.");
        leaveRoom(false, "서버가 종료되어 방에서 나왔어요. 서버를 다시 켠 뒤 방을 새로 만들어주세요.");
    });

    socket.on("video_sync", (data) => {
        if (currentInfo?.role !== 'viewer') return;
        applySync(data);
    });

    // [추가] 방장이 다른 영상으로 이동 → 시청자 탭도 같은 영상으로 이동
    socket.on("video_changed", ({ url } = {}) => {
        if (currentInfo?.role !== 'viewer') return;
        followHostVideo(url);
    });

    socket.on("room_error", (err) => {
        console.warn("서버가 이벤트를 거부함:", err);
    });

    socket.on("room_closed", () => {
        console.log("방장이 방을 닫았습니다.");
        leaveRoom(false);
    });
}

function enterRoom() {
    if (!socket || !currentInfo) return;

    if (currentInfo.role === 'host') {
        // hostId/hostKey 가 있으면 서버가 기존 방을 되돌려 줍니다 (재연결).
        socket.emit("create_room", {
            LaftelURL: currentInfo.LaftelURL,
            ServerURL: currentInfo.serverURL,
            hostId: currentInfo.hostId,
            hostKey: currentInfo.hostKey
        }, (res) => {
            console.log("create_room 응답:", res);
            if (res.status !== "success") return replyOnce(res);
            if (currentInfo.hostId && currentInfo.hostId !== res.hostId) {
                console.warn("기존 방이 사라져 새 방이 만들어졌습니다. 초대 링크를 다시 보내야 합니다.");
                lastNotice = "서버가 다시 켜져서 새 방이 만들어졌어요. 초대 링크를 다시 보내주세요.";
            }
            // 유튜브(?v=) 주소도 깨지지 않도록 초대 링크를 여기서 다시 만듦
            const inviteURL = PartySites.buildInviteURL(currentInfo.LaftelURL, res.hostId, currentInfo.serverURL);
            currentInfo = { ...currentInfo, hostId: res.hostId, hostKey: res.hostKey, inviteURL };
            res.inviteURL = inviteURL;
            saveInfo();
            // 끊겨 있던 동안의 마지막 상태를 다시 보내서 시청자를 맞춰 줍니다.
            if (currentInfo.lastSent) {
                socket.emit("host_event", { ...currentInfo.lastSent, hostId: currentInfo.hostId });
            }
            replyOnce(res);
        });
    } else if (currentInfo.role === 'viewer') {
        socket.emit("join_room", { hostId: currentInfo.hostId }, (res) => {
            console.log("join_room 응답:", res);
            if (res.status !== "success") {
                replyOnce(res);
                if (res.status === "no_room") leaveRoom(false, "방이 없어졌어요. 방장에게 새 초대 링크를 받아주세요.");
                return;
            }
            //예전 링크로 들어왔는데 방장이 다른 비디오로 넘어갔다면 그 화로 이동
            if (res.LaftelURL && currentInfo.LaftelURL && !PartySites.isSameVideo(res.LaftelURL, currentInfo.LaftelURL)) {
                currentInfo = { ...currentInfo, inviteURL: res.inviteURL };
                followHostVideo(res.LaftelURL);
                replyOnce(res);
                return;
            }
            // [변경] 예전에는 여기서 currentInfo 를 통째로 덮어써서 serverURL 이 사라졌음->수정
            currentInfo = { ...currentInfo, inviteURL: res.inviteURL, LaftelURL: res.LaftelURL || currentInfo.LaftelURL }; // LaftelURL: res.LaftelURL || currentInfo.LaftelURL는 res가 Null이 아니면 res껄, null이면 currentInfo껄 저장
            saveInfo();
            // [변경] 입장(또는 재입장) 즉시 현재 재생 상태로 맞춥니다. => 들어오는 즉시 싱크 수정
            if (res.lastState) applySync(res.lastState);
            replyOnce(res);
        });
    }
}

// 시청자가 싱크를 맞춤, 싱크정보도 저장
function applySync(data) {
    lastSync = { ...data, at: Date.now() };
    currentInfo = {
        ...currentInfo,
        lastTime: data.time,
        //isPlaying: data.type === 'play',
        //seek일 때는 playing값으로 판단, 알 수 없으면 이전 상태 유지
        isPlaying: isPlayingState(data) ?? currentInfo?.isPlaying ?? false, // ??널 연산자 왼쪽이 null이 아니면 왼쪽 값, null이면 오른쪽 값을 씀. ||와 차이점은 false가 아닌 null인지만 본다는 것.
        title: data.title,
        episode: data.episode
    };
    saveInfo();
    startTimer();
    sendToLaftelTabs({ type: "video_sync", data });
}

// ---------------------------------------------------------------
// [추가] 시청자: 방장이 보낸 새 영상 주소로 내 플레이어 탭을 이동
//   - 지원 사이트의 플레이어 주소(https)가 아니면 무시합니다 (이상한 주소로 끌려가지 않도록).
//   - 소켓 연결과 방 정보는 background 에 그대로 있으므로 방을 새로 만들/들어갈 필요가 없습니다.
// ---------------------------------------------------------------
function followHostVideo(url) {
    let u;
    try { u = new URL(url); } catch (e) { return; }
    if (u.protocol !== 'https:' || !PartySites.getSiteByURL(url)) {
        console.warn("허용되지 않는 영상 주소라 이동하지 않습니다:", url);
        return;
    }
    const cleanURL = PartySites.cleanPartyURL(url);
    lastSync = null; // 이전 화의 재생 위치로 맞추지 않도록 비움
    currentInfo = { ...currentInfo, LaftelURL: cleanURL, lastTime: 0, isPlaying: false, title: null, episode: null };
    saveInfo();
    startTimer();

    const go = (tabId) => chrome.tabs.update(tabId, { url: cleanURL }, () => void chrome.runtime.lastError);
    const tabId = currentInfo.LaftelTabId;
    chrome.tabs.get(tabId ?? -1, (tab) => {
        if (!chrome.runtime.lastError && tab) {
            if (tab.url && PartySites.isSameVideo(tab.url, cleanURL)) return; // 이미 그 영상이면 새로고침 안 함
            return go(tab.id);
        }
        // 원래 탭을 닫았으면 열려 있는 플레이어 탭을 쓰고, 그것도 없으면 새 탭을 엽니다.
        chrome.tabs.query({ url: PartySites.PLAYER_TAB_PATTERNS }, (tabs) => {
            if (tabs.length) {
                currentInfo.LaftelTabId = tabs[0].id;
                saveInfo();
                return go(tabs[0].id);
            }
            chrome.tabs.create({ url: cleanURL }, (t) => {
                if (t && currentInfo) { currentInfo.LaftelTabId = t.id; saveInfo(); }
            });
        });
    });
    console.log("방장을 따라 새 영상으로 이동:", cleanURL);
}

// ---------------------------------------------------------------
// [추가] 방장: 지금 보고 있는 영상으로 시청자들을 이동시킴
// ---------------------------------------------------------------
function hostChangeVideo(tab, sendResponse) {
    if (currentInfo?.role !== 'host') return sendResponse({ status: "not_host" });
    if (!tab || !tab.url || !PartySites.getSiteByURL(tab.url)) {
        return sendResponse({ status: "error", message: "지원하는 플레이어 페이지가 아닙니다" });
    }
    if (!socket || !socket.connected) {
        return sendResponse({ status: "error", message: "서버와 연결되어 있지 않습니다" });
    }
    const url = PartySites.cleanPartyURL(tab.url);
    socket.emit("change_video", { hostId: currentInfo.hostId, hostKey: currentInfo.hostKey, url }, (res) => {
        if (!res || res.status !== "success") return sendResponse(res || { status: "error" });
        currentInfo = {
            ...currentInfo,
            LaftelTabId: tab.id,
            LaftelURL: url,
            inviteURL: PartySites.buildInviteURL(url, currentInfo.hostId, currentInfo.serverURL),
            lastSent: null,
            lastTime: 0
        };
        saveInfo();
        // 방장 페이지에게 "지금 재생 상태를 한 번 보내 줘" → 시청자가 새 화에서 같은 위치로 맞춰짐
        chrome.tabs.sendMessage(tab.id, { type: "SEND_CURRENT_STATE" }, () => void chrome.runtime.lastError);
        sendResponse({ status: "success", inviteURL: currentInfo.inviteURL });
    });
}

//방장의 예상위치
function estimatedSync() {
    if (!lastSync) return null;
    const elapsed = isPlayingState(lastSync) === true ? (Date.now() - lastSync.at) / 1000 : 0;
    return { ...lastSync, time: lastSync.time + elapsed };
}

//라프텔 뿐만 아니라 다른 지원 사이트에도 전달
function sendToLaftelTabs(message) {
    chrome.tabs.query({ url: PartySites.PLAYER_TAB_PATTERNS }, (tabs) => {
        if (!tabs.length) return console.log("플레이어 탭을 찾지 못했습니다.");
        tabs.forEach((tab) => {
            chrome.tabs.sendMessage(tab.id, message, () => {
                if (chrome.runtime.lastError) {
                    // 페이지 로딩 중이면 실패할 수 있음. 컨텐트 스크립트가 로드 후 REQUEST_SYNC 로 다시 받아 갑니다.
                    console.warn(`탭 ${tab.id} 전송 실패:`, chrome.runtime.lastError.message);
                }
            });
        });
    });
}


//[추가] 연결 상태를 currentInfo에 적어둠->팝업이 GET_STATUS로 읽어서 표시
function setConnState(state, attempt) {
    if (!currentInfo) return;
    currentInfo.connState = state;
    currentInfo.reconnectAttempt = attempt || 0;
    saveInfo();
}

//방 나가기/ 방장이 나가면 방 삭제
function leaveRoom(notifyServer, notice) {
    if (socket) {
        if (notifyServer && currentInfo?.role === 'host') {
            socket.emit("close_room", { hostId: currentInfo.hostId, hostKey: currentInfo.hostKey });
        }
        socket.removeAllListeners();
        socket.disconnect();
        socket = null;
    }
    clearInterval(timerInterval);
    currentInfo = null;
    lastSync = null;
    if (notice) lastNotice = notice;
    saveInfo();
}

// ---------------------------------------------------------------
// currentInfo가 null + 이전 방 정보가 남아있어도 새 초대 링크를 받을 수 있게 교환
// ---------------------------------------------------------------
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    const currentURL = changeInfo.url || tab.url;
    if (!currentURL || !PartySites.getSiteByURL(currentURL)) return;

    let urlObj;
    try { urlObj = new URL(currentURL); } catch (e) { return; }
    const hostId = urlObj.searchParams.get('party');
    const serverURL = urlObj.searchParams.get('serverURL');
    if (!hostId || !serverURL) return;

    ready.then(() => {
        const cleanURL = PartySites.cleanPartyURL(currentURL); // party/serverURL만 제거 (유튜브 ?v= 유지)
        if (currentInfo?.role === 'viewer' && currentInfo.hostId === hostId) {
            return; // 같은 링크에 대한 중복 이벤트
        }
        if (currentInfo && socket) leaveRoom(true); // 다른 방에 있었다면 나감

        currentInfo = { role: 'viewer', hostId, serverURL, LaftelTabId: tabId, LaftelURL: cleanURL };
        saveInfo();
        console.log(`초대 링크 인식: 방 ${hostId}, 서버 ${serverURL}`);

        // 컨텐트 스크립트를 기다리지 않고 바로 접속합니다.
        connectSocket();
        chrome.tabs.update(tabId, { url: cleanURL }); // 주소 세탁
    });
});

// ---------------------------------------------------------------
// 메시지 처리 (서비스 워커가 깨어난 직후에도 복구가 끝난 뒤 처리)
// ---------------------------------------------------------------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    ready.then(() => handleMessage(msg, sender, sendResponse));
    return true;
});

function handleMessage(msg, sender, sendResponse) {
    switch (msg.type) {
        case "GET_STATUS":
            return sendResponse(currentInfo);


        case "GET_NOTICE": {
            const notice = lastNotice; //case 안에서 const 쓸 때 {} 쓰면 좋음, 다른 case에서 덧씌워질 가능성 있음.
            lastNotice = null;
            saveInfo();
            return sendResponse({ notice });
        }

        case "TRY_CREATE":
            if (typeof PartySites === "undefined") return sendResponse({ status: "error", message: "sites.js 파일이 확장프로그램 폴더에 없습니다." });
            if (!msg.serverURL) return sendResponse({ status: "error", message: "서버 주소를 입력해주세요." });
            if (!cleanServerURL(msg.serverURL)) return sendResponse({ status: "error", message: "서버 주소가 아니에요, 영상 주소나 초대 링크가 아니라 서버주소를 넣어주세요." });
            chrome.tabs.query({ url: PartySites.PLAYER_TAB_PATTERNS }, (tabs) => {
                if (!tabs.length) {
                    return sendResponse({ status: "error", message: "지원하는 플레이어 탭(라프텔/넷플릭스/유튜브)이 없습니다" });
                }
                // 여러 개면 활성 탭 우선 (예전에는 탭마다 방을 하나씩 만들었음)
                const tab = tabs.find(t => t.active) || tabs[0];
                if (socket) leaveRoom(true);
                currentInfo = {
                    role: 'host',
                    serverURL: cleanServerURL(msg.serverURL),
                    LaftelTabId: tab.id,
                    LaftelURL: PartySites.cleanPartyURL(tab.url)
                };
                replyOnce({ status: "error", message: "새 요청으로 대체됨" });
                pendingReply = sendResponse;
                connectSocket();
            });
            return;

        case "TRY_JOIN":
            // 초대 링크 인식 시 background 가 이미 접속을 시작합니다.
            if (!currentInfo || currentInfo.role !== 'viewer' || !currentInfo.serverURL) {
                return sendResponse({ status: "no_invite" });
            }
            if (socket && socket.connected && currentInfo.inviteURL) {
                return sendResponse({ status: "success", role: "viewer", hostId: currentInfo.hostId });
            }
            replyOnce({ status: "error", message: "새 요청으로 대체됨" });
            pendingReply = sendResponse;
            if (!socket) connectSocket();
            return;

        case "CHECK_JOIN":
            return sendResponse({ hostId: currentInfo?.role === 'viewer' ? currentInfo.hostId : null });

        case "REQUEST_SYNC":
            // 컨텐트 스크립트가 비디오를 찾은 뒤 현재 상태를 받아 감 (페이지 로딩 중 놓친 신호 보정)
            return sendResponse(currentInfo?.role === 'viewer' ? estimatedSync() : null);

        case "SEND_HOST_EVENT":
            if (currentInfo?.role !== 'host') return sendResponse({ status: "not_host" });
                   //  방장이 보고 있는 사이트와 시청자가 보고 있는 사이트(영상)이 다르다면 보내지 않음
            if (sender.tab && sender.tab.url && currentInfo.LaftelURL
                && !PartySites.isSameVideo(sender.tab.url, currentInfo.LaftelURL)) {
                return sendResponse({ status: "other_video" });
            }
            //광고 시작 알림은 time이 없을 수 있음-> 숫자일 때만 저장
            if (typeof msg.data.time === 'number') currentInfo.lastTime = msg.data.time;
            //currentInfo.lastTime = msg.data.time;
            currentInfo.isPlaying = isPlayingState(msg.data) ?? currentInfo.isPlaying;
            currentInfo.title = msg.data.title;
            currentInfo.episode = msg.data.episode;
            currentInfo.lastSent = msg.data;
            saveInfo();
            startTimer();
            // 끊겨 있는 동안에는 보내지 않고, 재연결 후 enterRoom 에서 lastSent 를 보냅니다.
            if (socket && socket.connected && currentInfo.hostId) {
                socket.emit("host_event", { ...msg.data, hostId: currentInfo.hostId });
                return sendResponse({ status: "success" });
            }
            return sendResponse({ status: "queued" });

        case "HOST_CHANGE_VIDEO": //다른 영상으로 변경
            // 페이지 안의 버튼이면 그 탭, 팝업 버튼이면 팝업이 알려 준 탭(현재 보고 있는 탭)
            if (sender.tab) return hostChangeVideo(sender.tab, sendResponse);
            chrome.tabs.get(msg.tabId ?? -1, (tab) => {
                if (chrome.runtime.lastError) return sendResponse({ status: "error", message: "탭을 찾지 못했습니다" });
                hostChangeVideo(tab, sendResponse);
            });
            return;

        case "GET_HOST_VIDEO_STATE": // 방장 비디오 확인용
            // 방장 페이지가 "내가 방의 영상과 다른 영상을 보고 있나?"를 물어봄 (안내 버튼 표시용)
            return sendResponse({
                isHost: currentInfo?.role === 'host' && !!currentInfo.hostId,
                sameVideo: !!(sender.tab && currentInfo?.LaftelURL && PartySites.isSameVideo(sender.tab.url, currentInfo.LaftelURL))
            });


        case "DISCONNECT": {
            const tabId = currentInfo?.LaftelTabId;
            const url = currentInfo?.LaftelURL;
            leaveRoom(true);
            if (tabId && url) chrome.tabs.update(tabId, { url }, () => void chrome.runtime.lastError);
            return sendResponse({ status: "success" });
        }

        default:
            return sendResponse(null);
    }
}
