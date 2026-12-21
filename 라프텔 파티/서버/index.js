// index.js (라프텔 파티 서버)
const http = require('http');
const crypto = require('crypto'); // 암호화 모듈 추가, 고유 방 번호를 랜덤으로 설정하기 위함.
const { Server } = require("socket.io"); // socket.io의 Server라는 속성만 Server라는 변수에 저장, 변수명 변경을 원한다면 Server:원하는 이름 이런 식으로 해도 됨.

const rooms = {};  // 기본 골자 rooms[roomId] = {LaftelURL, inviteURL, hostKey, hostSocketId, lastState, deleteTimer}
const MAX_ROOMS = 10; // 최대 방 개수 설정 / 방 개수 제한
const HOST_GRACE_MS = 2 * 60 * 1000; //방장이 끊겨도 2분간 방 유지(재연결 대기), 2분->120초->120000밀리세컨드
//let roomsCount = 0; room갯수 제거->코드 단순화

const server = http.createServer((req, res) => { // 서버 생성 함수
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('🚀 라프텔 파티 서버가 정상 작동 중입니다!');
});

/*const io = require("socket.io")(server, {
    cors: {
        origin: true, // 요청이 온 곳을 자동으로 허용
        methods: ["GET", "POST"],
        credentials: true
    },
    allowEIO3: true // 이전 버전 호환성 허용 (혹시 모를 라이브러리 버전 차이 대비)
}); 기존 io 정의 변경*/

const io = new Server(server, { // io 정의, 기존 const{Server} 변수 이용
    cors: {
        origin: true, // 요청이 온 곳을 자동으로 허용
        methods: ["GET", "POST"],
        credentials: true
    },
    allowEIO3: true // 이전 버전 호환성 허용 (혹시 모를 라이브러리 버전 차이 대비)
});

function formatTime(seconds) {
    seconds = Number(seconds) || 0; // 숫자로 변환하고 변환이 안되면 0, 자바스크립트의 경우 단순히 true, false 반환이 아니라 true 면 왼쪽, false면 오른쪽 값을 반환함.
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = Math.floor(seconds % 60);

    const displayH = h > 0 ? `${String(h).padStart(2, '0')}:` : ''; // 1시간 미만이면 '시' 생략 가능
    return `${displayH}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}


function newRoomId() { // 방 ID 생성 함수
    let id;
    do { id = crypto.randomBytes(6).toString('hex'); } while (rooms[id]);       //헷갈리기 쉬운 곳, 배열과 객체의 차이를 알아둘 것!
    return id;
}

// [추가] 방장이 "시청자도 이 영상으로 이동"을 눌렀을 때 받는 주소 검사.
// 아무 주소나 시청자에게 보내지 못하도록 지원 사이트의 플레이어 주소(https)만 허용합니다.
function isAllowedVideoURL(url) {
    let u;
    try { u = new URL(url); } catch (e) { return false; }
    if (u.protocol !== 'https:') return false;
    const h = u.hostname;
    if (/(^|\.)laftel\.net$/.test(h)) return u.pathname.startsWith('/player');
    if (/(^|\.)netflix\.com$/.test(h)) return u.pathname.startsWith('/watch/');
    if (/(^|\.)youtube\.com$/.test(h)) return u.pathname === '/watch' && u.searchParams.has('v');
    return false;
}

// [추가] 기존 쿼리(?v= 등)를 깨지 않고 초대 링크 만들기
function makeInviteURL(videoURL, roomId, serverURL) {
    try {
        const u = new URL(videoURL);
        u.searchParams.set("party", roomId);
        u.searchParams.set("serverURL", serverURL);
        return u.toString();
    } catch (e) {
        return `${videoURL}?party=${roomId}&serverURL=${encodeURIComponent(serverURL)}`;
    }
}

function currentState(room) { // 현재 방 상태를 알려줌, 동기화용, 마지막 이벤트 발생 이후 흐른 시간 보정
    const s = room.lastState;  // 방의 lastState
    if (!s) return null;       // lastState가 없으면 원하는 변수가 아님 -> null
    const elapsed = s.playing ? (Date.now() - s.at) / 1000 : 0; // 재생중일 때 경과된 시간 보정, 재생중이라면 현재 시간에 방 시간을 빼고 경과된 시간을 구하고, 재생시간이 아니라면 0 반환
    return { ...s, time : s.time + elapsed }; // 기존 room의 변수들에 time이라는 변수가 추가된 객체를 반환

}




io.on("connection", (socket) => {
    console.log(`\n[접속] 새로운 사용자 연결됨 (SocketID: ${socket.id})`);

    // 1. 방 생성 로그 추가
    //socket.on("create_room", ({ room, pw }, callback) => {
    //socket.on("create_room", ({ LaftelURL, ServerURL }, callback) // 기존
    socket.on("create_room", ({ LaftelURL, ServerURL, hostId, hostKey } = {}, callback = () => { }) => { // 방 생성시 로직, {...}={}의 뜻은 매개변수의 부족 등으로 인하여 제대로 된 할당이 안 되어있을 시 빈 변수들을 undefined로 바꿔줌, 오류로 인한 멈춤 방지, 재연결 시 hostID 와 hostKey로 기존 방을 되찾음.
        console.log(`\n[방 생성 시도]`);
        /*//console.log(`- 방 이름: ${room}`);
       // console.log(`- 비밀번호: ${pw}`);
        //console.log(`- 생성자 ID: ${socket.id}`);
        //console.log(`- 라프텔 주소: ${LaftelURL}`); 

        //if (rooms[room]) {
        //    console.log(`  => 결과: 실패 (이미 존재하는 방 이름)`);
        //    return callback({ status: "exists" });
        //}
        */

        if (hostId && rooms[hostId] && rooms[hostId].hostKey === hostKey) {//hostId와 그 hostId로 된 방이 있고, 그 방의 hostKey와 매개변수의 hostKey가 같다면 같은방 => 재연결[기존 방 복구] / 방장이 재연결시
            const room = rooms[hostId]; 
            clearTimeout(room.deleteTimer);
            room.deleteTimer = null;
            room.hostSocketId = socket.id; // 방장 socketId 리셋
            socket.data.roomId = hostId;
            socket.join(hostId); // 방 접속
            console.log(`[방장 재연결] 방 ${hostId} <- 방장의 새 socketId ${socket.id}`);
            return callback({ status: "success", role: "host", inviteURL: room.inviteURL, hostId, hostKey });   //방 생성이 아닌 기존 방에 재연결 시켜주고 함수 끝.
        }




        /*if (roomsCount > 10) {
            console.log(`  => 결과: 실패 (최대 방 개수 초과)`);
            return callback({ status: "full" });
        }*/

        if (Object.keys(rooms).length >= MAX_ROOMS) { // Object.keys()->객체의 속성이름을 배열로 만들어주는 함수, 여기선 rooms의 속성 이름을 배열로 만듦. 즉 rooms의 객체들로 배열을 만든 뒤 길이를 반환하는 함수
            console.log('[방 생성 실패] 최대 방 개수 초과');
            return callback({ status: "full" });
        }


        const roomId = newRoomId();
        const key = crypto.randomBytes(16).toString('hex');
        //const inviteURL = `${LaftelURL}?party=${socket.id}&serverURL=${ServerURL}`;
        //const inviteURL = `${LaftelURL}?party=${roomId}&serverURL=${encodeURIcomponent(ServerURL)}`; // encodeURIcomponent -> 문자열을 URL의 매개변수 값으로 안전하게 사용할 수 있도록 특수문자를 변환하는 내장함수
        const inviteURL = makeInviteURL(LaftelURL, roomId, ServerURL);
        rooms[roomId] = {
            LaftelURL,
            inviteURL,
            serverURL: ServerURL,
            hostKey: key,
            hostSocketId: socket.id,
            lastState: null,
            deleteTimer: null
        };

        /*//rooms[room] = {
        //    password: pw,
        //    hostId: socket.id,
        //    lastState: { time: 0, playing: false }
        //};

        rooms[socket.id] = {
            LaftelURL: LaftelURL,
            inviteURL : inviteURL,
            hostId: socket.id,
            lastState: { time: 0, playing: false }
        }*/

        /*socket.join(socket.id);
        console.log(`  => 결과: 성공 (방 생성 완료)`);
        callback({ status: "success", role: "host", inviteURL : inviteURL, hostId : socket.id });
        roomsCount++;*/

        socket.data.roomId = roomId;
        socket.join(roomId);
        console.log(`[방 생성] ${roomId}, 방장 ${socket.id}, 영상의 URL${LaftelURL}`);
        callback({ status: "success", role: "host", inviteURL: inviteURL, hostId: roomId, hostKey: key });
       
    });


    // 2. 방 참여 (재연결 시에도 클라이언트가 다시 호출함)
    socket.on("join_room", ({ hostId } = {}, callback = () => { }) => {
        console.log(`\n[방 참여 시도]`);
        //console.log(`- 방 이름: ${room}`);
        // console.log(`- 입력 비번: ${pw}`);
        //console.log(`- hostId: ${hostId}`);
        //console.log(`- 참여자 ID: ${socket.id}`);

        /*const targetRoom = rooms[hostId];

        if (!targetRoom) {
            console.log(`  => 결과: 실패 (존재하지 않는 방)`);
            return callback({ status: "no_room" });
        }*/

        const room = rooms[hostId];
        if (!room) {
            console.log(`  => 결과: 실패 (존재하지 않는 방)`);
            return callback({ status: "no_room" });
        }

        /*if (targetRoom.password !== pw) {
            console.log(`  => 결과: 실패 (비밀번호 불일치)`);
            return callback({ status: "wrong_pw" });
        }*/

        socket.data.roomId = hostId;
        socket.join(hostId);
        //console.log(`소켓 ${ socket.id } 가 방 ${ hostId } 에 들어감.현재 방 인원: ${io.sockets.adapter.rooms.get(hostId)?.size}`);
        console.log(`[참여] ${socket.id} → ${hostId}, 인원 ${io.sockets.adapter.rooms.get(hostId)?.size}, 현재 위치 ${room.lastState ? formatTime(currentState(room).time) : '시작 전'}`);
        ///callback({ status: "success", role: "viewer", inviteURL: targetRoom.inviteURL, hostId: hostId, RaftelURL: targetRoom.LaftelURL });
        callback({
            status: "success",
            role: "viewer",
            inviteURL: room.inviteURL,
            hostId: hostId,
            LaftelURL: room.LaftelURL,
            lastState: currentState(room)
        }); // 참여 즉시 현재 재생 상태를 같이 보내줌
    });

    // 상태 전송 로그
    socket.on("host_event", (data = {}) => {
        const room = rooms[data.hostId];
        /*if (roomData && roomData.hostId === socket.id) {
            roomData.lastState = { time: data.time, playing: data.type === 'play' };

            io.to(data.hostId).emit("video_sync", data);

            console.log(`[이벤트] ${data.hostId} 방 동기화: ${data.type} at ${data.time}s`);

            // 디버깅용: 현재 이 방에 몇 명이 있는지 출력용
            const clients = io.sockets.adapter.rooms.get(data.hostId);
            console.log(`[공유] ${data.hostId} 방에 ${clients ? clients.size : 0}명에게 전송 중`);
        }*/
        if (!room) { // room없는지 체크, 이전에는 이게 없어서 방이 없어졌으면 확인이 불가했음.
            console.log(`[이벤트 거부] 없는 방 ${data.hostId} (${socket.id})`);
            return socket.emit("room_error", { status: "no_room", hostId: data.hostId });
        }

        if (room.hostSocketId !== socket.id) {  // 방장인지 확인하는 코드, 이전에는 로그 없었음,
            console.log(`[이벤트 거부] 방장 아님 ${socket.id} (방 ${data.hostId})`);
            return socket.emit("room_error", { status: "not_host", hostId: data.hostId });
        }
        const playing = typeof data.playing === 'boolean' ? data.playing : data.type === 'play';
        const time = typeof data.time === 'number' ? data.time : (room.lastState ? currentState(room).time : 0);
        room.lastState = { ...data, time, playing, at: Date.now() }; // 방 상태를 업데이트, 재생중인지와 현재 어디인지 넣어서 방재접속시에도 유지되게 만듦.

        socket.to(data.hostId).emit("video_sync", {...data, time});
        const n = io.sockets.adapter.rooms.get(data.hostId)?.size || 0; //hostId방에 연결된 소켓 개수 => 방 전체 인원
        console.log(`[이벤트] ${data.hostId}: ${data.type} at ${formatTime(time)} → ${Math.max(n - 1, 0)}명`); // 방장이 언제 무슨 이벤트를 줬는지와 방 내부 인원수 체크(방장 제외)

    });

    // [추가] 방장이 다음 화(다른 영상)로 넘어가고 "시청자도 이 영상으로 이동"을 누름.
    // 방은 그대로 두고 방의 현재 주소만 바꾼 뒤, 시청자들에게 새 주소를 알려 줍니다.
    // 서버가 현재 주소를 기억하므로, 나중에 옛 초대 링크로 들어온 사람도 새 화로 안내됩니다.
    socket.on("change_video", ({ hostId, hostKey, url } = {}, callback = () => { }) => {
        const room = rooms[hostId];
        if (!room) return callback({ status: "no_room" });
        if (room.hostSocketId !== socket.id || room.hostKey !== hostKey) {
            console.log(`[영상 변경 거부] 방장 아님 ${socket.id} (방 ${hostId})`);
            return callback({ status: "not_host" });
        }
        if (!isAllowedVideoURL(url)) {
            console.log(`[영상 변경 거부] 허용되지 않는 주소 ${url}`);
            return callback({ status: "bad_url" });
        }
        room.LaftelURL = url;
        room.inviteURL = makeInviteURL(url, hostId, room.serverURL);
        room.lastState = null; // 이전 화의 재생 위치는 버림
        socket.to(hostId).emit("video_changed", { url });
        const n = io.sockets.adapter.rooms.get(hostId)?.size || 0;
        console.log(`[영상 변경] ${hostId}: ${url} → ${Math.max(n - 1, 0)}명`);
        callback({ status: "success", inviteURL: room.inviteURL });
    });





    //재접속 이유를 추가 / 방장이 나가기 버튼을 누르지 않았을 때 반응
    socket.on("disconnect", (reason) => {
        const roomId = socket.data.roomId;
        const room = roomId && rooms[roomId];
        console.log(`[퇴장] ${socket.id} (${reason}), 방: ${roomId || '없음'}`); // 방 퇴장 로그 추가->이거 없으니 방 삭제되도 모름. 방 id추가-> 어느 방에서 일어났는지
         // C언어와는 다름. C언어는 true값이나 false값 반환이지만 자바스크립트는 A && B일 때 A가 false면 A그대로 반환 및 B는 실행 x A가 true면 B값 반환
        /*for (const room in rooms) {
            if (rooms[socket.id] && rooms[socket.id].hostId === socket.id) {
                console.log(`\n[방 삭제] 방장이 나감: ${room}`);
                delete rooms[room];
                roomsCount--;
            }
        }*/

        if (room && room.hostSocketId === socket.id) { // 바로 삭제가 아닌 일부러 텀을 둠=> 방장이 일순간 튕김을 경우가 있어 바로 삭제되는 걸 방지, 최대 2분 기다림
            room.hostSocketId = null;
            room.deleteTimer = setTimeout(() => {
                delete rooms[roomId];
                console.log(`[방 삭제] ${roomId} (방장 미복귀로인한 방 삭제)`);
            }, HOST_GRACE_MS);
            console.log(`[방장 끊김] ${roomId}, ${HOST_GRACE_MS / 1000}초 동안 대기`)
        }
    });


    //방장이 나가기 눌렀을 때 추가
    socket.on("close_room", ({ hostId, hostKey } = {}) => {
        const room = rooms[hostId];
        if (room && room.hostKey === hostKey) {
            clearTimeout(room.deleteTimer);
            delete rooms[hostId];
            io.to(hostId).emit("room_closed");
            console.log(`[방 삭제] ${hostId} (방장 종료)`);
        }
    });

});


// [추가] 서버를 끌 때(서버를 먼저 꺼버려도 꺼지게)
let shuttingDown = false;
function shutdown(signal) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`\n[서버 종료] ${signal} 받음 -> 접속자에게 알리고 종료합니다.`);
    io.emit("server_shutdown");
    //알림이 실제로 전달된 시간을 잠깐 줌
    setTimeout(() => {
        io.close(() => process.exit());
        setTimeout(() => process.exit(0), 2000).unref();
    }, 300);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGHUP', () => shutdown('SIGHUP'));

//esc 키를 누르면 서버 종료
if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', (key) => {
        const k = key.toString();
        if (k === '\u001b') shutdown('ESC');
        if (k === '\u0003') shutdown('SIGINT'); // Ctrl+C
    });
}

server.listen(3000, () => {
    console.log("========================================");
    console.log("✅ 라프텔 파티 서버가 3000번 포트에서 시작되었습니다.");
    console.log("========================================");
});
