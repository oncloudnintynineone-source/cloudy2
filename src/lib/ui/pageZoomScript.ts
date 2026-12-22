/**
 * The pre-paint page-zoom script.
 *
 * The remembered page-zoom level lives in the device cookie (uiState.ts), and
 * the viewport meta has to carry it **before the first layout** — a client
 * effect would paint one frame at 100% and then re-zoom, which reads as a
 * flash on every cold start of the PWA. The root layout stays static (reading
 * the cookie server-side would make it dynamic and break the precached shell),
 * so this tiny self-contained script is inlined into `<head>` and does the
 * decode + rewrite in plain JS.
 *
 * It is deliberately a *copy* of `viewportMetaContent`'s rules rather than a
 * call into it — the script runs before any bundle exists. `pageZoomHead.test.ts`
 * executes this string in a DOM and asserts it produces exactly what
 * `viewportMetaContent` produces for the same cookie, which is what keeps the
 * two copies honest. The ladder and the base content are interpolated from
 * pageZoom.ts, so they cannot drift.
 *
 * The same rewrite is mirrored in public/loading.html (the launch shell),
 * public/offline.html and the service worker's inline offline copy.
 */

import { BASE_VIEWPORT_META, PAGE_ZOOM_LEVELS, VIEWPORT_BASE_ATTR } from "./pageZoom";

/**
 * Inline `<head>` script: decode `cloudy2.ui`, and when it remembers a level
 * other than 100%, point the viewport meta at it. The `content` attribute is
 * mutated **in place** — the node belongs to Next's metadata renderer, and
 * detaching a React-metadata-owned node is the crash `SystemBarSync` exists to
 * avoid — and the pristine content is recorded on `data-c2-base` so the client
 * can restore it exactly. Silent on any failure: a missing, tampered or
 * future-version cookie simply leaves the document at the browser default.
 *
 * **Every** viewport meta in the document is rewritten, and the rewrite is
 * re-applied whenever `<head>` gains a child. Measured in Chrome (158): the app
 * document ends up with two viewport metas — the one Next streams in `<head>`,
 * and a second one React's metadata renderer appends to `<head>` during
 * hydration — and Blink's viewport computation merges them in document order,
 * so the **last** one wins. Mutating only the first therefore paints the
 * rewrite and then silently reverts to 100% when the pristine copy lands (the
 * first layout is what re-reads the meta, which is also why a later mutation
 * does take effect — the observer is what makes the pre-paint one stick).
 */
export const PAGE_ZOOM_HEAD_SCRIPT = `(function(){try{
var m=/(?:^|;\\s*)cloudy2\\.ui=([^;]*)/.exec(document.cookie);if(!m||!m[1])return;
var b=m[1].replace(/-/g,"+").replace(/_/g,"/");while(b.length%4)b+="=";
var z=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b),function(c){return c.charCodeAt(0)}))).pageZoom;
if(typeof z!=="number"||!isFinite(z))return;
var L=${JSON.stringify(PAGE_ZOOM_LEVELS)},best=1,dist=Infinity,i,j,d;
for(i=0;i<L.length;i++){d=Math.abs(L[i]-z);if(d<dist){dist=d;best=L[i]}}
if(best===1)return;
function apply(){
var metas=document.querySelectorAll('meta[name="viewport"]');
if(!metas.length){var seed=document.createElement("meta");seed.setAttribute("name","viewport");(document.head||document.documentElement).appendChild(seed);metas=[seed]}
for(j=0;j<metas.length;j++){
var meta=metas[j];
var base=meta.getAttribute("${VIEWPORT_BASE_ATTR}")||meta.getAttribute("content")||"";
if(!base)base=${JSON.stringify(BASE_VIEWPORT_META)};
// A meta that arrived already zoomed (no pristine base recorded) must not be
// recorded as its own base: normalise it back first (initial-scale=1, width
// restored) so stepping back to 100% actually un-zooms.
var bp=base.split(","),bn=[],bw=false,bs=false;
for(i=0;i<bp.length;i++){var be=bp[i].trim();if(!be)continue;var bq=be.indexOf("="),bk=(bq<0?be:be.slice(0,bq)).replace(/\\s/g,"").toLowerCase();if(bk==="width"||bk==="height"){bw=true;bn.push(be);continue}if(bk==="initial-scale"){var bv=Number(be.slice(bq+1).trim());if(isFinite(bv)&&bv!==1){bs=true;bn.push("initial-scale=1");continue}}bn.push(be)}
if(bs){if(!bn.some(function(e){return e.indexOf("initial-scale=")===0}))bn.push("initial-scale=1");if(!bw)bn.unshift("width=device-width");base=bn.join(", ")}
var out=[],seen=false,p=base.split(",");
for(i=0;i<p.length;i++){
var e=p[i].trim();if(!e)continue;
var q=e.indexOf("="),k=(q<0?e:e.slice(0,q)).replace(/\\s/g,"").toLowerCase();
if(k==="width"||k==="height")continue;
if(k==="initial-scale"){out.push("initial-scale="+best);seen=true;continue}
out.push(e);
}
if(!seen)out.push("initial-scale="+best);
var content=out.join(", ");
if(meta.getAttribute("content")===content)continue;
meta.setAttribute("${VIEWPORT_BASE_ATTR}",base);
meta.setAttribute("content",content);
}
}
apply();
if(typeof MutationObserver!=="undefined"){new MutationObserver(apply).observe(document.head||document.documentElement,{childList:true,subtree:true})}
}catch(e){}})();`;
