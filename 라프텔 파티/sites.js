// JavaScript source code
//지원 사이트 목록, background.js(importScripts)와 content script(content.js보다 먼저) 양쪽에서 같이 씀
//새 사이트 추가 시 여기와 manifest.json(matches와 hos_permission)수정하면 됨.

//즉시 실행 함수 표현식(함수 선언과 동시에 실행), root는 전역 객체
(function (root) {
    const PARTY_SITES = [
        {
            id: "laftel",
            name: "라프텔",
            // 파티 동기화가 동작하는 '플레이어' 페이지인지
            isPlayerURL: (u) => /(^|\.)laftel\.net$/.test(u.hostname) && u.pathname.startsWith("/player"),  //주소 u가 라프텔이면 true 반환 아니면 false, 확인용 함수, u값을 넣어서 확인 가능
            // chrome.tabs.query 용 패턴
            tabPatterns: ["*://*.laftel.net/player*"]
        },
        {
            id: "netflix",
            name: "넷플릭스",
            isPlayerURL: (u) => /(^|\.)netflix\.com$/.test(u.hostname) && u.pathname.startsWith("/watch/"),
            tabPatterns: ["*://*.netflix.com/watch/*"]
        },
        {
            id: "youtube",
            name: "유튜브",
            isPlayerURL: (u) => /(^|\.)youtube\.com$/.test(u.hostname) && u.pathname === "/watch" && u.searchParams.has("v"),
            tabPatterns: ["*://*.youtube.com/watch*"]
        }
    ];
    function parseURL(url) {
        try { return new URL(url); } catch (e) { return null; }
    }

    // 플레이어 페이지면 해당 사이트 정보를, 아니면 null
    function getSiteByURL(url) {
        const u = parseURL(url);
        if (!u) return null;
        return PARTY_SITES.find((s) => s.isPlayerURL(u)) || null;
    }

    // 초대 링크용 파라미터(party, serverURL)만 지우고 나머지(유튜브 ?v= 등)는 유지
    // 초대 링크가 너무 길어 필요한 링크만 남김.
    function cleanPartyURL(url) {
        const u = parseURL(url);
        if (!u) return url;

        const site = getSiteByURL(url);
        if (site && site.id === "youtube") {
            //유튜브 영상은 id(v)만 남김
            const v = u.searchParams.get("v");
            u.search = "";
            if (v) {
                u.searchParams.set("v", v);
            }
        } else {
            //넷플릭스, 라프텔은 경로만 남김(/watch)
            u.search = "";
        }
        u.hash = "";
       // u.searchParams.delete("party");
        //u.searchParams.delete("serverURL");
        return u.toString();
    }

    // 기존 쿼리를 깨지 않고 초대 링크 생성 (유튜브는 ?v= 가 있어서 "?party=" 를 그냥 붙이면 깨짐)
    function buildInviteURL(url, hostId, serverURL) {
        const u = parseURL(cleanPartyURL(url));
        if (!u) return url;
        u.searchParams.set("party", hostId);
        u.searchParams.set("serverURL", serverURL);
        return u.toString();
    }

    // 같은 영상인지 비교하기 위한 '영상 고유값(키값)' (쿼리의 자잘한 값은 무시)
    //  - 라프텔/넷플릭스: 주소의 경로(/player/..., /watch/...)
    //  - 유튜브: ?v= 값
    function videoKey(url) {
        const site = getSiteByURL(url);
        if (!site) return null;
        const u = parseURL(url);
        if (site.id === "youtube") return "youtube:" + u.searchParams.get("v");
        return site.id + ":" + u.pathname.replace(/\/+$/, "");
    }

    function isSameVideo(a, b) {
        const ka = videoKey(a);
        return !!ka && ka === videoKey(b);
    }

    root.PartySites = {
        PARTY_SITES,
        PLAYER_TAB_PATTERNS: PARTY_SITES.flatMap((s) => s.tabPatterns), // flatMap(배열의 각 칸에 함수를 적용한 뒤 결과로 나온 배열들을 한줄로 이어붙이는 함수.[[xx],[xx],[xx]]이렇게 이중 배열이 되는게 아니라 [xx,xx,xx] 이런 배열이 됨)
        getSiteByURL,
        cleanPartyURL,
        buildInviteURL,
        videoKey,
        isSameVideo
    };

})(typeof self !== "undefined" ? self : globalThis); //self : 서비스워커(백그라운드)와 웹페이지 양쪽에 있는 전역 객체, globalThis : 어떤 환경에서든 전역객체를 가리키는 표준 이름, self 예비값 => 어디서 실행되든 그곳의 전역 객체를 root로 쓰겠다는 뜻
