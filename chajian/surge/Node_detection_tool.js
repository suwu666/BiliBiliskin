// 节点检测工具 Surge 版（自改自 kelee Loon Node_detection_tool）
// Surge 没有 Loon「长按节点测试」的钩子，改用 Panel + generic 脚本：
// 检测当前出口 IP / 地理位置 / ISP / Cloudflare 落地机房，以及常用服务连通性与延迟。
// $argument 可传 policy=<策略组名>，则检测请求强制走该策略组当前选中的节点；不传则按配置规则走。
// API：$httpClient / $notification / $done 均为 Surge 原生写法。

const POLICY = (function () {
  const a = typeof $argument === "string" ? $argument : "";
  const m = a.match(/(?:^|&)policy=([^&]*)/);
  return m ? decodeURIComponent(m[1]).trim() : "";
})();

function fetch(opts) {
  return new Promise((resolve) => {
    const start = Date.now();
    const o = { url: opts.url, headers: opts.headers || { "User-Agent": "Mozilla/5.0" } };
    if (POLICY) o.policy = POLICY;
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) { settled = true; resolve({ ok: false, ms: Date.now() - start, error: "超时" }); }
    }, opts.timeout || 8000);
    $httpClient.get(o, (error, response, data) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        ok: !error,
        ms: Date.now() - start,
        status: response ? response.status : 0,
        body: data || "",
        error: error ? String(error) : "",
      });
    });
  });
}

function parseJSON(s) {
  try { return JSON.parse(s); } catch (e) { return null; }
}

async function main() {
  const [geo, trace, yt, nf, gpt] = await Promise.all([
    fetch({ url: "https://ipwho.is/" }),
    fetch({ url: "https://www.cloudflare.com/cdn-cgi/trace" }),
    fetch({ url: "https://www.youtube.com/premium" }),
    fetch({ url: "https://www.netflix.com/title/81280792" }),
    fetch({ url: "https://chatgpt.com/" }),
  ]);

  const lines = [];
  let title = "节点检测";
  let style = "info";

  const g = geo.ok ? parseJSON(geo.body) : null;
  if (g && g.ip) {
    const loc = [g.country, g.region, g.city].filter(Boolean).join(" ");
    lines.push("出口 IP：" + g.ip);
    lines.push("位置：" + (loc || "未知") + (g.country_code ? " (" + g.country_code + ")" : ""));
    const isp = g.connection && (g.connection.isp || g.connection.org);
    if (isp) lines.push("ISP：" + isp);
    title = "节点检测 · " + (g.country_code || g.country || "");
  } else {
    lines.push("出口 IP：获取失败" + (geo.error ? "（" + geo.error + "）" : ""));
    style = "error";
  }

  if (trace.ok && trace.body) {
    const colo = (trace.body.match(/colo=([A-Z]+)/) || [])[1];
    const loc = (trace.body.match(/loc=([A-Z]+)/) || [])[1];
    if (colo) lines.push("Cloudflare 落地：" + colo + (loc ? " (" + loc + ")" : "") + " · " + trace.ms + "ms");
  }

  function svc(name, r, judge) {
    if (!r.ok) return name + "：✗ 不通（" + (r.error || "HTTP " + r.status) + "）";
    const verdict = judge ? judge(r) : (r.status < 400 ? "✓" : "△ HTTP " + r.status);
    return name + "：" + verdict + " · " + r.ms + "ms";
  }

  lines.push(svc("YouTube", yt, (r) =>
    /Premium is not available|not available in your country/i.test(r.body) ? "△ Premium 不可用地区" :
    r.status < 400 ? "✓ 可用" : "△ HTTP " + r.status));
  lines.push(svc("Netflix", nf, (r) =>
    r.status === 404 ? "△ 仅自制剧/地区受限" :
    r.status < 400 ? "✓ 可用" : "△ HTTP " + r.status));
  lines.push(svc("ChatGPT", gpt, (r) =>
    /unsupported_country|not available/i.test(r.body) ? "△ 地区不支持" :
    r.status < 400 ? "✓ 可用" : "△ HTTP " + r.status));

  if (POLICY) lines.push("检测策略：" + POLICY);
  lines.push("检测时间：" + new Date().toLocaleTimeString("zh-CN", { hour12: false }));

  const content = lines.join("\n");
  const isPanel = typeof $input !== "undefined" && $input && $input.purpose === "panel";
  if (!isPanel && typeof $notification !== "undefined") {
    $notification.post(title, "", content);
  }
  $done({ title: title, content: content, style: style, icon: "network", "icon-color": "#007AFF" });
}

main().catch((e) => {
  $done({ title: "节点检测", content: "检测异常：" + String(e && e.message ? e.message : e), style: "error" });
});
