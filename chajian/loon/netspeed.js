// 节点测速 Loon/Surge
(function(){
var done=false;
function finish(t,b){if(done)return;done=true;console.log(t+" "+b);try{$notification.post("节点测速",t,b);}catch(e){}try{$done({title:t,content:b});}catch(e){$done({});}}
function get(url,timeout){return new Promise(function(res,rej){var s=Date.now();$httpClient.get({url:url,timeout:timeout},function(err,resp,data){if(err)return rej(err);res({ms:Date.now()-s,body:data||""});});});}
var maxMB=200;try{if($argument&&typeof $argument==="object"&&Number($argument.max_mb)>0)maxMB=Number($argument.max_mb);else if(typeof $argument==="string"){var m=$argument.match(/max_mb=(\d+)/);if(m)maxMB=Number(m[1]);}}catch(e){}
if([25,100,200].indexOf(maxMB)<0)maxMB=200;
console.log("netspeed start maxMB="+maxMB);
var pings=[];
get("http://cp.cloudflare.com/generate_204",15000).then(function(p){pings.push(p.ms);return get("http://cp.cloudflare.com/generate_204",15000);})
.then(function(p){pings.push(p.ms);return get("http://cp.cloudflare.com/generate_204",15000);})
.then(function(p){pings.push(p.ms);pings.sort(function(a,b){return a-b;});var ping=pings[1];
return get("https://speed.cloudflare.com/__down?bytes=1048576",30000).then(function(warm){
var warmMBps=1/Math.max(warm.ms/1000,0.01);
var mainMB=Math.round(Math.min(Math.max(warmMBps*3,2),maxMB-1));
console.log("ping="+ping+" warmMBps="+warmMBps+" mainMB="+mainMB);
return get("https://speed.cloudflare.com/__down?bytes="+(mainMB*1048576),90000).then(function(r){
var sec=r.ms/1000,bytes=(r.body&&r.body.length)||mainMB*1048576;
var mbps=bytes*8/sec/1000000;
finish(mbps.toFixed(1)+" Mbps · 延迟 "+ping+" ms","下行："+mbps.toFixed(1)+" Mbps（"+(bytes/sec/1048576).toFixed(2)+" MB/s）\n延迟："+ping+" ms\n正式下载："+mainMB+" MB / "+sec.toFixed(2)+" s\n耗流量：约 "+(mainMB+1)+" MB");
});});})
.catch(function(e){finish("测速失败","原因："+(e&&e.message?e.message:String(e)));});
})();
