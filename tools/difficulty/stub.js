var __t=0;
var performance={now:()=>__t*1000};
var console={log:print,warn:print,error:print};
function mkCtx(){const fn=function(){return grad;};const grad={addColorStop(){}};
 return new Proxy({},{get(t,k){if(k in t)return t[k];if(k==='measureText')return ()=>({width:50});if(k==='createLinearGradient'||k==='createRadialGradient')return ()=>grad;return fn;},set(t,k,v){t[k]=v;return true;}});}
function mkEl(id){return {id,hidden:false,textContent:'',innerHTML:'',classList:{add(){},remove(){},toggle(){}},style:{},dataset:{},width:0,height:0,getContext:()=>mkCtx(),addEventListener(){},querySelector:()=>null,querySelectorAll:()=>[],focus(){},onclick:null};}
var els={};
var document={addEventListener(){},hidden:false,getElementById:id=>els[id]||(els[id]=mkEl(id)),createElement:()=>mkEl('x'),querySelectorAll:()=>[]};
var window={devicePixelRatio:1,addEventListener(){}};
var innerWidth=1280,innerHeight=720;
function addEventListener(){}
function requestAnimationFrame(){}
var localStorage={_s:{},getItem(k){return this._s[k]||null},setItem(k,v){this._s[k]=v},removeItem(k){delete this._s[k]}};
