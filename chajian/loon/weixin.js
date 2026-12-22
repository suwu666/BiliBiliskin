// 微信合集 Loon 适配版：外部链接解锁 + 小程序去广告
// 逻辑源自 weixin.sgmodule 引用的脚本，改为 Loon API：
// $notification.post(openUrl) / $httpClient.get({url}, cb) / $done({status,headers,body})
// 全部 try/catch 守卫，解析失败原样放行，$done 只调用一次。
(function () {
  var finished = false;
  function done(v) { if (!finished) { finished = true; $done(v || {}); } }
  var url = ($request && $request.url) || "";
  var body = ($response && $response.body) || "";

  function notify(subtitle, content, openUrl) {
    try {
      if (openUrl) $notification.post("", subtitle, content, { openUrl: openUrl });
      else $notification.post("", subtitle, content);
    } catch (e) {}
  }
  function entityDecode(s) {
    return String(s)
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(parseInt(d, 10)); })
      .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
      .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  }
  function b64decode(s) {
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    s = String(s).replace(/[^A-Za-z0-9+/=]/g, "");
    var out = "", buf = 0, bits = 0;
    for (var i = 0; i < s.length; i++) {
      if (s[i] === "=") break;
      buf = (buf << 6) | chars.indexOf(s[i]); bits += 6;
      if (bits >= 8) { bits -= 8; out += String.fromCharCode((buf >> bits) & 0xff); }
    }
    try { return decodeURIComponent(escape(out)); } catch (e) { return out; }
  }
  function argVal(name) {
    if (typeof $argument === "undefined" || !$argument) return false;
    if (typeof $argument === "object") return $argument[name] === true;
    var m = new RegExp(name + "=([^&]+)").exec(String($argument));
    return !!m && m[1] === "true";
  }

  // ---------- 微信外部链接解锁 ----------
  function unlock() {
    var useCache = argVal("useCache");
    var forceRedirect = argVal("forceRedirect");
    var m = /var cgiData = ([\s\S]*?);\s*<\/script>/.exec(body);
    if (!m) return done({});
    var cgiData;
    try { cgiData = JSON.parse(m[1].replace(/\\/g, "")); } catch (e) { return done({}); }
    if (!cgiData || !cgiData.type) return done({});

    if (cgiData.type === "gray" || cgiData.type === "newgray" || cgiData.type === "empty") {
      var raw = cgiData.url || ((/http[^\s"'<]*/.exec(cgiData.desc || "") || [])[0] || "");
      if (!raw) return done({});
      var trueURL = entityDecode(raw);
      if (trueURL.indexOf("http") !== 0) trueURL = "http://" + trueURL;
      if (/qr\.alipay/.test(trueURL)) {
        notify("点击跳转到支付宝打开", trueURL,
          "alipays://platformapi/startapp?appId=20000067&url=" + encodeURIComponent(trueURL));
        return done({});
      }
      if (trueURL.indexOf("https://spotify.link") >= 0) {
        var sm = /\$full_url=([^&]+)/.exec(decodeURIComponent(trueURL));
        if (sm) trueURL = sm[1];
      }
      notify("点击跳转到浏览器打开", trueURL, trueURL);
      if (forceRedirect) return done({ status: 302, headers: { Location: trueURL } });
      return done({});
    }

    if (cgiData.type === "block") {
      var btn = cgiData.btns && cgiData.btns[0];
      if (!btn || !btn.url) return done({});
      var helpUrl = btn.url.replace("newreadtemplate", "redirecthelpcgi");
      if (!/exportkey=.+/.test(helpUrl)) return done({});
      $httpClient.get({ url: helpUrl }, function (err, resp, data) {
        try {
          if (err || !data) return done({});
          var obj = JSON.parse(data);
          var b = obj && obj.btns && obj.btns[0];
          if (!b || !b.url) return done({});
          var um = /url=([A-Za-z0-9+/=]+)/.exec(b.url);
          if (!um) return done({});
          var trueURL = b64decode(decodeURIComponent(um[1]));
          if (trueURL.indexOf("http") !== 0) trueURL = "http://" + trueURL;
          if (trueURL.indexOf("web.archive.org/web") >= 0) return done({});
          notify("点击跳转到浏览器打开", trueURL, trueURL);
          if (useCache) {
            return done({ status: 302, headers: { Location: "https://web.archive.org/web/20991231999999/" + trueURL } });
          }
          return done({});
        } catch (e) { return done({}); }
      });
      return;
    }
    return done({});
  }

  // ---------- 小程序去广告 ----------
  function ads() {
    var obj = JSON.parse(body);
    if (!obj || typeof obj !== "object") return done({});
    var d = obj.data;
    if (url.indexOf("webapi.qmai.cn") >= 0) {                 // 企迈
      if (d && typeof d.config === "string") {
        var ban = ["13502ede-f5fd-4d5c-90f5-f2454a30fda0", "c1caaf62-e91d-4040-b533-dab39c0fec13",
          "cc9d17ec-3ac5-494b-b82e-8d3c72c243d4", "7bef8fe9-0daf-46b3-a2b0-dd9fba49423f",
          "ff7e1263-d8d2-4f09-9947-d8c43c77bb10", "874197b4-fe93-4a80-a555-8df1bc7e8211",
          "0ba6a615-b7e9-48aa-afe7-329635385f2c", "a11b0e7d-a162-4802-ac71-21d98e8adddf"];
        var cfg = JSON.parse(d.config);
        if (Array.isArray(cfg)) d.config = JSON.stringify(cfg.filter(function (it) {
          return !(it && typeof it.id === "string" && ban.some(function (x) { return it.id.indexOf(x) >= 0; }));
        }));
      }
    } else if (url.indexOf("ump.ems.com.cn") >= 0) {           // EMS
      if (obj.info && typeof obj.info.moduleJson === "string") {
        var mods = JSON.parse(obj.info.moduleJson);
        if (Array.isArray(mods)) obj.info.moduleJson = JSON.stringify(mods.filter(function (it) {
          return !(it && typeof it.moduleName === "string" && it.moduleName.indexOf("广告") >= 0);
        }));
      }
    } else if (url.indexOf("mapi.xiaotucc.com") >= 0) {       // 小兔充充
      if (url.indexOf("main_page/index/getActivity") >= 0) { if (d) delete d.p3; }
      else if (url.indexOf("mall/main") >= 0) delete obj.data;
    } else if (url.indexOf("minifm.maxxipoint.com") >= 0) {   // 全家
      if (d) delete d.topBanner;
    } else if (url.indexOf("lawsonapi.yorentown.com") >= 0) {  // 罗森
      if (d) { delete d.homeButtonList; delete d.dysmorphismPictureList; }
    } else if (url.indexOf("miniapp.sexytea2013.com") >= 0) {  // 茶颜悦色
      if (d) {
        delete d.INDEX_SLOT_01; delete d.INDEX_SLOT_02;
        var contents = d.INDEX_TOP_BANNER && d.INDEX_TOP_BANNER.contents;
        if (Array.isArray(contents)) contents.forEach(function (it) {
          if (!it) return;
          delete it.bubble; delete it.figure;
          it.value = "https://kelee.one/Resource/Script/WexinMiniPrograms/chayanyuese/cyys1.jpg";
        });
      }
    } else if (url.indexOf("coco-com.e.verystar.net") >= 0) {  // COCO
      if (d) { delete d.top_background_url; delete d.bottom_banner_list; }
    } else if (url.indexOf("htwkop.xiaojukeji.com") >= 0) {   // 滴滴青桔
      if (d) delete d.bannerInfoConfig;
    } else if (url.indexOf("cappapi.alittle-tea.com") >= 0) {  // 一点点
      delete obj.data;
    } else if (url.indexOf("api.prod.dj.mstand.cn") >= 0) {    // M Stand
      if (d) {
        if (d.homeNewsAdv) delete d.homeNewsAdv.jumpValue;
        ["homeDineInAdv", "homePickupAdv", "nearbyShopInfo", "homeEventThemesAdv", "eventThemes",
         "homeRootAdv", "homeTopAdv", "homeDialogAdv", "homeBannerAdv", "homeCouponAdv",
         "homeCompanyAdv", "homeDeliveryAdv"].forEach(function (k) { delete d[k]; });
      }
    } else if (url.indexOf("passenger.t3go.cn") >= 0) {       // T3出行
      delete obj.data;
    } else if (url.indexOf("newton.gumingnc.com") >= 0) {      // 古茗
      obj.data = [];
    } else {
      return done({});
    }
    return done({ body: JSON.stringify(obj) });
  }

  try {
    if (/weixin110\.qq\.com|security\.wechat\.com/.test(url)) unlock();
    else ads();
  } catch (e) {
    done({});
  }
})();
