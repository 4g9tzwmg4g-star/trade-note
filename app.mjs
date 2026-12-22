import {MAX_IMPORTS,sampleCsv,parseRakuten,importPlan,possibleManualMatch,summarize} from './rakuten.mjs?v=2';
import {blank,jst,sideNames,validateBook,validateTrade,validateCash,settled,totals,examples,calendarMonth,shiftMonth,monthlyReview} from './model.mjs?v=5';
const $=x=>document.getElementById(x),tf=$('tradeForm'), cf=$('cashForm'), KEY='oreo-trade-note-v1';
const yen=new Intl.NumberFormat('ja-JP',{style:'currency',currency:'JPY'}), cashfmt=x=>yen.format(x), pnl=x=>(x>0?'+':'')+cashfmt(x);
const cls=x=>x>0?'pos':x<0?'neg':'', id=()=>crypto.randomUUID(), val=(f,n)=>f.elements.namedItem(n).value;
let live=blank(), test=null, editing=null, messageTimer, unsafeRead=false;
try{const raw=localStorage.getItem(KEY);if(raw){const d=JSON.parse(raw);if(!validateBook(d))throw Error();live=d;}}catch{unsafeRead=true;}
const data=()=>test||live;
function show(s){$('notice').textContent=s;clearTimeout(messageTimer);messageTimer=setTimeout(()=>{$('notice').textContent='';},5200);}
function save(next){if(test){test=next;return true;}if(unsafeRead){show('保存できません。ブラウザの保存設定を確認してください。');return false;}try{localStorage.setItem(KEY,JSON.stringify(next));live=next;return true;}catch{show('保存できませんでした。入力は画面に残っています。');return false;}}
function tab(n,top=true,jump=false){
  const selected=n==='history'?'summary':n;
  const screen=selected==='record'?'record':'history';
  for(const key of ['record','history'])$(key).hidden=key!==screen;
  document.querySelectorAll('[data-tab]').forEach(b=>{
    const on=b.dataset.tab===selected;
    b.classList.toggle('active',on);
    if(on)b.setAttribute('aria-current','location');else b.removeAttribute('aria-current');
  });
  if(screen==='history')draw();
  if(jump){
    const head=$(({summary:'summary-title',calendar:'cal-title',record:'formTitle',trades:'trades-title'})[selected]);
    head.focus({preventScroll:true});
    head.closest('.card').scrollIntoView({block:'start'});
  }else if(top)window.scrollTo(0,0);
}
function el(tag,s='',klass=''){const e=document.createElement(tag);e.textContent=s;if(klass)e.className=klass;return e;}
function button(s,fn){const b=el('button',s,'secondary');b.type='button';b.addEventListener('click',fn);return b;}
function exitRow(e={}){const box=el('div','','exit'),top=el('div','','exitHead');top.append(el('b','決済分'),button('この決済を外す',()=>{box.remove();exitStatus();}));const grid=el('div','','grid');for(const [n,label,type,min,step,defaultValue] of [['date','決済日','date','','',val(tf,'date')||jst()],['qty','決済株数','number','1','1',''],['price','決済価格（円）','number','0.01','0.01',''],['fee','決済の費用（円）','number','0','1','']]){const l=el('label',label),i=el('input');i.type=type;i.dataset.field=n;i.value=e[n]??defaultValue;if(min)i.min=min;if(step)i.step=step;if(type==='number')i.inputMode=n==='price'?'decimal':'numeric';i.required=n!=='fee';l.append(i);grid.append(l);}box.append(top,grid);$('exits').append(box);exitStatus();}
function exitStatus(){$('exitHelp').hidden=$('exits').children.length>0;}
function reset(){editing=null;tf.reset();tf.elements.date.value=jst();$('exits').replaceChildren();exitStatus();$('formTitle').textContent='取引を記録';$('saveTrade').textContent='取引を保存';$('cancelEdit').hidden=true;}
function openEdit(t,append=false){reset();editing=t.id;for(const key of ['symbol','side','date','qty','price','fee','note'])tf.elements.namedItem(key).value=t[key];t.exits.forEach(exitRow);if(append)exitRow({date:jst(),qty:t.qty-t.exits.reduce((s,e)=>s+e.qty,0)});$('formTitle').textContent=append?'決済を追加':'取引を編集';$('saveTrade').textContent='変更を保存';$('cancelEdit').hidden=false;tab('record');}
tf.addEventListener('submit',e=>{e.preventDefault();const exits=[...$('exits').children].map(box=>Object.fromEntries([...box.querySelectorAll('input')].map(i=>[i.dataset.field,i.dataset.field==='date'?i.value:Number(i.value)])));const t={id:editing||id(),symbol:val(tf,'symbol').trim(),side:val(tf,'side'),date:val(tf,'date'),qty:Number(val(tf,'qty')),price:Number(val(tf,'price')),fee:Number(val(tf,'fee')),note:val(tf,'note'),exits};if(!validateTrade(t)){show('日付・株数・価格を確認してください。決済株数は新規株数までです。');return;}const b=data();const clashes=(b.imports??[]).some(x=>exits.some(e=>e.date===x.date)&&possibleManualMatch(x,t.symbol));if(clashes&&!confirm('同じ日・銘柄のCSV決済がすでにあります。別の取引として追加・更新しますか？'))return;const next={...b,trades:editing?b.trades.map(x=>x.id===editing?t:x):[...b.trades,t]};if(!save(next))return;const latest=exits.map(x=>x.date).sort().at(-1);if(latest)$('focusDate').value=latest;reset();tab('history');show('取引を保存しました。');});
cf.addEventListener('submit',e=>{e.preventDefault();const c={id:id(),date:val(cf,'date'),kind:val(cf,'kind'),amount:Number(val(cf,'amount')),note:val(cf,'note')};if(!validateCash(c)){show('日付と金額を確認してください。');return;}const b=data();if(!save({...b,cash:[...b.cash,c]}))return;cf.reset();cf.elements.date.value=jst();draw();show('入出金を保存しました。');});
const compactNum=new Intl.NumberFormat('ja-JP',{notation:'compact',maximumFractionDigits:1}), plainNum=new Intl.NumberFormat('ja-JP');
function calendar(monthData,d){
  const {year,month,pad,days}=monthData,grid=$('calGrid'),today=jst();$('calMonth').textContent=year+'年 '+month+'月';grid.replaceChildren();
  for(let n=0;n<pad;n++){const blankCell=el('span','','calBlank');blankCell.setAttribute('aria-hidden','true');grid.append(blankCell);}
  for(const day of days){const {date,dayNumber,net,exits}=day;
    const dayBtn=button('',()=>setCalDate(date,true));dayBtn.className='calCell'+(exits.length?' '+(net>0?'gain':net<0?'loss':'even'):'');dayBtn.dataset.date=date;
    dayBtn.setAttribute('aria-pressed',date===d?'true':'false');if(date===today)dayBtn.setAttribute('aria-current','date');
    dayBtn.setAttribute('aria-label',month+'月'+dayNumber+'日、'+(exits.length?'確定損益 '+pnl(net):'決済なし'));
    const signed=net>0?'+':net<0?'−':'', value=Math.abs(net);
    dayBtn.append(el('span',String(dayNumber),'calNumber'),el('span',exits.length?signed+(value>=10000?compactNum.format(value):plainNum.format(value)):'','calValue '+cls(net)));
    grid.append(dayBtn);}
  const detail=days.find(x=>x.date===d);$('calDay').textContent=month+'月'+Number(d.slice(-2))+'日の決済';const detailRows=$('calRows');detailRows.replaceChildren();
  if(!detail?.exits.length){detailRows.append(el('p','この日は決済の記録がありません。','small'));return;}
  for(const {trade,exit} of detail.exits){let row=el('div','','row rowHead');row.append(el('span',trade.symbol+(exit.qty?'｜'+exit.qty+'株':'')+(exit.id?.startsWith('rak-')?'｜楽天CSV':'')),el('strong',pnl(exit.net),cls(exit.net)));detailRows.append(row);}
}
function setCalDate(d,focusDay=false){$('focusDate').value=d;draw();if(focusDay)$('calGrid').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});}
$('calPrev').onclick=()=>setCalDate(shiftMonth($('focusDate').value||jst(),-1));
$('calNext').onclick=()=>setCalDate(shiftMonth($('focusDate').value||jst(),1));
$('calToday').onclick=()=>setCalDate(jst());
const svgNode=(tag,attrs)=>{
  const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
  return n;
};
function drawReview(monthData){
  const {year,month}=monthData,{net,wins,losses,flat,series,symbols}=monthlyReview(monthData);
  $('reviewMonth').textContent=year+'年 '+month+'月';
  $('reviewEmpty').hidden=!!symbols.length;
  $('reviewData').hidden=!symbols.length;
  if(!symbols.length)return;
  $('reviewStats').textContent='利益の日 '+wins+'日 ／ 損失の日 '+losses+'日'+(flat?' ／ ±0円 '+flat+'日':'');
  const today=jst(), last=series.filter(p=>p.hasExits).at(-1);
  const points=series.filter(p=>p.date<=today||p.date<=last.date);
  const end=series.length, hi=Math.max(0,...points.map(p=>p.net)),lo=Math.min(0,...points.map(p=>p.net));
  const x=n=>8+384*n/end;
  const y=n=>hi===lo?58:14+88*(hi-n)/(hi-lo);
  const chart=svgNode('svg',{viewBox:'0 0 400 114',role:'img','aria-label':'月初0円からの確定損益。合計 '+pnl(net)});
  chart.append(svgNode('line',{x1:8,x2:392,y1:y(0),y2:y(0),class:'reviewZero'}));
  let path='M '+x(0)+' '+y(0);
  for(const point of points)path+=' H '+x(point.day)+' V '+y(point.net);
  chart.append(svgNode('path',{d:path,class:'reviewLine','aria-hidden':'true'}));
  for(const point of points.filter(p=>p.hasExits))
    chart.append(svgNode('circle',{cx:x(point.day),cy:y(point.net),r:3,class:'reviewDot','aria-hidden':'true'}));
  const ticks=el('div','','reviewTicks');
  ticks.append(el('span','月初'),el('span','最終決済 '+Number(last.date.slice(-2))+'日：'+pnl(net),cls(net)),el('span','月末'));
  $('reviewChart').replaceChildren(chart,ticks);
  const lists=[$('reviewStocks'),$('reviewOtherStocks')];
  const open=new Set(lists.flatMap(list=>[...list.querySelectorAll('details[open]')].map(x=>x.dataset.symbol)));
  lists.forEach(x=>x.replaceChildren());
  $('reviewMore').hidden=symbols.length<=4;
  const widest=Math.max(...symbols.map(x=>Math.abs(x.net)))||1;
  symbols.forEach(({key,symbol,net,exits},i)=>{
    const d=el('details','','reviewStock');
    d.dataset.symbol=key;d.open=open.has(key);
    const head=el('summary');
    // Bar grows right of the 0-yen line for a gain, left for a loss: direction, not just color, shows the sign.
    const track=el('span','','reviewBar'),bar=el('i','',net>0?'gain':net<0?'loss':'');
    track.setAttribute('aria-hidden','true');bar.style.width=(net?Math.max(2,50*Math.abs(net)/widest):0)+'%';track.append(bar);
    head.append(el('span',symbol),el('strong',pnl(net),cls(net)),track);
    const details=el('ul','','reviewExits');
    for(const {exit,side} of exits){
      const item=el('li');item.append(el('span',Number(exit.date.slice(-2))+'日 · '+sideNames[side]+(exit.qty?' · '+plainNum.format(exit.qty)+'株':'')),el('strong',pnl(exit.net),cls(exit.net)));details.append(item);
    }
    d.append(head,details);
    lists[i<4?0:1].append(d);
  });
}
$('reviewPrev').onclick=()=>setCalDate(shiftMonth($('focusDate').value||jst(),-1));
$('reviewNext').onclick=()=>setCalDate(shiftMonth($('focusDate').value||jst(),1));
$('reviewToday').onclick=()=>setCalDate(jst());
function draw(){const b=data(),d=$('focusDate').value||jst(),v=totals(b,d);for(const [p,n] of [['day','当日'],['month','当月']]){const x=v[p];$(p+'PnL').textContent=pnl(x);$(p+'PnL').className=cls(x);$(p+'Count').textContent=n+'の決済 '+v[p+'Count']+'件';}
const monthData=calendarMonth(b,d);
calendar(monthData,d);
drawReview(monthData);
drawRakutenEntries(b);
const ts=$('trades');ts.replaceChildren();if(!b.trades.length)ts.append(el('p','まだ取引がありません。試すなら「サンプルで試す」を押してください。'));for(const t of [...b.trades].reverse().sort((a,b)=>b.date.localeCompare(a.date))){const ss=settled(t), net=ss.reduce((s,e)=>s+e.net,0),left=t.qty-ss.reduce((s,e)=>s+e.qty,0),row=el('article','','row'),head=el('div','','rowHead'),acts=el('div','','actions');head.append(el('strong',t.symbol),el('strong',ss.length?pnl(net):'未決済',cls(net)));row.append(head,el('p',t.date+'｜'+sideNames[t.side]+'｜'+t.qty+'株 × '+cashfmt(t.price)+(left?'｜残り '+left+'株':'')));for(const s of ss)row.append(el('p',s.date+' 決済 '+s.qty+'株｜'+pnl(s.net)));if(t.note)row.append(el('p',t.note));if(left)acts.append(button('決済を追加',()=>openEdit(t,true)));acts.append(button('編集',()=>openEdit(t)),button('削除',()=>{if(confirm(t.symbol+'の取引を削除しますか？')&&save({...data(),trades:data().trades.filter(x=>x.id!==t.id)})){draw();show('取引を削除しました。');}}));row.append(acts);ts.append(row);}
const cl=$('cashList');cl.replaceChildren();$('cashTotal').textContent='全期間の差引入出金：'+pnl(b.cash.reduce((n,x)=>n+(x.kind==='in'?1:-1)*x.amount,0));if(!b.cash.length)cl.append(el('p','まだ入出金がありません。'));for(const c of [...b.cash].reverse().sort((a,b)=>b.date.localeCompare(a.date))){const row=el('div','','row rowHead');row.append(el('span',c.date+'｜'+(c.kind==='in'?'入金':'出金')+' '+cashfmt(c.amount)+(c.note?'｜'+c.note:'')),button('削除',()=>{if(confirm('この入出金を削除しますか？')&&save({...data(),cash:data().cash.filter(x=>x.id!==c.id)}))draw();}));cl.append(row);}}
let incoming=null, reading=0;
function clearRakuten(){reading++;incoming=null;$('rakutenStatus').textContent='';$('rakutenPreview').hidden=true;$('rakutenRows').replaceChildren();$('rakutenCheck').replaceChildren();$('rakutenCheck').hidden=true;}
// Figures from the chosen files, to compare with the realized-P&L screen before adding anything.
// When every file carries a total row that matches what was read, the details stay folded: one tap adds.
function drawRakutenCheck(s,files){
 const box=$('rakutenCheck'),dl=el('dl');box.replaceChildren();
 const item=(k,v,c='')=>{dl.append(el('dt',k),el('dd',v,c));};
 const skipped=files.reduce((n,f)=>n+f.skipped,0);
 if(files.length>1)item('選んだファイル',files.length+'件');
 item('期間（約定日）',s.count?(s.from===s.to?s.from:s.from+' 〜 '+s.to):'—');
 item('読み取った決済',s.count+'件'+(skipped?'（読めない行 '+skipped+'件）':''));
 item('利益の合計',pnl(s.gain),cls(s.gain));
 item('損失の合計',pnl(s.loss),cls(s.loss));
 item('実現損益の合計',pnl(s.total),cls(s.total));
 const checked=files.filter(f=>f.reported!==null),off=checked.filter(f=>f.reported!==f.total);
 const allMatch=checked.length===files.length&&!off.length&&!skipped;
 const fold=el('details','','checkFold');fold.open=!allMatch;
 fold.append(el('summary',allMatch?'✓ CSVの合計行と一致（'+s.count+'件・'+pnl(s.total)+'）':'楽天の画面と同じか確認'),dl);
 if(allMatch)fold.querySelector('summary').className='checkOk';
 box.append(fold);
 for(const f of off)box.append(el('p','⚠ '+f.name+'：CSVの合計行は '+pnl(f.reported)+' で、読み取った合計と '+pnl(f.total-f.reported)+' ずれています。追加する前に楽天の画面で確かめてください。','checkWarn'));
 if(!allMatch&&!off.length)box.append(el('p','楽天の実現損益画面で、同じ期間の合計と件数が上の数字と同じか確かめてから追加してください。','small'));
 box.hidden=false;
}
// How far the broker CSVs already go, so the next file can simply overlap it.
function drawImportedThrough(entries){
 const last=entries.reduce((m,x)=>x.date>m?x.date:m,'');
 const text=last?'楽天CSV：'+Number(last.slice(5,7))+'/'+Number(last.slice(8))+(last.slice(0,4)===jst().slice(0,4)?'':'（'+last.slice(0,4)+'年）')+'の決済まで取り込み済み（'+entries.length+'件）':'楽天CSVはまだ取り込んでいません。';
 $('importedThrough').textContent=text;$('importedThroughPanel').textContent=text;
}
function drawRakutenEntries(b){
 const entries=b.imports??[],list=$('rakutenEntries');drawImportedThrough(entries);$('rakutenHistory').hidden=!entries.length;list.replaceChildren();
 $('rakutenCount').textContent='CSVで取り込んだ決済（'+entries.length+'件）';
 for(const x of [...entries].sort((a,b)=>b.date.localeCompare(a.date))){
   const row=el('div','','row'), h=el('div','','rowHead');
   h.append(el('strong',[x.code,x.name].filter(Boolean).join(' ')),el('strong',pnl(x.net),cls(x.net)));row.append(h,el('p',x.date+'｜'+sideNames[x.side]+(x.qty?'｜'+x.qty+'株':'')),button('削除',()=>{if(confirm('このCSV決済だけを削除しますか？')&&save({...data(),imports:(data().imports??[]).filter(y=>y.id!==x.id)}))draw();}));list.append(row);
 }
}
// files: [{name, buffer}]. Rows found in more than one file (overlapping periods) count once.
async function previewRakuten(files){
 clearRakuten();const token=reading;$('rakutenStatus').textContent='CSVを確認中…';
 try{
   const read=[],failed=[],seen=new Set(),entries=[];let repeated=0;
   for(const f of files){
     try{
       const parsed=await parseRakuten(f.buffer);
       read.push({name:f.name,skipped:parsed.skipped,reported:parsed.reported,total:parsed.entries.reduce((n,x)=>n+x.net,0)});
       for(const x of parsed.entries){if(seen.has(x.id)){repeated++;continue;}seen.add(x.id);entries.push(x);}
     }catch(e){failed.push(f.name+'：'+(e.message||'読み込めませんでした。'));}
     if(token!==reading)return;
   }
   if(!read.length)throw Error(failed.join('\n'));
   if(entries.length>MAX_IMPORTS)throw Error('一度に読み込めるのは5,000件までです。期間を短く分けてください。');
   const plan=importPlan(data(),entries);
   const {additions,duplicate,review}=plan;
   if((data().imports?.length??0)+additions.length>MAX_IMPORTS)throw Error('保存上限の5,000件を超えます。短い期間のCSVを選んでください。');
   incoming=additions;
   const sum=additions.reduce((n,x)=>n+x.net,0),skipped=read.reduce((n,f)=>n+f.skipped,0);
   const msg=['追加予定 '+additions.length+'件・損益 '+pnl(sum)];
   if(duplicate)msg.push('取り込み済み '+duplicate+'件');
   if(repeated)msg.push('ファイル間の重なり '+repeated+'件');
   if(review)msg.push('既存記録と重なる可能性 '+review+'件');
   if(skipped)msg.push('読めない行 '+skipped+'件');
   $('rakutenStatus').textContent=msg.join(' ／ ')+(duplicate||repeated||review||skipped?'。該当する行は除外します。':'')+(failed.length?'\n読めなかったファイル：'+failed.join(' ／ '):'');
   drawRakutenCheck(summarize(entries),read);
   for(const x of additions.slice(0,8)){const row=el('div','','row rowHead');row.append(el('span',[x.date,x.code,x.name].filter(Boolean).join(' ')),el('strong',pnl(x.net),cls(x.net)));$('rakutenRows').append(row);}
   if(additions.length>8)$('rakutenRows').append(el('p','先頭8件を表示しています。','small'));
   $('rakutenPreview').hidden=!additions.length;
   $('rakutenPanel').open=true;$('rakutenStatus').scrollIntoView({block:'start'});
 }catch(e){if(token===reading)$('rakutenStatus').textContent=e.message||'CSVを読み込めませんでした。';}
}
$('rakutenPick').onclick=()=>$('rakutenFile').click();
// From the summary screen: open the import panel and the file picker in one tap.
$('quickImport').onclick=()=>{$('rakutenPanel').open=true;$('rakutenFile').click();};
$('rakutenFile').onchange=async e=>{
 const picked=[...e.currentTarget.files];e.currentTarget.value='';if(!picked.length)return;
 clearRakuten();
 if(picked.length>24){$('rakutenStatus').textContent='一度に選べるのは24ファイルまでです。';return;}
 const big=picked.find(f=>f.size>3_000_000);if(big){$('rakutenStatus').textContent=big.name+' が大きすぎます。3MB以下のCSVを選んでください。';return;}
 const token=reading;
 try{const files=[];for(const f of picked)files.push({name:f.name,buffer:await f.arrayBuffer()});if(token===reading)await previewRakuten(files);}
 catch{if(token===reading)$('rakutenStatus').textContent='ファイルを開けませんでした。';}
};
$('rakutenSample').onclick=()=>{if(test)previewRakuten([{name:'架空のCSV',buffer:new TextEncoder().encode(sampleCsv(jst()))}]);};
$('rakutenCancel').onclick=clearRakuten;
$('rakutenSave').onclick=()=>{
 if(!incoming?.length)return;
 const b=data(), plan=importPlan(b,incoming);
 if(plan.additions.length!==incoming.length){clearRakuten();$('rakutenStatus').textContent='記録が変わりました。ファイルを選び直してください。';return;}
 const next={...b,imports:[...(b.imports??[]),...incoming]};if(!validateBook(next)||!save(next))return;
 const count=incoming.length,latest=incoming.map(x=>x.date).sort().at(-1);
 clearRakuten();$('focusDate').value=latest;draw();$('rakutenStatus').textContent=count+'件を追加しました。';$('rakutenHistory').open=true;show('CSVの決済を '+count+'件追加しました。');
};
function mode(){clearRakuten();$('rakutenSample').hidden=!test;const on=!!test;$('demo').textContent=on?'自分の記録に戻る':'サンプルで試す';$('modeLabel').textContent=on?'サンプルモード':'自分の記録';$('modeText').textContent=on?'すべて架空です。編集しても実際の記録には入りません。':'記録はこのブラウザに保存。証券口座には接続しません。';$('demo').closest('.demo').classList.toggle('on',on);$('restore').disabled=on;$('backup').disabled=on;reset();$('focusDate').value=jst();draw();}
$('demo').addEventListener('click',()=>{test=test?null:examples();mode();tab('history');});$('focusDate').addEventListener('change',draw);$('addExit').addEventListener('click',()=>{if($('exits').children.length<100)exitRow();});$('cancelEdit').addEventListener('click',()=>{reset();tab('history');});document.querySelectorAll('[data-tab]').forEach(b=>b.addEventListener('click',()=>tab(b.dataset.tab,true,true)));
function download(name,content,type){const a=el('a');const url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);}
const safe=v=>{let s=String(v??'');if(typeof v==='string'&&/^[\s\uFEFF]*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
$('csv').onclick=()=>{const b=data(), rows=[['種別','日付','銘柄','売買区分','株数','単価（円）','費用（円）','確定損益（税引前・円）','入出金（円）','メモ']];for(const t of b.trades){rows.push(['新規',t.date,t.symbol,sideNames[t.side],t.qty,t.price,t.fee,'','',t.note]);for(const e of settled(t))rows.push(['決済',e.date,t.symbol,sideNames[t.side],e.qty,e.price,e.fee,e.net,'',t.note]);}for(const c of b.cash)rows.push([c.kind==='in'?'入金':'出金',c.date,'','','','','','',(c.kind==='in'?1:-1)*c.amount,c.note]);download('trade-note-'+(test?'sample-':'')+jst()+'.csv','\uFEFF'+rows.map(r=>r.map(safe).join(',')).join('\r\n'),'text/csv;charset=utf-8');};
$('backup').onclick=()=>{if(!test)download('trade-note-backup-'+jst()+'.json',JSON.stringify({version:1,book:live},null,2),'application/json');};
$('restore').onclick=()=>{if(!test)$('restoreFile').click();};
$('restoreFile').onchange=async e=>{const file=e.currentTarget.files[0];e.currentTarget.value='';if(!file||test)return;try{if(file.size>12000000)throw Error();const d=JSON.parse(await file.text());if(d.version!==1||!validateBook(d.book))throw Error();if(!confirm('このブラウザの記録をバックアップの内容で置き換えます。続けますか？'))return;if(save(d.book)){draw();show('バックアップを復元しました。');}}catch{show('このファイルはトレードノートのバックアップとして読み込めません。');}};
$('focusDate').value=jst();cf.elements.date.value=jst();reset();tab('record',false);if(unsafeRead)show('以前の記録を読み込めません。上書きせず、ブラウザの保存状態を確認してください。');
