// Closed domestic-equity rows, using the broker's reported P&L rather than reconstructing the entry.
const norm=s=>String(s??'').normalize('NFKC').trim();
const head=s=>norm(s).replace(/\s/g,'').replace(/\[(?:円|株|株\/口\/枚|株\/口)\]|\((?:円|株|株\/口\/枚|株\/口|税引前)\)/g,'');
export const MAX_IMPORTS=5000;
// Fictional rows dated on the given day (YYYY-MM-DD), so the sample lines up with the sample trades.
export function sampleCsv(date){
 const slash=d=>d.replaceAll('-','/'),[y,m,d]=date.split('-').map(Number),paid=new Date(Date.UTC(y,m-1,d+2)).toISOString().slice(0,10);
 return '約定日,受渡日,銘柄コード,銘柄名,口座,取引,数量[株],実現損益[円]\n'+slash(date)+','+slash(paid)+',2802,架空 食品,特定,売付,100,"2,000"\n'+slash(date)+','+slash(paid)+',8306,架空 銀行,特定,買埋,100,-500\n';
}
export function tradeDate(value){
 const m=norm(value).match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})(?:日)?(?=$|\s|[(/])/);
 if(!m)return '';
 const d=[m[1],m[2].padStart(2,'0'),m[3].padStart(2,'0')].join('-'),time=Date.parse(d);
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===d?d:'';
}
export function validateImported(x){
 return !!x&&typeof x.id==='string'&&x.id.length>0&&x.id.length<=90&&x.date===tradeDate(x.date)&&!!x.date&&
 typeof x.code==='string'&&(!x.code||/^[1-9][0-9A-Z]{3}$/.test(x.code))&&typeof x.name==='string'&&x.name.length<=80&&!!(x.name||x.code)&&
 ['cash','long','short'].includes(x.side)&&typeof x.account==='string'&&x.account.length<=40&&
 Number.isSafeInteger(x.net)&&Math.abs(x.net)<=1e12&&Number.isInteger(x.qty)&&x.qty>=0&&x.qty<=10000000;
}
function table(s){
 const rows=[];let row=[],word='',quoted=false,closed=false;
 for(let i=0;i<s.length;i++){
   const c=s[i];
   if(quoted){if(c==='"'){if(s[i+1]==='"'){word+='"';i++;}else{quoted=false;closed=true;}}else word+=c;continue;}
   if(c===','||c==='\n'||c==='\r'){
     row.push(word);word='';closed=false;
     if(c!==','){rows.push(row);row=[];if(c==='\r'&&s[i+1]==='\n')i++;}
   }else if(c==='"'&&!word&&!closed)quoted=true;
   else if(closed){if(c!==' '&&c!=='\t')throw Error('CSVの形式を読み取れません。楽天証券から保存した元ファイルを選んでください。');}
   else word+=c;
 }
 if(quoted)throw Error('CSVが途中で切れているようです。元のファイルを選び直してください。');
 if(word||row.length||closed)rows.push([...row,word]);
 return rows;
}
const nInt=v=>{
 const s=norm(v).replace(/[¥￥,円株\s]/g,'').replace(/^[−△▲]/,'-').replace(/^\((.*)\)$/,'-$1');
 return /^[+-]?\d+(?:\.0+)?$/.test(s)?Number(s):NaN;
};
function brokerSide(s){
 s=norm(s).replace(/\s/g,'');
 if(/買埋|返済買|買返済|買戻|信用.*買/.test(s))return 'short';
 if(/売埋|返済売|売返済|信用.*売|現渡/.test(s))return 'long';
 if(/売付|売却|^売$|現物売/.test(s))return 'cash';
 return '';
}
async function shortHash(s){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
 return [...bytes.slice(0,16)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
const shape=({date,code,name,side,qty,account})=>JSON.stringify([date,code||key(name),side,qty,key(account)]);
const key=s=>norm(s).replace(/\s/g,'').replace(/株式会社|\(株\)/g,'').toUpperCase();
export function possibleManualMatch(row,symbol){const k=key(symbol);return !!k&&(k===key(row.code)||k===key(row.name)||k===key(row.code+' '+row.name));}
// Explain which kind of file was chosen when it is not the realized-P&L CSV.
function wrongKind(rows){
 const cells=new Set(rows.slice(0,60).flatMap(r=>r.map(head)));
 const has=re=>[...cells].some(x=>re.test(x));
 if(has(/配当|分配金/))return '配当・分配金のCSVのようです。取り込めるのは国内株式の「実現損益」CSVだけです。';
 if(has(/約定日/)&&has(/約定単価|約定代金|約定価格|受渡金額/))return '取引履歴のCSVのようです。取り込めるのは国内株式の「実現損益」CSVだけです（取引履歴は損益が入っていないため使いません）。';
 return '楽天証券の「実現損益（国内株式）」CSVを選んでください。約定日・銘柄・取引・実現損益の列が必要です。';
}
export async function parseRakuten(buffer){
 let text;
 try{text=new TextDecoder('utf-8',{fatal:true}).decode(buffer);}catch{text=new TextDecoder('shift_jis').decode(buffer);}
 const rows=table(text);
 let indexes,at=-1;
 for(let i=0;i<Math.min(rows.length,60);i++){
   const h=rows[i].map(head),look=re=>h.findIndex(x=>re.test(x));
   const candidate={date:look(/^(?:国内)?約定日(?:[/／]受渡日)?$/),net:look(/^(?:国内)?実現(?:売買)?損益(?:額|金額)?$/),code:look(/^(?:銘柄|証券)コード$/),name:look(/^(?:銘柄名|銘柄|銘柄コード[/・]銘柄名)$/),side:look(/^(?:取引|取引種別|取引区分|売買|売買区分)$/),qty:look(/^(?:数量|株数|取引数量|売却数量|売却[/・]決済数量|決済数量)(?:[\/・]売却.*)?$/),account:look(/^(?:口座|口座区分|預り区分|取引口座)$/)};
   if(candidate.date>=0&&candidate.net>=0&&(candidate.code>=0||candidate.name>=0)&&candidate.side>=0){indexes=candidate;at=i;break;}
 }
 if(!indexes)throw Error(wrongKind(rows));
 const entries=[];let skipped=0,reported=null;const occurrences=new Map();
 for(const row of rows.slice(at+1)){
   const get=k=>norm(row[indexes[k]]);
   if(row.every(c=>!norm(c)))continue;
   const label=norm(row[0]).replace(/\s/g,'');
   if(/^(合計|実現損益合計|損益合計|利益金額合計|損失金額合計)/.test(label)){
     // Keep the CSV's own grand total, if it has one, to cross-check the rows read.
     const v=nInt(get('net'));if(reported===null&&/^(合計|実現損益合計|損益合計)$/.test(label)&&Number.isSafeInteger(v))reported=v;
     continue;
   }
   const date=tradeDate(get('date')),net=nInt(get('net')),side=brokerSide(get('side')),qty=indexes.qty<0?0:nInt(get('qty'));
   let code=get('code').toUpperCase(),name=get('name');
   if(!code&&name){
     const m=name.match(/^([1-9][0-9A-Z]{3})(?:[\s/：:]+(.*))?$/);
     if(m){code=m[1];name=m[2]??'';}
   }
   const entry={id:'pending',date,code,name,net,qty,side,account:get('account')};
   if(!validateImported(entry)){skipped++;continue;}
   const signature=JSON.stringify([shape(entry),entry.net]);
   const occurrence=(occurrences.get(signature)??0)+1;occurrences.set(signature,occurrence);
   entries.push({entry,signature,occurrence});
   if(entries.length>MAX_IMPORTS)throw Error('一度に読み込めるのは5,000件までです。期間を短く分けてください。');
 }
 return {entries:await Promise.all(entries.map(async ({entry,signature,occurrence})=>({...entry,id:'rak-'+await shortHash(signature)+'-'+occurrence}))),skipped,reported};
}
export function importPlan(book,entries){
 const stored=book.imports??[],ids=new Set(stored.map(x=>x.id)),reference=new Map(),index=new Map();
 for(const x of stored){const k=shape(x);if(!reference.has(k))reference.set(k,new Set());reference.get(k).add(x.net);}
 for(const t of book.trades)for(const e of t.exits){if(!index.has(e.date))index.set(e.date,new Set());index.get(e.date).add(t.symbol);}
 let duplicate=0,review=0;
 const additions=entries.filter(x=>{
   if(ids.has(x.id)){duplicate++;return false;}
   const old=reference.get(shape(x));
   if((old&&!old.has(x.net))||[...(index.get(x.date)??[])].some(s=>possibleManualMatch(x,s))){review++;return false;}
   return true;
 });
 return {additions,duplicate,review};
}
// Count, total, gains, losses and date range: what the user checks against the broker's screen.
export function summarize(entries){
 let total=0,gain=0,loss=0,from='',to='';
 for(const x of entries){total+=x.net;if(x.net>0)gain+=x.net;else loss+=x.net;if(!from||x.date<from)from=x.date;if(!to||x.date>to)to=x.date;}
 return {count:entries.length,total,gain,loss,from,to};
}
