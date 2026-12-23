// 网络延迟测试（Loon 适配版）
// 原理：先测 3 次 204 延迟取中位数；再用 1MB 预热估速（不计入结果），
// 按预热速度选正式下载大小，目标下载约 3 秒，总流量不超过插件里选的上限。
// 速率 = 实际收到字节数 / 实际耗时，不估算。选 1MB 时只下 1MB，精度有限。
(function () {
  var doneCalled = false;
  function finish(title, body) {
    if (doneCalled) return;
    doneCalled = true;
    try { $notification.post("网络延迟测试", title, body); } catch (e) {}
    $done({});
  }
  function get(url, timeoutSec) {
    return new Promise(function (resolve, reject) {
      var start = Date.now();
      $httpClient.get({ url: url, timeout: timeoutSec }, function (err, resp, data) {
        var ms = Date.now() - start;
        if (err) return reject(err);
        resolve({ ms: ms, status: resp && resp.status, body: data || "" });
      });
    });
  }
  function median(a) {
    var s = a.slice().sort(function (x, y) { return x - y; });
    return s[Math.floor(s.length / 2)];
  }
  var maxMB = 200;
  try {
    if ($argument && typeof $argument === "object" && Number($argument.max_mb) > 0) {
      maxMB = Number($argument.max_mb);
    } else if (typeof $argument === "string") {
      var m = $argument.match(/max_mb=(\d+)/);
      if (m) maxMB = Number(m[1]);
    }
  } catch (e) {}
  if ([25, 100, 200].indexOf(maxMB) < 0) maxMB = 200;

  (async function () {
    // 1) 延迟：3 次 generate_204，取中位数
    var pings = [];
    for (var i = 0; i < 3; i++) {
      var p = await get("https://cp.cloudflare.com/generate_204", 5);
      pings.push(p.ms);
    }
    var ping = median(pings);

    var totalMB = 0;
    var mainMB, mainSec, mainBytes;
    if (maxMB <= 1) {
      mainMB = 1;
      var r1 = await get("https://speed.cloudflare.com/__down?bytes=" + 1024 * 1024, 30);
      totalMB = 1;
      mainSec = r1.ms / 1000;
      mainBytes = r1.body.length || 1024 * 1024;
    } else {
      // 2) 1MB 预热估速（结果不计入，只用来定正式大小）
      var warm = await get("https://speed.cloudflare.com/__down?bytes=" + 1024 * 1024, 30);
      totalMB += 1;
      var warmMBps = 1 / Math.max(warm.ms / 1000, 0.01);
      // 3) 正式下载：目标约 3 秒，大小夹在 2MB 与 (上限-1)MB 之间
      mainMB = Math.round(Math.min(Math.max(warmMBps * 3, 2), maxMB - 1));
      var r = await get(
        "https://speed.cloudflare.com/__down?bytes=" + mainMB * 1024 * 1024, 60);
      totalMB += mainMB;
      mainSec = r.ms / 1000;
      mainBytes = r.body.length || mainMB * 1024 * 1024;
    }
    var mbps = (mainBytes * 8) / mainSec / 1000000;
    var mBps = mainBytes / mainSec / 1048576;
    var note = maxMB <= 1 ? "\n（1MB 精度有限，节点快时误差大）" : "";
    finish(
      mbps.toFixed(1) + " Mbps · 延迟 " + ping + " ms",
      "下行速率：" + mbps.toFixed(1) + " Mbps（" + mBps.toFixed(2) + " MB/s）\n" +
      "网络延迟：" + ping + " ms（3 次取中位）\n" +
      "正式下载：" + mainMB + " MB / " + mainSec.toFixed(2) + " s\n" +
      "本次耗流量：约 " + totalMB + " MB" + note
    );
  })().catch(function (e) {
    finish("测速失败", "原因：" + (e && e.message ? e.message : String(e)) +
      "\n检查节点是否可用，或换个节点再测。");
  });
})();
