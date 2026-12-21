// JavaScript source code
// netflix-page.js
// 넷플릭스 페이지의 MAIN world에서 실행됩니다 (manifest의 "world": "MAIN").
// 넷플릭스는 video.currentTime 을 직접 바꾸면 M7375 오류로 재생이 멈추기 때문에
// 페이지 내부 플레이어 API(netflix.appContext...videoPlayer)로 탐색/재생/정지를 합니다.
// content.js(격리된 world)와는 window.postMessage 로만 통신합니다.
(function () {
    const SOURCE_IN = "laftel-party-content";
    const SOURCE_OUT = "laftel-party-page";

    function getPlayer() {
        try {
            const vp = window.netflix.appContext.state.playerApp.getAPI().videoPlayer;
            const ids = vp.getAllPlayerSessionIds();
            // 미리보기(billboard) 세션이 섞여 있을 수 있어서 watch 세션을 우선 선택
            const sid = ids.find((id) => id.startsWith("watch")) || ids[0];
            return sid ? vp.getVideoPlayerBySessionId(sid) : null;
        } catch (e) {
            return null;
        }
    }

    window.addEventListener("message", (event) => {
        if (event.source !== window) return;
        const msg = event.data;
        if (!msg || msg.source !== SOURCE_IN) return;

        const player = getPlayer();
        let ok = false;
        if (player) {
            try {
                if (msg.cmd === "seek" && typeof msg.time === "number") {
                    player.seek(Math.round(msg.time * 1000)); // ms 단위
                    ok = true;
                } else if (msg.cmd === "play") {
                    player.play(); ok = true;
                } else if (msg.cmd === "pause") {
                    player.pause(); ok = true;
                }
            } catch (e) {
                console.warn("[파티] 넷플릭스 플레이어 API 호출 실패:", e);
            }
        }
        window.postMessage({ source: SOURCE_OUT, id: msg.id, ok }, "*");
    });
})();
