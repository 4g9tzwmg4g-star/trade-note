import {validateImported,MAX_IMPORTS} from './rakuten.mjs?v=2';
export const sideNames={cash:'現物買い',long:'信用買い',short:'信用売り'};
export const blank=()=>({trades:[],cash:[]});
export const jst=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const int=(x,lo=0,hi=1000000000)=>Number.isInteger(x)&&x>=lo&&x<=hi;
const text=(x,max)=>typeof x==='string'&&x.length<=max;
const price=x=>Number.isFinite(x)&&x>=.01&&x<=10000000&&Math.abs(x*100-Math.round(x*100))<.001;
export function validateTrade(t){if(!t||!text(t.id,80)||!t.id||!text(t.symbol,40)||!t.symbol.trim()||!Object.hasOwn(sideNames,t.side)||!validDate(t.date)||!int(t.qty,1,10000000)||!price(t.price)||!int(t.fee)||!text(t.note,300)||!Array.isArray(t.exits)||t.exits.length>100)return false;return t.exits.every(e=>e&&validDate(e.date)&&e.date>=t.date&&int(e.qty,1,10000000)&&price(e.price)&&int(e.fee))&&t.exits.reduce((s,e)=>s+e.qty,0)<=t.qty;}
export function validateCash(c){return !!c&&text(c.id,80)&&!!c.id&&validDate(c.date)&&(c.kind==='in'||c.kind==='out')&&int(c.amount,1)&&text(c.note,120);}
export function validateBook(b){return !!b&&Array.isArray(b.trades)&&Array.isArray(b.cash)&&b.trades.length<=10000&&b.cash.length<=10000&&b.trades.every(validateTrade)&&b.cash.every(validateCash)&&new Set(b.trades.map(x=>x.id)).size===b.trades.length&&new Set(b.cash.map(x=>x.id)).size===b.cash.length&&(b.imports===undefined||Array.isArray(b.imports)&&b.imports.length<=MAX_IMPORTS&&b.imports.every(validateImported)&&new Set(b.imports.map(x=>x.id)).size===b.imports.length);}
export function settled(t){let used=0,priorFee=0;return [...t.exits].sort((a,b)=>a.date.localeCompare(b.date)).map(e=>{used+=e.qty;const toFee=Math.round(t.fee*used/t.qty), entryFee=toFee-priorFee;priorFee=toFee;const raw=(Math.round(e.price*100)-Math.round(t.price*100))*e.qty*(t.side==='short'?-1:1)/100;const gross=Math.sign(raw)*Math.round(Math.abs(raw));return {...e,gross,entryFee,net:gross-entryFee-e.fee};});}
export function totals(book,date){const p=[...book.trades.flatMap(settled),...(book.imports??[])];const day=p.filter(x=>x.date===date),month=p.filter(x=>x.date.startsWith(date.slice(0,7)));return {day:day.reduce((s,x)=>s+x.net,0),month:month.reduce((s,x)=>s+x.net,0),dayCount:day.length,monthCount:month.length};}
export function examples(d=jst()){const entry={date:d,price:1000,qty:100,fee:100,note:'架空のサンプル'};return {trades:[{...entry,id:'sample1',side:'cash',symbol:'サンプル：買い',exits:[{date:d,qty:100,price:1020,fee:100}]},{...entry,id:'sample2',side:'short',symbol:'サンプル：空売り',exits:[{date:d,qty:100,price:1010,fee:100}]},{...entry,id:'sample3',side:'long',symbol:'サンプル：分割決済',qty:200,fee:200,exits:[{date:d,qty:100,price:1010,fee:100},{date:d,qty:100,price:1020,fee:100}]}],cash:[{id:'sample4',date:d,kind:'in',amount:50000,note:'架空の入金'}]};}
function monthISO(year,month,day){return [String(year).padStart(4,'0'),String(month).padStart(2,'0'),String(day).padStart(2,'0')].join('-');}
export function shiftMonth(date,delta){const [year,month]=date.split('-').map(Number);let t=new Date(Date.UTC(year,month-1+delta,1));return monthISO(t.getUTCFullYear(),t.getUTCMonth()+1,1);}
export function calendarMonth(book,date){const [year,month]=date.split('-').map(Number),prefix=monthISO(year,month,1).slice(0,7),pad=new Date(Date.UTC(year,month-1,1)).getUTCDay(),end=new Date(Date.UTC(year,month,0)).getUTCDate(),map=new Map();for(const trade of book.trades)for(const exit of settled(trade)){if(!exit.date.startsWith(prefix))continue;let group=map.get(exit.date);if(!group){group={net:0,exits:[]};map.set(exit.date,group);}group.net+=exit.net;group.exits.push({trade,exit});}for(const exit of book.imports??[]){if(!exit.date.startsWith(prefix))continue;let group=map.get(exit.date);if(!group){group={net:0,exits:[]};map.set(exit.date,group);}group.net+=exit.net;group.exits.push({trade:{symbol:exit.code||exit.name,side:exit.side},exit});}const days=Array.from({length:end},(_,i)=>{const dayNumber=i+1,date=monthISO(year,month,dayNumber);return {dayNumber,date,...(map.get(date)||{net:0,exits:[]})};});return {year,month,pad,days};}

export function monthlyReview({days}) {
  let net=0, wins=0, losses=0, flat=0;
  const bySymbol=new Map();
  const series=days.map(day=>{
    net+=day.net;
    if(day.exits.length) {
      if(day.net>0)wins++; else if(day.net<0)losses++; else flat++;
      for(const {trade,exit} of day.exits) {
        const key=trade.symbol.trim().normalize('NFKC').toUpperCase();
        const group=bySymbol.get(key)??{key,symbol:trade.symbol.trim(),net:0,exits:[]};
        group.net+=exit.net;
        group.exits.push({exit,side:trade.side});
        bySymbol.set(key,group);
      }
    }
    return {day:day.dayNumber,date:day.date,net,hasExits:day.exits.length>0};
  });
  return {net,wins,losses,flat,series,symbols:[...bySymbol.values()].sort((a,b)=>Math.abs(b.net)-Math.abs(a.net)||a.symbol.localeCompare(b.symbol,'ja'))};
}
