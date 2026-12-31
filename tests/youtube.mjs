// A stand-in for YouTube, shaped like its real answers (recorded December 2026). Chrome cannot
// resolve any host, so tests never reach the network.
// Set CHROME to use another browser than /usr/bin/google-chrome.
import {chromium} from 'playwright-core';import fs from 'fs';import os from 'os';import path from 'path';
export const m={videos:[],lines:()=>[],latency:120,fail:()=>0,listFail:()=>0,spa:true,log:[],rewrite:null,offline:false,count:null,lang:'en'};
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const id11=n=>'v'+String(n).padStart(10,'0');
export const mk=(n,title=i=>`Video number ${i}`)=>Array.from({length:n},(_,i)=>({id:id11(i),title:title(i)}));
const page=()=>`<!doctype html><html lang="${m.lang}"><head><meta charset=utf8><title>mock</title></head><body style="margin:0;height:600px;overflow:hidden;background:var(--b,#fff)"><ytd-app></ytd-app><div id="movie_player"><button style="opacity:0" class="ytp-subtitles-button" aria-pressed="false"></button><video></video></div><script>
if(matchMedia('(prefers-color-scheme: dark)').matches){document.documentElement.setAttribute('dark','');document.body.style.background='#0f0f0f'}
window.navs=[];const P=document.querySelector('#movie_player');P.getPlayerResponse=()=>({videoDetails:{videoId:new URL(location).searchParams.get('v')},captions:{playerCaptionsTracklistRenderer:{captionTracks:[{vssId:'.hi',languageCode:'hi',name:{simpleText:'Hindi'},isTranslatable:true,baseUrl:'/api/timedtext?x=2'},{vssId:'.en',languageCode:'en',name:{simpleText:'English'},isTranslatable:true,baseUrl:'/api/timedtext?x=1'}],translationLanguages:[]}}});
document.querySelector('video').play=()=>{window.played=true};
${m.spa?`document.querySelector('ytd-app').addEventListener('yt-navigate',e=>{navs.push(e.detail);document.dispatchEvent(new CustomEvent('yt-navigate-start'));history.pushState({},'',e.detail.endpoint.commandMetadata.webCommandMetadata.url)})`:''}</script></body></html>`;
export async function launch({dark=false,dsf=1}={}){
 const prof=fs.mkdtempSync(path.join(os.tmpdir(),'yts-prof-'));
 const ctx=await chromium.launchPersistentContext(prof,{executablePath:process.env.CHROME||'/usr/bin/google-chrome',headless:false,args:['--headless=new','--no-sandbox','--enable-unsafe-extension-debugging','--host-resolver-rules=MAP * ~NOTFOUND'],ignoreDefaultArgs:['--disable-extensions'],viewport:{width:1280,height:800},deviceScaleFactor:dsf,colorScheme:dark?'dark':'light',locale:'en-US',permissions:['clipboard-read','clipboard-write']});
 const s=await ctx.browser().newBrowserCDPSession();await s.send('Extensions.loadUnpacked',{path:process.env.EXT||path.resolve(import.meta.dirname,'..')});
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.host!=='www.youtube.com')return r.abort();
  if(!u.pathname.startsWith('/youtubei')){if(u.pathname.startsWith('/api'))return r.fulfill({body:''});return r.fulfill({contentType:'text/html',body:page()})}
  const ep=u.pathname.split('/v1/')[1],b=r.request().postDataJSON();await wait(m.latency*(.6+Math.random()*.8));
  if(m.offline)return r.abort('internetdisconnected');
  const J=(o,status=200)=>{m.log.push([Date.now(),ep,status,o.v,b.context.client.hl]);const v=o.v;delete o.v;if(status===200){o={responseContext:{},...o};if(m.rewrite)o=m.rewrite(ep,o,v)}if(o==='HANG')return;return r.fulfill({status,contentType:typeof o==='string'?'text/html':'application/json',body:typeof o==='string'?o:JSON.stringify(o)}).catch(()=>{})};
  if(ep==='navigation/resolve_url')return J({endpoint:{browseEndpoint:{browseId:'UCmockmockmockmockmockmm'}}});
  if(ep==='browse'){const f=m.listFail();if(f)return J({},f);if(b.continuation==='suggested')return J({onResponseReceivedActions:[{appendContinuationItemsAction:{continuationItems:[{lockupViewModel:{contentId:'PLx',contentType:'LOCKUP_CONTENT_TYPE_PLAYLIST'}}]}}]});const at=b.continuation?+b.continuation:0;const vs=m.videos.slice(at,at+100);
   const items=[...vs.map(v=>({lockupViewModel:{contentId:v.id,contentType:'LOCKUP_CONTENT_TYPE_VIDEO',metadata:{lockupMetadataViewModel:{title:{content:v.title}}}}})),...(at+100<m.videos.length?[{continuationItemViewModel:{continuationCommand:{innertubeCommand:{continuationCommand:{token:String(at+100)}}}}}]:[])];
   if(at)return J({onResponseReceivedActions:[{appendContinuationItemsAction:{continuationItems:items}}]});
   if(!m.videos.length)return J({alerts:[{alertRenderer:{type:'ERROR',text:{runs:[{text:'The playlist does not exist.'}]}}}]});
   return J({header:{playlistHeaderRenderer:{numVideosText:{runs:[{text:(m.count??m.videos.length).toLocaleString()},{text:' videos'}]}}},contents:{twoColumnBrowseResultsRenderer:{tabs:[{tabRenderer:{content:{sectionListRenderer:{contents:[{itemSectionRenderer:{contents:items}},{continuationItemViewModel:{continuationCommand:{innertubeCommand:{continuationCommand:{token:'suggested'}}}}}]}}}}]}}})}
  const id=atob(b.params).slice(5,16);const i=m.videos.findIndex(v=>v.id===id);const f=m.fail(i);if(f)return J({v:i},f);
  const L=m.lines(i,b.context.client.hl);if(!L.length)return J({v:i});
  return J({v:i,content:{list:L.map(([start,t])=>({macroMarkersPanelItemViewModel:{item:{timelineItemViewModel:{contentItems:[{transcriptSegmentViewModel:{timestamp:'0:00',simpleText:t}}]}},onTap:{innertubeCommand:{watchEndpoint:{startTimeSeconds:start}}}}}))}})});
 const pg=ctx.pages()[0];const errors=[];pg.on('pageerror',e=>errors.push(e.message));
 return{ctx,page:pg,errors,done:async()=>{await ctx.close();fs.rmSync(prof,{recursive:true,force:true})}}}

export const info=p=>p.evaluate(()=>{const e=document.querySelector('#yss-panel');return e&&{query:e.querySelector('input').value,titles:[...e.querySelectorAll('.yss-title')].map(x=>x.textContent),rows:[...e.querySelectorAll('.yss-result')].map(x=>x.querySelector('.yss-text')?.textContent),status:e.querySelector('.yss-footer').hidden?'':e.querySelector('.yss-status').textContent,action:e.querySelector('.yss-action:not([hidden])')?.textContent??''}});
